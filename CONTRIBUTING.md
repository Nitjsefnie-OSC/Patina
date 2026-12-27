# Contributing

Patina is at the design stage, so the most useful contributions right now are ideas, corrections and test cases.

- **Found an error in a formula or a limit?** Open an issue with a source. Mistakes in [verification](docs/verification.md) matter more than any other kind.
- **Disagree with a choice?** Check [decisions](docs/decisions.md) first. If your reason isn't covered there, open an issue.
- **Have a part with a known answer?** Tested parts, textbook problems and measured prints all make good validation cases.

## Ground rules

1. A check may never report a pass it cannot support. If the result is uncertain, it reports **inconclusive**.
2. Every new check ships with a test against a known answer.
3. All quantities carry units. Internally: mm, N, MPa, kg, K, W and s.
4. By contributing, you agree that your work is licensed under [Apache-2.0](LICENSE).
