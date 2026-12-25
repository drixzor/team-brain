# team-brain

**A git-native operating system for teams that work with AI agents.**

One rules file every AI tool obeys. A deterministic layout agents can't get wrong. Guardrails
that keep your repo light, tidy and free of secrets. Your team's knowledge stays in plain
markdown that any tool, today or in ten years, can read.

```
You:     "Log this meeting" + paste of messy call notes
Agent:   → projects/acme-example/meetings/2026-01-12-kickoff.md
           front-matter ✓  attendees ✓  decisions ✓
           action items AI-2026-01-12-001, -002 with owners and due dates ✓
           tb check passed
```

## Why

AI agents are now doing real work inside team folders: filing notes, writing reports, tracking
tasks. Left alone they invent file names, scatter decisions across chats, commit giant binaries
and paste sensitive material wherever it's convenient. The fix isn't a smarter agent. It's a
**workspace with rules the agent can read and tools that enforce them**.

team-brain is that workspace, extracted from a studio that runs its client work this way.

| Problem | What team-brain does |
|---|---|
| Every AI tool wants its own instructions file | One canonical `AGENTS.md`; Claude Code, Cursor and Copilot get thin pointers to it |
| Agents file things differently every time | One correct path and name for every kind of content; `tb new-project`, `tb new-meeting` |
| Notes are unsearchable prose | Frozen YAML front-matter and stable `AI-YYYY-MM-DD-NNN` action-item ids; `grep` is the API |
| Repos bloat with video and design files | Heavy files go to any rclone backend; git keeps a manifest and thumbnails |
| Someone commits a contract or an API key | Pre-commit guard blocks oversize/raw files, secrets and restricted names |
| Adopting a convention means a painful migration | Additive by design; `tb check --update-baseline` grandfathers what exists |
| Setup is a wall of docs | An agent interviews you and configures the workspace for you |

## Quick start (5 minutes)

```bash
# 1. Use this repo as a template (GitHub: "Use this template"), then:
git clone <your-new-repo> my-workspace && cd my-workspace

# 2. Open it in your AI tool (Claude Code, Cursor, Copilot…) and say:
#       "Set me up."
#    The `setup` skill interviews you and configures everything.

# 3. Or do it by hand (Node 20+, nothing to install):
node tools/tb.mjs hooks install                         # enable the pre-commit guard
node tools/tb.mjs new-project my-first-project --name "My First Project" --client "Client Name"
node tools/tb.mjs new-meeting my-first-project kickoff
node tools/tb.mjs check
```

Explore `projects/acme-example/`: a fictional, fully filled-in project that shows every piece.
Delete it when you start for real.

## How it works

```
AGENTS.md ──────────────► every AI tool reads the same rules
   ▲   (CLAUDE.md, .cursor/rules, copilot-instructions are pointers)
   │
_templates/ ──► tb new-project / new-meeting ──► projects/{slug}/{meetings,notes,reports,…}
                                                         │
                          tb check  ◄── pre-commit ◄─────┤  front-matter · naming · ids · size · secrets
                                                         │
                          tb assets push ──► rclone ──► S3 · B2 · Drive · Dropbox · Nextcloud · SFTP
                                  └─ assets/assets.json manifest stays in git
```

- **Conventions** (`docs/CONVENTIONS.md`): layout, naming, dates, additive adoption.
- **Schema** (`docs/METADATA-SCHEMA.md`): front-matter fields, closed `type:` vocabulary, action-item ids.
- **Storage** (`docs/STORAGE.md`): drop → push → commit, never overwriting, verified uploads.
- **Access** (`docs/ACCESS.md`): keeping sensitive files out of the shared repo, and the honest limits.
- **Adopting** (`docs/ADOPTING.md`): bring in what you already have without breaking it.
- **Skills** (`.claude/skills/`): `setup`, `meeting`, `adopt`: agent workflows you can read, edit and extend.

## The `tb` command

| Command | What it does |
|---|---|
| `tb check [--staged] [--strict] [--json]` | Lint front-matter, naming, ids, size, raw media, secrets, restricted names |
| `tb check --update-baseline` | Grandfather today's violations so only new ones fail |
| `tb new-project <slug>` | Create or top up a project skeleton. Never overwrites |
| `tb new-meeting <project> <topic>` | Meeting file from the template with the next free action-item id |
| `tb next-id [--date] [--count]` | Next free `AI-YYYY-MM-DD-NNN` id(s) |
| `tb assets push\|pull\|status <project>` | Heavy-file offload through rclone |
| `tb hooks install` | Enable the pre-commit guard |

Run as `node tools/tb.mjs …`, or `npm run tb -- …`. Zero dependencies.

## Who it's for

Agencies, studios, consultancies, law and accounting practices, research groups, freelancers
with collaborators: any team whose source of truth is **documents grouped by project, client or
case**, and who want AI agents to file, summarise and follow up without making a mess.

## Principles

1. **Plain files win.** Markdown, YAML, JSON, git. No lock-in, no database to run.
2. **Rules the agent can read, checks the agent can't skip.** Convention in `AGENTS.md`, enforcement in `tb check`.
3. **Additive and reversible.** Nothing is moved, deleted or overwritten by tooling.
4. **Humans approve what leaves the machine.**
5. **Honest about limits.** A guard against accidents is not access control (`docs/ACCESS.md`).

## Status and roadmap

**v0.1** is the convention layer and CLI (this repo). Next: a read-only local **brain** with an
MCP server (v0.2), approval-gated writes (v0.3), and scheduled lead agents (v0.4). See
[`docs/ROADMAP.md`](docs/ROADMAP.md).

## Contributing

Issues and pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md). Security reports:
[`SECURITY.md`](SECURITY.md). Licensed under the [MIT License](LICENSE).
