#!/usr/bin/env bun
import { versions } from "./index.ts";

export function run(args: string[]): { output: string; exitCode: number } {
  if (args.length === 1 && args[0] === "--version") {
    return { output: `patina ${versions.patina} (protocol ${versions.protocol})`, exitCode: 0 };
  }
  return { output: "Usage: patina --version\n\nNo other commands exist yet.", exitCode: args.length ? 2 : 0 };
}

if (import.meta.main) {
  const { output, exitCode } = run(process.argv.slice(2));
  (exitCode ? console.error : console.log)(output);
  process.exit(exitCode);
}
