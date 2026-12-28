import {
  type ClientContext,
  client,
  methods,
  ndJsonStream,
  type PermissionOptionKind,
  PROTOCOL_VERSION,
  RequestError,
  type SessionUpdate,
  type StopReason,
  type ToolCallStatus,
  type ToolKind,
} from "@agentclientprotocol/sdk";

/** What the agent says or does, as Patina shows it. */
export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "tool"; id: string; title?: string; status?: ToolCallStatus }
  | { type: "plan"; steps: string[] }
  | { type: "stopped"; reason: StopReason };

/** A step the agent wants to take, and the answers it offers. */
export type Permission = {
  title: string;
  kind?: ToolKind;
  options: { id: string; name: string; kind: PermissionOptionKind }[];
};

/** The person's side of the conversation. A terminal, a test, or later the desktop app. */
export type Conversation = {
  /** The next message to send, or undefined to finish. */
  next(): Promise<string | undefined>;
  show(event: AgentEvent): void;
  /** The id of the option the person chose, or undefined to refuse. Only the person answers this. */
  choose(permission: Permission, signal: AbortSignal): Promise<string | undefined>;
  /** A signal that aborts when the person stops the current turn, such as with Ctrl-C. */
  turn(): AbortSignal;
};

export type TalkOptions = {
  agent: { name: string; path: string; args: string[]; signIn: string };
  /** The project folder. The agent starts there, and Patina's tools work on it. */
  project: string;
  /** The command that starts Patina's tools, given to the agent as its MCP server. */
  tools: string[];
  conversation: Conversation;
  /** Ends the whole conversation and stops the agent. */
  signal?: AbortSignal;
};

export type Talked = { ok: true } | { ok: false; message: string };

const AUTH_REQUIRED = -32000;
const STDERR_LINES = 20;

/**
 * Starts an installed agent over ACP, with Patina's tools, and relays a conversation with it. Patina offers the agent
 * no file system or terminal of its own: the agent uses its own tools, and Patina's through MCP. It never signs in for
 * the agent, and passes every permission request to the person.
 */
export async function talk({ agent, project, tools, conversation, signal }: TalkOptions): Promise<Talked> {
  const [command = "", ...args] = tools;
  let running: ReturnType<typeof Bun.spawn<"pipe", "pipe", "pipe">>;
  try {
    running = Bun.spawn([agent.path, ...agent.args], { cwd: project, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  } catch (error) {
    return { ok: false, message: `Patina couldn't start ${agent.name} at ${agent.path}. ${message(error)}` };
  }
  const errors: string[] = [];
  const reading = readLines(running.stderr, (line) => {
    errors.push(line);
    if (errors.length > STDERR_LINES) errors.shift();
  });
  const stopped = () =>
    `${agent.name} stopped${running.exitCode === null ? "" : ` with exit code ${running.exitCode}`}.${
      errors.length ? ` Its last words were:\n${errors.join("\n")}` : ""
    }`;
  const input = new WritableStream<Uint8Array>({
    async write(chunk) {
      running.stdin.write(chunk);
      await running.stdin.flush();
    },
    async close() {
      await running.stdin.end();
    },
  });
  const app = client({ name: "patina" })
    .onRequest(methods.client.session.requestPermission, async ({ params, signal: asked }) => {
      const options = params.options.map(({ optionId, name, kind }) => ({ id: optionId, name, kind }));
      const permission = { title: params.toolCall.title ?? "An unnamed step", options };
      const kind = params.toolCall.kind;
      const chosen = await conversation.choose(kind ? { ...permission, kind } : permission, asked);
      // Anything but one of the agent's own options is a refusal.
      if (asked.aborted || !options.some((it) => it.id === chosen)) return { outcome: { outcome: "cancelled" } };
      return { outcome: { outcome: "selected", optionId: chosen as string } };
    })
    .onNotification(methods.client.session.update, ({ params }) => {
      const event = describe(params.update);
      if (event) conversation.show(event);
    });
  const end = () => running.kill();
  signal?.addEventListener("abort", end, { once: true });
  try {
    const work = app.connectWith(ndJsonStream(input, running.stdout), (agentSide) =>
      converse(agentSide, { agent, project, command, args, conversation }),
    );
    // An agent that exits mid-request would otherwise leave the request waiting.
    const exited = running.exited.then(() => {
      throw new AgentExited();
    });
    return await Promise.race([work, exited]);
  } catch (error) {
    if (signal?.aborted) return { ok: true };
    // A closed connection usually means the agent is exiting, so give it a moment to say why.
    if (!(error instanceof RequestError))
      await Promise.race([running.exited.then(() => reading), Bun.sleep(1000)]).catch(() => {});
    if (error instanceof AgentExited || running.exitCode !== null) return { ok: false, message: stopped() };
    if (error instanceof RequestError && error.code === AUTH_REQUIRED)
      return {
        ok: false,
        message: `${agent.name} needs you to sign in. Patina never signs in for it: ${agent.signIn}, then start it here again.`,
      };
    return { ok: false, message: `${agent.name} gave an error: ${message(error)}` };
  } finally {
    signal?.removeEventListener("abort", end);
    running.kill();
    await Promise.race([running.exited, Bun.sleep(2000)]);
    if (running.exitCode === null) running.kill("SIGKILL");
    await reading.catch(() => {});
  }
}

class AgentExited extends Error {}

async function converse(
  agentSide: ClientContext,
  {
    agent,
    project,
    command,
    args,
    conversation,
  }: Pick<TalkOptions, "agent" | "project" | "conversation"> & { command: string; args: string[] },
): Promise<Talked> {
  const initialized = await agentSide.request(methods.agent.initialize, {
    protocolVersion: PROTOCOL_VERSION,
    // No file system or terminal: the agent keeps to its own tools, under its own permissions.
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    clientInfo: { name: "patina", title: "Patina", version: "0.0.0" },
  });
  if (initialized.protocolVersion !== PROTOCOL_VERSION)
    return {
      ok: false,
      message: `${agent.name} speaks ACP version ${initialized.protocolVersion}, and Patina speaks version ${PROTOCOL_VERSION}. Update ${agent.name} and try again.`,
    };
  const request = { cwd: project, mcpServers: [{ name: "patina", command, args, env: [] }] };
  return agentSide.buildSession(request).withSession(async (session) => {
    for (let text = await conversation.next(); text !== undefined; text = await conversation.next()) {
      if (!text.trim()) continue;
      const turn = conversation.turn();
      const cancel = () => void agentSide.notify(methods.agent.session.cancel, { sessionId: session.sessionId });
      turn.addEventListener("abort", cancel, { once: true });
      try {
        void session.prompt(text);
        for (;;) {
          const message = await session.nextUpdate();
          if (message.kind === "stop") {
            conversation.show({ type: "stopped", reason: message.stopReason });
            break;
          }
        }
      } finally {
        turn.removeEventListener("abort", cancel);
      }
    }
    return { ok: true as const };
  });
}

/** What Patina shows of an update. Thoughts and the agent's own bookkeeping are left out. */
export function describe(update: SessionUpdate): AgentEvent | undefined {
  switch (update.sessionUpdate) {
    case "agent_message_chunk":
      return update.content.type === "text" ? { type: "text", text: update.content.text } : undefined;
    case "tool_call":
      return {
        type: "tool",
        id: update.toolCallId,
        title: update.title,
        ...(update.status ? { status: update.status } : {}),
      };
    case "tool_call_update":
      return {
        type: "tool",
        id: update.toolCallId,
        ...(update.title ? { title: update.title } : {}),
        ...(update.status ? { status: update.status } : {}),
      };
    case "plan":
      return { type: "plan", steps: update.entries.map((it) => it.content) };
    default:
      return undefined;
  }
}

async function readLines(stream: ReadableStream<Uint8Array>, onLine: (line: string) => void) {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of stream) {
    rest += decoder.decode(chunk, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) onLine(line);
  }
  if (rest.trim()) onLine(rest);
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
