---
title: "Storage: heavy assets in remote storage"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [storage, rclone, assets]
---

# Storage: keeping git light

Git is excellent for text and terrible for big binaries: every version of every large file
stays in history forever and bloats every clone. So the workspace splits the difference.

- **Git holds** markdown, the per-project `assets/assets.json` manifest, and small thumbnails.
- **Remote storage holds** full-resolution images, video, design sources (`.psd`, `.ai`,
  `.aep`, `.blend`…), large PDFs, archives, and anything over `conventions.maxFileSizeMB`.

team-brain uses [rclone](https://rclone.org), so **any backend it supports works**: Amazon S3,
Backblaze B2, Cloudflare R2, Google Drive, Dropbox, OneDrive, Nextcloud/WebDAV, SFTP, Azure,
or a plain local/network folder.

## Everyday workflow: drop → push → commit

1. **Drop** heavy files into `projects/{project}/assets/`. That path is gitignored, so they
   cannot be committed by accident.
2. **Push**: tell your AI tool "push assets for {project}", or run
   `node tools/tb.mjs assets push {project}` (add `--dry-run` to see the plan). For each file:
   - **look first**: if a different file already sits at that remote path it is reported as a conflict and
     left untouched; an identical one is simply recorded. Only an empty path is written, with
     `rclone copyto --ignore-existing` as a second layer. (rclone's `--immutable` flag is deliberately not
     relied on: it does not protect single files on all versions);
   - **verify** with `rclone check`: only then is it recorded `state: verified`;
   - **record** it in `projects/{project}/assets/assets.json` (path, size, SHA-256, who, when).
3. **Commit** the manifest and any thumbnails.

On another machine: "pull assets for {project}" / `tb assets pull {project}` downloads the
project's remote assets, **never overwriting local files**. `tb assets status {project}` shows
what is recorded versus still waiting.

### Safety properties

- Nothing is ever deleted, moved or `sync`ed. Only `copyto --ignore-existing` and `copy --ignore-existing`. The single exception is
  `tb storage test --write`, which removes the one probe file it just created.
- A file that changed locally after it was verified is **not** re-uploaded over the remote copy;
  it is reported as a conflict. Rename it to upload it as a new asset.
- Files whose names match a restricted word (see `docs/ACCESS.md`) are held back, never uploaded
  to the shared location.
- `verified` is only as strong as the backend: rclone compares checksums when the remote and
  local share a hash type, and falls back to file size otherwise. For critical files run
  `rclone check --download <local> <remote>` yourself.

## One-time setup (per machine)

1. **Install rclone**: `brew install rclone` (macOS), `winget install Rclone.Rclone`
   (Windows), or `curl https://rclone.org/install.sh | sudo bash` (Linux). Check with `rclone version`.
2. **Create a remote**, either way:
   - *Recommended:* run `rclone config`, create a remote, and put its name in
     `team-brain.config.json` as `storage.remote`. Credentials stay in rclone's own config.
   - *WebDAV from `.env`:* `cp .env.example .env`, fill `TB_WEBDAV_URL`, `TB_USER`,
     `TB_PASSWORD`. `tb` builds the remote on the fly from environment variables and never writes
     the password to disk. Remote names used this way must be letters, digits and underscores.
3. **Test the connection:** `node tools/tb.mjs storage test` (read-only), or add `--write` to also
   upload, read back and remove one tiny probe file. Provider-specific setup, `basePath` rules
   and gotchas: `docs/STORAGE-PROVIDERS.md`.
4. **Map projects to folders.** Remote path = `{remote}:{storage.basePath}/{storage_folder}/{storage.assetsSubfolder}`,
   where `storage_folder` is the field in the project's README front-matter (the slug if blank).

`.env` is gitignored and must never be committed; `tb check` also scans for common key formats.

## Team practice

Use a dedicated storage account or service user with access only to this workspace's folder,
and an app password or scoped key rather than a personal login. Store the credential in your
team's password manager.
