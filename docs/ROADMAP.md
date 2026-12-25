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

## v0.2: the brain, read-only

A local index of the whole workspace, exposed three ways: a small web UI, the CLI, and an **MCP
server** so any agent can call `search`, `project_overview`, `recent`, `open_actions` and
`storage_health` instead of grepping by hand. Daily standup generated from what was pushed.

## v0.3: safe writes

"Push my work" (commit, rebase, push with guardrails). Agent-proposed changes as **action cards**
with an exact diff, apply and undo; nothing is written until a human approves. Roles: a read-only
team view that masks restricted material, and a push guard for the shared remote.

## v0.4: the cockpit

Scheduled lead agents (delivery, sales, content, ops…) that read the workspace and propose items
into a private inbox for a human to approve, reject or snooze, learning preferences over time.
Machine sync for new teammates.

## Always

- Zero-config where possible; no required cloud account.
- Humans approve writes that leave the machine.
- Plain files and plain `grep` remain the integration surface.

Have a use case that is not covered? Open an issue; see `CONTRIBUTING.md`.
