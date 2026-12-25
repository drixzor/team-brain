<p align="center">
  <img src="docs/assets/banner.webp" alt="team-brain: a git-native operating system for teams that work with AI agents" width="100%">
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg">
  <img alt="Node 20 or newer" src="https://img.shields.io/badge/node-%E2%89%A5%2020-339933">
  <img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-0-brightgreen">
  <img alt="Model-agnostic" src="https://img.shields.io/badge/AI-model--agnostic-8b5cf6">
  <img alt="Storage: any rclone backend" src="https://img.shields.io/badge/storage-any%20rclone%20backend-3F79AD">
</p>

<p align="center">
  <b>One rules file every AI tool obeys.</b> A layout agents can't get wrong. Guardrails that keep your repo
  light, tidy and free of secrets. Your team's knowledge stays in plain markdown that any tool,
  today or in ten years, can read.
</p>

<p align="center">
  <a href="#quick-start-5-minutes">Quick start</a> ·
  <a href="#works-with-the-ai-tool-you-already-use">AI tools</a> ·
  <a href="#store-heavy-files-anywhere">Storage</a> ·
  <a href="#guardrails-that-actually-run">Guardrails</a> ·
  <a href="#find-things-tune-it-to-your-trade-send-it-onward">Search · packs · exports</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a>
</p>

---

## What it looks like

You paste messy call notes into your AI tool and say *"log this meeting."* The agent doesn't improvise a
file name or a format. It follows the rules in `AGENTS.md`, calls `tb new-meeting` to get a correctly
named file and the next free action-item id, and writes this:

<p align="center">
  <img src="docs/assets/screenshots/meeting-file.png" alt="A meeting record with front-matter, decisions and machine-readable action items" width="680">
</p>

Every field is a stable, documented name. The action items are greppable
(`grep -rl "^type: action-item" projects/`), so scripts, dashboards or a CRM can read them with no parser at all.

## A dashboard for the people who don't use a terminal

`tb ui` serves a read-only dashboard on `localhost`: projects, overdue and open action items, recent documents, a
weekly digest and instant search (`Ctrl/Cmd+K`), in light and dark. It can't change anything and never shows
restricted files. [`docs/UI.md`](docs/UI.md)

<p align="center">
  <img src="docs/assets/ui-demo.gif" alt="Dashboard walkthrough using fictional demo data" width="760">
</p>
<p align="center">
  <img src="docs/assets/screenshots/ui-home.png" alt="Dashboard home" width="375">
  <img src="docs/assets/screenshots/ui-home-light.png" alt="Dashboard home, light theme" width="375">
</p>

*All data shown is fictional.*

## Why

AI agents now do real work inside team folders: filing notes, writing reports, tracking tasks. Left alone
they invent file names, scatter decisions across chats, commit giant binaries and paste sensitive material
wherever it's convenient. The fix isn't a smarter agent. It's **a workspace with rules the agent can read
and tools that enforce them.**

| Problem | What team-brain does |
|---|---|
| Every AI tool wants its own instructions file | One canonical `AGENTS.md`; each tool gets a thin pointer to it |
| Agents file things differently every time | One correct path and name per kind of content; `tb new-project`, `tb new-meeting` |
| Notes are unsearchable prose | Frozen YAML front-matter and stable `AI-YYYY-MM-DD-NNN` action-item ids |
| Repos bloat with video and design files | Heavy files go to **any rclone backend**; git keeps a manifest and thumbnails |
| Someone commits a contract or an API key | A pre-commit guard blocks oversize or raw files, secrets and restricted names |
| Adopting a convention means a painful migration | Additive by design; `tb check --update-baseline` grandfathers what exists |
| Setup is a wall of docs | An agent interviews you and configures the workspace for you |
| Agents grep around to find things | A read-only index: `tb find`, `tb actions`, and an **MCP server** for any MCP-capable tool |
| Every line of work files things differently | **Packs** for agencies, consulting, law and research: vocabulary, restricted words, templates |
| Action items die inside markdown | Offline exports to calendars (`.ics`), spreadsheets (CSV) and GitHub issues, plus a weekly digest |
| "Does my AI tool really follow the rules?" | A **conformance suite** that grades what your agent actually did, on your tool and model |

## Works with the AI tool you already use

<p align="center">
  <img src="docs/assets/works-with-ai.png" alt="Claude Code, OpenAI Codex, Cursor, GitHub Copilot, Windsurf, Gemini CLI, Aider and any agent that reads AGENTS.md" width="760">
</p>

team-brain is **model-agnostic by construction**. The rules are a plain markdown file (`AGENTS.md`, an open
convention rather than a vendor format). The `tb` command-line tool **makes no model calls and needs no API
key**, so any agent that can read files and run a shell command can use it, including agents running on
local models. Switching tools, or using three at once across a team, changes nothing about your files.

How each tool picks up the rules is in [`docs/AI-TOOLS.md`](docs/AI-TOOLS.md). Some read `AGENTS.md`
natively; Claude Code imports it through `CLAUDE.md`; Gemini CLI and Aider need a one-line opt-in, which
the repo ships. That doc is compiled from vendor documentation and is dated; please open an issue if a tool
changes.

## Store heavy files anywhere

<p align="center">
  <img src="docs/assets/works-with-storage.png" alt="Amazon S3, Backblaze B2, Cloudflare R2, Google Drive, Dropbox, OneDrive, Nextcloud, MinIO, Wasabi, SFTP, local folders and 60+ more through rclone" width="860">
</p>

Git is great for text and terrible for big binaries. team-brain keeps **text, manifests and small
thumbnails in git** and sends everything heavy to your own cloud through [rclone](https://rclone.org)
(70+ providers). The loop is **drop → push → commit the manifest**:

```bash
node tools/tb.mjs storage test --write      # is the connection working? (uploads + removes one tiny probe)
node tools/tb.mjs assets push my-project    # upload, verify, record in assets.json
node tools/tb.mjs assets pull my-project    # on another machine; never overwrites local files
```

<p align="center">
  <img src="docs/assets/screenshots/storage-test.png" alt="tb storage test failing with a specific hint, then passing after the remote is configured" width="760">
</p>

`tb storage test` tells you exactly which step failed (rclone missing, remote not found, credentials
rejected, network, wrong bucket) and how to fix it. Provider-by-provider setup for S3, Backblaze B2,
Cloudflare R2, Google Drive, Dropbox, OneDrive, Nextcloud, SFTP and local folders:
[`docs/STORAGE-PROVIDERS.md`](docs/STORAGE-PROVIDERS.md).

Pushes are safe by design: `tb` looks at the remote before writing and only uploads to an empty path (a
different file at the same remote path is reported as a conflict and never overwritten), every file is
verified before it is recorded, nothing is ever `sync`ed, `tb assets` never deletes anything, and a file that
changed after it was verified is reported as a conflict instead of silently replaced.

<p align="center">
  <img src="docs/assets/screenshots/assets-push.png" alt="tb assets status, then tb assets push uploading three heavy files and recording them as verified" width="680">
</p>

## Guardrails that actually run

A rule an agent can ignore is a suggestion. The pre-commit hook runs the same `tb check` that agents are
told to run, so mistakes are caught before they reach history:

<p align="center">
  <img src="docs/assets/screenshots/guardrail.png" alt="git commit blocked: raw design file, badly named note and a leaked token" width="760">
</p>

`tb check` covers front-matter (as the literal first bytes of the file), kebab-case names, meeting file
dates, unique and well-formed action-item ids, the file-size limit, raw media, common secret formats and,
optionally, filenames that look like pricing, contracts or invoices. It is a safety net against accidents,
not access control; [`docs/ACCESS.md`](docs/ACCESS.md) is upfront about the difference.

## Find things, tune it to your trade, send it onward

**Find.** `tb find`, `tb actions` and `tb recent` search the workspace, and `tools/mcp.mjs` exposes the same
index as a small **read-only MCP server** (six tools: search, projects, project overview, action items,
recent, read), with config files for Claude Code, Cursor and Gemini CLI. It never writes, never calls a
model, and never serves restricted files. Keyword search, not semantic; put a memory server next to it if you
want that. [`docs/MCP.md`](docs/MCP.md)

**Tune.** `tb pack apply law` (or `agency`, `consulting`, `research`) changes the vocabulary (a *matter*, an
*engagement*, a *study*), turns on the restricted-word guard with trade-specific words, and adds templates
and a section of rules for the AI. Packs are data, never code, and a contract test keeps community packs
inside the schema. The law pack is a filing structure, not legal advice. [`docs/PACKS.md`](docs/PACKS.md)

**Send onward.** `tb export actions --format ics|csv|md|json|github-issues` and `tb digest` produce files
other systems import: calendar events keyed by the stable ids, spreadsheet-safe CSV, GitHub issue payloads, a
weekly "what changed and what needs attention". Everything is offline; you decide what is sent where.
[`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md)

**Approve before it writes.** `tb suggest` lets an agent (or the opt-in `tb_suggest` MCP tool) suggest new files or
edits to existing ones; nothing is written until a person runs `tb suggestions approve` in a terminal, after
seeing a diff and passing the same checks as `tb check` a second time. An edit is tied to the exact version it was
made against, so it can't overwrite newer work, and `tb suggestions undo` takes it back. A speed bump, not a lock.
[`docs/APPROVALS.md`](docs/APPROVALS.md)

**Check your AI tool.** [`conformance/`](docs/CONFORMANCE.md) prepares a fresh workspace, runs *any* agent
command you give it, and grades the files it leaves behind across ten scenarios (filing meeting notes with
correct ids, not guessing a project, keeping a 6 MB design file and a credential out of git, and more). The
graders are tested against a reference solution and known mistakes. **Claude Code passed all ten scenarios in each of three runs** (a smoke test, not a benchmark; no other tool has been run). Details and how to [contribute yours](docs/CONFORMANCE.md#results-for-real-tools).

## Quick start (5 minutes)

<p align="center">
  <img src="docs/assets/demo.gif" alt="Animated terminal: npx creates a workspace, tb scaffolds a project and a meeting, and the pre-commit hook refuses a badly named file" width="800">
</p>

```bash
# 1. Create a workspace anywhere (Node 20+, nothing to install, never overwrites existing files):
npx github:drixzor/team-brain init my-workspace --name "My Workspace"
#    …or click "Use this template" on GitHub and clone your copy.

# 2. Open it in your AI tool (Claude Code, Cursor, Copilot, Codex…) and say:
#       "Set me up."
#    The `setup` playbook interviews you and configures everything.

# 3. Or by hand:
cd my-workspace
node tools/tb.mjs new-project my-first-project --name "My First Project" --client "Client Name"
node tools/tb.mjs new-meeting my-first-project kickoff
node tools/tb.mjs check
```

Already have a folder full of documents? Run `npx github:drixzor/team-brain init .` inside it: existing files
are never touched, and `tb check --update-baseline` lets you adopt the rules without migrating anything.

<p align="center">
  <img src="docs/assets/screenshots/scaffold.png" alt="tb new-project, tb new-meeting and tb next-id creating a project skeleton and a meeting file" width="720">
</p>

Explore `projects/acme-example/`, a fictional, fully filled-in project that shows every piece. Delete it
when you start for real. Already have a pile of documents? Say *"adopt my existing files from `<folder>`"*;
see [`docs/ADOPTING.md`](docs/ADOPTING.md).

## How it works

```mermaid
flowchart LR
  subgraph AI["Any AI tool"]
    direction TB
    c1["Claude Code"] ~~~ c2["Codex"] ~~~ c3["Cursor"] ~~~ c4["Copilot"] ~~~ c5["Gemini CLI"] ~~~ c6["Windsurf"]
  end
  AI -- reads --> R["AGENTS.md<br/>the rules"]
  AI -- runs --> TB["tb CLI<br/>no model calls"]
  TB --> P["projects/<br/>meetings · notes · reports"]
  TB -- "check + pre-commit" --> G[("git<br/>text + manifests")]
  TB -- "assets push" --> S[("Your cloud<br/>via rclone")]
```

## The `tb` command

| Command | What it does |
|---|---|
| `tb init [dir] [--name] [--pack] [--example]` | Create a workspace (also `npx github:drixzor/team-brain init`). Never overwrites |
| `tb check [--staged] [--strict] [--json]` | Lint front-matter, naming, ids, size, raw media, secrets, restricted names |
| `tb check --update-baseline` | Grandfather today's violations so only new ones fail |
| `tb new-project <slug>` | Create or top up a project skeleton. Never overwrites |
| `tb new-meeting <project> <topic>` | Meeting file from the template with the next free action-item id |
| `tb new-doc <project> <template> <slug>` | A document from any template (including a pack's) |
| `tb next-id [--date] [--count]` | Next free `AI-YYYY-MM-DD-NNN` id(s) |
| `tb find <words>` · `tb actions` · `tb recent` | Search, open action items, what changed lately |
| `tb mcp` | Start the read-only MCP server on stdio |
| `tb lead run` · `tb inbox [done\|dismiss\|snooze\|mute]` | Deterministic leads (delivery, hygiene) fill a private inbox of what needs you; schedule with cron |
| `tb lead ai --agent "<cmd>"` | Optional: any AI agent reads a scratch copy and raises evidence-backed gaps and inconsistencies into the inbox |
| `tb push [--dry-run]` | Commit the safe files, rebase onto the team's work, push; holds back restricted, heavy and secret files, never forces |
| `tb suggest add\|edit <path> --from <file>` · `tb suggestions list\|show\|approve\|reject\|undo` | Agents suggest new files or edits; a person approves (and can undo) in a terminal |
| `tb ui [--port]` | Read-only local dashboard (localhost only) |
| `tb pack list\|apply <name>` | Vertical presets: agency, consulting, law, research |
| `tb export actions --format …` · `tb digest` | Offline exports and a weekly digest |
| `tb storage test [--write]` | Check the storage connection before the first push |
| `tb assets push\|pull\|status <project>` | Heavy-file offload through rclone |
| `tb hooks install` | Enable the pre-commit guard |

Run as `node tools/tb.mjs …` or `npm run tb -- …`. Zero dependencies; colour is automatic and respects `NO_COLOR`.

## Documentation

| | |
|---|---|
| [`AGENTS.md`](AGENTS.md) | The rules every agent and teammate follows |
| [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md) | Layout, naming, where things go, and why |
| [`docs/METADATA-SCHEMA.md`](docs/METADATA-SCHEMA.md) | Front-matter fields, the `type:` vocabulary, action-item ids |
| [`docs/AI-TOOLS.md`](docs/AI-TOOLS.md) | How each AI tool picks up the rules |
| [`docs/STORAGE.md`](docs/STORAGE.md) · [`docs/STORAGE-PROVIDERS.md`](docs/STORAGE-PROVIDERS.md) | The drop → push → commit workflow and per-provider setup |
| [`docs/ACCESS.md`](docs/ACCESS.md) | Keeping sensitive files out of the shared repo, and the honest limits |
| [`docs/ADOPTING.md`](docs/ADOPTING.md) | Bringing in what you already have |
| [`docs/MCP.md`](docs/MCP.md) · [`docs/PACKS.md`](docs/PACKS.md) · [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) | The MCP server, vertical packs, exports and the digest |
| [`docs/APPROVALS.md`](docs/APPROVALS.md) | Suggest, review, approve; what it protects and what it does not |
| [`docs/UI.md`](docs/UI.md) | The local dashboard and its safety model |
| [`docs/CONFORMANCE.md`](docs/CONFORMANCE.md) | Testing whether your AI tool follows the rules |
| [`.claude/skills/`](.claude/skills/) | The `setup`, `meeting` and `adopt` playbooks (plain markdown) |

## Who it's for

Agencies, studios, consultancies, law and accounting practices, research groups and freelancers with
collaborators: any team whose source of truth is **documents grouped by project, client or case**, and who
want AI agents to file, summarise and follow up without making a mess.

## Principles

1. **Plain files win.** Markdown, YAML, JSON, git. No lock-in, no database to run.
2. **Rules the agent can read, checks the agent can't skip.** Convention in `AGENTS.md`, enforcement in `tb check`.
3. **Additive and reversible.** Nothing is moved, deleted or overwritten by tooling.
4. **Humans approve what leaves the machine.**
5. **Honest about limits.** A guard against accidents is not access control.

## Status and roadmap

**Built (v0.4.0):** the convention and CLI, a read-only index with an MCP server, a
read-only local web UI (`tb ui`), `tb init`/npx, vertical packs, offline exports and digest, approval for new
files and edits with a diff and undo (`tb suggest`), a guarded `tb push`, deterministic leads with a private inbox, optional AI-assisted leads (`tb lead ai`, run on a scratch copy), and a conformance suite. CI runs the tests on Linux, macOS and Windows with Node 20 and 22,
against real rclone on Linux and macOS.

**Not built:** deleting or renaming through suggestions, approving from the web UI, semantic search, two-way sync with
trackers, and conformance results for any tool other than Claude Code. Next: AI leads that draft replies (through suggestions, never writing directly) and notifications. See [`docs/ROADMAP.md`](docs/ROADMAP.md) for what is done, what is untested
and what is deferred.

## Contributing

Issues and pull requests are welcome; read [`CONTRIBUTING.md`](CONTRIBUTING.md). Security reports:
[`SECURITY.md`](SECURITY.md). Licensed under the [MIT License](LICENSE).

<sub>Third-party names and logos are trademarks of their respective owners and are shown only to indicate
compatibility, not endorsement. Sources and details: [`docs/assets/logos/README.md`](docs/assets/logos/README.md).
README screenshots are rendered from real `tb` output ([how](docs/assets/README.md)).</sub>
