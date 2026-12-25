---
title: "Adopting team-brain with existing material"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [adoption, migration]
---

# Adopting team-brain with existing material

You almost certainly already have documents somewhere: a shared drive, a Notion export, an old
repo, a folder named `FINAL_v3`. You do not need to clean it first. Adoption is **additive and
reversible**: copy in, leave the originals alone.

## The fast path

Open the workspace in your AI tool and say **"adopt my existing files from `<folder>`"**. The
`adopt` skill (`.claude/skills/adopt/`) will inventory the folder, propose a mapping for your
approval, copy approved files into `projects/`, add front-matter, and baseline whatever cannot
be fixed yet.

## By hand

1. **Pick projects.** One folder per client, case, product or account. Choose a kebab-case slug.
2. **Create skeletons:** `node tools/tb.mjs new-project <slug> --name "…" --client "…"`.
3. **Copy, don't move.** Markdown to `notes/`, `reports/` or `meetings/` (rename meetings to
   `YYYY-MM-DD-topic.md`). Finished PDFs and decks to `deliverables/`.
4. **Add front-matter** to each markdown file (`title`, `type`, `project`, `date`, `status`).
   Dates can come from the file's modified time or from git history.
5. **Heavy files** (over 5 MB or raw media) go in `projects/<slug>/assets/`, then
   `tb assets push <slug>`. Never commit them.
6. **Baseline the rest.** `node tools/tb.mjs check --update-baseline` records every existing
   violation in `.tb-baseline.json`. From now on only *new* problems fail, so the conventions
   apply to new work immediately while old content is grandfathered.
7. **Burn the baseline down** over time: fix a file, delete its line.

## Restricted material found along the way

Pricing, contracts, invoices, payroll and similar files should not be copied into the shared
repo. Leave them where they are, or move them to wherever you decided in `docs/ACCESS.md`.

## Ground rules for agents

Never delete or modify the source material; never open personal files you were not pointed at;
never copy credentials. The `adopt` skill enforces these.
