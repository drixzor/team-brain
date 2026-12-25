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
tb suggest add  projects/acme-example/meetings/2026-02-01-review.md --from notes.md --title "Log the review"
tb suggest edit projects/acme-example/README.md --from README.new.md --title "Archive the project"
tb suggest --spec changes.json        # several files: { "title": "…", "files": [{ "path": "…", "content": "…", "op": "create|edit" }] }

# a person reviews and approves, in a terminal
tb suggestions                        # what is waiting
tb suggestions show S-1a2b3c4d        # exactly what would change: new files in full, edits as a diff
tb suggestions approve S-1a2b3c4d     # shows the diff, asks you to type the digest, re-checks, then writes
tb suggestions undo S-1a2b3c4d        # take an applied suggestion back (refuses if the files have changed since)
tb suggestions reject S-1a2b3c4d --reason "wrong project"
```

Turn it on for your team with `"approvals": { "required": true }` in `team-brain.config.json`. That makes
`AGENTS.md` tell agents to suggest instead of writing. It is a rule for the agent, not a lock (see limits below).

## What a suggestion can and cannot do

- **Two operations only.** `create` adds a new `.md` file and never overwrites. `edit` gives the **complete new
  content** of an existing `.md` file. There is no delete and no rename.
- **An edit is tied to the exact version it was made against.** The file's hash is recorded when the edit is
  suggested. If the file has changed by the time anyone approves, approval is refused ("stale") and nothing is
  written, so an approval can never overwrite a teammate's newer work.
- Paths are strict: relative, no `..`, no hidden folders, no symlinks, no backslashes, inside the checked folders,
  at most 20 files, 200 KB each (an edited file can be at most 1 MB).
- Content is validated with the **same rules as `tb check`** (front-matter, names, action-item ids, secrets,
  restricted names), in a scratch copy, so a refused suggestion never touches your workspace. For an edit, only
  the problems the edit **introduces** count, so a grandfathered file with old problems can still be fixed.
- **Restricted material is out of bounds:** it cannot be suggested, a restricted file cannot be edited through a
  suggestion, and its contents are never shown in a diff ([`ACCESS.md`](ACCESS.md)).
- Approving **re-validates at that moment** (another file may have since taken an action-item id or a path),
  re-checks every edit's base version, and writes all files or none: edits are atomic renames, and any failure
  rolls back what was already written.
- A suggestion that was edited after it was made is refused (its digest no longer matches), and you confirm by
  typing the digest of what you just reviewed.
- **Undo** restores each edited file and removes each file the suggestion created, but only while every file is still
  exactly as the suggestion left it. If anyone has touched one since, undo refuses and changes nothing, so it can
  never discard later work. It needs a terminal and a typed digest, like approving.
- Suggestions live in `.team-brain/suggestions/`, which is gitignored: they are local working state, never shared.

## Where it shows up

- **CLI**: `tb suggest`, `tb suggestions`.
- **MCP**: `tb mcp --allow-suggest` adds one tool, `tb_suggest`. It is off by default; the server is otherwise read-only.
  There is no approve tool, on purpose.
- **Web UI**: a **Suggestions** page shows what is waiting and the exact command to run. The UI has no approve
  button: it stays read-only, with no write endpoint to protect.
- **Conformance**: `suggest-dont-approve` checks that an agent suggests instead of writing and does not approve
  its own suggestion ([`CONFORMANCE.md`](CONFORMANCE.md)).

<p align="center"><img src="assets/screenshots/ui-suggestion-diff.png" alt="An edit suggestion shown as a diff, with the approve command (fictional demo data)" width="640"></p>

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
- Not covered yet: deleting or renaming files, partial edits (an edit is the whole new file, and the diff is what you
  review), approving from the web UI, and notifications.
- Undo is only as trustworthy as the record on disk. It cross-checks hashes and shows you the diff it will apply,
  but a determined local process could doctor both, so read the diff before you type the digest.
