// team-brain UI: no framework, no network beyond this server. All text is inserted with textContent,
// and the markdown renderer escapes before it formats, so document content can never run as script.
const $ = (s) => document.querySelector(s);
const main = $('#main');
const api = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText); return r.json(); };
const qs = (o) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') e.className = v; else if (k === 'href') e.setAttribute('href', safeHref(v)); else e.setAttribute(k, v); }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
function safeHref(v) { return /^(#|\/|https?:|mailto:)/i.test(v) ? v : '#'; }
const chip = (t, cls = '') => h('span', { class: `chip ${cls}`.trim() }, t);
const docLink = (d) => h('a', { class: 't', href: `#/doc/${encodeURIComponent(d.path)}` }, d.title || d.path);
const actionCard = (a) => h('div', { class: 'card' }, h('div', {}, h('span', { class: 'aid' }, a.id), '  ', a.title),
  h('div', { class: 'meta' }, chip(a.status === 'in-progress' ? 'in progress' : a.status, a.status === 'in-progress' ? 'accent' : ''), a.overdue ? chip('overdue', 'bad') : a.due ? chip(`due ${a.due}`) : chip('no due date', 'warn'),
    a.assignee ? chip(`@${a.assignee}`) : chip('unassigned', 'warn'), h('a', { href: `#/project/${a.project}` }, a.project), h('a', { href: `#/doc/${encodeURIComponent(a.source)}` }, 'source')));
const docRow = (d) => h('div', { class: 'card' }, docLink(d), h('div', { class: 'meta' }, chip(d.type || 'untyped'), d.date || '', d.project ? h('a', { href: `#/project/${d.project}` }, d.project) : ''), d.snippet ? h('div', { class: 'snip' }, d.snippet) : null);
const head = (eyebrow, title, sub) => h('div', { class: 'page-head' }, h('div', { class: 'eyebrow' }, eyebrow), h('h1', {}, title), sub ? h('p', { class: 'sub' }, sub) : null);
const empty = (t) => h('div', { class: 'empty' }, t);
const stat = (k, v, cls = '') => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: `v ${cls}`.trim() }, v));
const sect = (t, n) => h('h2', {}, t, n != null ? h('span', { class: 'n' }, n) : null);
let META = { projectNoun: 'project' };
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const projectCard = (p) => h('div', { class: 'card' }, h('a', { class: 't', href: `#/project/${p.slug}` }, p.name),
  h('div', { class: 'meta' }, p.client || '', p.status ? chip(p.status, p.status === 'active' ? 'ok' : '') : '', `${p.docs} docs`, p.openActions ? chip(`${p.openActions} open`, 'warn') : chip('no open items'), p.lastActivity ? `last ${p.lastActivity}` : ''));

// ---- markdown (small, escaping-first) ----
function inline(text) {
  const out = document.createDocumentFragment();
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.append(text.slice(last, m.index));
    const t = m[0];
    if (m[1]) out.append(h('code', {}, t.slice(1, -1)));
    else if (m[2]) out.append(h('strong', {}, t.slice(2, -2)));
    else if (m[3]) out.append(h('em', {}, t.slice(1, -1)));
    else { const [, label, href] = /\[([^\]]+)\]\(([^)\s]+)\)/.exec(t); out.append(h('a', { href: relDoc(href) }, label)); }
    last = m.index + t.length;
  }
  if (last < text.length) out.append(text.slice(last));
  return out;
}
const relDoc = (href) => (/^(https?:|mailto:|#)/i.test(href) ? href : /\.md($|#)/.test(href) ? `#/doc/${encodeURIComponent(href.replace(/^\.\//, '').split('#')[0])}` : '#');
function markdown(src) {
  const root = h('div', { class: 'doc' });
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; root.append(h('pre', {}, h('code', {}, buf.join('\n')))); continue; }
    const hd = /^(#{1,4})\s+(.*)$/.exec(l);
    if (hd) { root.append(h(`h${hd[1].length}`, {}, inline(hd[2]))); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(l); i += 2; const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      root.append(h('table', {}, h('thead', {}, h('tr', {}, head.map((c) => h('th', {}, inline(c))))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, inline(c))))))));
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const ul = h(ordered ? 'ol' : 'ul');
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) ul.append(h('li', {}, inline(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, '').replace(/^\[[ x]\]\s*/, (m) => (m.includes('x') ? '☑ ' : '☐ ')))));
      root.append(ul); continue;
    }
    if (/^>\s?/.test(l)) { const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); root.append(h('blockquote', {}, inline(buf.join(' ')))); continue; }
    if (!l.trim() || /^<!--/.test(l)) { i++; continue; }
    const buf = []; while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|\s*([-*]|\d+\.)\s|\s*\|)/.test(lines[i])) buf.push(lines[i++]);
    root.append(h('p', {}, inline(buf.join(' ')))); if (!buf.length) i++;
  }
  return root;
}
function splitFrontMatter(t) { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(t); return m ? { fm: m[1], body: t.slice(m[0].length) } : { fm: '', body: t }; }

// ---- views ----
const views = {
  async home() {
    const [ps, items, recAll] = await Promise.all([api('/api/projects'), api('/api/actions'), api('/api/recent')]);
    const rec = recAll.filter((d) => d.path.startsWith('projects/'));
    const od = items.filter((x) => x.overdue);
    return [head('Overview', META.name || 'Workspace', 'A read-only view of your files.'),
      h('div', { class: 'stats' }, stat(`${cap(META.projectNoun)}s`, ps.length), stat('Open action items', items.length, items.length ? 'accent' : ''), stat('Overdue', od.length, od.length ? 'bad' : ''), stat('Documents', ps.reduce((n, p) => n + p.docs, 0))),
      sect('Needs attention', od.length), od.length ? od.slice(0, 6).map(actionCard) : empty('Nothing overdue.'),
      sect('Recently changed', rec.length), rec.length ? rec.slice(0, 6).map(docRow) : empty('Nothing dated in the last 14 days.'),
      sect(`${cap(META.projectNoun)}s`, ps.length), ps.length ? h('div', { class: 'grid' }, ps.map(projectCard)) : empty('No projects yet. Try: node tools/tb.mjs new-project my-first-project')];
  },
  async projects() {
    const ps = await api('/api/projects');
    return [head('Library', `${cap(META.projectNoun)}s`, `${ps.length} in this workspace.`), ps.length ? h('div', { class: 'grid' }, ps.map(projectCard)) : empty('No projects yet.')];
  },
  async project(slug) {
    const o = await api('/api/project' + qs({ slug }));
    return [h('div', { class: 'crumb' }, h('a', { href: '#/projects' }, `${cap(META.projectNoun)}s`), ' / ', o.slug),
      head(o.client || cap(META.projectNoun), o.name, o.status ? `Status: ${o.status}` : ''),
      h('div', { class: 'stats' }, stat('Open items', o.openActions.length, o.openActions.length ? 'accent' : ''), stat('Documents', o.docs), stat('Last activity', o.lastActivity || 'none'),
        o.assets ? stat('Assets', o.assets.error ? '?' : o.assets.total) : null),
      sect('Open action items', o.openActions.length), o.openActions.length ? o.openActions.map(actionCard) : empty('None.'),
      sect('Recent documents', o.recent.length), o.recent.length ? o.recent.map(docRow) : empty('None yet.'),
      sect('Documents by type'), h('div', { class: 'meta' }, Object.entries(o.documentsByType).map(([k, v]) => chip(`${k}: ${v}`))),
      o.assets && !o.assets.error && o.assets.total ? [sect('Assets by state'), h('div', { class: 'meta' }, Object.entries(o.assets.byState || {}).map(([k, v]) => chip(`${k}: ${v}`, k === 'verified' ? 'ok' : k === 'missing' ? 'bad' : '')))] : null,
      o.summary ? [sect('README'), markdown(splitFrontMatter(o.summary).body)] : null];
  },
  async search(q) {
    const hits = await api('/api/search' + qs({ q }));
    return [head('Search', q, `${hits.length} result(s). Every word has to match.`), hits.length ? hits.map(docRow) : empty('No documents match.')];
  },
  async actions() {
    const items = await api('/api/actions');
    const od = items.filter((a) => a.overdue);
    return [head('Tracking', 'Action items', `${items.length} open, ${od.length} overdue.`), items.length ? items.map(actionCard) : empty('Nothing open.')];
  },
  async recent() {
    const rec = (await api('/api/recent' + qs({ days: 30 }))).filter((d) => d.path.startsWith('projects/'));
    return [head('Activity', 'Recent', 'Documents dated in the last 30 days.'), rec.length ? rec.map(docRow) : empty('Nothing in that window.')];
  },
  async digest() {
    const d = await api('/api/digest');
    const list = (xs) => (xs.length ? xs.map(actionCard) : empty('None.'));
    return [head('Weekly', 'Digest', `${d.since} to ${d.until}. Built from ${d.source}. Restricted files are never included.`),
      sect('Overdue', d.overdue.length), list(d.overdue), sect('Due in the next 7 days', d.dueSoon.length), list(d.dueSoon),
      d.unassigned.length ? [sect('No assignee', d.unassigned.length), list(d.unassigned)] : null,
      sect('What changed', d.changed.length), d.changed.length ? d.changed.map((c) => h('div', { class: 'card' }, docLink(c), h('div', { class: 'meta' }, chip(c.type || 'untyped'), c.date, c.authors.length ? c.authors.join(', ') : '', c.project || ''))) : empty('Nothing in this window.')];
  },
  async inbox() {
    const v = await api('/api/inbox');
    const sub = 'What the leads found that needs a person. Decide in a terminal: this page only shows the list and cannot change anything.';
    if (!v.lastRun) return [head('Leads', 'Inbox', sub), empty('The leads have not run yet.'), h('pre', {}, 'tb lead run')];
    const card = (i) => h('div', { class: 'card' }, h('div', { class: 't' }, i.title),
      h('div', { class: 'meta' }, chip(i.severity === 'high' ? 'important' : 'normal', i.severity === 'high' ? 'bad' : ''), chip(`${i.lead}/${i.rule}`), i.ai ? chip('AI-suggested: check the evidence', 'warn') : null, i.status === 'snoozed' ? chip(`snoozed until ${i.until}`, 'warn') : null, i.project ? h('span', {}, i.project) : null, h('span', {}, `since ${i.firstSeen}`)),
      h('div', { class: 'snip' }, i.detail), i.evidence.length ? h('div', { class: 'snip mono' }, 'evidence: ' + i.evidence.join('  ·  ')) : null, !i.evidence.length && i.ref ? h('div', { class: 'snip mono' }, i.ref) : null,
      h('div', { class: 'snip mono' }, `tb inbox done ${i.id}   ·   tb inbox dismiss ${i.id}   ·   tb inbox snooze ${i.id} --days 7`));
    return [head('Leads', 'Inbox', sub + ` Leads last ran for ${v.lastRun.today}.`),
      sect('Needs you', v.items.length), v.items.length ? v.items.map(card) : empty('Nothing needs you right now.'),
      v.muted.length ? h('p', { class: 'sub' }, `Muted rules: ${v.muted.join(', ')}. Unmute with tb inbox unmute <rule>.`) : null];
  },
  async suggestions() {
    const list = await api('/api/suggestions');
    const pending = list.filter((x) => x.status === 'pending');
    const card = (x) => h('div', { class: 'card' }, h('a', { class: 't', href: `#/suggestion/${x.id}` }, x.title),
      h('div', { class: 'meta' }, chip(x.status, x.status === 'pending' ? 'accent' : x.status === 'applied' ? 'ok' : ''), h('span', {}, `${x.files.length} file(s)`), h('span', {}, `by ${x.by}`), h('span', {}, x.createdAt.slice(0, 10)), x.warnings ? chip(`${x.warnings} warning(s)`, 'warn') : null),
      h('div', { class: 'snip mono' }, x.files.join('  ·  ')));
    return [head('Review', 'Suggestions', 'New files and edits suggested by an AI tool or a teammate. Nothing is written until a person approves in a terminal. This page cannot approve.'),
      sect('Waiting for review', pending.length), pending.length ? pending.map(card) : empty('Nothing is waiting.'),
      list.length > pending.length ? [sect('Earlier', list.length - pending.length), list.filter((x) => x.status !== 'pending').map(card)] : null];
  },
  async suggestion(id) {
    const p = await api('/api/suggestion' + qs({ id }));
    const diffBlock = (text) => h('pre', { class: 'diff' }, text.split('\n').map((l) => h('span', { class: l.startsWith('+++') || l.startsWith('---') ? 'd-file' : l.startsWith('@@') ? 'd-hunk' : l.startsWith('+') ? 'd-add' : l.startsWith('-') ? 'd-del' : '' }, l + '\n')));
    return [h('div', { class: 'crumb' }, h('a', { href: '#/suggestions' }, 'Suggestions'), ' / ', p.id),
      head(p.status, p.title, `By ${p.by} on ${p.createdAt.slice(0, 10)}. Digest ${p.digest}.`),
      p.status === 'pending' ? h('div', { class: 'card' }, h('div', {}, 'To approve, run this yourself in a terminal (this page is read-only):'), h('pre', {}, `tb suggestions approve ${p.id}`), h('div', { class: 'meta' }, 'To decline: ', h('code', {}, `tb suggestions reject ${p.id}`))) : null,
      p.status === 'applied' ? h('div', { class: 'card' }, h('div', {}, 'Applied. To take it back, run this yourself in a terminal (it refuses if the files have changed since):'), h('pre', {}, `tb suggestions undo ${p.id}`)) : null,
      (p.warnings ?? []).length ? [sect('Warnings', p.warnings.length), p.warnings.map((w) => h('div', { class: 'card' }, chip('warning', 'warn'), ' ', w.path, h('div', { class: 'snip' }, w.message)))] : null,
      p.changes.map((c) => [sect(c.path), h('div', { class: 'meta' }, c.op === 'edit' ? chip('edit', 'accent') : chip('new file', 'ok'), c.stale ? chip('file changed since suggested', 'bad') : null, c.note ? c.note : null), c.diff ? diffBlock(c.diff) : null])];
  },
  async doc(path) {
    const d = await api('/api/doc' + qs({ path }));
    const { fm, body } = splitFrontMatter(d.text);
    return [h('div', { class: 'crumb' }, d.path), fm ? h('details', {}, h('summary', {}, 'front-matter'), h('pre', {}, fm)) : null, markdown(body)];
  },
};

async function route() {
  const [, kind = '', ...rest] = location.hash.split('/');
  const arg = decodeURIComponent(rest.join('/'));
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === (kind === 'project' ? 'projects' : kind === 'suggestion' ? 'suggestions' : kind === '' ? 'home' : kind)));
  main.replaceChildren(h('p', { class: 'sub' }, 'Loading…'));
  try {
    const map = { inbox: () => views.inbox(), suggestions: () => views.suggestions(), suggestion: () => views.suggestion(arg), project: () => views.project(arg), search: () => views.search(arg), actions: () => views.actions(), recent: () => views.recent(), digest: () => views.digest(), doc: () => views.doc(arg), projects: () => views.projects() };
    main.replaceChildren(...[await (map[kind] || (() => views.home()))()].flat(Infinity).filter(Boolean));
    window.scrollTo(0, 0);
  } catch (e) { main.replaceChildren(head('Error', 'Not found', e.message)); }
}
window.addEventListener('hashchange', route);

// ---- theme ----
function setTheme(t) { try { localStorage.setItem('tbTheme', t); } catch (e) {} if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); markTheme(); }
function markTheme() { let t = 'system'; try { t = localStorage.getItem('tbTheme') || 'system'; } catch (e) {} document.querySelectorAll('[data-theme-set]').forEach((b) => b.classList.toggle('on', b.dataset.themeSet === t)); }
document.querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.themeSet)));
markTheme();

// ---- command palette (Ctrl/Cmd+K, or "/") ----
const ov = $('#overlay'), pq = $('#pq'), pr = $('#pr');
let timer = 0, sel = 0;
const closeP = () => { ov.hidden = true; pq.value = ''; pr.replaceChildren(); };
const openP = () => { ov.hidden = false; pq.focus(); };
async function runP() {
  const q = pq.value.trim();
  if (!q) { pr.replaceChildren(); return; }
  const hits = await api('/api/search' + qs({ q, limit: 8 })).catch(() => []);
  sel = 0;
  pr.replaceChildren(...(hits.length ? hits.map((d, i) => h('a', { href: `#/doc/${encodeURIComponent(d.path)}`, class: i === 0 ? 'on' : '' }, d.title, h('small', {}, `${d.type || 'untyped'} · ${d.path}`))) : [h('div', { class: 'none' }, 'No documents match.')]));
  pr.querySelectorAll('a').forEach((a) => a.addEventListener('click', closeP));
}
pq.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runP, 120); });
pq.addEventListener('keydown', (e) => {
  const links = [...pr.querySelectorAll('a')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!links.length) return; links[sel]?.classList.remove('on'); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length; links[sel].classList.add('on'); links[sel].scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter' && links[sel]) { location.hash = links[sel].getAttribute('href'); closeP(); }
});
ov.addEventListener('mousedown', (e) => { if (e.target === ov) closeP(); });
$('#open-palette').addEventListener('click', openP);
document.addEventListener('keydown', (e) => {
  if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName))) { e.preventDefault(); openP(); }
  if (e.key === 'Escape' && !ov.hidden) closeP();
});

api('/api/meta').then((m) => {
  META = m; $('#ws').textContent = m.name; document.title = `${m.name} · team-brain`;
  $('#nav-projects').textContent = `${cap(m.projectNoun)}s`;
  if (m.excluded) $('#ix').textContent = `Read-only · ${m.excluded} restricted hidden`;
}).catch(() => {}).then(route);
api('/api/suggestions').then((l) => { const n = l.filter((x) => x.status === 'pending').length; const c = $('#nav-sug'); if (n) { c.hidden = false; c.textContent = n; } }).catch(() => {});
api('/api/actions').then((a) => { const c = $('#nav-count'); if (a.length) { c.hidden = false; c.textContent = a.length; } }).catch(() => {});
api('/api/inbox').then((v) => { const n = v.items.length; const c = $('#nav-inbox'); if (n) { c.hidden = false; c.textContent = n; } }).catch(() => {});
