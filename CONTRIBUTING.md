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

## Ground rules

1. A check may never report a pass it cannot support. If the result is uncertain, it reports **inconclusive**.
2. Every new check ships with a test against a known answer.
3. All quantities carry units. Internally: mm, N, MPa, kg, K, W and s.
4. By contributing, you agree that your work is licensed under [Apache-2.0](LICENSE).
