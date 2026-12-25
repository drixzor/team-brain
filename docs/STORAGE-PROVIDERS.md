---
title: "Storage providers: connect your cloud"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [storage, rclone, providers, setup]
---

# Storage providers: connect your cloud

team-brain stores heavy files through [rclone](https://rclone.org), which speaks to 70+ storage
systems. You connect **once per machine**, point the workspace at the remote, and test it:

```bash
rclone config                        # 1. create a remote (answers per provider below)
# 2. edit team-brain.config.json → "storage": { "remote": "<name>", "basePath": "<see below>" }
node tools/tb.mjs storage test       # 3. read-only check: can we connect and list?
node tools/tb.mjs storage test --write   # 4. optional: upload, read back and remove one tiny probe file
```

`tb storage test` tells you exactly which step failed (rclone missing, remote not found,
credentials rejected, network, wrong bucket) and what to do about it.

> **The authoritative reference is rclone's own docs.** Prompts and OAuth flows change between
> versions; the links below are the source of truth. This page tells you what to *put in
> team-brain* once the remote exists, and the gotchas that bite first.

## The one rule that differs: `basePath`

Files land at `{remote}:{basePath}/{project folder}/assets/…`.

- **Folder-based** storage (Drive, Dropbox, OneDrive, Nextcloud, SFTP, local): `basePath` is a
  folder, e.g. `"Projects"`.
- **Bucket-based** storage (S3, Backblaze B2, Cloudflare R2, Wasabi, MinIO): `basePath` **must
  start with a bucket name**, e.g. `"my-company-files/Projects"`. The bucket must already exist.

## Quick chooser

| You already use… | Pick | Notes |
|---|---|---|
| AWS | **S3** | Most flexible; use a key limited to one bucket |
| Cheapest big storage | **Backblaze B2** / **Cloudflare R2** (no egress fees) / **Wasabi** | Bucket-based |
| Google Workspace | **Google Drive** | Nice for non-technical teammates; see the scope gotcha |
| Dropbox / OneDrive | **Dropbox** / **OneDrive** | OAuth login in a browser |
| Self-hosted | **Nextcloud** (WebDAV), **MinIO**, **SFTP** | Full control |
| A NAS or shared drive | **local** | A mounted folder; no cloud account |

## Amazon S3 (and S3-compatible)

rclone docs: <https://rclone.org/s3/>. In `rclone config` choose storage `s3`, then your provider
(`AWS`, `Cloudflare`, `Wasabi`, `Minio`, `DigitalOcean`…), enter the key pair, region and (for
non-AWS providers) the endpoint.

```json
"storage": { "remote": "s3team", "basePath": "my-company-files/Projects", "assetsSubfolder": "assets" }
```

- Create an IAM user or API token with access to **one bucket only**, never your root account.
- Cloudflare R2: endpoint `https://<account-id>.r2.cloudflarestorage.com`, region `auto`.
- `tb storage test` listing the *root* may fail on keys without "list all buckets"; that is fine,
  the base-path listing is what counts.

## Backblaze B2

rclone docs: <https://rclone.org/b2/>. Storage `b2`; `account` is the **Key ID**, `key` is the
**Application Key**. Create an application key restricted to a single bucket.

```json
"storage": { "remote": "b2team", "basePath": "my-bucket-name/Projects", "assetsSubfolder": "assets" }
```

## Google Drive

rclone docs: <https://rclone.org/drive/>. Storage `drive`; a browser window opens for sign-in.

```json
"storage": { "remote": "gdrive", "basePath": "Projects", "assetsSubfolder": "assets" }
```

- rclone recommends creating **your own OAuth client ID** for reliable speed and quotas; the
  docs walk through it.
- **Scope gotcha:** the narrow `drive.file` scope only lets rclone see files *it* created, so a
  teammate's separately configured remote may not see your uploads. If several people share
  the folder, choose the full `drive` scope (rclone's config offers the choice).
- Shared drives: set `team_drive` in the remote (the config wizard asks).

## Dropbox

rclone docs: <https://rclone.org/dropbox/>. Storage `dropbox`; browser sign-in.

```json
"storage": { "remote": "dropbox", "basePath": "Projects", "assetsSubfolder": "assets" }
```

If rclone uses an "App folder" app, `basePath` is relative to that folder.

## Microsoft OneDrive

rclone docs: <https://rclone.org/onedrive/>. Storage `onedrive`; browser sign-in, then pick
personal, business or SharePoint.

```json
"storage": { "remote": "onedrive", "basePath": "Projects", "assetsSubfolder": "assets" }
```

## Nextcloud / WebDAV

rclone docs: <https://rclone.org/webdav/>. Two ways:

**A. Through `rclone config`:** storage `webdav`, vendor `nextcloud`, URL
`https://your-host/remote.php/dav/files/<user>/`. Use an **app password** (Nextcloud → Settings →
Security), not your login password.

**B. From `.env`**, with no rclone config at all: copy `.env.example` to `.env` and fill in
`TB_WEBDAV_URL`, `TB_USER`, `TB_PASSWORD`. team-brain builds the remote in memory from these
and never writes the password to disk. Keep `storage.remote` to letters, digits and underscores
(for example `teamstorage`).

```json
"storage": { "remote": "teamstorage", "basePath": "Projects", "assetsSubfolder": "assets" }
```

## SFTP

rclone docs: <https://rclone.org/sftp/>. Storage `sftp`; host, user and either `key_file` or an
SSH agent. `basePath` is a directory on the server, for example `"/srv/team/Projects"`.

## A local or network folder (no cloud)

rclone docs: <https://rclone.org/local/>. Storage `local`. Useful for a NAS, a mounted share or
trying team-brain out.

```json
"storage": { "remote": "nas", "basePath": "/mnt/team-share/Projects", "assetsSubfolder": "assets" }
```

## Troubleshooting

| `tb storage test` says | Usually means |
|---|---|
| `rclone is installed` ✗ | Install it from <https://rclone.org/install/> and open a new terminal |
| `remote "x" is configured` ✗ | The name in `storage.remote` is not in `rclone listremotes` |
| Credentials were rejected | Wrong or expired key; for OAuth remotes run `rclone config reconnect <remote>:` |
| Could not reach the server | Network, proxy or wrong endpoint URL |
| basePath must start with a bucket | S3-style remote with a `basePath` that is not `bucket/prefix` |

For anything else, run the underlying command yourself, for example
`rclone lsf --max-depth 1 <remote>:<basePath>`, and read rclone's error.
