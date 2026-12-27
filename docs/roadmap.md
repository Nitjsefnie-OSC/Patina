# Roadmap

Each milestone ends with something that works and a test that proves it. We don't start the next one until the test passes.

## 0. Foundations

Prove the risky parts before building interfaces.

- Repository, builds and tests on macOS, Windows and Linux
- Geometry worker that compiles and runs a model in a separate process
- First system sandbox, on macOS
- Bundled .NET, with no install needed

**Done when** the example bracket builds from one command on all three platforms, and a model that loops forever or tries to open a file is stopped cleanly.

## 1. Design loop in the terminal

- Agent loop, tools and the first providers: Anthropic, OpenAI-compatible and Ollama
- Requirements file, level 1 checks and formulas
- Version history
- Basic terminal interface
- Benchmark with ten bracket problems

**Done when** the agent solves a bracket problem from a plain-language request, and the benchmark reports solve rate and cost for at least one cloud and one local model.

## 2. Simulation

- Stress and heat solver with its validation cases
- Two-resolution test and inconclusive results
- Fine-tuning from failed locations

**Done when** every validation case meets its published error limit and refining the voxels improves the answer.

## 3. Desktop app

- Conversation, 3D viewer, requirements, sliders and history
- Overlays for stress and temperature
- Remaining providers, keychain storage and cost limits
- MCP server

**Done when** someone who has never used PicoGK can design, adjust and export a bracket without help.

## 4. First public release

- Sandbox on Windows and Linux
- Signed installers and automatic updates
- Reports, 3MF export, user guide and examples

**Done when** a new user can go from download to exported part on each platform.

## 5. Heat exchangers

- Channel and fin building blocks, with separate fluid regions
- Heat and pressure-drop formulas, with leak and wall checks between fluids
- Coupled heat and stress

**Done when** a counterflow design matches a published reference case within a stated error.

## Later

Optimiser, design comparison, ARM on Windows and Linux, PicoGK 3.x, slicer handoff and fluid flow. See [product](product.md#after-version-1).

## Main risks

| Risk | What we do about it |
| --- | --- |
| Models write poor PicoGK code | Building blocks, generated API reference, and early measurement by benchmark |
| Simulation is too slow or uses too much memory | Coarse size while iterating, fine size only to confirm, GPU if needed |
| Voxel stress misleads people | Three-state results, published errors, clear limits |
| Windows sandboxing proves difficult | Approval fallback until it is ready |
| PicoGK 3.x breaks us | Pinned version and an adapter |
| Larger projects add PicoGK support | Focus on trustworthy checks, which are harder to copy than an interface |
