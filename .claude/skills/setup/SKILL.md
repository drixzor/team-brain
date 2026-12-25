---
name: setup
description: First-run onboarding for a new team-brain workspace. Use when the user says "set me up", "set up this workspace", "configure this", "I just cloned this", or when team-brain.config.json has "configured": false. Interviews the user, then writes the config, tailors AGENTS.md, enables the guard hook and creates their first project.
---

# Workspace setup

You turn a freshly cloned template into *this team's* workspace. Interview first, change files
second, and show the user what you changed. Keep it conversational: ask a few questions at a
time, not a form.

## Rules

- Read `AGENTS.md`, `team-brain.config.json` and `docs/CONVENTIONS.md` first.
- **Never invent answers.** If the user skips a question, keep the default and say so.
- **Never write secrets** (passwords, tokens, keys) into any file, including `.env.example`.
  Credentials go in `.env` (gitignored) or in `rclone config`, entered by the user themselves.
- Do not commit or push. The user decides when.
- Additive and reversible: edit only `team-brain.config.json`, `AGENTS.md`, `.env.example`
  comments and the files named below.

## Interview

Ask these, grouped in two or three messages:

1. **Who and what.** Team or workspace name? What do you call a unit of work (project, client,
   case, matter, account, campaign) and the outside party (client, customer, patient, partner)?
2. **Which AI tools does the team use?** (Claude Code, Cursor, Copilot, Codex, Windsurf…)
   `AGENTS.md` serves all of them natively except where a pointer file exists; offer to delete
   the pointer files for tools nobody uses.
3. **Heavy files.** Do you work with large files (video, design sources, big PDFs, scans)? If yes:
   where should they live (S3, Backblaze B2, Google Drive, Dropbox, Nextcloud, SFTP, a shared
   drive…)? Is rclone installed and is a remote configured (`rclone listremotes`)?
4. **Restricted material.** Is there material only some people may see (pricing, contracts,
   invoices, payroll, medical or legal files)? If yes: who owns it, and where should it live
   instead (a second private repo, a vault, a restricted drive)? Read `docs/ACCESS.md` to the
   user in two sentences, including the honest limits, before they decide.
5. **Existing material.** Is there an existing repo or folder to bring in? If yes, stop and
   hand over to the `adopt` skill after finishing setup.
6. **First project.** Name of the first real project and its client, if any.

## Apply (after the interview)

1. Edit `team-brain.config.json`:
   - `workspace.name`, `workspace.projectNoun`, `workspace.counterpartyNoun` from their words.
   - `storage.remote` (an existing `rclone listremotes` name, no trailing colon), `storage.basePath`.
   - `restricted.enabled`, and adjust `restricted.nameWords` to their vocabulary.
   - `"configured": true`.
2. In `AGENTS.md`, replace the blockquote under the title (the "First run" notice) with a short
   **Workspace profile** section: workspace name, the user's terms for project/client, which
   tools are in use, where heavy files and restricted material live. Facts only, no secrets.
3. Delete pointer files for tools the team does not use (only if they said so).
4. If they use remote storage: walk them through `docs/STORAGE-PROVIDERS.md` for their provider
   (the user enters any credentials themselves), then run `node tools/tb.mjs storage test` and,
   with their OK, `--write`. Fix what it reports before moving on.
5. `node tools/tb.mjs hooks install` to enable the pre-commit guard.
6. `node tools/tb.mjs new-project <slug> --name "…" --client "…"` for the first project.
7. Offer to remove the demo project (`rm -r projects/acme-example`). Do it only on a yes.
8. Run `node tools/tb.mjs check` and `node --test`; fix anything you broke.

## Finish

Reply with: what you configured (a short list), anything left for the human (installing
rclone, entering credentials, creating the private repo for restricted files), and the one
command to try next, for example `node tools/tb.mjs new-meeting <project> kickoff`. Do not
paste file contents back.
