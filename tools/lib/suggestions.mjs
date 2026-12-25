// Approval-gated writes. An agent (or anyone) SUGGESTS changes to markdown files; a person APPROVES them.
//
// Two operations, both deliberately narrow:
//   create  a NEW .md file. Never overwrites.
//   edit    new full content for an EXISTING .md file, tied to the exact version it was made against (sha256 of the
//           file at suggestion time). If the file has changed since, approval is refused: the suggestion is stale.
// There is no delete and no rename. Everything else follows from these rules:
//   - paths stay inside the checked folders (conventions.checkPaths), no "..", no dot-folders, no symlinks.
//   - the content is validated with the same linter as everything else (front-matter, names, ids, secrets, restricted
//     names), in a scratch copy, so a refused suggestion never touches the workspace. For an edit, only violations the
//     edit INTRODUCES count, so grandfathered files with old problems can still be fixed.
//   - restricted material can neither be suggested nor edited through this path, and is never shown.
//   - approving re-validates at that moment, checks the file was not edited after it was created, and writes every file
//     or none (edits are atomic renames; any failure rolls back what was already written).
//   - an applied suggestion can be undone, but only while every file is still exactly as the suggestion left it, so an
//     undo can never discard someone's later work. Undo restores an edited file and removes a file the suggestion created.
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
import { unifiedDiff } from './diff.mjs';

export const MAX_FILES = 20;
export const MAX_BYTES = 200 * 1024;
const MAX_EDIT_TARGET = 1 << 20;
const ID = /^S-[0-9a-f]{8}$/;
export const suggestionsDir = (root) => join(root, '.team-brain', 'suggestions');
const fileOf = (root, id) => join(suggestionsDir(root), `${id}.json`);

const sha = (text) => createHash('sha256').update(text).digest('hex');
export const digestOf = (ops) => sha(JSON.stringify([...ops].sort((a, b) => a.path.localeCompare(b.path)).map((o) => ({ op: o.op, path: o.path, content: o.content, base: o.base }))));
export const shortDigest = (d) => d.slice(0, 12);

const restrictedName = (config, rel) => {
  if (!config.restricted.enabled || config.restricted.allow.includes(rel)) return false;
  const tokens = rel.toLowerCase().split(/[^a-z0-9]+/);
  return config.restricted.nameWords.some((w) => tokens.includes(w) || tokens.includes(`${w}s`));
};
const isRestrictedText = (config, rel, text) => restrictedName(config, rel) || parseFrontMatter(text).data?.access === 'restricted';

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

/** The text of an existing, regular, non-symlinked file under root, or { error }. */
function readTarget(root, p) {
  let cur = root;
  for (const seg of p.split('/')) {
    cur = join(cur, seg);
    if (!existsSync(cur)) return { missing: true };
    if (lstatSync(cur).isSymbolicLink()) return { error: `"${seg}" is a symlink; refusing to write through it`, rule: 'suggestion/symlink' };
  }
  const st = statSync(cur);
  if (!st.isFile()) return { error: 'this is not a regular file', rule: 'suggestion/path' };
  if (st.size > MAX_EDIT_TARGET) return { error: 'this file is too large to edit through a suggestion (over 1 MB)', rule: 'suggestion/size' };
  const text = readFileSync(cur, 'utf8');
  if (text.includes('\0')) return { error: 'this file is not text', rule: 'suggestion/content' };
  return { text };
}

/** All problems with a set of operations against the CURRENT workspace. Errors block; warnings are kept. */
export function validateOps(root, config, ops) {
  const problems = [];
  const err = (path, rule, message) => problems.push({ severity: 'error', path, rule, message });
  if (!Array.isArray(ops) || ops.length === 0) { err('', 'suggestion/empty', 'a suggestion needs at least one file'); return problems; }
  if (ops.length > MAX_FILES) { err('', 'suggestion/too-many', `at most ${MAX_FILES} files per suggestion (got ${ops.length})`); return problems; }
  const seen = new Set();
  const good = [];
  const before = new Map(); // edit path -> current text
  for (const o of ops) {
    const p = o?.path;
    if (o?.op !== 'create' && o?.op !== 'edit') { err(p ?? '', 'suggestion/op', 'the only operations allowed are "create" and "edit" (suggestions never rename or delete)'); continue; }
    const bad = pathProblem(p, config);
    if (bad) { err(String(p ?? ''), 'suggestion/path', bad); continue; }
    if (seen.has(p)) { err(p, 'suggestion/duplicate', 'the same path appears twice'); continue; }
    seen.add(p);
    if (typeof o.content !== 'string') { err(p, 'suggestion/content', 'content must be text'); continue; }
    if (o.content.includes('\0')) { err(p, 'suggestion/content', 'content must be text (found a NUL byte)'); continue; }
    if (Buffer.byteLength(o.content, 'utf8') > MAX_BYTES) { err(p, 'suggestion/size', `content is over ${MAX_BYTES / 1024} KB; suggestions are for text, not heavy files`); continue; }
    if (parseFrontMatter(o.content).data?.access === 'restricted') { err(p, 'suggestion/restricted', 'restricted material cannot go through a suggestion; a person handles it directly (docs/ACCESS.md)'); continue; }
    const t = readTarget(root, p);
    if (t.error) { err(p, t.rule, t.error); continue; }
    if (o.op === 'create') {
      if (!t.missing) { err(p, 'suggestion/exists', 'this file already exists; to change it, suggest an edit (tb suggest edit)'); continue; }
    } else {
      if (t.missing) { err(p, 'suggestion/missing', 'this file does not exist; to add a new file, suggest a create'); continue; }
      if (isRestrictedText(config, p, t.text)) { err(p, 'suggestion/restricted', 'restricted material cannot be edited through a suggestion; a person handles it directly (docs/ACCESS.md)'); continue; }
      if (o.base !== undefined && o.base !== sha(t.text)) { err(p, 'suggestion/stale', 'this file has changed since the edit was suggested; ask for a new suggestion made against the current version'); continue; }
      if (o.content === t.text) { err(p, 'suggestion/no-change', 'the new content is identical to the current file'); continue; }
      before.set(p, t.text);
    }
    good.push(o);
  }
  if (problems.some((x) => x.severity === 'error') || !good.length) return problems;

  // The real linter, on a scratch copy: existing markdown, then the suggested changes applied on top.
  const tmp = mkdtempSync(join(tmpdir(), 'tb-suggestion-'));
  const violationsFor = () => runCheck(tmp, config, {}).violations;
  const key = (v) => `${v.file}|${v.rule}|${v.message}`;
  try {
    for (const f of listFiles(root)) {
      if (!/\.md$/i.test(f) || !config.conventions.checkPaths.some((r) => f.startsWith(`${r}/`))) continue;
      try { if (statSync(join(root, f)).size > 1 << 20) continue; mkdirSync(dirname(join(tmp, f)), { recursive: true }); copyFileSync(join(root, f), join(tmp, f)); } catch { /* unreadable: skip */ }
    }
    if (existsSync(join(root, '.gitignore'))) copyFileSync(join(root, '.gitignore'), join(tmp, '.gitignore'));
    execFileSync('git', ['init', '-q'], { cwd: tmp, stdio: 'ignore' });
    const already = new Set(before.size ? violationsFor().map(key) : []); // problems an edited file ALREADY had
    for (const o of good) { mkdirSync(dirname(join(tmp, o.path)), { recursive: true }); writeFileSync(join(tmp, o.path), o.content); }
    const mine = new Set(good.map((o) => o.path));
    for (const v of violationsFor()) {
      if (!mine.has(v.file) || already.has(key(v))) continue;
      problems.push({ severity: v.severity === 'error' ? 'error' : 'warning', path: v.file, rule: v.rule, message: v.message });
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  return problems;
}

const writeJson = (file, obj) => { mkdirSync(dirname(file), { recursive: true }); const t = `${file}.${process.pid}.tmp`; writeFileSync(t, JSON.stringify(obj, null, 2) + '\n'); renameSync(t, file); };
const replaceFile = (abs, text) => { const t = `${abs}.tbtmp-${process.pid}`; writeFileSync(t, text); try { renameSync(t, abs); } catch (e) { try { unlinkSync(t); } catch { /* best effort */ } throw e; } };

/** Create a suggestion. Returns { ok, suggestion?, problems }. Nothing is saved when there is an error. */
export function suggest(root, config, { title, by, ops }) {
  const clean = Array.isArray(ops) ? ops.map((o) => {
    const op = o?.op ?? 'create';
    const out = { op, path: o?.path, content: o?.content };
    if (op === 'edit' && typeof o?.path === 'string' && !pathProblem(o.path, config)) { const t = readTarget(root, o.path); if (t.text !== undefined) out.base = sha(t.text); }
    return out;
  }) : ops;
  const problems = validateOps(root, config, clean);
  if (problems.some((p) => p.severity === 'error')) return { ok: false, problems };
  const id = `S-${randomBytes(4).toString('hex')}`;
  const n = clean.length, e = clean.filter((o) => o.op === 'edit').length;
  const suggestion = { id, version: 2, title: String(title || (e ? `Change ${e} file(s)${n > e ? `, add ${n - e}` : ''}` : `Add ${n} file(s)`)).slice(0, 200), by: String(by || 'unknown').slice(0, 80),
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

/** What each operation would change, as text a person can read. Edits are diffed against the file as it is NOW. */
export function describeChanges(root, config, s) {
  return s.ops.map((o) => {
    if (o.op === 'create') return { op: 'create', path: o.path, diff: o.content.split('\n').map((l) => `+${l}`).join('\n') };
    const t = readTarget(root, o.path);
    if (t.text === undefined) return { op: 'edit', path: o.path, diff: '', note: t.missing ? 'the file no longer exists' : t.error };
    if (isRestrictedText(config, o.path, t.text)) return { op: 'edit', path: o.path, diff: '', note: 'restricted file: its contents are not shown' };
    return { op: 'edit', path: o.path, diff: unifiedDiff(t.text, o.content, o.path), stale: o.base !== sha(t.text) };
  });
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
  const done = []; // for rollback: { abs, before } (before === null: the file was created)
  const record = [];
  try {
    for (const o of p.ops) {
      const abs = join(root, o.path);
      if (o.op === 'create') {
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, o.content, { flag: 'wx' }); // 'wx': fails rather than overwrite
        done.push({ abs, before: null }); record.push({ op: 'create', path: o.path, before: null, beforeSha: null, afterSha: sha(o.content) });
      } else {
        const cur = readFileSync(abs, 'utf8');
        if (sha(cur) !== o.base) throw new Error(`${o.path} changed while approving`);
        replaceFile(abs, o.content);
        done.push({ abs, before: cur }); record.push({ op: 'edit', path: o.path, before: cur, beforeSha: sha(cur), afterSha: sha(o.content) });
      }
    }
  } catch (e) {
    for (const d of done.reverse()) { try { d.before === null ? unlinkSync(d.abs) : replaceFile(d.abs, d.before); } catch { /* best effort */ } }
    return { ok: false, error: `nothing was written: ${e.message}` };
  }
  writeJson(fileOf(root, id), { ...p, status: 'applied', appliedAt: new Date().toISOString(), appliedBy: String(by || 'unknown').slice(0, 80), applied: record });
  return { ok: true, applied: p.ops.map((o) => o.path), problems };
}

/** What undoing an applied suggestion would do, or why it cannot be done. */
export function undoPlan(root, config, id) {
  const p = getSuggestion(root, id);
  if (!p) return { ok: false, error: `no suggestion ${id}` };
  if (p.status !== 'applied' || !Array.isArray(p.applied)) return { ok: false, error: `suggestion ${id} is ${p.status}; only an applied suggestion can be undone` };
  const entries = [];
  for (const a of p.applied) {
    if (pathProblem(a.path, config)) return { ok: false, error: `the record names an unexpected path (${a.path}); not undoing` };
    const t = readTarget(root, String(a.path));
    if (t.text === undefined) return { ok: false, error: `${a.path} is missing or unreadable now; nothing was changed` };
    if (sha(t.text) !== a.afterSha) return { ok: false, error: `${a.path} has changed since the suggestion was applied; undoing would discard later work. Nothing was changed. Undo it by hand if you are sure.` };
    if (a.op === 'edit' && sha(a.before ?? '') !== a.beforeSha) return { ok: false, error: `the saved copy of ${a.path} was modified; not undoing` };
    entries.push({ op: a.op, path: a.path, current: t.text, before: a.before, diff: a.op === 'edit' ? unifiedDiff(t.text, a.before, a.path) : t.text.split('\n').map((l) => `-${l}`).join('\n') });
  }
  const digest = sha(JSON.stringify(p.applied.map((a) => [a.op, a.path, a.beforeSha, a.afterSha])));
  return { ok: true, id, entries, digest };
}

export function undo(root, config, id, { digest, by } = {}) {
  const plan = undoPlan(root, config, id);
  if (!plan.ok) return plan;
  if (digest !== undefined && !(String(digest).length >= 8 && plan.digest.startsWith(String(digest)))) return { ok: false, error: 'the digest does not match: you are not undoing what you reviewed' };
  const done = [];
  try {
    for (const e of plan.entries) {
      const abs = join(root, e.path);
      if (e.op === 'edit') { replaceFile(abs, e.before); done.push({ abs, restore: e.current }); } else { unlinkSync(abs); done.push({ abs, restore: e.current, recreate: true }); }
    }
  } catch (err) {
    for (const d of done.reverse()) { try { d.recreate ? writeFileSync(d.abs, d.restore, { flag: 'wx' }) : replaceFile(d.abs, d.restore); } catch { /* best effort */ } }
    return { ok: false, error: `nothing was undone: ${err.message}` };
  }
  const p = getSuggestion(root, id);
  writeJson(fileOf(root, id), { ...p, status: 'undone', undoneAt: new Date().toISOString(), undoneBy: String(by || 'unknown').slice(0, 80) });
  return { ok: true, restored: plan.entries.map((e) => e.path) };
}

export function reject(root, id, { reason, by } = {}) {
  const p = getSuggestion(root, id);
  if (!p) return { ok: false, error: `no suggestion ${id}` };
  if (p.status !== 'pending') return { ok: false, error: `suggestion ${id} is already ${p.status}` };
  writeJson(fileOf(root, id), { ...p, status: 'rejected', rejectedAt: new Date().toISOString(), rejectedBy: String(by || 'unknown').slice(0, 80), reason: String(reason || '').slice(0, 500) });
  return { ok: true };
}

/** Safe to show in a viewer: unmodified since it was made, paths still legal, nothing restricted. Never trust the file on disk. */
export function viewable(root, config, p) {
  try {
    if (!p || !Array.isArray(p.ops) || digestOf(p.ops) !== p.digest) return false;
    for (const o of p.ops) {
      if ((o.op !== 'create' && o.op !== 'edit') || pathProblem(o.path, config) || typeof o.content !== 'string') return false;
      if (parseFrontMatter(o.content).data?.access === 'restricted' || restrictedName(config, o.path)) return false;
      if (o.op === 'edit') { const t = readTarget(root, o.path); if (t.text !== undefined && isRestrictedText(config, o.path, t.text)) return false; }
    }
    return true;
  } catch { return false; }
}
