// "patina agent" (#36). Starts an agent the user has installed, over the Agent Client Protocol, with Patina's tools.
// The agent handles its own login, and Patina passes every permission request to the user.
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface, type Interface } from "node:readline/promises";
import { parseArgs } from "node:util";
import {
  AGENTS,
  type AgentEvent,
  type Conversation,
  type FoundAgent,
  findAgents,
  knownAgent,
  type Permission,
  type Talked,
  talk,
} from "@patina/acp";
import { printable, UsageError } from "./build.ts";
import { serverCommand } from "./connect.ts";

export const AGENT_USAGE = `       patina agent [--project <folder>]
                                       List the agents Patina can start: ${AGENTS.map((it) => it.id).join(", ")}
       patina agent <name> [--project <folder>]
                                       Talk to that agent, with Patina's tools`;

export function parseAgent(args: string[]): { name: string | undefined; project: string } {
  let parsed: { values: { project: string }; positionals: string[] };
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { project: { type: "string", default: "." } } });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  if (positionals.length > 1) throw new UsageError(`Name one agent, such as "patina agent ${AGENTS[0]?.id}".`);
  const project = resolve(values.project);
  if (!statSync(project, { throwIfNoEntry: false })?.isDirectory())
    throw new UsageError(`There is no folder at ${project}.`);
  return { name: positionals[0], project };
}

/** Which known agents are installed, and how to start one. */
export function listAgents(found: FoundAgent[]): string {
  const installed = new Set(found.map((it) => it.id));
  const lines = AGENTS.map(
    (it) =>
      `  ${installed.has(it.id) ? "✓ installed  " : "✗ not found  "}${it.id.padEnd(9)} ${it.name} (${it.command})`,
  );
  const next = found.length
    ? `Start one with "patina agent ${found[0]?.id}".`
    : "None of them is installed, or your terminal can't find them. Install one, sign in with its own command, then try again.";
  return ["Agents that Patina can start over ACP:", ...lines, "", next].join("\n");
}

/** What the user reads before the agent starts. */
export function beforeYouStart(agent: FoundAgent, project: string): string {
  return [
    `Starting ${agent.name} (${agent.path}) in ${project}, with Patina's tools.`,
    ...(process.platform === "darwin"
      ? []
      : ["Patina can't build models on this system yet, because it has no sandbox for it. It works on macOS."]),
    "",
    "Before you start:",
    "- Patina runs the models the agent writes in a sandbox, with no network and no access to your files.",
    `- ${agent.name}'s own tools, such as its shell and file editing, are NOT in that sandbox. They follow`,
    `  ${agent.name}'s own permissions. When it asks Patina, you choose, so read what it wants to run first.`,
    `- ${agent.name} handles your login and your plan's usage. Patina never sees either.`,
    "",
    "Describe the part you need. Ctrl-C stops the agent's current turn, and Ctrl-D or /exit ends the conversation.",
  ].join("\n");
}

/** The terminal side of a conversation: lines from `input`, the agent's words and steps to `output`. */
export function terminalConversation(lines: Interface, write: (text: string) => void): Conversation {
  let turn: AbortController | undefined;
  let midLine = false;
  const say = (text: string) => {
    if (midLine) write("\n");
    midLine = false;
    write(`${text}\n`);
  };
  lines.on("SIGINT", () => {
    if (turn && !turn.signal.aborted) {
      say("Stopping this turn.");
      turn.abort();
    } else lines.close();
  });
  const titles = new Map<string, string>();
  let closed = false;
  const closing = new Promise<undefined>((resolve) =>
    lines.once("close", () => {
      closed = true;
      resolve(undefined);
    }),
  );
  /** A typed line, or undefined once the input has ended, by Ctrl-D or the end of a pipe. */
  const ask = async (prompt: string, signal?: AbortSignal) => {
    if (closed) return undefined;
    try {
      return await Promise.race([lines.question(prompt, signal ? { signal } : {}), closing]);
    } catch {
      return undefined;
    }
  };
  return {
    async next() {
      turn = undefined;
      const text = await ask("\nyou> ");
      return text?.trim() === "/exit" ? undefined : text;
    },
    show(event: AgentEvent) {
      if (event.type === "text") {
        write(printable(event.text));
        midLine = !event.text.endsWith("\n");
      } else if (event.type === "tool") {
        if (event.title) titles.set(event.id, printable(event.title));
        const title = titles.get(event.id) ?? "a step";
        if (event.status === "completed") say(`  ✓ done: ${title}`);
        else if (event.status === "failed") say(`  ✗ failed: ${title}`);
        else if (event.title) say(`  … ${title}`);
      } else if (event.type === "plan") {
        say(["  Plan:", ...event.steps.map((step, index) => `  ${index + 1}. ${printable(step)}`)].join("\n"));
      } else if (event.type === "stopped" && event.reason !== "end_turn") {
        say(`  (${STOPPED[event.reason]})`);
      } else if (midLine) say("");
    },
    async choose(permission: Permission, signal: AbortSignal) {
      const options = permission.options.map((it, index) => `  ${index + 1}. ${printable(it.name)}`);
      say(
        [
          `The agent asks to: ${printable(permission.title)}${permission.kind ? ` (${permission.kind})` : ""}`,
          ...options,
          "  Anything else refuses.",
        ].join("\n"),
      );
      const answer = await ask("choose> ", signal);
      return answer === undefined ? undefined : permission.options[Number(answer.trim()) - 1]?.id;
    },
    turn() {
      turn = new AbortController();
      return turn.signal;
    },
  };
}

const STOPPED = {
  end_turn: "finished",
  max_tokens: "stopped: it reached its output limit",
  max_turn_requests: "stopped: it reached its limit of steps for one turn",
  refusal: "stopped: it refused",
  cancelled: "stopped",
} as const;

export type AgentDeps = {
  find: () => FoundAgent[];
  talk: typeof talk;
  open: () => Interface;
  write: (text: string) => void;
};

const terminal: AgentDeps = {
  find: () => findAgents(),
  talk,
  open: () => createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY }),
  write: (text) => process.stdout.write(text),
};

export async function runAgentCommand(args: string[], deps: AgentDeps = terminal): Promise<number> {
  const { name, project } = parseAgent(args);
  const found = deps.find();
  if (name === undefined) {
    deps.write(`${listAgents(found)}\n`);
    return 0;
  }
  const known = knownAgent(name);
  if (typeof known === "string") throw new UsageError(known);
  const agent = found.find((it) => it.id === known.id);
  if (!agent) {
    console.error(
      `${known.name} isn't installed, or your terminal can't find "${known.command}". Install it, ` +
        `${known.signIn} to sign in, then try again.`,
    );
    return 1;
  }
  deps.write(`${beforeYouStart(agent, project)}\n`);
  const lines = deps.open();
  let result: Talked;
  try {
    result = await deps.talk({
      agent,
      project,
      tools: serverCommand(project),
      conversation: terminalConversation(lines, deps.write),
    });
  } finally {
    lines.close();
  }
  if (result.ok) return 0;
  console.error(printable(result.message));
  return 1;
}
