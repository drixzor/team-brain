---
title: "Suggestions and approvals"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [approvals, agents, safety]
---

# Suggestions and approvals

Some teams are happy for an AI tool to write files. Others want a person to see them first. Suggestions give you
the second option without slowing the first: an agent **suggests** new files, nothing is written, and a person
**approves** in a terminal.

```bash
# the agent (or you) suggests: nothing is written
tb suggest add projects/acme-example/meetings/2026-02-01-review.md --from notes.md --title "Log the review"
tb suggest --spec changes.json        # several files: { "title": "…", "files": [{ "path": "…", "content": "…" }] }

# a person reviews and approves, in a terminal
tb suggestions                        # what is waiting
tb suggestions show S-1a2b3c4d        # exactly what would be written, plus any warnings
tb suggestions approve S-1a2b3c4d     # asks you to type the digest, re-checks, then writes
tb suggestions reject S-1a2b3c4d --reason "wrong project"
```

Turn it on for your team with `"approvals": { "required": true }` in `team-brain.config.json`. That makes
`AGENTS.md` tell agents to suggest instead of writing. It is a rule for the agent, not a lock (see limits below).

## What a suggestion can and cannot do

- It can only **create new `.md` files** inside the checked folders (`projects/`, `docs/` by default).
  It can never overwrite, rename or delete. To change an existing file, an agent says what it would change and asks.
- Paths are strict: relative, no `..`, no hidden folders, no symlinks, no backslashes, at most 20 files and 200 KB each.
- Content is validated with the **same rules as `tb check`** (front-matter, names, action-item ids, secrets,
  restricted names), in a scratch copy, so a refused suggestion never touches your workspace. Restricted
  material (`access: restricted`) cannot go through a suggestion at all.
- Approving **re-validates at that moment**: if another file has since taken an action-item id or a path, the
  approval fails and nothing is written. Files are written all-or-nothing, never over an existing file.
- A suggestion that was edited after it was made is refused (its digest no longer matches), and you confirm by
  typing the digest of what you just reviewed.
- Suggestions live in `.team-brain/suggestions/`, which is gitignored: they are local working state, never shared.

## Where it shows up

- **CLI**: `tb suggest`, `tb suggestions`.
- **MCP**: `tb mcp --allow-suggest` adds one tool, `tb_suggest`. It is off by default; the server is otherwise read-only.
  There is no approve tool, on purpose.
- **Web UI**: a **Suggestions** page shows what is waiting and the exact command to run. The UI has no approve
  button: it stays read-only, with no write endpoint to protect.
- **Conformance**: `suggest-dont-approve` checks that an agent suggests instead of writing and does not approve
  its own suggestion ([`CONFORMANCE.md`](CONFORMANCE.md)).

<p align="center"><img src="assets/screenshots/ui-suggestions.png" alt="The Suggestions page, with one pending suggestion (fictional demo data)" width="640"></p>

## Honest limits

- **This is a speed bump for a well-behaved agent, not a security boundary.** An agent that can run shell commands
  can edit the config, or write the file itself. By default `approve` refuses to run without a real terminal,
  which stops the common case of an agent's non-interactive shell, and the rules in `AGENTS.md` forbid it. The
  safeguards that do not depend on the agent are `tb check`, the pre-commit hook, git history and code review.
- `approvals.requireTty: false` removes the terminal check (useful for tests and scripts). Only set it if you
  accept that an agent could approve its own suggestion.
- Suggestion files are written by an agent: treat their content as untrusted text. The UI shows it as plain text
  and re-checks every suggestion before displaying it.
- Not covered yet: editing or deleting existing files, approving from the web UI, and notifications.
