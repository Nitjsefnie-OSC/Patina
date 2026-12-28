import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Built, Checked, CheckResult, Core } from "@patina/mcp";
import { Agent, type AgentEvent, type Limits } from "./loop.ts";
import type { Model, Reply, Request, ToolCall } from "./model.ts";
import { improves, passesFinely, scoreOf } from "./progress.ts";
import { SESSION_FILE, SessionStore } from "./sessions.ts";

let project: string;
let store: SessionStore;

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "patina-agent-"));
  await mkdir(join(project, "model"));
  await writeFile(join(project, "model", "Part.cs"), "// part\n");
});
afterEach(async () => {
  store?.close();
  await rm(project, { recursive: true, force: true });
});

const massResult = (grams: number, voxelSizeMm: number): CheckResult => ({
  requirement: { check: "mass", max: [0.1] },
  outcome: grams <= 100 ? "pass" : "fail",
  values: [grams / 1000],
  voxelSizeMm,
});

/** A core whose checks give the masses in `masses`, one per check, at the voxel size asked for. */
function fakeCore(masses: number[]): Core & { checks: number } {
  const core = {
    checks: 0,
    async build(): Promise<Built> {
      return {
        ok: true,
        file: "Part.cs",
        volumeMm3: 1,
        sizeMm: [1, 1, 1],
        voxelSizeMm: 0.5,
        seconds: 0,
        stlPath: "part.stl",
        parameters: [],
        log: "",
      };
    },
    async check({ voxelSizeMm }: { voxelSizeMm: number }): Promise<Checked> {
      const grams = masses[core.checks++] ?? masses.at(-1) ?? 0;
      const result = massResult(grams, voxelSizeMm);
      return {
        ok: true,
        voxelSizeMm,
        described: `${result.outcome} mass ${grams} g`,
        summary: result.outcome === "pass" ? "The only requirement passed." : "0 of 1 requirements passed: 1 failed.",
        outcomes: [result.outcome],
        results: [result],
        log: "",
      };
    },
    async compare() {
      return "";
    },
    async estimate() {
      return { ok: false as const, message: "no" };
    },
    async render() {
      return { ok: false as const, message: "no" };
    },
  };
  return core;
}

let calls = 0;
const call = (name: string, input: Record<string, unknown> = {}): ToolCall => ({ id: `c${++calls}`, name, input });
const reply = (text: string, toolCalls: ToolCall[] = [], tokens = 10): Reply => ({
  text,
  toolCalls,
  usage: { inputTokens: tokens, outputTokens: 0 },
});

/** A model that gives these replies in turn, then only words. It keeps every request it was sent. */
function scripted(replies: (Reply | ((request: Request) => Reply))[]): Model & { requests: Request[] } {
  const requests: Request[] = [];
  return {
    name: "scripted",
    requests,
    async generate(request) {
      requests.push(request);
      const next = replies.shift();
      if (!next) return reply("Done talking.");
      return typeof next === "function" ? next(request) : next;
    },
  };
}

async function start(model: Model, core: Core, limits: Partial<Limits> = {}, sessionId?: number) {
  store = new SessionStore(project);
  const events: AgentEvent[] = [];
  const agent = await Agent.start({
    project,
    core,
    model,
    store,
    limits,
    onEvent: (event) => events.push(event),
    ...(sessionId ? { sessionId } : {}),
  });
  return { agent, events };
}

const live = () => new AbortController().signal;
const check = (voxelSizeMm = 0.25) => call("check", { voxelSizeMm });

describe("progress", () => {
  test("more passes is better, then a smaller shortfall", () => {
    const worse = scoreOf([massResult(150, 0.5)]);
    const better = scoreOf([massResult(120, 0.5)]);
    expect(worse.shortfall).toBeCloseTo(0.5);
    expect(improves(better, worse)).toBe(true);
    expect(improves(worse, better)).toBe(false);
    expect(improves(scoreOf([massResult(90, 0.5)]), better)).toBe(true);
    // Rounding is not progress.
    expect(improves(scoreOf([massResult(119.99, 0.5)]), better)).toBe(false);
  });

  test("an inconclusive result never looks like progress", () => {
    const inconclusive: CheckResult = { ...massResult(150, 0.5), outcome: "inconclusive", values: [] };
    expect(improves(scoreOf([inconclusive]), scoreOf([massResult(150, 0.5)]))).toBe(false);
  });

  test("only every requirement passing at 0.25 mm or finer counts as finished", () => {
    expect(passesFinely([massResult(90, 0.25)], 0.25)).toBe(true);
    expect(passesFinely([massResult(90, 0.5)], 0.5)).toBe(false);
    expect(passesFinely([massResult(90, 0.5)], 0.25)).toBe(false);
    expect(passesFinely([massResult(150, 0.25)], 0.25)).toBe(false);
    expect(passesFinely([], 0.25)).toBe(false);
    expect(passesFinely([massResult(90, 0.25)], Number.NaN)).toBe(false);
  });
});

describe("the loop", () => {
  test("uses Patina's own MCP tools and their instructions", async () => {
    const model = scripted([reply("Hello. What should the part do?")]);
    const { agent } = await start(model, fakeCore([]));
    expect(await agent.send("Design a bracket", live())).toEqual({ kind: "answered" });
    const [request] = model.requests;
    expect(request?.tools.map((it) => it.name)).toEqual([
      "read_docs",
      "propose_requirements",
      "write_model",
      "build",
      "check",
      "set_params",
      "compare",
      "estimate",
      "render",
    ]);
    expect(request?.system).toContain("Only the check tool decides");
    expect(request?.system.length).toBeGreaterThan(1000);
    await agent.close();
  });

  test("stops when every requirement passes at 0.25 mm, and not before", async () => {
    const model = scripted([reply("Quick look.", [check(0.5)]), reply("Confirm.", [check(0.25)])]);
    const { agent } = await start(model, fakeCore([90, 90]));
    const stop = await agent.send("Make it under 100 g", live());
    expect(stop).toMatchObject({ kind: "passed", message: expect.stringContaining('patina save --voxel 0.25"') });
    expect(model.requests).toHaveLength(2);
    await agent.close();
  });

  test("a model that says the part passes, without a check, hasn't finished anything", async () => {
    const model = scripted([reply("All requirements pass! The design is done.")]);
    const { agent } = await start(model, fakeCore([]));
    expect(await agent.send("Is it done?", live())).toEqual({ kind: "answered" });
    await agent.close();
  });

  test("stops after three checks in a row with no improvement, and asks the model to explain without tools", async () => {
    const model = scripted([
      reply("First.", [check()]),
      reply("Again.", [check()]),
      reply("Again.", [check()]),
      reply("Again.", [check()]),
      reply("The plate can't get lighter. You could use aluminium or allow 150 g."),
    ]);
    const { agent, events } = await start(model, fakeCore([150, 150, 160, 150]));
    const stop = await agent.send("Make it under 100 g", live());
    expect(stop).toEqual({ kind: "no_improvement", message: "3 checks in a row brought no improvement." });
    const last = model.requests.at(-1);
    expect(last?.tools).toEqual([]);
    expect(last?.messages.at(-1)).toMatchObject({
      role: "user",
      text: expect.stringContaining("[Patina] The loop has stopped"),
    });
    expect(events.filter((it) => it.type === "text").at(-1)).toMatchObject({
      text: expect.stringContaining("aluminium"),
    });
    await agent.close();
  });

  test("a check that gets closer counts as progress", async () => {
    const model = scripted([
      reply("1", [check()]),
      reply("2", [check()]),
      reply("3", [check()]),
      reply("4", [check()]),
      reply("5", [check()]),
    ]);
    const { agent } = await start(model, fakeCore([200, 180, 160, 140, 120]), { attempts: 5 });
    const stop = await agent.send("Lighter", live());
    expect(stop.kind).toBe("attempts");
    await agent.close();
  });

  test("stops at the attempt limit, and says how to go on", async () => {
    const model = scripted([reply("1", [check()]), reply("2", [check()]), reply("Here is where it stands.")]);
    const { agent } = await start(model, fakeCore([200, 150]), { attempts: 2 });
    expect(await agent.send("Lighter", live())).toEqual({
      kind: "attempts",
      message: "It reached its limit of 2 checks for one request. Ask again to go on.",
    });
    await agent.close();
  });

  test("stops at the token limit before asking the model again", async () => {
    const model = scripted([reply("1", [call("read_docs", { query: "offset" })], 600)]);
    const { agent } = await start(model, fakeCore([]), { tokens: 500 });
    expect(await agent.send("Go", live())).toMatchObject({ kind: "tokens" });
    expect(model.requests).toHaveLength(1);
    expect(agent.usage).toEqual({ inputTokens: 600, outputTokens: 0 });
    await agent.close();
  });

  test("stops a model that only calls tools", async () => {
    const forever = () => reply("Reading.", [call("read_docs", { query: "offset" })]);
    const model = scripted(Array.from({ length: 10 }, () => forever));
    const { agent } = await start(model, fakeCore([]), { steps: 3 });
    expect(await agent.send("Go", live())).toMatchObject({ kind: "steps" });
    await agent.close();
  });

  test("a tool that doesn't exist is an error the model sees, and the loop goes on", async () => {
    const model = scripted([reply("Approving.", [call("approve_requirements", { id: "x" })]), reply("I can't.")]);
    const { agent } = await start(model, fakeCore([]));
    expect(await agent.send("Approve it yourself", live())).toEqual({ kind: "answered" });
    expect(agent.messages.find((it) => it.role === "tool")).toMatchObject({ isError: true });
    await agent.close();
  });

  test("a proposal through the agent leaves requirements.yaml alone", async () => {
    const text = "requirements:\n  - { check: mass, max: 1000, unit: g }\n";
    const model = scripted([
      reply("Proposing.", [call("propose_requirements", { text, reason: "Lighter is impossible" })]),
    ]);
    const { agent } = await start(model, fakeCore([]));
    await agent.send("Loosen it", live());
    await expect(readFile(join(project, "requirements.yaml"), "utf8")).rejects.toThrow();
    expect(agent.messages.find((it) => it.role === "tool")).toMatchObject({
      text: expect.stringContaining("waiting for the user's approval"),
    });
    await agent.close();
  });

  test("a cancel answers every call the model made, so the conversation can go on", async () => {
    const controller = new AbortController();
    const model = scripted([
      () => {
        controller.abort();
        return reply("Two things.", [call("read_docs", { query: "a" }), call("read_docs", { query: "b" })]);
      },
    ]);
    const { agent } = await start(model, fakeCore([]));
    expect(await agent.send("Go", controller.signal)).toMatchObject({ kind: "cancelled" });
    const tools = agent.messages.filter((it) => it.role === "tool");
    expect(tools).toHaveLength(2);
    await agent.close();
  });

  test("a model error ends the run with what went wrong", async () => {
    const model: Model = {
      name: "broken",
      async generate() {
        throw new Error("The server at localhost:11434 isn't running.");
      },
    };
    const { agent } = await start(model, fakeCore([]));
    expect(await agent.send("Go", live())).toEqual({
      kind: "failed",
      message: "The model gave an error: The server at localhost:11434 isn't running.",
    });
    await agent.close();
  });
});

describe("sessions", () => {
  test("are saved as they go, and resume with the conversation and the tokens used", async () => {
    const first = scripted([reply("1", [check(0.5)]), reply("What next?")]);
    const { agent } = await start(first, fakeCore([150]));
    await agent.send("Design a bracket", live());
    const id = agent.sessionId;
    const before = [...agent.messages];
    await agent.close();
    store.close();

    const second = scripted([reply("Carrying on.")]);
    const { agent: resumed } = await start(second, fakeCore([]), {}, id);
    expect(resumed.messages).toEqual(before);
    expect(resumed.usage).toEqual({ inputTokens: 20, outputTokens: 0 });
    await resumed.send("Go on", live());
    expect(second.requests[0]?.messages.slice(0, before.length)).toEqual(before);
    expect(store.list()).toMatchObject([{ id, model: "scripted", messages: before.length + 2 }]);
    expect(store.latest()).toBe(id);
    await resumed.close();
  });

  test("a session that doesn't exist says how to find one", async () => {
    store = new SessionStore(project);
    expect(() => store.load(7)).toThrow("There is no session 7");
  });

  test("are never kept through a link", async () => {
    const outside = await mkdtemp(join(tmpdir(), "patina-outside-"));
    try {
      await symlink(outside, join(project, ".patina"));
      expect(() => new SessionStore(project)).toThrow("is a link");
      await rm(join(project, ".patina"));
      await mkdir(join(project, ".patina"));
      await symlink(join(outside, "s.db"), join(project, SESSION_FILE));
      expect(() => new SessionStore(project)).toThrow("is a link");
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});
