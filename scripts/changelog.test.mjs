import assert from "node:assert/strict";
import { test } from "node:test";
import { check, compare, notes, release } from "./changelog.mjs";

const base = `# Changelog\n\n<!--\n### Not a heading\n-->\n\n## [Unreleased]\n\n### Added\n\n- Sliders (#4)\n`;

test("accepts a valid changelog and ignores comments", () => assert.deepEqual(check(base), []));

test("orders versions, including pre-releases", () => {
  const sorted = ["1.0.0-alpha", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0", "1.0.1", "1.10.0"];
  assert.deepEqual([...sorted].reverse().sort(compare), sorted);
});

test("releases twice and keeps notes and links correct", () => {
  const first = release(base, "0.1.0", "2027-01-31");
  assert.deepEqual(check(first), []);
  assert.equal(notes(first, "0.1.0"), "### Added\n\n- Sliders (#4)");
  assert.match(first, /\[0\.1\.0\]: .*\/releases\/tag\/v0\.1\.0/);

  const second = release(
    first.replace("## [Unreleased]\n", "## [Unreleased]\n\n### Fixed\n\n- Crash (#9)\n"),
    "0.2.0",
    "2027-02-28",
  );
  assert.deepEqual(check(second), []);
  assert.equal(notes(second, "0.2.0"), "### Fixed\n\n- Crash (#9)");
  assert.equal(notes(second, "0.1.0"), "### Added\n\n- Sliders (#4)");
  assert.match(second, /compare\/v0\.1\.0\.\.\.v0\.2\.0/);
  assert.equal(second.match(/^\[Unreleased\]:/gm).length, 1);
});

test("refuses bad releases", () => {
  const first = release(base, "0.1.0", "2027-01-31");
  assert.throws(() => release(first, "0.2.0", "2027-02-01"), /no entries/);
  assert.throws(() => release(base, "v1", "2027-02-01"), /not a valid version/);
  const more = first.replace("## [Unreleased]\n", "## [Unreleased]\n\n### Fixed\n\n- x\n");
  assert.throws(() => release(more, "0.1.0", "2027-02-01"), /must be newer/);
});

test("reports common mistakes", () => {
  assert.match(check(base.replace("### Added", "### New")).join(), /unknown heading/);
  assert.match(check(`${base}\n## 0.1.0\n`).join(), /write versions as/);
  assert.match(
    check(`${base}\n## [0.1.0] - 2027-01-01\n- a\n## [0.2.0] - 2027-01-02\n- b\n`).join(),
    /newest to oldest/,
  );
});
