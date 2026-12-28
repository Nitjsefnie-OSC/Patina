import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENTS, findAgents, knownAgent } from "./agents.ts";
import { type AgentEvent, type Conversation, type Permission, talk } from "./session.ts";

const TEST_AGENT = join(import.meta.dir, "test-agent.ts");
const bun = Bun.which("bun") ?? process.execPath;
const agent = { name: "Test Agent", path: bun, args: [TEST_AGENT], signIn: 'run "test-agent login"' };
const tools = ["/bin/patina-tools", "mcp", "--project", "/somewhere"];

let project: string;
beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "patina-acp-"));
});
afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

/** A scripted person: sends `messages` in order, answers permission requests with `answer`. */
function person(messages: string[], answer?: (permission: Permission) => string | undefined) {
  const events: AgentEvent[] = [];
  const asked: Permission[] = [];
  const turns: AbortController[] = [];
  const conversation: Conversation = {
    next: async () => messages.shift(),
    show: (event) => events.push(event),
    choose: async (permission) => {
      asked.push(permission);
      return answer?.(permission);
    },
    turn: () => {
      const controller = new AbortController();
      turns.push(controller);
      return controller.signal;
    },
  };
  const text = () =>
    events
      .filter((it) => it.type === "text")
      .map((it) => it.text)
      .join("");
  return { conversation, events, asked, turns, text };
}

const run = (conversation: Conversation, flags: string[] = [], signal?: AbortSignal) =>
  talk({
    agent: { ...agent, args: [TEST_AGENT, ...flags] },
    project,
    tools,
    conversation,
    ...(signal ? { signal } : {}),
  });

describe("finding agents", () => {
  test("lists only the agents that are installed, with where they are", () => {
    const found = findAgents((command) => (command === "opencode" ? "/usr/local/bin/opencode" : null));
    expect(found).toEqual([
      {
        id: "opencode",
        name: "OpenCode",
        command: "opencode",
        args: ["acp"],
        signIn: 'run "opencode auth login"',
        path: "/usr/local/bin/opencode",
      },
    ]);
    expect(findAgents(() => null)).toEqual([]);
  });

  test("knows the four agents from the issue, each with its ACP arguments and a way to sign in", () => {
    expect(AGENTS.map((it) => [it.id, it.command, it.args.join(" ")])).toEqual([
      ["gemini", "gemini", "--acp"],
      ["copilot", "copilot", "--acp"],
      ["opencode", "opencode", "acp"],
      ["codex", "codex-acp", ""],
    ]);
    for (const it of AGENTS) expect(it.signIn).toStartWith("run ");
  });

  test("names the agents it knows when given one it doesn't", () => {
    expect(knownAgent("Gemini")).toMatchObject({ id: "gemini" });
    expect(knownAgent("cursor")).toBe(
      'Patina doesn\'t know an agent called "cursor". It knows gemini, copilot, opencode, codex.',
    );
  });
});

describe("talking to an agent", () => {
  test("passes Patina's tools when the session starts, and offers no file system or terminal", async () => {
    const it = person(["servers"]);
    expect(await run(it.conversation)).toEqual({ ok: true });
    expect(JSON.parse(it.text())).toMatchObject({
      capabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      servers: [{ name: "patina", command: "/bin/patina-tools", args: ["mcp", "--project", "/somewhere"], env: [] }],
    });
  });

  test("relays each message and its reply, and skips empty ones", async () => {
    const it = person(["hello", "  ", "again"]);
    await run(it.conversation);
    expect(it.text()).toBe("echo: helloecho: again");
    expect(it.events.filter((e) => e.type === "stopped")).toEqual([
      { type: "stopped", reason: "end_turn" },
      { type: "stopped", reason: "end_turn" },
    ]);
  });

  test("shows tool calls and plans, but not the agent's thoughts", async () => {
    const it = person(["tools"]);
    await run(it.conversation);
    expect(it.events).toEqual([
      { type: "plan", steps: ["Build it"] },
      { type: "tool", id: "t1", title: "build", status: "in_progress" },
      { type: "tool", id: "t1", status: "completed" },
      { type: "stopped", reason: "end_turn" },
    ]);
  });

  test("asks the person before the agent takes a step, and passes on their answer", async () => {
    const yes = person(["ask"], () => "yes");
    await run(yes.conversation);
    expect(yes.asked).toEqual([
      {
        title: "Delete model/Bracket.cs",
        kind: "delete",
        options: [
          { id: "yes", name: "Allow", kind: "allow_once" },
          { id: "no", name: "Reject", kind: "reject_once" },
        ],
      },
    ]);
    expect(yes.text()).toBe("chose yes");
  });

  test("refuses when the person gives no answer, or one the agent didn't offer", async () => {
    const none = person(["ask"], () => undefined);
    await run(none.conversation);
    expect(none.text()).toBe("chose nothing");
    const other = person(["ask"], () => "allow_always_please");
    await run(other.conversation);
    expect(other.text()).toBe("chose nothing");
  });

  test("stops the current turn when the person asks, and carries on", async () => {
    const it = person(["wait", "after"]);
    const talking = run(it.conversation);
    while (!it.turns.length) await Bun.sleep(5);
    await Bun.sleep(50);
    it.turns[0]?.abort();
    expect(await talking).toEqual({ ok: true });
    expect(it.events[0]).toEqual({ type: "stopped", reason: "cancelled" });
    expect(it.text()).toBe("echo: after");
  });

  test("tells the person to sign in with the agent's own command, and never signs in itself", async () => {
    const result = await run(person(["hello"]).conversation, ["--auth"]);
    expect(result).toEqual({
      ok: false,
      message:
        'Test Agent needs you to sign in. Patina never signs in for it: run "test-agent login", then start it here again.',
    });
  });

  test("refuses an agent that speaks another ACP version", async () => {
    const result = await run(person(["hello"]).conversation, ["--protocol", "2"]);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("speaks ACP version 2") });
  });

  test("says so when the agent stops, with what it printed", async () => {
    const result = await run(person(["crash"]).conversation);
    expect(result).toEqual({
      ok: false,
      message: "Test Agent stopped with exit code 3. Its last words were:\nSomething went badly wrong.",
    });
  });

  test("says so when the agent can't be started", async () => {
    const missing = { ...agent, path: join(project, "no-such-agent"), args: [] };
    const result = await talk({ agent: missing, project, tools, conversation: person([]).conversation });
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("Patina couldn't start Test Agent") });
  });

  test("stops the agent when the conversation is ended", async () => {
    const controller = new AbortController();
    const it = person(["wait"]);
    const talking = run(it.conversation, [], controller.signal);
    while (!it.turns.length) await Bun.sleep(5);
    controller.abort();
    expect(await talking).toEqual({ ok: true });
  });
});
