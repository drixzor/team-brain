// Heavy-asset offload. Git keeps the manifest + thumbnails; rclone moves the bytes.
//   push: look at the remote first, upload only to an empty path (never overwrites), verify with `rclone check`, record in assets.json
//   pull: `rclone copy --ignore-existing` (never overwrites local files)
// Any rclone backend works. Nothing here ever deletes, moves or syncs.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep, dirname } from 'node:path';
import { parseFrontMatter } from './frontmatter.mjs';

const SKIP = new Set(['assets.json', '.DS_Store', '.gitkeep', 'Thumbs.db']);
const FIELD_ORDER = ['slug', 'file', 'remote_path', 'share_url', 'size_bytes', 'sha256', 'thumb', 'tags', 'state', 'origin', 'uploaded_by'];

export function loadEnvFile(root) {
  const f = join(root, '.env');
  const env = {};
  if (!existsSync(f)) return env;
  for (const raw of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    env[line.slice(0, i).trim()] = v;
  }
  return env;
}

export function rclone(args, opts = {}) {
  return spawnSync('rclone', args, { encoding: 'utf8', maxBuffer: 1 << 26, ...opts });
}

export function rcloneAvailable() {
  const r = rclone(['version']);
  return !r.error && r.status === 0;
}

/** Env vars that define the remote on the fly from .env (WebDAV), so no secret is ever written to a config file by us. */
export function remoteEnv(config, dotenv) {
  const name = config.storage.remote;
  const base = { ...process.env };
  if (dotenv.TB_WEBDAV_URL && dotenv.TB_USER && dotenv.TB_PASSWORD) {
    if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`storage.remote "${name}" must use only letters, digits and underscores when it is defined from .env.`);
    const ob = rclone(['obscure', '-'], { input: dotenv.TB_PASSWORD });
    if (ob.status !== 0) throw new Error('rclone obscure failed: ' + (ob.stderr || '').trim());
    const P = `RCLONE_CONFIG_${name.toUpperCase()}_`;
    Object.assign(base, {
      [`${P}TYPE`]: 'webdav', [`${P}URL`]: dotenv.TB_WEBDAV_URL, [`${P}VENDOR`]: dotenv.TB_WEBDAV_VENDOR || 'other',
      [`${P}USER`]: dotenv.TB_USER, [`${P}PASS`]: ob.stdout.trim(),
    });
  }
  return base;
}

export function projectStorageFolder(root, slug) {
  const readme = join(root, 'projects', slug, 'README.md');
  if (existsSync(readme)) {
    const { data } = parseFrontMatter(readFileSync(readme, 'utf8'));
    const v = data?.storage_folder;
    if (typeof v === 'string' && v.trim()) return { folder: v.trim().replace(/^\/+|\/+$/g, ''), fallback: false };
  }
  return { folder: slug, fallback: true };
}

export function remoteDir(config, folder) {
  const s = config.storage;
  return `${s.remote}:${[s.basePath, folder, s.assetsSubfolder].filter(Boolean).join('/')}`;
}

function sha256(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

function listAssets(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      if (SKIP.has(name)) continue;
      const full = join(d, name);
      const rel = relative(dir, full).split(sep).join('/');
      if (rel === 'thumbs' || rel.startsWith('thumbs/')) continue;
      statSync(full).isDirectory() ? walk(full) : out.push(rel);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out.sort();
}

export function readManifest(file, slug) {
  if (!existsSync(file)) return { project: slug, assets: [] };
  const m = JSON.parse(readFileSync(file, 'utf8'));
  m.assets ??= [];
  return m;
}

export function writeManifest(file, manifest) {
  const ordered = {
    ...manifest,
    assets: [...manifest.assets]
      .sort((a, b) => a.file.localeCompare(b.file))
      .map((a) => {
        const o = {};
        for (const k of FIELD_ORDER) if (k in a) o[k] = a[k];
        for (const k of Object.keys(a).sort()) if (!(k in o)) o[k] = a[k];
        return o;
      }),
  };
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(ordered, null, 2) + '\n');
  renameSync(tmp, file);
}

function restrictedName(config, rel) {
  if (!config.restricted.enabled) return null;
  const tokens = rel.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return config.restricted.nameWords.find((w) => tokens.includes(w) || tokens.includes(`${w}s`)) ?? null;
}

export async function pushAssets({ root, config, slug, dryRun = false, log = console.log }) {
  const projectDir = join(root, 'projects', slug);
  if (!existsSync(projectDir)) throw new Error(`projects/${slug}/ does not exist.`);
  const assetsDir = join(projectDir, 'assets');
  const manifestFile = join(assetsDir, 'assets.json');
  const manifest = readManifest(manifestFile, slug);
  const { folder, fallback } = projectStorageFolder(root, slug);
  const dest = remoteDir(config, folder);
  if (fallback) log(`note: no storage_folder in projects/${slug}/README.md, using the slug "${slug}" as the remote folder.`);

  const files = listAssets(assetsDir);
  const summary = { uploaded: [], reconciled: [], skipped: [], conflicts: [], held: [], failed: [] };
  const plan = [];
  for (const rel of files) {
    const hit = restrictedName(config, rel);
    if (hit) { summary.held.push({ file: rel, reason: `name contains "${hit}"` }); continue; }
    const key = `assets/${rel}`;
    const rec = manifest.assets.find((a) => a.file === key);
    const hash = await sha256(join(assetsDir, rel));
    if (rec && rec.state === 'verified' && rec.sha256 === hash) { summary.skipped.push(rel); continue; }
    if (rec && rec.state === 'verified' && rec.sha256 !== hash) { summary.conflicts.push({ file: rel, reason: 'changed since it was uploaded; refusing to overwrite the remote copy. Rename the file to upload it as a new asset.' }); continue; }
    plan.push({ rel, key, hash });
  }

  if (dryRun || plan.length === 0) {
    for (const p of plan) log(`would upload  assets/${p.rel}  →  ${dest}/${p.rel}`);
    return { ...summary, planned: plan.map((p) => p.rel), dest, dryRun };
  }

  if (!rcloneAvailable()) throw new Error('rclone is not installed. Install it from https://rclone.org/install/ (see docs/STORAGE.md).');
  const env = remoteEnv(config, loadEnvFile(root));
  const who = process.env.GITHUB_ACTOR || process.env.USER || process.env.USERNAME || 'unknown';

  for (const { rel, key, hash } of plan) {
    const local = join(assetsDir, rel);
    const remote = `${dest}/${rel}`;
    const tmp = mkdtempSync(join(tmpdir(), 'tb-check-'));
    let verified = false;
    let alreadyThere = false;
    try {
      const list = join(tmp, 'files.txt');
      writeFileSync(list, rel + '\n');
      const check = () => rclone(['check', assetsDir, dest, '--one-way', '--files-from-raw', list], { env }).status === 0;

      // Look before writing. `rclone copyto --immutable` does NOT protect an existing file (verified against
      // rclone 1.60: it overwrites and exits 0), so the remote is inspected first and only an empty path is written.
      if (check()) { verified = true; alreadyThere = true; } // an identical copy is already there
      else {
        const ls = rclone(['lsf', '--files-only', dest, '--files-from-raw', list], { env });
        const missingDir = ls.status === 3; // rclone: "directory not found"
        if (ls.status !== 0 && !missingDir) { summary.failed.push({ file: rel, reason: (ls.stderr || '').trim().split('\n').slice(-1)[0] || 'could not list the remote' }); continue; }
        if (!missingDir && ls.stdout.trim()) { summary.conflicts.push({ file: rel, reason: 'a different file already exists at that remote path; left untouched.' }); continue; }
        // --ignore-existing is a second layer: if someone creates the file between the look and the write, it is kept.
        const up = rclone(['copyto', '--ignore-existing', local, remote], { env });
        if (up.status !== 0) { summary.failed.push({ file: rel, reason: (up.stderr || '').trim().split('\n').slice(-1)[0] || 'rclone copyto failed' }); continue; }
        verified = check();
      }
    } finally { rmSync(tmp, { recursive: true, force: true }); }

    const record = {
      slug: rel.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'asset',
      file: key, remote_path: `${dest.split(':').slice(1).join(':')}/${rel}`, share_url: '',
      size_bytes: statSync(local).size, sha256: hash, thumb: null, tags: [],
      state: verified ? 'verified' : 'pushed', origin: alreadyThere ? 'reconciled' : 'upload', uploaded_by: who,
    };
    const i = manifest.assets.findIndex((a) => a.file === key);
    if (i >= 0) manifest.assets[i] = { ...manifest.assets[i], ...record }; else manifest.assets.push(record);
    writeManifest(manifestFile, manifest); // after every file, so an interrupted run loses nothing
    (alreadyThere ? summary.reconciled : summary.uploaded).push({ file: rel, state: record.state });
  }
  return { ...summary, dest, dryRun: false };
}

export function pullAssets({ root, config, slug, log = console.log }) {
  const projectDir = join(root, 'projects', slug);
  if (!existsSync(projectDir)) throw new Error(`projects/${slug}/ does not exist.`);
  if (!rcloneAvailable()) throw new Error('rclone is not installed. Install it from https://rclone.org/install/ (see docs/STORAGE.md).');
  const { folder } = projectStorageFolder(root, slug);
  const src = remoteDir(config, folder);
  const dst = join(projectDir, 'assets');
  mkdirSync(dst, { recursive: true });
  log(`Pulling ${src} → projects/${slug}/assets/ (never overwrites local files)`);
  const r = rclone(['copy', '--ignore-existing', '--exclude', 'assets.json', '--progress', src, dst], { env: remoteEnv(config, loadEnvFile(root)), stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error('rclone copy failed.');
  return { src, dst };
}

export function assetStatus({ root, slug }) {
  const assetsDir = join(root, 'projects', slug, 'assets');
  const manifest = readManifest(join(assetsDir, 'assets.json'), slug);
  const local = listAssets(assetsDir);
  const recorded = new Set(manifest.assets.map((a) => a.file));
  const byState = {};
  for (const a of manifest.assets) byState[a.state] = (byState[a.state] ?? 0) + 1;
  return { recorded: manifest.assets.length, byState, notYetPushed: local.filter((r) => !recorded.has(`assets/${r}`)) };
}
