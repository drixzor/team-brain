---
title: "Vertical packs"
type: doc
project: internal
date: 2026-12-25
status: active
---

# Vertical packs

A pack tunes the workspace for a line of work: its vocabulary, the words that should never reach git, a few
templates and a section of rules for the AI. A pack is **data only**: no code, and it can never change the
front-matter schema, the `type:` vocabulary or the action-item ids. Those are the contract that every tool and
every agent relies on.

```bash
node tools/tb.mjs pack list
node tools/tb.mjs pack apply law --dry-run     # show what would change
node tools/tb.mjs pack apply law               # do it
node tools/tb.mjs new-doc my-matter research-memo first-question --title "Limitation period"
# or, when creating a workspace:
npx github:drixzor/team-brain init my-firm --pack law
```

Applying a pack is safe to repeat. It sets `workspace.projectNoun` / `counterpartyNoun`, **adds** restricted
words (never removes any) and turns the restricted-name guard on, copies the pack's templates into `_templates/`
(never overwriting one of the same name), and adds or refreshes one marked section in `AGENTS.md`. Git is your
undo: `git diff` shows exactly what a pack changed.

## Included

| Pack | Vocabulary | Templates | Also restricted |
|---|---|---|---|
| `agency` | project / client | `creative-brief`, `content-calendar`, `approval-log` | sow, estimate, margin, timesheet |
| `consulting` | engagement / client | `engagement-charter`, `weekly-status`, `decision-log` | sow, msa, margin, timesheet |
| `law` | matter / client | `matter-intake`, `chronology`, `research-memo` | privileged, privilege, settlement, billing, msa, witness |
| `research` | study / collaborator | `research-question`, `experiment-log`, `literature-note` | consent, participant, pii, irb, transcript |

The folder is always `projects/<slug>/`, whatever the pack calls it. Only the words the AI uses with you
change. The packs are starting points written from general practice, not professional standards: read the
section a pack adds to `AGENTS.md` and edit it to match how your firm actually works. The **law** pack is a
filing structure only. It is not legal advice and it does not make anything privileged or compliant.

A restricted word is a filename token (`settlement-strategy.md`), so a legitimate file can trip it. Add that
path to `restricted.allow` in `team-brain.config.json`; see [`ACCESS.md`](ACCESS.md) for the limits of this guard.

## Write a pack

Packs live in `packs/<name>/` (kebab-case):

```
packs/<name>/
├── pack.json        # name, title, description, workspace nouns, restrictedWords
├── ADDENDUM.md      # the AGENTS.md section; starts with "## Pack: …"
└── _templates/      # 1+ templates
```

```json
{
  "name": "studio",
  "title": "Photo studio",
  "description": "Shot lists and delivery logs.",
  "workspace": { "projectNoun": "shoot", "counterpartyNoun": "client" },
  "restrictedWords": ["model-release", "invoice"]
}
```

Rules, all enforced by `tests/packs.test.mjs` (run `npm test`; a pack that breaks one cannot be merged):

1. Every template's `type:` is one of the closed vocabulary (`meeting-notes`, `note`, `report`, `doc`,
   `action-item`, `project`), and `project: {{project-slug}}`.
2. Every template carries `Target: projects/{{project-slug}}/<notes|reports|deliverables>/{{slug}}.md` in its
   authoring comment, so `tb new-doc` knows where it goes.
3. Placeholders: `{{project-slug}}`, `{{slug}}`, `{{YYYY-MM-DD}}`, `{{Project Name}}`, `{{Client Name}}` are
   filled by the tool; any `{{… Title}}` takes `--title`. Anything else is a fill-in for a person or an agent,
   and `tb check` warns until it is replaced.
4. A restricted word is **one lowercase token**. The pack must not add words that block ordinary work.
5. The `ADDENDUM.md` says when to use each template and what the AI must never do (invent sources, state an
   approval without a record, put restricted material in shared files). Do not copy prices, rates or
   commercial terms into a template.
6. Applying the pack twice changes nothing the second time, and a document made from each template passes
   `tb check --strict` once its fill-ins are replaced.

Open a pull request with the new folder. A pack for a line of work you actually do is worth more than a
generic one.
