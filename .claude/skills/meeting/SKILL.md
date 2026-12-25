---
name: meeting
description: Turn raw meeting notes into a structured, deterministic meeting record with stable action-item ids. Use when the user pastes meeting notes, a transcript or a call summary, or says "log this meeting", "write up the call", "add meeting notes".
---

# Log a meeting

Write a file. **Do not print the filled template back into chat.**

1. Read `_templates/meeting-notes.md` and `docs/METADATA-SCHEMA.md` (action-item section).
2. Identify the project. If the notes do not make it unambiguous, **ask**. Do not guess the
   slug from the content. List candidates with `ls projects/`.
3. Find the meeting date in the notes. If there is none, ask; never default silently.
4. `node tools/tb.mjs new-meeting <project> <topic-slug> --date <YYYY-MM-DD>`
   (topic slug: short, kebab-case: `kickoff`, `logo-review`, `weekly-sync`). It prints the
   first free action-item id.
5. Fill in the generated file: real title, attendees, discussion (factual, skimmable),
   decisions and action items.
6. Every action item gets:
   - a row in the table, and
   - a fenced `yaml` block with the same fields: `id`, `type: action-item`, `title`, `status`,
     `assignee`, `due`, `priority`, `project`, `client`, `source-meeting`.
   Ids are `AI-<meeting date>-NNN`, continuing from the id `tb new-meeting` printed
   (`002`, `003`…). Never reuse or change an id.
7. Leave `{{…}}` nowhere. If a value is unknown (no due date, no assignee), omit that field
   rather than writing a placeholder.
8. Do not copy prices or commercial terms into the meeting file if `restricted.enabled` is
   true: write "see the proposal".
9. `node tools/tb.mjs check` and fix every error.
10. Reply with the path, the number of action items, and a two-line summary.
