---
title: "{{Project Name}}"
type: project
project: {{project-slug}}
client: "{{Client Name}}"
storage_folder:       # folder name in remote storage, e.g. Acme_Example (blank = falls back to the slug)
date: {{YYYY-MM-DD}}
status: active
tags: []
owner:
---
<!--
COPY, don't edit in place. Target: projects/{{project-slug}}/README.md
Front-matter MUST be the literal first bytes. See docs/METADATA-SCHEMA.md.
`storage_folder`: bare folder name, no comment on that line.
-->

# {{Project Name}}

## About

{{One paragraph: who this is for and what the work covers.}}

## Structure

- `README.md` — this overview (`type: project`)
- `meetings/` — dated meeting records (`YYYY-MM-DD-topic.md`)
- `notes/` — internal working notes
- `reports/` — written deliverables
- `deliverables/` — finished outputs (PDF, decks, exports)
- `assets/assets.json` — manifest of heavy files kept in remote storage
- `assets/thumbs/` — small thumbnails (committed)

## Key contacts

- {{Name}} — {{role}} — {{email or handle}}

## Links

- {{Label}}: {{url or repo path}}
