---
title: "{{Log Title}}"
type: note
project: {{project-slug}}
date: {{YYYY-MM-DD}}
status: draft
tags: [experiment]
owner:
---
<!-- COPY, don't edit in place. Target: projects/{{project-slug}}/notes/{{slug}}.md -->

# {{Log Title}}

## Goal

{{What this run tests, tied to a hypothesis.}}

## Setup

- Code / version: {{commit or tag}}
- Data: {{assets.json path}} (checksum {{sha256 prefix}})
- Parameters: {{values}}
- Environment: {{machine, libraries}}

## What happened

{{Observations first, interpretation second.}}

## Result

| Measure | Value | Baseline |
|---|---|---|
| {{metric}} | {{value}} | {{value}} |

## What this does not show

{{Limits, confounders, what would make you distrust it.}}

## Next

- {{Follow-up run or change}}
