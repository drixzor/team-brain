# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/) and the project uses semantic versioning.
The front-matter schema and action-item id scheme are part of the public contract.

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
