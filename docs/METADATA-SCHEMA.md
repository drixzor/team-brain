---
title: "Metadata schema"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [schema, front-matter]
---

# Metadata schema

Every markdown document carries flat YAML front-matter. It makes documents scannable by
people and reliably machine-readable by scripts, dashboards, CRMs and agents. **Field names
and the `type:` vocabulary are a stable contract**: renaming one breaks everything that reads
them, so changing the schema is a deliberate, reviewed act.

Front-matter must be the **literal first bytes** of the file: a `---` block with no BOM and no
leading blank line, or parsers skip it. `tb check` enforces this.

## `type:` vocabulary (closed list)

| `type` | Meaning | Typical location |
|---|---|---|
| `meeting-notes` | A dated record of one meeting | `projects/{p}/meetings/YYYY-MM-DD-{topic}.md` |
| `note` | Internal working note | `projects/{p}/notes/{slug}.md` |
| `report` | Written deliverable | `projects/{p}/reports/{slug}.md` |
| `doc` | Anything that is none of the above | anywhere sensible |
| `action-item` | A single task | inside a meeting file, or a standalone file |
| `project` | A project's README | `projects/{p}/README.md` |

Need another type? Add it to `TYPES` in `tools/lib/check.mjs`, to this table, and tell the
tools that read it. Don't invent types ad hoc.

## Document front-matter

Applies to `meeting-notes`, `note`, `report`, `doc`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | string | yes | Human-readable, quoted |
| `type` | enum | yes | From the vocabulary above |
| `project` | string | yes | The project slug. Must equal the folder name under `projects/` |
| `client` | string | no | Display name of the outside party. Your own word for it is fine; the field name stays |
| `date` | `YYYY-MM-DD` | yes | Creation or event date. Must be a real calendar date |
| `status` | `draft` \| `active` \| `archived` | yes | Lifecycle of the document |
| `tags` | list | no | Lowercase, no spaces |
| `owner` | string | no | Handle or first name |
| `access` | `team` \| `restricted` | no | `restricted` marks material that must stay out of the shared repo (see `docs/ACCESS.md`) |

```yaml
---
title: "Acme Example Co. — Website refresh kickoff"
type: meeting-notes
project: acme-example
client: "Acme Example Co."
date: 2026-01-12
status: active
tags: [kickoff, website]
---
```

## Project README (`type: project`)

All the fields above, plus:

| Field | Required | Notes |
|---|---|---|
| `storage_folder` | no | Folder name in remote storage that holds this project's assets (bare name, no comment on the line). Blank falls back to the slug |

## Action items

One task. Field names map cleanly onto any task tracker.

| Field | Required | Notes |
|---|---|---|
| `id` | yes | `AI-YYYY-MM-DD-NNN`, stable forever (below) |
| `type` | yes | Exactly `action-item` |
| `title` | yes | The task |
| `status` | yes | `pending` \| `in-progress` \| `done` \| `cancelled` |
| `assignee` | no | Person or handle |
| `due` | no | `YYYY-MM-DD` |
| `priority` | no | `low` \| `medium` \| `high` |
| `project` | yes | Project slug |
| `client` | no | Display name |
| `source-meeting` | no | Path of the meeting file that produced it |

### The id scheme

`AI-YYYY-MM-DD-NNN`: the literal prefix (configurable as `conventions.idPrefix`), the date the
item was **created** (for items in a meeting, the meeting date), and a zero-padded counter that
is the next free number *for that date across the whole workspace*. A second meeting on the same
day continues from the first (`004`, `005`…). `tb next-id` computes it.

**Ids are stable.** Never regenerate one from content, never renumber, never reuse. Stability is
what lets external systems deduplicate across repeated imports.

### Inside a meeting file

Keep a human table and one fenced `yaml` block per item, with the same fields and ids. The table
is for people; the blocks are for machines.

````markdown
| ID | Task | Assignee | Due | Priority | Status |
|---|---|---|---|---|---|
| AI-2026-01-12-001 | Deliver the brand audit report | priya | 2026-01-23 | high | in-progress |

```yaml
id: AI-2026-01-12-001
type: action-item
title: "Deliver the brand audit report"
status: in-progress
assignee: priya
due: 2026-01-23
priority: high
project: acme-example
source-meeting: projects/acme-example/meetings/2026-01-12-kickoff.md
```
````

## Discovery with plain grep

No parser needed. These commands are the stable integration surface:

```sh
grep -rl "^type: action-item" projects/              # every file containing an action item
grep -rhE "^(id|status|due|assignee):" projects/     # the fields of each
grep -rh "^type:" projects/ | sort | uniq -c         # document inventory
```

## Asset manifest (`projects/{p}/assets/assets.json`)

Index of a project's heavy files. The files live in remote storage; git carries only this
manifest. Written by `tb assets push`; hand edits are fine.

Top level: `project` (slug) and `assets` (list, sorted by `file`).

| Field | Notes |
|---|---|
| `slug` | Short label from the file name. Not unique |
| `file` | **The key.** Project-relative path, `/`-separated (`assets/hero.psd`). No two records share one |
| `remote_path` | Path inside the remote (`Projects/Acme_Example/assets/hero.psd`), relative to the rclone remote's root |
| `share_url` | Optional share link. `""` when none |
| `size_bytes` | Integer |
| `sha256` | Hex SHA-256 of the file, computed on the uploading machine |
| `thumb` | In-repo thumbnail path, or `null` |
| `tags` | List |
| `state` | `recorded` (a record exists, no proof of upload) \| `pushed` (upload reported success) \| `verified` (`rclone check` confirmed the remote copy matches) \| `missing` (a check could not find it) |
| `origin` | `upload` (this tool uploaded it) \| `reconciled` (an identical copy was already on the remote) \| `manual` (written by hand) |
| `uploaded_by` | Who ran the upload |

`verified` is as strong as the backend's checksums allow: rclone compares hashes when the
remote supports a common one, and falls back to size otherwise. See `docs/STORAGE.md`.

There is deliberately **no stored "updated" date** in the manifest: it would be the one line
that two machines always change at once, causing merge conflicts. Use `git log` instead.
