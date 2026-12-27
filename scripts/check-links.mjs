#!/usr/bin/env node
// Finds links in Markdown files that point to missing files or headings.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.md"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);
const prose = (file) => readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "");
const slug = (h) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
const anchors = (file) => new Set([...prose(file).matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => slug(m[1])));

let broken = 0;
for (const file of files) {
  const links = [
    ...prose(file)
      .replace(/`[^`\n]*`/g, "")
      .matchAll(/\]\(([^)\s]+)\)|(?:src|srcset|href)="([^"]+)"/g),
  ];
  for (const [, a, b] of links) {
    const link = a ?? b;
    if (/^[a-z]+:/i.test(link)) continue;
    const [path, anchor] = link.split("#");
    const target = path ? normalize(join(dirname(file), path)) : file;
    if (!existsSync(target)) console.error(`${file}: ${link} does not exist`);
    else if (anchor && target.endsWith(".md") && !anchors(target).has(anchor))
      console.error(`${file}: ${link} has no such heading`);
    else continue;
    broken++;
  }
}
console.log(broken ? `${broken} broken links.` : `Links in ${files.length} files are fine.`);
process.exit(broken ? 1 : 0);
