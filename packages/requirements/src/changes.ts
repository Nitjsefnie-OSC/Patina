// Proposals and approvals. An agent can only propose a new requirements file. Applying it is a
// separate step, which checks the proposal against the file it was based on and records what changed.
import { createHash, randomUUID } from "node:crypto";
import {
  type Load,
  type ParseOptions,
  parseRequirements,
  type Quantity,
  type Requirement,
  type Requirements,
  type RequirementsError,
  requirementKey,
  type Support,
  type VectorQuantity,
} from "./parse.ts";

export interface Change {
  kind: "added" | "removed" | "changed";
  section: "material" | "loads" | "supports" | "requirements";
  /** The load, support or requirement affected, in words. */
  item: string;
  /** One line a person can read before approving. */
  description: string;
  /** For requirement limits: whether a design would find the new requirements easier or harder to pass. */
  direction?: "looser" | "stricter";
}

export interface Proposal {
  id: string;
  /** ISO 8601 time the proposal was made. */
  createdAt: string;
  proposedBy: string;
  reason: string;
  /** SHA-256 of the approved file the proposal was based on. */
  baseHash: string;
  /** The complete proposed file. */
  text: string;
  changes: Change[];
}

export interface ApprovalRecord {
  decision: "approved" | "rejected";
  proposalId: string;
  proposedBy: string;
  reason: string;
  proposedAt: string;
  decidedBy: string;
  decidedAt: string;
  /** SHA-256 of the approved file before and after. They match for a rejection. */
  beforeHash: string;
  afterHash: string;
  changes: Change[];
}

export type ProposeResult =
  { ok: true; proposal: Proposal } | { ok: false; problem: string; fix: string; errors?: RequirementsError[] };

export type ApproveResult =
  { ok: true; text: string; record: ApprovalRecord } | { ok: false; problem: string; fix: string };

const empty: Requirements = { loads: [], supports: [], requirements: [] };

export function hashText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Reads the approved file. A missing or blank file counts as no requirements yet, so the first list can be proposed. */
function readBase(text: string, options: ParseOptions): { ok: true; value: Requirements } | { ok: false } {
  if (text.trim() === "") return { ok: true, value: empty };
  const parsed = parseRequirements(text, options);
  return parsed.ok ? parsed : { ok: false };
}

/**
 * Prepares a proposal. Nothing is applied: the approved text is only read, to describe the changes
 * and to detect later whether it changed before approval.
 */
export function proposeChange(input: {
  approvedText: string;
  proposedText: string;
  proposedBy: string;
  reason: string;
  now?: Date;
  options?: ParseOptions;
}): ProposeResult {
  const options = input.options ?? {};
  if (input.proposedText === input.approvedText) {
    return {
      ok: false,
      problem: "The proposed file is the same as the approved one.",
      fix: "Change something before proposing it.",
    };
  }
  if (input.reason.trim() === "") {
    return {
      ok: false,
      problem: "The proposal has no reason.",
      fix: "Say why the change is needed, so the user can decide.",
    };
  }
  const base = readBase(input.approvedText, options);
  if (!base.ok) {
    return {
      ok: false,
      problem: "The approved requirements file has errors, so changes to it can't be described.",
      fix: "Ask the user to fix requirements.yaml first.",
    };
  }
  const proposed = parseRequirements(input.proposedText, options);
  if (!proposed.ok) {
    return {
      ok: false,
      problem: "The proposed requirements file has errors.",
      fix: "Fix the errors listed, then propose it again.",
      errors: proposed.errors,
    };
  }
  return {
    ok: true,
    proposal: {
      id: randomUUID(),
      createdAt: (input.now ?? new Date()).toISOString(),
      proposedBy: input.proposedBy,
      reason: input.reason.trim(),
      baseHash: hashText(input.approvedText),
      text: input.proposedText,
      changes: diffRequirements(base.value, proposed.value),
    },
  };
}

/**
 * Applies a proposal. Only the user's own approval should reach this. It refuses a proposal whose
 * base no longer matches the approved file, and works out the changes again rather than trusting the
 * ones stored with the proposal.
 */
export function approveProposal(input: {
  approvedText: string;
  proposal: Proposal;
  approvedBy: string;
  now?: Date;
  options?: ParseOptions;
}): ApproveResult {
  const options = input.options ?? {};
  const beforeHash = hashText(input.approvedText);
  if (beforeHash !== input.proposal.baseHash) {
    return {
      ok: false,
      problem: "The requirements file changed after this proposal was made, so approving it would undo those changes.",
      fix: "Reject this proposal and ask for a new one based on the current file.",
    };
  }
  const base = readBase(input.approvedText, options);
  const proposed = parseRequirements(input.proposal.text, options);
  if (!base.ok || !proposed.ok) {
    return {
      ok: false,
      problem: "The proposed requirements file has errors.",
      fix: "Reject this proposal and ask for a corrected one.",
    };
  }
  return {
    ok: true,
    text: input.proposal.text,
    record: {
      decision: "approved",
      proposalId: input.proposal.id,
      proposedBy: input.proposal.proposedBy,
      reason: input.proposal.reason,
      proposedAt: input.proposal.createdAt,
      decidedBy: input.approvedBy,
      decidedAt: (input.now ?? new Date()).toISOString(),
      beforeHash,
      afterHash: hashText(input.proposal.text),
      changes: diffRequirements(base.value, proposed.value),
    },
  };
}

/** Records that a proposal was turned down. The approved file is unchanged. */
export function rejectProposal(input: {
  approvedText: string;
  proposal: Proposal;
  rejectedBy: string;
  now?: Date;
}): ApprovalRecord {
  const hash = hashText(input.approvedText);
  return {
    decision: "rejected",
    proposalId: input.proposal.id,
    proposedBy: input.proposal.proposedBy,
    reason: input.proposal.reason,
    proposedAt: input.proposal.createdAt,
    decidedBy: input.rejectedBy,
    decidedAt: (input.now ?? new Date()).toISOString(),
    beforeHash: hash,
    afterHash: hash,
    changes: input.proposal.changes,
  };
}

/** Lists every difference in meaning between two sets of requirements. Comments and formatting are ignored. */
export function diffRequirements(before: Requirements, after: Requirements): Change[] {
  const changes: Change[] = [];

  if (before.material !== after.material) {
    const kind = before.material === undefined ? "added" : after.material === undefined ? "removed" : "changed";
    changes.push({
      kind,
      section: "material",
      item: "material",
      description:
        kind === "changed"
          ? `Material changed from ${before.material} to ${after.material}`
          : kind === "added"
            ? `Material set to ${after.material}`
            : `Material ${before.material} removed`,
    });
  }

  compareLists(before.loads, after.loads, (load) => load.name, `load`, "loads", describeLoad, loadDifferences, changes);
  compareLists(
    before.supports,
    after.supports,
    (support) => support.region,
    "support on",
    "supports",
    describeSupport,
    supportDifferences,
    changes,
  );

  const label = (requirement: Requirement) =>
    `${requirement.check}${requirement.load ? ` for "${requirement.load}"` : ""}${requirement.region ? ` on ${requirement.region}` : ""}`;
  const beforeRequirements = new Map(before.requirements.map((r) => [requirementKey(r), r]));
  const afterRequirements = new Map(after.requirements.map((r) => [requirementKey(r), r]));
  for (const [key, old] of beforeRequirements) {
    const current = afterRequirements.get(key);
    if (!current) {
      changes.push({
        kind: "removed",
        section: "requirements",
        item: label(old),
        description: `Requirement removed: ${label(old)}${describeLimits(old)}`,
        direction: "looser",
      });
      continue;
    }
    for (const limit of ["min", "max"] as const) {
      const a = old[limit];
      const b = current[limit];
      if (!a && !b) continue;
      const name = limit === "min" ? "minimum" : "maximum";
      if (a && b && sameQuantity(a, b)) continue;
      let direction: Change["direction"];
      if (!a) direction = "stricter";
      else if (!b) direction = "looser";
      else direction = limitDirection(limit, a, b);
      const description = !a
        ? `${label(current)}: ${name} ${formatQuantity(b as Quantity | VectorQuantity)} added`
        : !b
          ? `${label(current)}: ${name} ${formatQuantity(a)} removed`
          : `${label(current)}: ${name} changed from ${formatQuantity(a)} to ${formatQuantity(b)}${direction ? "" : " (the same limit in another unit)"}`;
      changes.push({
        kind: "changed",
        section: "requirements",
        item: label(current),
        description,
        ...(direction ? { direction } : {}),
      });
    }
    if (old.source !== current.source) {
      changes.push({
        kind: "changed",
        section: "requirements",
        item: label(current),
        description: `${label(current)}: source changed from ${quoted(old.source)} to ${quoted(current.source)}`,
      });
    }
  }
  for (const [key, current] of afterRequirements) {
    if (beforeRequirements.has(key)) continue;
    changes.push({
      kind: "added",
      section: "requirements",
      item: label(current),
      description: `Requirement added: ${label(current)}${describeLimits(current)}`,
      direction: "stricter",
    });
  }
  return changes;
}

function compareLists<T>(
  before: T[],
  after: T[],
  key: (item: T) => string,
  noun: string,
  section: Change["section"],
  describe: (item: T) => string,
  differences: (a: T, b: T) => string[],
  changes: Change[],
) {
  const old = new Map(before.map((item) => [key(item), item]));
  const current = new Map(after.map((item) => [key(item), item]));
  for (const [name, item] of old) {
    const now = current.get(name);
    const label = `${noun} "${name}"`;
    if (!now) {
      changes.push({ kind: "removed", section, item: label, description: `Removed ${label}: ${describe(item)}` });
      continue;
    }
    for (const difference of differences(item, now)) {
      changes.push({ kind: "changed", section, item: label, description: `${capitalise(label)}: ${difference}` });
    }
  }
  for (const [name, item] of current) {
    if (old.has(name)) continue;
    const label = `${noun} "${name}"`;
    changes.push({ kind: "added", section, item: label, description: `Added ${label}: ${describe(item)}` });
  }
}

function describeLoad(load: Load): string {
  return load.kind === "force"
    ? `force ${formatQuantity(load.force)} on ${load.region}`
    : `pressure ${formatQuantity(load.pressure)} on ${load.region}`;
}

function loadDifferences(a: Load, b: Load): string[] {
  const result: string[] = [];
  if (a.region !== b.region) result.push(`region changed from ${a.region} to ${b.region}`);
  if (a.kind !== b.kind) result.push(`changed from ${describeLoad(a)} to ${describeLoad(b)}`);
  else if (a.kind === "force" && b.kind === "force" && !sameQuantity(a.force, b.force)) {
    result.push(`force changed from ${formatQuantity(a.force)} to ${formatQuantity(b.force)}`);
  } else if (a.kind === "pressure" && b.kind === "pressure" && !sameQuantity(a.pressure, b.pressure)) {
    result.push(`pressure changed from ${formatQuantity(a.pressure)} to ${formatQuantity(b.pressure)}`);
  }
  if (a.source !== b.source) result.push(`source changed from ${quoted(a.source)} to ${quoted(b.source)}`);
  return result;
}

function describeSupport(support: Support): string {
  return support.fixed.length === 3 ? "fixed in all directions" : `fixed in ${support.fixed.join(", ")}`;
}

function supportDifferences(a: Support, b: Support): string[] {
  const result: string[] = [];
  if (a.fixed.join() !== b.fixed.join()) result.push(`changed from ${describeSupport(a)} to ${describeSupport(b)}`);
  if (a.source !== b.source) result.push(`source changed from ${quoted(a.source)} to ${quoted(b.source)}`);
  return result;
}

function describeLimits(requirement: Requirement): string {
  const parts = [
    requirement.min ? `minimum ${formatQuantity(requirement.min)}` : "",
    requirement.max ? `maximum ${formatQuantity(requirement.max)}` : "",
  ].filter(Boolean);
  return parts.length > 0 ? `, ${parts.join(", ")}` : "";
}

/** Written the same way. A limit rewritten in another unit still counts as a change, so the user sees it. */
function sameQuantity(a: Quantity | VectorQuantity, b: Quantity | VectorQuantity): boolean {
  return a.unit === b.unit && JSON.stringify(a.value) === JSON.stringify(b.value);
}

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
}

/** Undefined when only the unit changed. A vector limit is looser if any direction is looser. */
function limitDirection(
  limit: "min" | "max",
  a: Quantity | VectorQuantity,
  b: Quantity | VectorQuantity,
): Change["direction"] {
  const x = Array.isArray(a.working) ? a.working : [a.working];
  const y = Array.isArray(b.working) ? b.working : [b.working];
  let looser = false;
  let stricter = false;
  x.forEach((value, index) => {
    const next = y[index] ?? value;
    if (nearlyEqual(value, next)) return;
    const raised = next > value;
    if ((limit === "max") === raised) looser = true;
    else stricter = true;
  });
  if (looser) return "looser";
  if (stricter) return "stricter";
  return undefined;
}

function formatQuantity(quantity: Quantity | VectorQuantity): string {
  const value = Array.isArray(quantity.value) ? `[${quantity.value.join(", ")}]` : String(quantity.value);
  return quantity.unit ? `${value} ${quantity.unit}` : value;
}

function quoted(text: string | undefined): string {
  return text === undefined ? "none" : `"${text}"`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
