// The shared workspace index behind `tb find`, `tb actions`, `tb recent` and the MCP server.
// Read-only, in memory, rebuilt from the files on demand (a workspace is small; no database, no cache on disk).
//
// Restricted material is never indexed: files with `access: restricted`, and (when restricted.enabled) files
// whose name contains a restricted word. Nothing here can serve a file that is not in the index.
import { readFileSync, statSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { listFiles } from './files.mjs';
import { parseFrontMatter, parseYamlLines } from './frontmatter.mjs';

const MAX_BYTES = 1 << 20;
const OPEN = ['pending', 'in-progress'];
const SLUG_RE = /^projects\/([^/]+)\//;

const asString = (v) => (v == null ? '' : String(v));
const asList = (v) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : []);

function isRestrictedByName(rel, config) {
  if (!config.restricted.enabled || config.restricted.allow.includes(rel)) return false;
  const tokens = basename(rel).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return config.restricted.nameWords.some((w) => tokens.includes(w) || tokens.includes(`${w}s`));
}

export function buildIndex(root, config) {
  const roots = config.conventions.checkPaths;
  const docs = [];
  const actions = new Map();
  let excluded = 0;

  for (const rel of listFiles(root)) {
    if (!/\.md$/i.test(rel) || rel.startsWith('docs/assets/') || !roots.some((r) => rel === r || rel.startsWith(`${r}/`))) continue;
    const abs = join(root, rel);
    let st, text;
    try { st = statSync(abs); if (st.size > MAX_BYTES) continue; text = readFileSync(abs, 'utf8'); } catch { continue; }
    const { data, body } = parseFrontMatter(text);
    if (isRestrictedByName(rel, config) || data?.access === 'restricted') { excluded++; continue; }

    const slug = SLUG_RE.exec(rel)?.[1] ?? null;
    const doc = {
      path: rel,
      project: slug ?? (data?.project ? String(data.project) : null),
      type: asString(data?.type),
      title: asString(data?.title) || basename(rel, '.md'),
      date: asString(data?.date),
      status: asString(data?.status),
      tags: asList(data?.tags),
      client: asString(data?.client),
      mtime: st.mtimeMs,
      body,
    };
    docs.push(doc);

    // Action items are only defined under projects/ (same rule as `tb check`).
    if (!slug) continue;
    const blocks = [];
    if (data?.type === 'action-item') blocks.push(data);
    for (const m of body.matchAll(/```ya?ml\r?\n([\s\S]*?)```/g)) {
      const d = parseYamlLines(m[1].split(/\r?\n/));
      if (d.type === 'action-item') blocks.push(d);
    }
    for (const d of blocks) {
      const id = asString(d.id);
      if (!id) continue;
      const item = {
        id, title: asString(d.title), status: asString(d.status) || 'pending', assignee: asString(d.assignee),
        due: asString(d.due), priority: asString(d.priority) || 'medium', project: asString(d.project) || slug,
        client: asString(d.client), source: asString(d['source-meeting']) || rel, file: rel,
      };
      if (actions.has(id)) actions.get(id).duplicate = true; else actions.set(id, item);
    }
  }
  return { root, config, docs, actions: [...actions.values()], excluded };
}

const tokens = (q) => asString(q).toLowerCase().split(/[^\p{L}\p{N}_-]+/u).filter(Boolean);

/** AND search over title, tags, path and body. Title hits weigh most. Newer documents win ties. */
export function search(index, query, { project, type, limit = 10 } = {}) {
  const toks = tokens(query);
  if (!toks.length) return [];
  const out = [];
  for (const d of index.docs) {
    if (project && d.project !== project) continue;
    if (type && d.type !== type) continue;
    const title = d.title.toLowerCase(), tags = d.tags.join(' ').toLowerCase(), path = d.path.toLowerCase(), body = d.body.toLowerCase();
    let score = 0, all = true;
    for (const t of toks) {
      const inTitle = title.includes(t), inTags = tags.includes(t), inPath = path.includes(t);
      const hits = body.split(t).length - 1;
      if (!inTitle && !inTags && !inPath && !hits) { all = false; break; }
      score += (inTitle ? 5 : 0) + (inTags ? 3 : 0) + (inPath ? 2 : 0) + Math.min(hits, 5);
    }
    if (!all) continue;
    out.push({ path: d.path, title: d.title, type: d.type, project: d.project, date: d.date, status: d.status, score, snippet: snippet(d.body, toks) });
  }
  out.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.path.localeCompare(b.path));
  return out.slice(0, Math.max(1, Math.min(limit, 50)));
}

function snippet(body, toks) {
  const lower = body.toLowerCase();
  let at = -1;
  for (const t of toks) { const i = lower.indexOf(t); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0) return body.trim().split('\n').find((l) => l.trim() && !l.startsWith('#'))?.slice(0, 160) ?? '';
  const from = Math.max(0, at - 70), to = Math.min(body.length, at + 110);
  return `${from > 0 ? '…' : ''}${body.slice(from, to).replace(/\s+/g, ' ').trim()}${to < body.length ? '…' : ''}`;
}

export function listProjects(index) {
  const by = new Map();
  for (const d of index.docs) {
    if (!d.project || !SLUG_RE.test(d.path)) continue;
    if (!by.has(d.project)) by.set(d.project, { slug: d.project, name: d.project, client: '', status: '', docs: 0, openActions: 0, lastActivity: '' });
    const p = by.get(d.project);
    p.docs++;
    if (d.path === `projects/${d.project}/README.md`) { p.name = d.title; p.client = d.client; p.status = d.status; }
    if (d.date && d.date > p.lastActivity) p.lastActivity = d.date;
  }
  for (const a of index.actions) if (OPEN.includes(a.status) && by.has(a.project)) by.get(a.project).openActions++;
  return [...by.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}

export function projectOverview(index, slug) {
  const proj = listProjects(index).find((p) => p.slug === slug);
  if (!proj) return null;
  const docs = index.docs.filter((d) => d.path.startsWith(`projects/${slug}/`));
  const readme = docs.find((d) => d.path === `projects/${slug}/README.md`);
  const byType = {};
  for (const d of docs) byType[d.type || 'untyped'] = (byType[d.type || 'untyped'] ?? 0) + 1;
  const manifest = join(index.root, 'projects', slug, 'assets', 'assets.json');
  let assets = null;
  if (existsSync(manifest)) {
    try {
      const m = JSON.parse(readFileSync(manifest, 'utf8'));
      const states = {};
      for (const a of m.assets ?? []) states[a.state] = (states[a.state] ?? 0) + 1;
      assets = { total: (m.assets ?? []).length, byState: states };
    } catch { assets = { error: 'assets.json is not valid JSON' }; }
  }
  return {
    ...proj,
    summary: readme ? readme.body.trim().split('\n').slice(0, 40).join('\n') : '',
    documentsByType: byType,
    recent: docs.filter((d) => d.path !== `projects/${slug}/README.md`).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.mtime - a.mtime).slice(0, 8)
      .map((d) => ({ path: d.path, title: d.title, type: d.type, date: d.date })),
    openActions: openActions(index, { project: slug }),
    assets,
  };
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Open (pending / in-progress) action items by default. `status: 'all'` or a specific status widens it. */
export function openActions(index, { project, assignee, status, overdue = false, dueBefore, today = todayIso() } = {}) {
  const wanted = !status ? OPEN : status === 'all' ? null : [status];
  return index.actions
    .filter((a) => (!wanted || wanted.includes(a.status))
      && (!project || a.project === project)
      && (!assignee || a.assignee.toLowerCase() === assignee.toLowerCase())
      && (!overdue || (a.due && a.due < today && OPEN.includes(a.status)))
      && (!dueBefore || (a.due && a.due <= dueBefore)))
    .map((a) => ({ ...a, overdue: !!(a.due && a.due < today && OPEN.includes(a.status)) }))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.id.localeCompare(b.id));
}

export function recent(index, { days = 14, limit = 15, project, today = todayIso() } = {}) {
  const cutoff = new Date(new Date(`${today}T00:00:00Z`).getTime() - days * 86400000).toISOString().slice(0, 10);
  return index.docs
    .filter((d) => d.date && d.date >= cutoff && (!project || d.project === project) && d.type !== 'action-item')
    .sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path))
    .slice(0, limit).map((d) => ({ path: d.path, title: d.title, type: d.type, project: d.project, date: d.date }));
}

/** Only documents that are in the index can be read: no path traversal, no restricted files. */
export function readDoc(index, rel) {
  const norm = asString(rel).replace(/\\/g, '/').replace(/^\.\//, '');
  const d = index.docs.find((x) => x.path === norm);
  if (!d) return null;
  return { path: d.path, text: readFileSync(join(index.root, d.path), 'utf8') };
}
