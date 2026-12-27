# Agent

## The loop

1. **Clarify.** Turn the request into requirements. Ask about anything that changes the answer, such as load direction, material or mounting. You approve the list.
2. **Plan.** Estimate sizes with formulas first, so the opening attempt is reasonable.
3. **Write.** Create or edit the model code.
4. **Compile.** Errors go straight back to the agent.
5. **Build.** Generate voxels at the coarse preview size.
6. **Check.** Run the cheap checks first and stop early if they fail.
7. **Revise.** Return the failed numbers and where on the part they occurred, then go to step 3.
8. **Confirm.** Rerun every check at the fine voxel size. Only this run can mark a version as passed.

The loop stops when everything passes, when it reaches your attempt or cost limit, or when three attempts in a row bring no improvement. In the last two cases it explains what is blocking it and offers choices, such as a thicker plate or a different material.

## Who decides what

| Decision | Made by |
| --- | --- |
| Shape and parameters | Agent |
| Which extra checks might matter | Agent proposes, you approve |
| Requirement limits | You |
| Measured values, pass or fail | Code |
| Whether a result can be trusted | Code, using the [resolution test](verification.md#three-possible-results) |

A second **reviewer** prompt reads each finished design and looks for gaps: a missing load case, an unlikely material value, a requirement with no check. It can raise concerns, but it cannot turn a fail into a pass.

## Tools

| Tool | What it does |
| --- | --- |
| `read_docs` | Searches bundled PicoGK and ShapeKernel references |
| `estimate` | Runs a formula from the verification library |
| `propose_requirements` | Suggests changes to the requirements, which need your approval |
| `write_model` | Creates or edits model code |
| `build` | Compiles and voxelises, returning errors or measurements |
| `render` | Returns images from chosen angles and section cuts, for models that accept images |
| `check` | Runs named checks and returns values, limits and locations |
| `set_params` | Changes parameters without editing code |
| `compare` | Reports differences between versions |

The same tools are offered over MCP.

## Helping models write PicoGK code

PicoGK is a small, specialised library, so we expect models to invent methods that don't exist. Four defences:

- **A compact API reference** generated from the installed PicoGK package, so it always matches the version in use
- **Working examples** for common patterns, each compiled in our own tests
- **Compiler errors** returned with the closest real method names
- **Building blocks** such as plates, bolt holes, ribs, gyroid infill and channels, so that most parts need little raw geometry code

## Model providers

| Provider | How it connects |
| --- | --- |
| Anthropic, OpenAI | API key |
| Amazon Bedrock | AWS credentials |
| OpenRouter, Vercel AI Gateway | API key |
| Ollama | Local, detected automatically |
| LM Studio, llama.cpp, vLLM and similar | Any OpenAI-compatible address |

These are built on the Vercel AI SDK. Each project can use different models for designing, reviewing and summarising.

### Using a subscription

Anthropic [does not permit](https://code.claude.com/docs/en/legal-and-compliance) third-party apps to offer Claude.ai login or to route requests through a user's plan. Patina will not ask for those credentials.

Instead, people with a subscription can connect Patina's MCP server to an agent they already use, such as Claude Code. That agent does the thinking under their own plan, and Patina supplies the geometry and checks. We will review other providers' terms before offering any subscription sign-in.

### Local models

Smaller models will struggle to write geometry code from scratch. For them, Patina offers a **guided mode**: the model picks a building-block template and sets its parameters, and the optimiser does the fine-tuning. The benchmark will tell us which models need this.

## Cost and privacy

- Each session shows tokens and estimated cost, and you can set a limit.
- Long histories are summarised, but requirements and the latest results are always kept word for word.
- With a local model, nothing leaves your computer. With a cloud model, Patina shows what is sent: your messages, model code, results and any images.
- No telemetry unless you opt in.
