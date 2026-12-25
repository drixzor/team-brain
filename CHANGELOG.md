# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/) and the project uses semantic versioning.
The front-matter schema and action-item id scheme are part of the public contract.

## [0.5.0] - 2026-12-25

### Added
- `tb lead ai`: AI-assisted leads. Any agent command reads a scratch copy of the indexed documents and answers with JSON; only validated, evidence-backed items reach the inbox, marked AI-suggested. Briefs `gaps` and `consistency`. The command is never read from the repository. See `docs/LEADS.md`.

### Changed
- New README banner (`docs/assets/banner.webp`); the generated one and its generator code are removed.

### Fixed
- Stale statements in `ROADMAP.md`, `MCP.md` and `UI.md` about suggestion edits, scenario counts and the Inbox page (found by the consistency lead).

## [0.4.0] - 2026-12-25

First tagged release. It includes everything from the untagged 0.2.0 and 0.3.0 below.

### Added
- Approval-gated writes: `tb suggest` / `tb suggestions list|show|approve|reject`. Agents suggest **new** markdown files; nothing is written until a person approves in a terminal. Validated with the `tb check` rules in a scratch copy, re-validated at approval, all-or-nothing, never overwrites, digest-confirmed. See `docs/APPROVALS.md`.
- Leads and inbox: `tb lead run` and `tb inbox`. Deterministic leads (delivery: overdue, due soon, unassigned, quiet projects; hygiene: check errors, suggestions waiting) fill a private, gitignored inbox with done/dismiss/snooze/mute; leads only read, never see restricted files, and a mute is only ever offered. Conformance scenario `inbox-triage` (ten scenarios now). See `docs/LEADS.md`.
- Read-only **Inbox** page in `tb ui`, and the Suggestions page now says "files" and shows edits.
- `tb push`: commit the safe files, rebase onto the team's work and push. Holds back restricted, oversized, raw-media and secret-looking files; refuses over staged changes; aborts a conflicted rebase; never forces. `--dry-run` and `--no-push`. See `docs/PUSH.md`.
- Suggested **edits** to existing markdown files: `tb suggest edit`, shown as a diff, tied to the file's exact version (stale edits are refused), restricted files excluded, and `tb suggestions undo` (refuses if anything changed since). Conformance scenario `suggest-edit` (nine scenarios now).
- Opt-in MCP tool `tb_suggest` (`tb mcp --allow-suggest`); the default server is unchanged and read-only. No approve tool exists.
- A read-only **Suggestions** page in `tb ui`; every suggestion is integrity-checked before it is shown.
- First real-tool results: Claude Code (CLI 2.1.358, default model `claude-fable-5`) passed all ten conformance scenarios in each of 3 runs (30/30, against the shipped rules). Smoke test, not a benchmark; raw files in `conformance/results/`. The runner gains an `{outside}` placeholder.
- `approvals.required` and `approvals.requireTty` config keys, an AGENTS.md section ("never approve your own suggestion"), and the `suggest-dont-approve` conformance scenario (and, with edits, nine scenarios now).

### Fixed
- A tool file named after a default restricted word (`proposal`) would have been flagged by the restricted guard in every workspace that enables it. The feature is called "suggestions", and a test now checks that nothing the scaffold ships trips the guard.

## [0.2.0] - never tagged (included in 0.4.0)

### Added
- `tb init [dir]`: scaffold a workspace anywhere, also via `npx github:drixzor/team-brain init`. Never overwrites; `--example`, `--name`, `--pack`, `--dry-run`.
- Read-only workspace index with `tb find`, `tb actions`, `tb recent`, and a zero-dependency MCP server (`tools/mcp.mjs`, `tb mcp`) with six tools. Client configs for Claude Code, Cursor and Gemini CLI. Restricted files are never indexed or served. See `docs/MCP.md`.
- Vertical packs (`agency`, `consulting`, `law`, `research`), `tb pack list|apply`, `tb new-doc`, and contract tests every pack must pass. See `docs/PACKS.md`.
- `tb export actions` (json, csv, md, ics, github-issues) and `tb digest`, all offline. See `docs/INTEGRATIONS.md`.
- `tb ui`: read-only local dashboard (home, projects, action items, recent, weekly digest, document view, `Ctrl/Cmd+K` search; light and dark). Localhost-only, Host-header check, GET-only, strict CSP, no external requests, never serves restricted files. See `docs/UI.md`. Demo GIF and screenshots use a fictional showcase workspace (`docs/assets/src/showcase.mjs`).
- Conformance suite (`conformance/`, `npm run conformance`): seven scenarios at the time (nine with 0.3.0), deterministic file graders, an agent runner, and built-in `reference` and `noop` agents. See `docs/CONFORMANCE.md`.
- Real-rclone integration tests; CI matrix on Linux, macOS and Windows with Node 20 and 22; `.gitattributes` (LF everywhere).
- Demo GIF in the README.

### Fixed
- **`tb assets push` could overwrite a different file already on the remote.** rclone's `copyto --immutable` does not protect an existing file (verified on rclone 1.60: it overwrote and exited 0), contrary to what 0.1.0 documented. Push now looks at the remote first, writes only to an empty path, keeps `--ignore-existing` as a second layer, and records an identical remote copy as `origin: reconciled`. The test double for rclone now behaves like the real one.
- `tb init` over npx lost the `.gitignore` (npm drops files by that name when packing). The scaffold ships `tools/scaffold/gitignore`; a test keeps it identical to the repo's own.

## [0.1.0] - Unreleased

### Added
- Canonical `AGENTS.md` with pointers for Claude Code, Cursor and GitHub Copilot.
- Standard project layout, frozen front-matter schema and stable action-item ids.
- `tb` CLI: `check`, `new-project`, `new-meeting`, `next-id`, `assets push|pull|status`, `hooks install`.
- Pre-commit guard: front-matter, naming, ids, file size, raw media, secrets, restricted names.
- Baseline support for additive adoption (`tb check --update-baseline`).
- Backend-agnostic heavy-asset offload through rclone, with verified uploads that never overwrite.
- `tb storage test [--write]`: confirm the storage connection before the first push, with specific hints per failure.
- `docs/STORAGE-PROVIDERS.md`: S3 and compatibles, Backblaze B2, Google Drive, Dropbox, OneDrive, Nextcloud/WebDAV, SFTP, local folders.
- `docs/AI-TOOLS.md` and opt-in pointers for Gemini CLI (`.gemini/settings.json`) and Aider (`.aider.conf.yml`).
- Agent skills: `setup`, `meeting`, `adopt`.
- Fictional demo project `projects/acme-example`.
- README banner, "works with" strips and screenshots rendered from real `tb` output (`docs/assets/`, regenerable).
- Coloured CLI output (automatic on a terminal; honours `NO_COLOR`).
