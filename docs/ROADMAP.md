---
title: "Roadmap"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [roadmap]
---

# Roadmap

team-brain ships in layers. Each layer is useful on its own and none requires the next.

## v0.1: the convention (this release)

- Canonical `AGENTS.md` plus pointers for Claude Code, Cursor and Copilot.
- Deterministic layout, frozen front-matter schema, stable action-item ids.
- `tb` CLI: `check`, `new-project`, `new-meeting`, `next-id`, `assets push|pull|status`, `hooks install`.
- Pre-commit guard (front-matter, naming, ids, size, raw media, secrets, restricted names).
- Skills: `setup` (agent-run onboarding), `meeting`, `adopt`.
- Backend-agnostic heavy-asset offload via rclone.

## v0.2: reach and trust (done)

Done and tested:
- `tb init` and `npx github:drixzor/team-brain init`.
- A read-only index (`tb find`, `tb actions`, `tb recent`) and an MCP server with six read-only tools.
- Vertical packs (agency, consulting, law, research) with contract tests.
- A read-only local web UI (`tb ui`): dashboard, projects, action items, digest, search; localhost-only. See `UI.md`.
- Offline exports (ICS, CSV, Markdown, JSON, GitHub issue payloads) and a weekly digest.
- A conformance suite with seven scenarios (ten in v0.4), graders verified both ways, and a runner for any agent CLI.
- CI on Linux, macOS and Windows, Node 20 and 22, with real rclone.

Known gaps, stated plainly:
- Only Claude Code has been run through the conformance suite (3 runs of all ten scenarios, all passed). Cursor, Copilot, Codex and Gemini CLI have not.
- The MCP protocol is tested with a scripted client and Claude Code recognises `.mcp.json`, but a full tool
  call inside Claude Code, and the Cursor and Gemini CLI configs in the real applications, are untested.
- `docs/AI-TOOLS.md` is compiled from vendor documentation, not from hands-on tests.
- The GitHub issue recipe in `docs/INTEGRATIONS.md` has not been run against GitHub.
- Only rclone's local backend has been exercised for real; cloud backends are covered by the provider guides.

Deferred from the original v0.2 sketch: a daily standup page, `storage_health` as an MCP tool.

## v0.3: safe writes (done)

**Done:** suggest, review and approve **new files and edits** to existing files, with an exact diff, stale-edit
protection and undo (`tb suggest`, `tb suggestions`, the opt-in `tb_suggest` MCP tool, a read-only Suggestions page,
the `suggest-dont-approve` and `suggest-edit` conformance scenarios). See [`APPROVALS.md`](APPROVALS.md).

**Also done:** `tb push` ([`PUSH.md`](PUSH.md)), tested against real git remotes including a teammate's work and a conflict.

**Decided against:** approving from the web UI. It would need a write endpoint on a local server, which weakens the
"approval needs a person at a terminal" guarantee for a small convenience. The UI shows the diff and the command to run.

**Still ahead:** deleting and renaming through suggestions, partial (hunk-level) edits
(needs a write endpoint with CSRF and DNS-rebinding protection), a "push my work" flow, and a read-only team view
that masks restricted material.

Original sketch:

"Push my work" (commit, rebase, push with guardrails). Agent-proposed changes as **action cards**
with an exact diff, apply and undo; nothing is written until a human approves. Roles: a read-only
team view that masks restricted material, and a push guard for the shared remote.

## v0.4: the cockpit (started)

**Done:** deterministic leads (delivery, hygiene) that fill a private inbox, with done / dismiss / snooze / mute and an
offer (never an automatic action) to mute a rule you keep dismissing. Scheduling is cron or any task runner. See
[`LEADS.md`](LEADS.md). A read-only Inbox page in `tb ui`.

**Also done:** AI-assisted leads (`tb lead ai`, briefs `gaps` and `consistency`): any agent command, run on a scratch
copy, answers validated and evidence required. See [`LEADS.md`](LEADS.md).

**Still ahead:** AI leads that draft replies (those would go through suggestions, never write directly), more leads (sales, content), notifications, and machine sync for new teammates.

## Always

- Zero-config where possible; no required cloud account.
- Humans approve writes that leave the machine.
- Plain files and plain `grep` remain the integration surface.

Have a use case that is not covered? Open an issue; see `CONTRIBUTING.md`.
