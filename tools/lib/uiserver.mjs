// `tb ui`: a local, read-only web view of the workspace. Same index as the CLI and the MCP server.
// Security posture: binds to 127.0.0.1 only, GET/HEAD only, rejects foreign Host headers (DNS rebinding),
// sends a strict CSP, serves only indexed documents (never restricted files), no CORS, no cookies.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex, search, listProjects, projectOverview, openActions, recent, readDoc } from './index.mjs';
import { buildDigest } from './digest.mjs';
import { listInbox, clean } from './leads.mjs';
import { listSuggestions, getSuggestion, viewable, shortDigest, describeChanges } from './suggestions.mjs';

const UI = join(dirname(fileURLToPath(import.meta.url)), '..', 'ui');
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const STATIC = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/app.css': ['app.css', 'text/css; charset=utf-8'], '/theme.js': ['theme.js', 'text/javascript; charset=utf-8'] };

export function createUiServer({ root, config }) {
  let cache = null;
  const index = () => { if (!cache || Date.now() - cache.at > 1500) cache = { at: Date.now(), v: buildIndex(root, config) }; return cache.v; };
  const server = createServer((req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' }); res.end(req.method === 'HEAD' ? undefined : body); };
    const json = (v, code = 200) => send(code, 'application/json; charset=utf-8', JSON.stringify(v));
    try {
      const port = server.address().port;
      const host = (req.headers.host ?? '').toLowerCase();
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(421, 'text/plain', 'Misdirected request: this server only answers on localhost.');
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Read-only.');
      const url = new URL(req.url, `http://${host}`);
      const q = (k) => url.searchParams.get(k) ?? undefined;
      if (STATIC[url.pathname]) { const [f, t] = STATIC[url.pathname]; return send(200, t, readFileSync(join(UI, f))); }
      switch (url.pathname) {
        case '/api/meta': return json({ name: config.workspace.name, projectNoun: config.workspace.projectNoun, counterpartyNoun: config.workspace.counterpartyNoun, excluded: index().excluded });
        case '/api/projects': return json(listProjects(index()));
        case '/api/project': { const o = projectOverview(index(), q('slug') ?? ''); return o ? json(o) : json({ error: 'no such project' }, 404); }
        case '/api/search': return json(search(index(), q('q') ?? '', { project: q('project'), type: q('type'), limit: Number(q('limit')) || 25 }));
        case '/api/actions': return json(openActions(index(), { project: q('project'), assignee: q('assignee'), status: q('status'), overdue: q('overdue') === '1' }));
        case '/api/recent': return json(recent(index(), { days: Number(q('days')) || 14, limit: 40, project: q('project') }));
        case '/api/digest': return json(buildDigest(index(), { days: Number(q('days')) || 7, project: q('project'), workspaceName: config.workspace.name }));
        case '/api/doc': { const d = readDoc(index(), q('path') ?? ''); return d ? json(d) : json({ error: 'not an indexed document' }, 404); }
        case '/api/inbox': { const v = listInbox(root, { all: q('all') === '1' }); const c = (x, n) => clean(x, n);
          return json({ lastRun: v.lastRun ? { today: c(v.lastRun.today, 10) } : null, muted: v.muted.map((m) => c(m, 40)),
            items: v.items.map((i) => ({ id: c(i.id, 20), title: c(i.title), detail: c(i.detail, 400), project: c(i.project, 80), ref: c(i.ref, 300), lead: c(i.lead, 30), rule: c(i.rule, 40), severity: i.severity === 'high' ? 'high' : 'normal', status: c(i.status, 20), until: c(i.until, 10), firstSeen: c(i.firstSeen, 10), note: c(i.note, 100), ai: i.ai === true, evidence: Array.isArray(i.evidence) ? i.evidence.slice(0, 6).map((e) => c(e, 200)) : [] })) }); }
        case '/api/suggestions': return json(listSuggestions(root).filter((p) => viewable(root, config, p)).map((p) => ({ id: p.id, title: p.title, by: p.by, createdAt: p.createdAt, status: p.status, digest: shortDigest(p.digest), files: p.ops.map((o) => `${o.op === 'edit' ? 'edit' : 'new'} ${o.path}`), warnings: (p.warnings ?? []).length })));
        case '/api/suggestion': { const p = getSuggestion(root, q('id') ?? ''); return p && viewable(root, config, p) ? json({ id: p.id, title: p.title, by: p.by, createdAt: p.createdAt, status: p.status, digest: shortDigest(p.digest), warnings: p.warnings ?? [], changes: describeChanges(root, config, p) }) : json({ error: 'no such suggestion' }, 404); }
        default: return send(404, 'text/plain', 'Not found');
      }
    } catch (e) { return send(500, 'text/plain', `Error: ${e.message}`); }
  });
  return server;
}
