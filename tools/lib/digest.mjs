// A weekly "what changed and what needs attention" digest, built only from indexed (non-restricted) documents.
import { execFileSync } from 'node:child_process';
import { isGitRepo } from './files.mjs';
import { openActions, recent } from './index.mjs';

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 86400000));

/** { path → { authors:Set, last:'YYYY-MM-DD', commits:n } } for files changed since `since`. Empty if not a git repo. */
function gitChanges(root, since) {
  if (!isGitRepo(root)) return null;
  let raw;
  try { raw = execFileSync('git', ['-c', 'core.quotepath=false', 'log', `--since=${since}T00:00:00`, '--no-merges', '--name-only', '--date=short', '--pretty=format:@@@%an\t%ad'], { cwd: root, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); }
  catch { return null; }
  const out = new Map(); let cur = null;
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith('@@@')) { const [author, date] = line.slice(3).split('\t'); cur = { author, date }; continue; }
    if (!line || !cur) continue;
    const e = out.get(line) ?? { authors: new Set(), last: '', commits: 0 };
    e.authors.add(cur.author); e.commits++; if (cur.date > e.last) e.last = cur.date;
    out.set(line, e);
  }
  return out;
}

export function buildDigest(index, { days = 7, project, today = iso(new Date()), workspaceName } = {}) {
  const since = addDays(today, -days);
  const git = gitChanges(index.root, since);
  let changed;
  if (git) {
    changed = index.docs.filter((d) => git.has(d.path) && (!project || d.project === project))
      .map((d) => ({ path: d.path, title: d.title, type: d.type, project: d.project, date: git.get(d.path).last, authors: [...git.get(d.path).authors].sort() }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path));
  } else {
    changed = recent(index, { days, limit: 200, project, today }).map((d) => ({ ...d, authors: [] }));
  }
  const open = openActions(index, { project, today });
  const dueSoonEnd = addDays(today, 7);
  return {
    workspace: workspaceName, since, until: today, source: git ? 'git history' : 'document dates (not a git repository)',
    changed,
    overdue: open.filter((a) => a.overdue),
    dueSoon: open.filter((a) => !a.overdue && a.due && a.due <= dueSoonEnd),
    unassigned: open.filter((a) => !a.assignee),
    openTotal: open.length,
  };
}

export function digestMarkdown(d) {
  const L = [`# Digest: ${d.workspace ?? 'workspace'}, ${d.since} to ${d.until}`, '', `_Built from ${d.source}. Restricted files are never included._`, ''];
  const item = (a) => `- **${a.id}** ${a.title}: ${[a.assignee ? `@${a.assignee}` : 'unassigned', a.due && `due ${a.due}`, a.project].filter(Boolean).join(' · ')}`;
  L.push('## Needs attention', '');
  L.push(`**Overdue (${d.overdue.length})**`, '', ...(d.overdue.length ? d.overdue.map(item) : ['- None.']), '');
  L.push(`**Due in the next 7 days (${d.dueSoon.length})**`, '', ...(d.dueSoon.length ? d.dueSoon.map(item) : ['- None.']), '');
  if (d.unassigned.length) L.push(`**No assignee (${d.unassigned.length})**`, '', ...d.unassigned.map(item), '');
  L.push(`## What changed (${d.changed.length})`, '');
  if (!d.changed.length) L.push('- Nothing in this window.', '');
  const by = new Map();
  for (const c of d.changed) { const k = c.project ?? '(no project)'; if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
  for (const [project, list] of [...by].sort(([a], [b]) => a.localeCompare(b))) {
    L.push(`### ${project}`, '');
    for (const c of list) L.push(`- ${c.title} (${c.type || 'untyped'}, ${c.date}${c.authors.length ? `, ${c.authors.join(' and ')}` : ''}): \`${c.path}\``);
    L.push('');
  }
  L.push(`## Totals`, '', `${d.openTotal} open action item(s).`);
  return L.join('\n') + '\n';
}
