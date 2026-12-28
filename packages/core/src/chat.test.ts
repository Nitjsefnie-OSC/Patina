import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { PassThrough, Writable } from "node:stream";
import type { Model, Reply, ToolCall } from "@patina/agent";
import type { Checked, Core } from "@patina/mcp";
import { UsageError } from "./build.ts";
import { beforeYouStart, type ChatDeps, parseChat, runChat } from "./chat.ts";

let project: string;
beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "patina-chat-"));
  await mkdir(join(project, "model"));
  await writeFile(join(project, "model", "Part.cs"), "// part\n");
});
afterEach(() => rm(project, { recursive: true, force: true }));

const fakeCore = (): Core => ({
  build: async () => ({ ok: false, message: "No builds here.", codes: [] }),
  async check({ voxelSizeMm }): Promise<Checked> {
    return {
      ok: true,
      voxelSizeMm,
      notes: [],
      described: "✓ Pass  mass",
      summary: "The only requirement passed.",
      outcomes: ["pass"],
      results: [{ requirement: { check: "mass", max: [0.1] }, outcome: "pass", values: [0.09], voxelSizeMm }],
      notCovered: undefined,
      log: "",
    };
  },
  compare: async () => "",
  estimate: async () => ({ ok: false, message: "no" }),
  render: async () => ({ ok: false, message: "no" }),
});

let calls = 0;
const call = (name: string, input: Record<string, unknown> = {}): ToolCall => ({ id: `c${++calls}`, name, input });
const reply = (text: string, toolCalls: ToolCall[] = []): Reply => ({
  text,
  toolCalls,
  usage: { inputTokens: 5, outputTokens: 5 },
});
const scripted = (replies: Reply[]): Model => ({
  name: "scripted",
  generate: async () => replies.shift() ?? reply("Nothing more to say."),
});

/** Runs the command with every line typed at once, as from a pipe. */
async function chat(lines: string[], args: string[], replies: Reply[] = [], interactive = false) {
  let shown = "";
  const input = new PassThrough();
  input.end(lines.map((it) => `${it}\n`).join(""));
  const output = new Writable({
    write(chunk, _encoding, done) {
      shown += chunk.toString();
      done();
    },
  });
  const deps: ChatDeps = {
    open: () => createInterface({ input, output, terminal: false }),
    write: (text) => {
      shown += text;
    },
    model: () => scripted(replies),
    core: () => fakeCore(),
    interactive,
  };
  const code = await runChat([...args, "--project", project], deps);
  return { code, shown };
}

describe("patina chat", () => {
  test("needs a model, a real folder and a web address for the server", () => {
    expect(() => parseChat(["--project", project])).toThrow("Name the model to use");
    expect(() => parseChat(["--model", "qwen3", "--url", "localhost:11434"])).toThrow("must start with http");
    expect(() => parseChat(["--model", "qwen3", "--project", join(project, "missing")])).toThrow(UsageError);
    expect(() => parseChat(["--model", "qwen3", "extra"])).toThrow("Did you mean --resume extra?");
    expect(() => parseChat(["--model", "qwen3", "--resume", "x"])).toThrow('not "x"');
    expect(parseChat(["--model", "qwen3", "--resume", "--project", project])).toMatchObject({ resume: "latest" });
    expect(parseChat(["--model", "qwen3", "--resume", "4", "--project", project])).toMatchObject({ resume: 4 });
    expect(parseChat(["--sessions", "--project", project])).toMatchObject({ sessions: true, model: undefined });
  });

  test("says where the model runs and who approves requirements, before anything starts", () => {
    const local = beforeYouStart("local/qwen3", "http://localhost:11434/v1", "/p");
    expect(local).toContain("The model runs on this computer");
    expect(local).toContain("Only you approve requirements. Type /review");
    const remote = beforeYouStart("local/big", "https://models.example.com/v1", "/p");
    expect(remote).toContain("go to https://models.example.com/v1");
  });

  test("relays a conversation, shows each tool and stops where code says", async () => {
    const { code, shown } = await chat(
      ["Design a light bracket", "/exit"],
      ["--model", "qwen3"],
      [reply("Checking at the fine size.", [call("check", { voxelSizeMm: 0.25 })])],
    );
    expect(code).toBe(0);
    expect(shown).toContain("Checking at the fine size.");
    expect(shown).toContain("  … check\n  ✓ check");
    expect(shown).toContain("[Patina] Every requirement passed at 0.25 mm voxels or finer.");
    expect(shown).toContain("tokens so far in this conversation, number 1");
  });

  test("/review is the person's own step, and without a terminal it decides nothing", async () => {
    const { shown } = await chat(["/review", "/exit"], ["--model", "qwen3"]);
    expect(shown).toContain("No proposals are waiting");
  });

  test("lists conversations, and resumes the latest", async () => {
    await chat(["Hello", "/exit"], ["--model", "qwen3"], [reply("Hi. What part?")]);
    const listed = await chat([], ["--sessions"]);
    expect(listed.shown).toMatch(/ {3}1 {2}\d{4}-\d\d-\d\d \d\d:\d\d UTC {2}scripted {2}2 messages/);
    const resumed = await chat(["Go on", "/exit"], ["--model", "qwen3", "--resume"], [reply("Carrying on.")]);
    expect(resumed.shown).toContain("Resuming conversation 1, with 2 messages.");
    expect(resumed.shown).toContain("Carrying on.");
  });

  test("says when there is nothing to resume", async () => {
    expect((await chat([], ["--model", "qwen3", "--resume"])).code).toBe(1);
    expect((await chat([], ["--sessions"])).shown).toContain("There are no saved conversations yet.");
  });
});
