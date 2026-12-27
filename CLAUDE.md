@AGENTS.md

# Claude Code

Everything above applies. Edit `AGENTS.md` for shared guidance, and keep this file for things specific to Claude Code.

- Use `gh` for issues and pull requests. `gh issue view 12` shows a task, and `gh issue list --label epic` shows the big picture.
- Use plan mode for work labelled `size: L`, and for anything touching the sandbox, sign-in or a check's pass rule.
- Run `/code-review` before opening a pull request that changes checks, the solver or the sandbox.
- When working on the Claude Code connection, remember there are two roles: you as the developer here, and Claude Code as the agent our users connect. Instructions for theirs ship with Patina and don't belong in this file.
- Personal notes go in `CLAUDE.local.md`, which Git ignores.
