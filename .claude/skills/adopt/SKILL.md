---
name: adopt
description: Bring an existing messy folder, repo, Notion/Drive export or wiki into this workspace's structure without breaking anything. Use when the user says "import my existing docs", "migrate my files", "organise what I already have", or points at a folder of existing material.
---

# Adopt existing material

The principle is **additive and reversible**. You copy; you do not move, rename or delete the
originals. Read `docs/ADOPTING.md` before you start.

## Phases

1. **Inventory (read-only).** Ask for the source folder. List it (names, sizes, types only; do
   not open personal or sensitive files). Report counts by type, the biggest files, and obvious
   candidates for projects.
2. **Propose a mapping.** A table: source path → `projects/<slug>/<meetings|notes|reports|deliverables|assets>/<kebab-name>`.
   Include what you would *skip* and why (duplicates, temp files, restricted material).
   **Wait for approval**: the user may change slugs and skip lines.
3. **Copy approved items.** Markdown gets front-matter added (`title` from the first heading
   or file name, `type`, `project`, `date` from the file's own date or git history, `status:
   draft`). Heavy files (>5 MB or raw media) go to `projects/<slug>/assets/` for
   `tb assets push`, never into git.
4. **Grandfather the rest.** Anything that cannot be fixed now stays as-is:
   `node tools/tb.mjs check --update-baseline` records current violations so only *new* ones fail.
5. **Verify.** `node tools/tb.mjs check`; report errors, warnings, baselined count.
6. **Hand back** a short summary and the list of things left for a human (restricted files to
   relocate, files that need a decision). Do not commit unless asked.

## Never

- Delete, move or overwrite the source material.
- Open or upload personal files you were not pointed at.
- Copy secrets, credentials, or restricted material into the repo. Flag them to the user instead.
