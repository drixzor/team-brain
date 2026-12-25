---
title: "Conventions"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [conventions, naming, layout]
---

# Conventions

The human reference behind `AGENTS.md`. `AGENTS.md` is the terse, AI-facing rule list; this
file explains the reasoning. If they ever disagree, `AGENTS.md` wins for the rule and this file
wins for the explanation. Report the drift.

## Why these conventions exist

Agents are fast and literal. Left alone they will invent file names, bury decisions in chat and
commit whatever is nearby. A **deterministic layout** removes the guesswork: for any piece of
content there is exactly one correct place and one correct name, so an agent (or a new hire) can
file it correctly without asking, and anything that reads the workspace later can find it without
fuzzy search.

## 1. Repository structure

```
workspace/
├── AGENTS.md              # canonical rules for every AI tool
├── CLAUDE.md              # → @AGENTS.md
├── .cursor/rules/         # Cursor pointer
├── .github/               # Copilot pointer, CI
├── .gemini/, .aider.conf.yml  # opt-in pointers for Gemini CLI and Aider
├── .claude/skills/        # agent skills: setup, meeting, adopt
├── docs/                  # reference docs (this folder)
├── _templates/            # blank starting points (never hold real data)
├── projects/              # one folder per project: the bulk of the repo
├── tools/                 # the tb CLI (check, scaffold, assets)
├── tests/
└── team-brain.config.json # workspace settings
```

`_templates/` is not content. Copy from it; never edit a template to hold real data.

## 2. Per-project layout

```
projects/{project-slug}/
├── README.md        # type: project
├── meetings/        # YYYY-MM-DD-{topic}.md
├── notes/           # internal, not client-facing
├── reports/         # written deliverables
├── deliverables/    # finished outputs (PDF, decks, exports)
└── assets/
    ├── assets.json  # manifest of heavy files in remote storage (committed)
    └── thumbs/      # small thumbnails only (committed)
```

Everything else under `assets/` is gitignored on purpose.

`tb new-project <slug>` creates the skeleton and is safe to re-run: it only adds what is
missing and never overwrites.

## 3. Naming

| Entity | Rule | Good | Bad |
|---|---|---|---|
| Project folder | kebab-case | `acme-example` | `Acme Example`, `Acme_Example` |
| File | kebab-case | `brand-audit.md` | `Brand Audit.md`, `brandAudit.md` |
| Time-ordered file | `YYYY-MM-DD-` prefix | `2026-01-12-kickoff.md` | `jan-12-kickoff.md` |
| Meeting | `YYYY-MM-DD-{topic}.md` in `meetings/` | `2026-01-12-kickoff.md` | `kickoff-notes.md` |
| Versions | none: git is the history | `pitch-deck.pdf` | `pitch-deck-v2-FINAL.pdf` |

`README.md`, `LICENSE`, `.gitkeep` and `assets.json` are exempt from the kebab-case rule.
One document per file: don't bundle unrelated meetings or reports.

## 4. Front-matter

Every markdown document starts with it. Fields, types and the closed `type:` vocabulary are in
`docs/METADATA-SCHEMA.md`. Minimum for a generic doc: `title`, `type`, `project`, `date`, `status`.

## 5. Where content goes

| Content | Destination |
|---|---|
| Meeting record | `projects/{p}/meetings/YYYY-MM-DD-{topic}.md` (`type: meeting-notes`) |
| Internal note | `projects/{p}/notes/{slug}.md` (`type: note`) |
| Report | `projects/{p}/reports/{slug}.md` (`type: report`) |
| Finished output | `projects/{p}/deliverables/{slug}.{pdf,html}` |
| Heavy file | `projects/{p}/assets/`, then `tb assets push {p}` |
| Thumbnail | `projects/{p}/assets/thumbs/{slug}.png` |
| Action item | inside its meeting file, or a standalone `type: action-item` file |

## 6. Additive adoption and legacy content

Rules apply to **new** content. Existing content is grandfathered, never bulk-renamed, so
relative links and history stay intact. `tb check --update-baseline` records today's violations
in `.tb-baseline.json`; from then on only *new* violations fail. Remove entries as you fix files.

## 7. Heavy files

Never commit a file over `conventions.maxFileSizeMB` (default 5 MB) or any raw image, video or
design source. The workflow is **drop → push → commit the manifest**; see `docs/STORAGE.md`.
