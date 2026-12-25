---
title: "Integrations: calendars, spreadsheets, trackers and a weekly digest"
type: doc
project: internal
date: 2026-12-25
status: active
---

# Integrations

team-brain keeps the truth in files. Other systems get a copy, in a format they already understand. Everything
below is **offline**: `tb` never contacts a service, never needs an API key and never writes anywhere you did
not name. What you send where is your decision.

```bash
node tools/tb.mjs export actions --format <json|csv|md|ics|github-issues> [--project <slug>] [--status <s>|all] [--out <file>]
node tools/tb.mjs digest [--days 7] [--project <slug>] [--format md|json] [--out <file>]
```

`--out` writes a new file and refuses to overwrite one. Without it the result goes to standard output. Open
items (pending, in-progress) are exported by default; `--status all` or a single status widens that.

## Action items

| Format | For | Notes |
|---|---|---|
| `ics` | Google Calendar, Apple Calendar, Outlook | One all-day event per item **with a due date**. The event UID is the stable id (`AI-…@team-brain`), so importing a newer export updates events instead of duplicating them (most calendars honour this; check yours on a test calendar first). |
| `csv` | Google Sheets, Excel, Notion, Linear and most trackers' CSV importers | Columns: `id, title, status, assignee, due, priority, project, client, source`. Cells that a spreadsheet could run as a formula (`=`, `+`, `-`, `@`) get a leading apostrophe. |
| `md` | A message, a wiki page, a stand-up | A checklist grouped by project. |
| `json` | Anything you script | The same records the MCP server returns. |
| `github-issues` | GitHub Issues | A JSON array of `{ title, body, labels, id }`. The stable id leads the title, so you can search for it before creating a duplicate. |

### Creating GitHub issues from the export

> **Not run against GitHub by us.** This recipe creates issues, which is an outward-facing action, so we have
> only tested the export it reads. Try it on a scratch repository first.

```bash
node tools/tb.mjs export actions --format github-issues > /tmp/issues.json
jq -c '.[]' /tmp/issues.json | while read -r row; do
  id=$(jq -r .id <<<"$row")
  # skip items that already have an issue (open or closed)
  if [ -n "$(gh issue list --state all --search "$id in:title" --json number --jq '.[0].number')" ]; then
    echo "exists: $id"; continue
  fi
  gh issue create --title "$(jq -r .title <<<"$row")" --body "$(jq -r .body <<<"$row")"
done
```

Labels (`priority:high`, `project:<slug>`) are in the export but not applied above, because `gh` fails if a label does
not exist yet. Create the labels first if you want them (`gh label create`), then add `--label` to the command.

## Weekly digest

`tb digest` answers "what changed, and what needs attention?":

- **Needs attention:** overdue items, items due in the next 7 days, items with no assignee.
- **What changed:** documents touched in the window, grouped by project, with the people who committed them.
  It is built from the git history, so it reflects what was *pushed* (the same rule as the daily push habit).
  Outside a git repository it falls back to the dates in the documents' front-matter.
- Files with `access: restricted`, and files caught by the restricted-name guard, are never listed.

```bash
node tools/tb.mjs digest --days 7                       # print it
node tools/tb.mjs digest --days 7 --out reports/digest-2026-03-09.md   # or keep it as a file
```

Commit author names appear in the digest. If that is not appropriate for your team, use `--format json` and
drop the `authors` field, or filter it in your own script.

### Run it every Monday (GitHub Actions)

An example, not shipped enabled. It prints the digest into the run summary, where the team can read it:

```yaml
# .github/workflows/digest.yml
name: weekly digest
on:
  schedule: [{ cron: '0 7 * * 1' }]
  workflow_dispatch:
jobs:
  digest:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }          # the digest reads the git history
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: node tools/tb.mjs digest --days 7 >> "$GITHUB_STEP_SUMMARY"
```

## Not built (yet)

Two-way sync with a tracker (changing a status in Linear and seeing it in the files) is deliberately not here:
it needs credentials, conflict rules and per-tool care. The exports are shaped so that someone can build it
on top, using the stable ids as the join key.
