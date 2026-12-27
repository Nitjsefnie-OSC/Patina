# Decisions

## Made

| # | Decision | Reason |
| --- | --- | --- |
| 1 | Build for engineers and advanced 3D-printing users first | They can judge the results, and simpler tools already serve beginners |
| 2 | Brackets and lattices first, heat exchangers second | Brackets have textbook answers to test against |
| 3 | Code decides pass or fail, never the AI model | A model marking its own work can't be trusted |
| 4 | Results can be inconclusive | A false pass is the worst thing we can produce |
| 5 | TypeScript core, C# worker, Rust only for the shell and sandbox | Fast development, with each language used where it is needed |
| 6 | Generated models are written in C# | It is PicoGK's own language, and its docs and examples use it |
| 7 | Tauri with a static Next.js interface, shadcn and Tailwind | Small app, familiar tools |
| 8 | OpenTUI for the terminal | Shares TypeScript code with the core. It is not yet at 1.0, so we pin the version |
| 9 | Launch on macOS ARM, Windows x64 and Linux x64 | PicoGK ships binaries for these |
| 10 | Pin PicoGK 2.4.1 behind an adapter | 2.x is in maintenance and 3.x is not ready |
| 11 | No Claude subscription login. Offer MCP instead | Anthropic's terms don't allow it in third-party apps |
| 12 | Apache-2.0 licence | Matches PicoGK and includes a patent grant |
| 13 | Dark, rust-toned theme with the voxel P logo | See [design](design.md) |
| 14 | Working name "Patina" | Fits the theme. May change |

## Alternatives we set aside

- **Everything in Rust.** Smaller and faster, but AI provider support is thinner and two interfaces would take longer.
- **Electron.** Easier in places, but larger, and Tauri was the preference from the start.
- **WebAssembly PicoGK instead of .NET.** Attractive for ARM and isolation. Too new to depend on today, and it lacks ShapeKernel.
- **CalculiX as the main solver.** Well proven, but needs a mesh, which is hard for lattices. We will use it to cross-check.

## Open

| Question | Current leaning | Decide by |
| --- | --- | --- |
| Final name. `patina` and `patina-cli` are taken on npm, and several projects share the name | Keep as the working name | Before the first public release |
| Which materials ship by default? | AlSi10Mg, 316L, Ti-6Al-4V, PLA, PETG and PA12, each with a source | Milestone 1 |
| Which printing process sets the default limits? | Laser powder bed for metal, FDM for plastic | Milestone 1 |
| What hardware must local models run on? | Not decided | Milestone 1 |
| Is the CPU solver fast enough? | Measure first | Milestone 2 |
| Light theme? | Dark only at launch | After release |
| How will the project be funded, if at all? | Not decided | Not urgent |
