# Copilot instructions

See `AGENTS.md` at the repo root for the full, canonical rules. Copilot has no import
mechanism, so the most critical rules are repeated here.

- One project = one folder under `projects/{project-slug}/`.
- kebab-case for all new files and folders; ISO-8601 dates (`2026-09-02-kickoff.md`).
- Every markdown doc starts with YAML front-matter as the literal first bytes of the file.
  Schema: `docs/METADATA-SCHEMA.md`.
- Never commit files over 5 MB, or any raw image, video or design source. Use
  `node tools/tb.mjs assets push {project}` and record them in `assets/assets.json`.
- Additive changes only: do not move, rename or bulk-reorganise existing files.
- Meeting records go in `projects/{project}/meetings/YYYY-MM-DD-{topic}.md`; action items
  carry stable ids `AI-YYYY-MM-DD-NNN` (`node tools/tb.mjs next-id`).
- Never commit secrets. Run `node tools/tb.mjs check` before finishing.
