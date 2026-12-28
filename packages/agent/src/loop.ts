// The built-in agent's design loop (#33): the model writes, builds, checks and revises through Patina's tools, and
// code decides when to stop. The model never decides that a part passed, or that the loop is done because it says so.
import type { Checked, Core } from "@patina/mcp";
import { FINE_VOXEL_MM } from "@patina/requirements";
import type { Message, Model, Usage } from "./model.ts";
import { improves, passesFinely, type Score, scoreOf } from "./progress.ts";
import type { SessionState, SessionStore } from "./sessions.ts";
import { openTools, type Tools } from "./tools.ts";

export type Limits = {
  /** Checks in one run, started by one message from the user. */
  attempts: number;
  /** Tokens in and out, over the whole session. */
  tokens: number;
  /** Model calls in one run, so that a model that only calls tools can't run forever. */
  steps: number;
  /** Checks in a row that bring no improvement. */
  withoutImprovement: number;
};

export const DEFAULT_LIMITS: Limits = { attempts: 10, tokens: 500_000, steps: 40, withoutImprovement: 3 };

export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string; input: Record<string, unknown> }
  | { type: "result"; name: string; text: string; isError: boolean }
  | { type: "usage"; total: Usage };

/** Why a run ended. `message` is Patina's own words, for the user. */
export type Stop =
  | { kind: "answered" }
  | { kind: "passed" | "attempts" | "tokens" | "no_improvement" | "steps" | "cancelled" | "failed"; message: string };

const LOOP_PROMPT = `You are Patina's built-in design agent. You design a part for the user as a PicoGK model in C#, using only Patina's tools.

Work in this loop: clarify what the part must do and propose requirements; estimate sizes where a formula fits; write the model; build it; check it; revise it from the numbers the check gives; and finally check again at ${FINE_VOXEL_MM} mm voxels.

Rules that the tools enforce, whatever you say:
- Only the check tool decides whether a requirement passes. Never say a part passes because it looks right or because you calculated it.
- Only the user can approve requirements. They do it themselves, by typing /review. You can't, and no tool does.
- Saving a version is the user's step.

Patina stops the loop when every requirement passes at ${FINE_VOXEL_MM} mm, at the user's limits, or after checks that bring no improvement. When it stops, explain to the user what is blocking the design and offer them choices.`;

const stopNote = (why: string) =>
  `[Patina] The loop has stopped: ${why} Don't call any tools. In a few sentences, tell the user what is blocking the design and offer two or three choices, such as a thicker part, a different material or a looser requirement for them to approve.`;

const sum = (a: Usage, b: Usage): Usage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
});
const tokensOf = (usage: Usage) => usage.inputTokens + usage.outputTokens;

export type AgentOptions = {
  project: string;
  core: Core;
  model: Model;
  store: SessionStore;
  /** A session to resume. A new one is started without it. */
  sessionId?: number;
  limits?: Partial<Limits>;
  onEvent?: (event: AgentEvent) => void;
};

export class Agent {
  readonly sessionId: number;
  readonly limits: Limits;
  readonly #messages: Message[];
  #state: SessionState;
  #checked: Checked | undefined;
  #tools!: Tools;

  private constructor(
    private readonly options: AgentOptions,
    sessionId: number,
    messages: Message[],
    state: SessionState,
  ) {
    this.sessionId = sessionId;
    this.#messages = messages;
    this.#state = state;
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
  }

  static async start(options: AgentOptions): Promise<Agent> {
    const { store, model } = options;
    const id = options.sessionId ?? store.create(model.name);
    const { messages, state } = store.load(id);
    const agent = new Agent(options, id, messages, state);
    agent.#tools = await openTools(options.project, options.core, (checked) => {
      agent.#checked = checked;
    });
    return agent;
  }

  /** The conversation so far, oldest first. */
  get messages(): readonly Message[] {
    return this.#messages;
  }

  get usage(): Usage {
    return this.#state.usage;
  }

  async close() {
    await this.#tools.close();
  }

  /** Sends the user's message and runs the loop until code decides to stop, or the model answers in words. */
  async send(text: string, signal: AbortSignal): Promise<Stop> {
    const emit = (event: AgentEvent) => this.options.onEvent?.(event);
    const added: Message[] = [];
    const add = (message: Message) => {
      this.#messages.push(message);
      added.push(message);
    };
    const save = () => this.options.store.append(this.sessionId, added.splice(0), this.#state);
    const system = [LOOP_PROMPT, this.#tools.instructions].filter(Boolean).join("\n\n");

    // Asks the model once. Undefined when the token limit is already reached.
    const ask = async (withTools: boolean) => {
      if (tokensOf(this.#state.usage) >= this.limits.tokens) return undefined;
      const reply = await this.options.model.generate({
        system,
        messages: [...this.#messages],
        tools: withTools ? this.#tools.specs : [],
        signal,
      });
      this.#state = { ...this.#state, usage: sum(this.#state.usage, reply.usage) };
      emit({ type: "usage", total: this.#state.usage });
      add({ role: "assistant", text: reply.text, toolCalls: withTools ? reply.toolCalls : [] });
      if (reply.text) emit({ type: "text", text: reply.text });
      return reply;
    };

    // Ends with a model reply in words, so that the user hears what is blocking and what they can do.
    const explain = async (stop: Exclude<Stop, { kind: "answered" }>): Promise<Stop> => {
      add({ role: "user", text: stopNote(stop.message) });
      try {
        await ask(false);
      } catch {
        // The stop stands even if the model can't explain it.
      }
      return stop;
    };

    add({ role: "user", text });
    let attempts = 0;
    let withoutImprovement = 0;
    let best: Score | undefined;
    try {
      for (let step = 0; step < this.limits.steps; step++) {
        const reply = await ask(true);
        if (!reply)
          return {
            kind: "tokens",
            message: `The session reached its limit of ${this.limits.tokens} tokens. Raise the limit to go on.`,
          };
        if (!reply.toolCalls.length) return { kind: "answered" };
        let passed = false;
        for (const [index, call] of reply.toolCalls.entries()) {
          if (signal.aborted) {
            // Every call gets an answer, or the next request to the model would be refused.
            for (const unanswered of reply.toolCalls.slice(index))
              add({
                role: "tool",
                callId: unanswered.id,
                name: unanswered.name,
                text: "Cancelled by the user.",
                isError: true,
                images: [],
              });
            return { kind: "cancelled", message: "Stopped, as you asked." };
          }
          emit({ type: "tool", name: call.name, input: call.input });
          this.#checked = undefined;
          const result = await this.#tools.call(call.name, call.input, signal);
          add({ role: "tool", callId: call.id, name: call.name, ...result });
          emit({ type: "result", name: call.name, text: result.text, isError: result.isError });
          const checked = this.#checked as Checked | undefined;
          if (!checked) continue;
          attempts++;
          const results = checked.results ?? [];
          if (passesFinely(results, checked.voxelSizeMm)) passed = true;
          const score = scoreOf(results);
          if (improves(score, best)) {
            best = score;
            withoutImprovement = 0;
          } else withoutImprovement++;
        }
        if (passed)
          return {
            kind: "passed",
            message: `Every requirement passed at ${FINE_VOXEL_MM} mm voxels or finer. To keep this design, save it with "patina save --voxel ${FINE_VOXEL_MM}".`,
          };
        if (withoutImprovement >= this.limits.withoutImprovement)
          return await explain({
            kind: "no_improvement",
            message: `${withoutImprovement} checks in a row brought no improvement.`,
          });
        if (attempts >= this.limits.attempts)
          return await explain({
            kind: "attempts",
            message: `It reached its limit of ${this.limits.attempts} checks for one request. Ask again to go on.`,
          });
      }
      return await explain({
        kind: "steps",
        message: `It used ${this.limits.steps} steps without finishing.`,
      });
    } catch (error) {
      if (signal.aborted) return { kind: "cancelled", message: "Stopped, as you asked." };
      return {
        kind: "failed",
        message: `The model gave an error: ${error instanceof Error ? error.message : String(error)}`,
      };
    } finally {
      save();
    }
  }
}
