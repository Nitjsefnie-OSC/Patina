# Contributing

Patina is at the design stage, so the most useful contributions right now are ideas, corrections and test cases.

- **Found an error in a formula or a limit?** Open an issue with a source. Mistakes in [verification](docs/verification.md) matter more than any other kind.
- **Disagree with a choice?** Check [decisions](docs/decisions.md) first. If your reason isn't covered there, open an issue.
- **Have a part with a known answer?** Tested parts, textbook problems and measured prints all make good validation cases.

## How work is organised

- **Milestones** (M0 to M5) are the stages in the [roadmap](docs/roadmap.md).
- **Epics** are large goals within a milestone. Each lists its tasks as sub-issues.
- **Tasks** say what to build and how we will know it is done.

| Label | Meaning |
| --- | --- |
| `epic` | A goal made up of several tasks |
| `area: …` | The part of the project it touches |
| `P0` to `P3` | Needed to finish the milestone, down to nice to have |
| `size: S`, `M`, `L` | Rough effort |
| `validation` | Proves a result is correct |
| `needs decision` | Waiting on an answer before work can start |

Pick a task whose blockers are closed, and comment on it before you start.

## Making a change

1. Create a branch from `main`. Direct pushes to `main` are blocked.
2. Make the change and add a line under **Unreleased** in the [changelog](CHANGELOG.md). If users won't notice the change, use the `no changelog` label instead.
3. Run `node --test scripts/*.test.mjs`, `node scripts/changelog.mjs check` and `node scripts/check-links.mjs`.
4. Open a pull request. The **Checks** and **Changelog** jobs must pass before it can be squash-merged.

If you work with a coding agent, it should read [AGENTS.md](AGENTS.md) first.

## Releases

Versions follow [Semantic Versioning](https://semver.org). Before 1.0, a minor version may contain breaking changes. A change that alters check results is never a patch release.

1. On a branch, run `node scripts/changelog.mjs release 0.1.0`. This moves **Unreleased** into a dated version.
2. Open a pull request and merge it.
3. Tag the merged commit and push the tag:

   ```sh
   git switch main && git pull
   git tag -a v0.1.0 -m "Patina 0.1.0"
   git push origin v0.1.0
   ```

The [release workflow](.github/workflows/release.yml) then builds each platform, adds checksums and build provenance, and publishes a GitHub release using the changelog as its notes. Versions such as `0.1.0-beta.1` are marked as pre-releases.

To rehearse without publishing, run the workflow by hand from the Actions tab.

**Not there yet:** no app exists to build, so releases currently contain only source code. Adding `scripts/release/build.sh` turns on asset builds.

## Ground rules

1. A check may never report a pass it cannot support. If the result is uncertain, it reports **inconclusive**.
2. Every new check ships with a test against a known answer.
3. All quantities carry units. Internally: mm, N, MPa, kg, K, W and s.
4. By contributing, you agree that your work is licensed under [Apache-2.0](LICENSE).
