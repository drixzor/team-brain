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
- Agent skills: `setup`, `meeting`, `adopt`.
- Fictional demo project `projects/acme-example`.
