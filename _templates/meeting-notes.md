---
title: "{{Client Name}} — {{Meeting Topic}}"
type: meeting-notes
project: {{project-slug}}
client: "{{Client Name}}"
date: {{YYYY-MM-DD}}
status: active
tags: []
attendees: [{{name1}}, {{name2}}]
---
<!--
COPY, don't edit in place.
Target: projects/{{project-slug}}/meetings/{{YYYY-MM-DD}}-{{slug}}.md
`tb new-meeting {{project-slug}} {{slug}}` does the copy and allocates the action-item id.
-->

# {{Client Name}} — {{Meeting Topic}}

## Attendees

- {{name1}}
- {{name2}}

## Discussion

{{What was discussed. Factual and skimmable.}}

## Decisions

- {{Decision, and why.}}

## Action items

Keep the human table and one machine-readable block per item in sync.
Ids are stable: never regenerate them. `tb next-id` gives the next free one.

| ID | Task | Assignee | Due | Priority | Status |
|---|---|---|---|---|---|
| AI-{{YYYY-MM-DD}}-001 | {{task}} | {{assignee}} | {{YYYY-MM-DD}} | medium | pending |

```yaml
id: AI-{{YYYY-MM-DD}}-001
type: action-item
title: "{{task}}"
status: pending
assignee: {{assignee}}
due: {{YYYY-MM-DD}}
priority: medium
project: {{project-slug}}
client: "{{Client Name}}"
source-meeting: projects/{{project-slug}}/meetings/{{YYYY-MM-DD}}-{{slug}}.md
```
