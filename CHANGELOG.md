# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/) and the project uses semantic versioning.
The front-matter schema and action-item id scheme are part of the public contract.

## [0.2.0] - Unreleased

### Added
- `tb init [dir]`: scaffold a workspace anywhere, also via `npx github:drixzor/team-brain init`. Never overwrites; `--example`, `--name`, `--pack`, `--dry-run`.
- Read-only workspace index with `tb find`, `tb actions`, `tb recent`, and a zero-dependency MCP server (`tools/mcp.mjs`, `tb mcp`) with six tools. Client configs for Claude Code, Cursor and Gemini CLI. Restricted files are never indexed or served. See `docs/MCP.md`.
- Vertical packs (`agency`, `consulting`, `law`, `research`), `tb pack list|apply`, `tb new-doc`, and contract tests every pack must pass. See `docs/PACKS.md`.
- `tb export actions` (json, csv, md, ics, github-issues) and `tb digest`, all offline. See `docs/INTEGRATIONS.md`.
- `tb ui`: read-only local dashboard (home, projects, action items, recent, weekly digest, document view, `Ctrl/Cmd+K` search; light and dark). Localhost-only, Host-header check, GET-only, strict CSP, no external requests, never serves restricted files. See `docs/UI.md`. Demo GIF and screenshots use a fictional showcase workspace (`docs/assets/src/showcase.mjs`).
- Conformance suite (`conformance/`, `npm run conformance`): seven scenarios, deterministic file graders, an agent runner, and built-in `reference` and `noop` agents. See `docs/CONFORMANCE.md`.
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
