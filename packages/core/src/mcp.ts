// "patina mcp": serves Patina's tools to the user's own agent, such as Claude Code, over MCP (#30). The tools
// themselves are in packages/mcp. This file gives them the core's builds and versions.
import { createHash, randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type Core, createServer, type DrawnPart, serveStdio } from "@patina/mcp";
import type { BuildResult } from "@patina/protocol";
import { explain, runBuild, UsageError } from "./build.ts";
import { readLimits } from "./project.ts";
import { describeResults, requirementsFrom, summarise } from "./requirements.ts";
import { describeComparison } from "./version-commands.ts";
import { compareVersions, ProjectVersions } from "./versions.ts";
import { GeometryWorker, PatinaError } from "./worker.ts";

export const MCP_USAGE = `       patina mcp [--project <folder>]  Serve Patina's tools to an agent such as Claude Code, over MCP`;

/** Where the latest build's part goes, inside the project's own folder that isn't committed. */
export const LAST_BUILD = join(".patina", "last-build.stl");
/** What that part was built from, so that render can say which part it shows. */
export const LAST_BUILD_INFO = join(".patina", "last-build.json");

type LastBuild = {
  from: "build" | "check";
  voxelSizeMm: number;
  sizeMm: number[];
  parameters: { name: string; value: number }[];
  modelSha256: string;
};

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

/** Copied beside the target and renamed, so that a hard link or a link made meanwhile is replaced, not written through. */
async function replaceWith(target: string, write: (temporary: string) => Promise<void>) {
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await write(temporary);
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Keeps the part from a build or a check, with what it was built from, for render. */
async function keepLastBuild(project: string, result: BuildResult, modelText: Buffer, from: LastBuild["from"]) {
  const [stl, info] = [join(project, LAST_BUILD), join(project, LAST_BUILD_INFO)];
  for (const path of [join(project, ".patina"), stl, info]) await refuseLink(path);
  await mkdir(join(project, ".patina"), { recursive: true });
  const { min, max } = result.bounds;
  const record: LastBuild = {
    from,
    voxelSizeMm: result.voxelSizeMm,
    sizeMm: [max.x - min.x, max.y - min.y, max.z - min.z],
    parameters: result.parameters.map(({ name, value }) => ({ name, value })),
    modelSha256: sha256(modelText),
  };
  // The record goes first, so that a part never sits beside a record of another one.
  await rm(info, { force: true });
  await replaceWith(stl, (temporary) => copyFile(result.stlPath, temporary));
  await replaceWith(info, (temporary) => writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" }));
  return stl;
}

/** Which part the last build is, and what has changed since. Undefined when no record says. */
async function describeLastBuild(project: string, versions: ProjectVersions): Promise<DrawnPart | undefined> {
  const path = join(project, LAST_BUILD_INFO);
  let record: LastBuild;
  try {
    await refuseLink(path);
    record = JSON.parse(await readFile(path, "utf8"));
    if (!Array.isArray(record.parameters) || !Array.isArray(record.sizeMm)) return undefined;
  } catch {
    return undefined;
  }
  const changed: string[] = [];
  const model = await versions.currentModel().catch(() => undefined);
  if (!model || sha256(model.text) !== record.modelSha256) changed.push("the model");
  const used = new Map(record.parameters.map((it) => [it.name, it.value]));
  const saved = await versions.currentParameters().catch(() => undefined);
  if (!saved || Object.entries(saved).some(([name, value]) => used.get(name) !== value)) changed.push("params.json");
  return { ...record, changedSince: changed };
}

export function parseMcp(args: string[]): { project: string } {
  let values: { project: string };
  try {
    ({ values } = parseArgs({ args, options: { project: { type: "string", default: "." } } }));
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const project = resolve(values.project);
  if (!statSync(project, { throwIfNoEntry: false })?.isDirectory())
    throw new UsageError(`There is no folder at ${project}.`);
  return { project };
}

/** A project may come from someone else, so a link could point anywhere. */
async function refuseLink(path: string) {
  try {
    if ((await lstat(path)).isSymbolicLink())
      throw new PatinaError({ message: `${path} is a link. Replace it with an ordinary file or folder.` });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

/**
 * Why there is nothing to check, in words for an agent, which may not change the requirements. Undefined when the
 * approved file has requirements to check.
 */
async function requirementsProblem(project: string): Promise<string | undefined> {
  const path = join(project, "requirements.yaml");
  try {
    await refuseLink(path);
    const text = await readFile(path, "utf8").catch((error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    });
    if (requirementsFrom(text, path) === undefined)
      return "There are no approved requirements, so there is nothing to check.";
  } catch (error) {
    if (!(error instanceof PatinaError)) throw error;
    if (error.message.includes("is a link")) return error.message;
    const [, ...errors] = error.message.split("\n");
    return ["The approved requirements.yaml has a mistake, so nothing was checked.", ...errors].join("\n");
  }
  return undefined;
}

/** What estimate and render need from the geometry worker. */
export type FormulaWorker = Pick<GeometryWorker, "estimate" | "render" | "close">;

/** Runs `work` with a worker of its own, and turns a refusal into a message for the agent. */
async function withWorker<T>(
  start: () => Promise<FormulaWorker>,
  work: (worker: FormulaWorker) => Promise<T>,
): Promise<T | { ok: false; message: string }> {
  let worker: FormulaWorker | undefined;
  try {
    worker = await start();
    return await work(worker);
  } catch (error) {
    if (!(error instanceof PatinaError)) throw error;
    return { ok: false, message: error.message };
  } finally {
    await worker?.close();
  }
}

/** Builds, compares, estimates and draws within one project, for the MCP tools. */
export function projectCore(
  project: string,
  build: typeof runBuild = runBuild,
  startWorker: () => Promise<FormulaWorker> = () => GeometryWorker.start(),
): Core {
  const versions = new ProjectVersions(project);
  return {
    async check({ voxelSizeMm, parameters }, onStage, signal) {
      const refused = await requirementsProblem(project);
      if (refused) return { ok: false, message: refused, kind: "requirements", codes: [] };
      let modelPath = "The model";
      try {
        const model = await versions.currentModel();
        modelPath = model.path;
        // The part is kept while its folder still exists, so that render shows what was checked.
        const result = await versions.check({ voxelSizeMm, parameters }, async (params) => {
          const built = await build(params, signal, onStage);
          if (!signal.aborted) await keepLastBuild(project, built.result, model.text, "check");
          return built;
        });
        if (signal.aborted) throw new PatinaError({ message: "The check was cancelled." });
        return {
          ok: true,
          voxelSizeMm: result.voxelSizeMm,
          described: describeResults(result.checks),
          summary: summarise(result.checks),
          outcomes: result.checks.map((it) => it.outcome),
          log: result.log,
        };
      } catch (error) {
        if (!(error instanceof PatinaError)) throw error;
        const { kind, diagnostics = [] } = error.details ?? {};
        return { ok: false, message: explain(error, modelPath), kind, codes: diagnostics.map((it) => it.code) };
      }
    },
    estimate: (formula, inputs) =>
      withWorker(startWorker, async (worker) => {
        const result = await worker.estimate({ ...(formula ? { formula } : {}), inputs });
        return { ok: true as const, ...result };
      }),
    async render(request, signal) {
      const stl = join(project, LAST_BUILD);
      try {
        await refuseLink(join(project, ".patina"));
        await refuseLink(stl);
      } catch (error) {
        if (error instanceof PatinaError) return { ok: false, message: error.message };
        throw error;
      }
      if (!statSync(stl, { throwIfNoEntry: false })?.isFile())
        return { ok: false, message: "There is no part to draw yet. Build it first." };
      const folder = await mkdtemp(join(tmpdir(), "patina-"));
      try {
        return await withWorker(startWorker, async (worker) => {
          if (signal.aborted) return { ok: false as const, message: "Drawing the images was cancelled." };
          const running = worker.render({ stlPath: stl, outputFolder: folder, ...request });
          const cancel = () => running.cancel();
          signal.addEventListener("abort", cancel, { once: true });
          try {
            const { images } = await running.result;
            // Only files in the folder made for this call, whatever the worker says.
            if (images.some((image) => dirname(resolve(image.path)) !== resolve(folder)))
              throw new PatinaError({
                message: "The worker named an image outside its folder. Build again and retry.",
              });
            const read = images.map(async (image) => ({
              png: await readFile(image.path),
              view: image.view,
              mmPerPixel: image.mmPerPixel,
            }));
            const part = await describeLastBuild(project, versions);
            return { ok: true as const, images: await Promise.all(read), ...(part ? { part } : {}) };
          } finally {
            signal.removeEventListener("abort", cancel);
          }
        });
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
    async build({ voxelSizeMm, parameters }, onStage, signal) {
      const started = performance.now();
      let modelPath = "The model";
      // Built in the system's temporary folder, because PicoGK can't write to every path on Windows.
      const folder = await mkdtemp(join(tmpdir(), "patina-"));
      try {
        // currentModel follows a linked folder, so an agent could otherwise see text from a file outside the project.
        await refuseLink(join(project, "model"));
        const model = await versions.currentModel();
        modelPath = model.path;
        const limits = readLimits(model.path);
        const params = { modelPath, outputFolder: folder, voxelSizeMm, parameters, limits };
        const { result } = await build(params, signal, onStage);
        if (signal.aborted) throw new PatinaError({ message: "The build was cancelled." });
        const out = await keepLastBuild(project, result, model.text, "build");
        const { min, max } = result.bounds;
        return {
          ok: true,
          file: model.file,
          volumeMm3: result.volumeMm3,
          sizeMm: [max.x - min.x, max.y - min.y, max.z - min.z],
          voxelSizeMm: result.voxelSizeMm,
          seconds: (performance.now() - started) / 1000,
          stlPath: out,
          parameters: result.parameters.map(({ name, value }) => ({ name, value })),
          log: result.log,
        };
      } catch (error) {
        if (!(error instanceof PatinaError)) throw error;
        const { kind, diagnostics = [] } = error.details ?? {};
        return { ok: false, message: explain(error, modelPath), kind, codes: diagnostics.map((it) => it.code) };
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
    async compare(from, to) {
      return describeComparison(compareVersions(await versions.read(from), await versions.read(to)));
    },
  };
}

/** Serves until the agent closes the connection. Nothing may print to standard output meanwhile. */
export async function serveMcp(args: string[]): Promise<number> {
  const { project } = parseMcp(args);
  console.error(`Patina is serving its tools over MCP for ${project}. Close standard input to stop.`);
  await serveStdio(() => createServer({ project, core: projectCore(project) }));
  return 0;
}
