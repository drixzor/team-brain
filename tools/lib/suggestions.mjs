// Approval-gated writes. An agent (or anyone) PROPOSES new markdown files; a person APPROVES them.
//
// Design, kept deliberately small so it cannot become a second way to break the additive-only rule:
//   - a suggestion can only CREATE new .md files. It can never overwrite, rename or delete anything.
//   - paths must stay inside the checked folders (conventions.checkPaths), with no "..", no dot-folders, no symlinks.
//   - the content is validated with the same linter as everything else (front-matter, names, ids, secrets,
//     restricted names), in a scratch copy, so a rejected suggestion never touches the workspace.
//   - approving re-validates at that moment (another file may have claimed an action-item id since), checks the
//     suggestion was not edited after it was created, and writes all files or none.
//   - suggestions live in .team-brain/suggestions/ (gitignored state, never in the shared repo).
// Suggestion files are DATA written by an agent: anything that displays them must treat them as untrusted text.
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, renameSync, unlinkSync, lstatSync, mkdtempSync, rmSync, copyFileSync, statSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { runCheck } from './check.mjs';
import { listFiles } from './files.mjs';
import { parseFrontMatter } from './frontmatter.mjs';

export const MAX_FILES = 20;
export const MAX_BYTES = 200 * 1024;
const ID = /^S-[0-9a-f]{8}$/;
export const suggestionsDir = (root) => join(root, '.team-brain', 'suggestions');
const fileOf = (root, id) => join(suggestionsDir(root), `${id}.json`);

export const digestOf = (ops) => createHash('sha256').update(JSON.stringify([...ops].sort((a, b) => a.path.localeCompare(b.path)).map((o) => ({ op: o.op, path: o.path, content: o.content })))).digest('hex');
export const shortDigest = (d) => d.slice(0, 12);

/** Why a path is not allowed, or null. Pure string rules; filesystem rules are checked separately. */
export function pathProblem(path, config) {
  if (typeof path !== 'string' || !path) return 'path must be a non-empty string';
  if (/[\0\\]/.test(path)) return 'path must use forward slashes and contain no control characters';
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) return 'path must be relative to the workspace';
  const segs = path.split('/');
  if (segs.some((s) => s === '' || s === '.' || s === '..')) return 'path must be normalised (no "..", ".", or empty parts)';
  if (segs.some((s) => s.startsWith('.'))) return 'path must not go through hidden files or folders';
  if (!/\.md$/i.test(path)) return 'only markdown (.md) files can be suggested';
  const roots = config.conventions.checkPaths;
  if (!roots.some((r) => path.startsWith(`${r}/`))) return `path must be inside one of: ${roots.join(', ')}`;
  return null;
}

/** All problems with a set of operations against the CURRENT workspace. Errors block; warnings are kept. */
export function validateOps(root, config, ops) {
  const problems = [];
  const err = (path, rule, message) => problems.push({ severity: 'error', path, rule, message });
  if (!Array.isArray(ops) || ops.length === 0) { err('', 'suggestion/empty', 'a suggestion needs at least one file'); return problems; }
  if (ops.length > MAX_FILES) { err('', 'suggestion/too-many', `at most ${MAX_FILES} files per suggestion (got ${ops.length})`); return problems; }
  const seen = new Set();
  const good = [];
  for (const o of ops) {
    const p = o?.path;
    if (o?.op !== 'create') { err(p ?? '', 'suggestion/op', 'the only operation allowed is "create" (suggestions never overwrite, rename or delete)'); continue; }
    const bad = pathProblem(p, config);
    if (bad) { err(String(p ?? ''), 'suggestion/path', bad); continue; }
    if (seen.has(p)) { err(p, 'suggestion/duplicate', 'the same path appears twice'); continue; }
    seen.add(p);
    if (typeof o.content !== 'string') { err(p, 'suggestion/content', 'content must be text'); continue; }
    if (o.content.includes('\0')) { err(p, 'suggestion/content', 'content must be text (found a NUL byte)'); continue; }
    if (Buffer.byteLength(o.content, 'utf8') > MAX_BYTES) { err(p, 'suggestion/size', `content is over ${MAX_BYTES / 1024} KB; suggestions are for text, not heavy files`); continue; }
    // filesystem rules: never overwrite, never write through a symlink
    let cur = root, blocked = false;
    for (const seg of p.split('/')) {
      cur = join(cur, seg);
      if (!existsSync(cur)) break;
      if (lstatSync(cur).isSymbolicLink()) { err(p, 'suggestion/symlink', `"${seg}" is a symlink; refusing to write through it`); blocked = true; break; }
    }
    if (blocked) continue;
    if (existsSync(join(root, p))) { err(p, 'suggestion/exists', 'this file already exists; suggestions only add new files and never overwrite'); continue; }
    const fm = parseFrontMatter(o.content).data;
    if (fm?.access === 'restricted') { err(p, 'suggestion/restricted', 'restricted material cannot go through a suggestion; a person adds it directly (docs/ACCESS.md)'); continue; }
    good.push(o);
  }
  if (problems.some((x) => x.severity === 'error') || !good.length) return problems;

  // The real linter, on a scratch copy: existing markdown + the suggested files.
  const tmp = mkdtempSync(join(tmpdir(), 'tb-suggestion-'));
  try {
    for (const f of listFiles(root)) {
      if (!/\.md$/i.test(f) || !config.conventions.checkPaths.some((r) => f.startsWith(`${r}/`))) continue;
      try { if (statSync(join(root, f)).size > 1 << 20) continue; mkdirSync(dirname(join(tmp, f)), { recursive: true }); copyFileSync(join(root, f), join(tmp, f)); } catch { /* unreadable: skip */ }
    }
    if (existsSync(join(root, '.gitignore'))) copyFileSync(join(root, '.gitignore'), join(tmp, '.gitignore'));
    for (const o of good) { mkdirSync(dirname(join(tmp, o.path)), { recursive: true }); writeFileSync(join(tmp, o.path), o.content); }
    execFileSync('git', ['init', '-q'], { cwd: tmp, stdio: 'ignore' });
    const mine = new Set(good.map((o) => o.path));
    for (const v of runCheck(tmp, config, {}).violations) {
      if (mine.has(v.file)) problems.push({ severity: v.severity === 'error' ? 'error' : 'warning', path: v.file, rule: v.rule, message: v.message });
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  return problems;
}

const writeJson = (file, obj) => { mkdirSync(dirname(file), { recursive: true }); const t = `${file}.${process.pid}.tmp`; writeFileSync(t, JSON.stringify(obj, null, 2) + '\n'); renameSync(t, file); };

/** Create a suggestion. Returns { ok, suggestion?, problems }. Nothing is saved when there is an error. */
export function suggest(root, config, { title, by, ops }) {
  const clean = Array.isArray(ops) ? ops.map((o) => ({ op: o?.op ?? 'create', path: o?.path, content: o?.content })) : ops;
  const problems = validateOps(root, config, clean);
  if (problems.some((p) => p.severity === 'error')) return { ok: false, problems };
  const id = `S-${randomBytes(4).toString('hex')}`;
  const suggestion = { id, version: 1, title: String(title || `Add ${clean.length} file(s)`).slice(0, 200), by: String(by || 'unknown').slice(0, 80),
    createdAt: new Date().toISOString(), status: 'pending', digest: digestOf(clean), ops: clean, warnings: problems };
  writeJson(fileOf(root, id), suggestion);
  return { ok: true, suggestion, problems };
}

export function getSuggestion(root, id) {
  if (!ID.test(String(id))) return null;
  try { const p = JSON.parse(readFileSync(fileOf(root, id), 'utf8')); return p && p.id === id ? p : null; } catch { return null; }
}

export function listSuggestions(root, { status } = {}) {
  const d = suggestionsDir(root);
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((n) => /^S-[0-9a-f]{8}\.json$/.test(n)).map((n) => getSuggestion(root, n.slice(0, -5))).filter(Boolean)
    .filter((p) => !status || p.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Apply a pending suggestion: re-validate now, refuse if it was edited, write every file or none. */
export function approve(root, config, id, { digest, by } = {}) {
  const p = getSuggestion(root, id);
  if (!p) return { ok: false, error: `no suggestion ${id}` };
  if (p.status !== 'pending') return { ok: false, error: `suggestion ${id} is already ${p.status}` };
  if (digestOf(p.ops) !== p.digest) return { ok: false, error: 'the suggestion file was modified after it was created; reject it and ask for a new one' };
  if (digest !== undefined && !(String(digest).length >= 8 && p.digest.startsWith(String(digest)))) return { ok: false, error: 'the digest does not match: you are not approving what you reviewed' };
  const problems = validateOps(root, config, p.ops);
  if (problems.some((x) => x.severity === 'error')) return { ok: false, error: 'the suggestion no longer passes validation (the workspace changed since it was made)', problems };
  const created = [];
  try {
    for (const o of p.ops) {
      const abs = join(root, o.path);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, o.content, { flag: 'wx' }); // 'wx': fails rather than overwrite
      created.push(abs);
    }
  } catch (e) {
    for (const f of created) { try { unlinkSync(f); } catch { /* best effort */ } }
    return { ok: false, error: `nothing was written: ${e.message}` };
  }
  writeJson(fileOf(root, id), { ...p, status: 'applied', appliedAt: new Date().toISOString(), appliedBy: String(by || 'unknown').slice(0, 80) });
  return { ok: true, applied: p.ops.map((o) => o.path), problems };
}

export function reject(root, id, { reason, by } = {}) {
  const p = getSuggestion(root, id);
  if (!p) return { ok: false, error: `no suggestion ${id}` };
  if (p.status !== 'pending') return { ok: false, error: `suggestion ${id} is already ${p.status}` };
  writeJson(fileOf(root, id), { ...p, status: 'rejected', rejectedAt: new Date().toISOString(), rejectedBy: String(by || 'unknown').slice(0, 80), reason: String(reason || '').slice(0, 500) });
  return { ok: true };
}

/** Safe to show in a viewer: unmodified since it was made, paths still legal, nothing restricted. Never trust the file on disk. */
export function viewable(config, p) {
  try {
    if (!p || !Array.isArray(p.ops) || digestOf(p.ops) !== p.digest) return false;
    for (const o of p.ops) {
      if (o.op !== 'create' || pathProblem(o.path, config) || typeof o.content !== 'string') return false;
      if (parseFrontMatter(o.content).data?.access === 'restricted') return false;
      if (config.restricted.enabled && !config.restricted.allow.includes(o.path)) {
        const tokens = o.path.toLowerCase().split(/[^a-z0-9]+/);
        if (config.restricted.nameWords.some((w) => tokens.includes(w) || tokens.includes(`${w}s`))) return false;
      }
    }
    return true;
  } catch { return false; }
}
