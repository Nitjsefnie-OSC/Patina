# Landscape

Researched on 28 December 2026 from each project's own repository page. Star counts are from that day. We have not run these projects, so treat this as a summary of what they say about themselves.

## AI and CAD

| Project | What it is | What we take from it |
| --- | --- | --- |
| [text-to-cad](https://github.com/earthtojake/text-to-cad) (29k★, MIT) | Skills that let coding agents design parts with build123d. Includes stress, manufacturing, circuit board and robotics workflows | People want this to work inside the agent they already use, so we ship an MCP server |
| [Amagine3D](https://github.com/amagine-ai/Amagine3D) (5.9k★, Apache-2.0) | Turns hardware requirements into editable 3D designs | Starting from requirements appeals to people |
| [CADAM](https://github.com/Adam-CAD/CADAM) (5.6k★, GPL-3.0) | Text-to-CAD web app | |
| [Multi-Agent CAD](https://github.com/Pan-Chera/Multi-Agent-CAD) (1.1k★, MIT) | Several agents generating CAD together | |
| [SOMA](https://github.com/Kai-Jungsthoefel/SOMA) (650★, GPL-3.0) | Desktop app with chat, viewer, version history and CadQuery. Works with API keys or your own agent | The closest product to ours. Aimed at makers |
| [harnesscad](https://github.com/ReverseZoom2151/harnesscad) (9★) | Checks each CAD operation before running it, and refuses to approve what it can't measure | The principle behind our inconclusive result |

SOMA and CADAM are GPL-licensed, so we must not copy their code into an Apache-2.0 project.

## PicoGK projects

| Project | What it is | Gap |
| --- | --- | --- |
| [PicoGK-MCP](https://github.com/RyanHailey21/PicoGK-MCP) | Lets agents run PicoGK code, render it and audit manufacturability | Tool server with no app or design loop of its own |
| [GenShape](https://github.com/Santhoshnadella/genshape) | Rule-based assistant for vehicle parts | Fixed set of parts |
| [PicoGK Workbench](https://github.com/mechnain/Mechnain-PicoGK-Workbench) | Local web app for running parameterised generators | No AI, and no browser viewer yet |
| [picovoxel](https://github.com/taucad/picovoxel) | PicoGK in WebAssembly with a TypeScript API | A library, and a possible future building block |
| [PicoPie](https://github.com/inventhq/PicoPie), [PycoGK](https://github.com/ghedo44/PycoGK) | Python versions | Libraries |

None of these had more than a handful of stars. LEAP 71 also publishes [ShapeKernel](https://github.com/leap71/LEAP71_ShapeKernel), [LatticeLibrary](https://github.com/leap71/LEAP71_LatticeLibrary) and a [helical heat exchanger](https://github.com/leap71/LEAP71_HelixHeatX), all Apache-2.0 and all useful to us.

## Research

- [Self-Improving CAD Generation Agents with Finite Element Analysis as Feedback](https://arxiv.org/abs/2605.17448) has an agent revise CadQuery parts using simulation results. It argues that simulation needs explicit pass or fail criteria for each problem, which supports our requirements sheet.
- [FEABench](https://arxiv.org/abs/2504.06260) tests agents on simulation tasks. The best approach produced runnable calls 88% of the time but fully solved none of the problems. This is why the agent does not set up our simulations by hand.

## Where Patina fits

General AI and CAD is crowded. We found no mature product that combines:

1. PicoGK's strength in lattices and organic shapes
2. an agent that revises a design until measured requirements pass
3. simulation directly on the voxels
4. results that admit when they are uncertain

The first two could be copied quickly. The last two take time to get right, so that is where most of our effort goes.
