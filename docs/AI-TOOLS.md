---
title: "Works with any AI tool"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [ai-tools, model-agnostic, compatibility]
---

# Works with any AI tool

team-brain is **model-agnostic by construction**:

- The rules are a plain markdown file (`AGENTS.md`), an open convention rather than a vendor format.
- The tooling (`tb`) is a normal command-line program. It makes **no model calls and needs no API
  key**, so any agent that can read files and run a shell command can use it, including agents
  backed by local models.
- Everything else is plain markdown, YAML, JSON and git.

## How each tool gets the rules

| Tool | How it picks up `AGENTS.md` | What the repo ships |
|---|---|---|
| **Claude Code** | `CLAUDE.md` imports it with `@AGENTS.md` (works on every version); newer versions can also read `AGENTS.md` directly | `CLAUDE.md` |
| **OpenAI Codex** | Reads `AGENTS.md` natively | nothing needed |
| **Cursor** | Reads `AGENTS.md` natively | `.cursor/rules/always.mdc` (explicit pointer) |
| **GitHub Copilot** | The coding agent reads `AGENTS.md`; editor chat uses the instructions file | `.github/copilot-instructions.md` (condensed copy) |
| **Windsurf** | Reads `AGENTS.md` natively | nothing needed |
| **Gemini CLI** | Opt-in: `context.fileName` in settings | `.gemini/settings.json` |
| **Aider** | Opt-in: `read:` in its config | `.aider.conf.yml` |
| **Anything else** | Tell it: "read `AGENTS.md` first" | the file itself |

> **Status:** compiled from vendor documentation and community write-ups as of December 2026;
> these tools change quickly, and the maintainers have not tested every one interactively. If a
> pointer stops working, open an issue or a PR; a one-line fix is typically all it takes.

## Skills and portability

The three workflows (`setup`, `meeting`, `adopt`) live in `.claude/skills/<name>/SKILL.md`.
Claude Code loads that format natively. For every other tool they are simply **step-by-step
playbooks in markdown**: say "follow the `meeting` playbook in `.claude/skills/meeting/SKILL.md`"
and any capable agent will. `AGENTS.md` tells agents the same thing.

## Local and self-hosted models

Nothing here depends on a particular provider. If your agent runs on a local model, the only
requirements are that it can read the repo and execute `node tools/tb.mjs …`. Smaller models
benefit most from the deterministic helpers (`tb new-meeting`, `tb next-id`, `tb check`), since
they remove the places where a model would otherwise have to improvise.

## Adding a new tool

1. If the tool reads `AGENTS.md` natively, you're done.
2. If it has its own file name, add a one-line pointer (`See AGENTS.md`) or its import syntax.
3. Add a row to the table above and note anything the tool does differently.

## Beyond the rules file

- **Search without grepping:** the read-only MCP server and its per-tool config files are in [`MCP.md`](MCP.md).
- **Check, don't trust:** this page is compiled from vendor documentation. [`CONFORMANCE.md`](CONFORMANCE.md) is
  how you test what your tool and model actually do, and how to contribute the results.
