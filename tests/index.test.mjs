import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkspace, write, tb } from './helpers.mjs';
import { loadConfig } from '../tools/lib/config.mjs';
import { buildIndex, search, listProjects, projectOverview, openActions, recent, readDoc } from '../tools/lib/index.mjs';

const fm = (o, body = 'Body text.\n') => `---\n${Object.entries({ title: '"T"', type: 'note', project: 'p', date: '2026-02-01', status: 'draft', ...o }).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}`;
const idx = (d) => buildIndex(d, loadConfig(d));
const action = (id, extra = '') => `\`\`\`yaml\nid: ${id}\ntype: action-item\ntitle: "Do ${id}"\nstatus: pending\nassignee: sam\ndue: 2026-02-10\npriority: medium\nproject: p\n${extra}\`\`\`\n`;

function workspace(extraConfig) {
  const d = makeWorkspace(extraConfig);
  tb(d, 'new-project', 'p', '--name', 'Project P', '--client', 'Client P');
  return d;
}

test('search needs every word, ranks title hits first and filters by project and type', () => {
  const d = workspace();
  write(d, 'projects/p/notes/pricing-ideas.md', fm({ title: '"Packaging ideas"' }, 'We could use kraft paper for the bags.\n'));
  write(d, 'projects/p/notes/other.md', fm({ title: '"Other"' }, 'kraft only here\n'));
  const i = idx(d);
  assert.deepEqual(search(i, 'kraft paper').map((h) => h.path), ['projects/p/notes/pricing-ideas.md']);
  assert.equal(search(i, 'kraft').length, 2);
  assert.equal(search(i, 'packaging')[0].title, 'Packaging ideas', 'title match');
  assert.equal(search(i, 'kraft', { project: 'nope' }).length, 0);
  assert.equal(search(i, 'kraft', { type: 'report' }).length, 0);
  assert.equal(search(i, '   ').length, 0);
  assert.match(search(i, 'kraft paper')[0].snippet, /kraft paper/);
});

test('files with access: restricted and restricted file names are never indexed or readable', () => {
  const d = workspace({ restricted: { enabled: true, nameWords: ['pricing'], allow: [] } });
  write(d, 'projects/p/notes/secret-plan.md', fm({ access: 'restricted' }, 'needle in a restricted file\n'));
  write(d, 'projects/p/notes/pricing-sheet.md', fm({}, 'needle in a pricing file\n'));
  write(d, 'projects/p/notes/fine.md', fm({}, 'needle in a normal file\n'));
  const i = idx(d);
  assert.deepEqual(search(i, 'needle').map((h) => h.path), ['projects/p/notes/fine.md']);
  assert.equal(i.excluded, 2);
  assert.equal(readDoc(i, 'projects/p/notes/secret-plan.md'), null);
  assert.equal(readDoc(i, 'projects/p/notes/pricing-sheet.md'), null);
});

test('access: restricted is honoured even when the restricted-name guard is off', () => {
  const d = workspace();
  write(d, 'projects/p/notes/x.md', fm({ access: 'restricted' }, 'needle\n'));
  assert.equal(search(idx(d), 'needle').length, 0);
});

test('readDoc only serves indexed documents (no path traversal, no non-markdown)', () => {
  const d = workspace();
  write(d, '.env', 'TB_PASSWORD=hunter2\n');
  const i = idx(d);
  for (const p of ['../../etc/passwd', '.env', '/etc/passwd', 'projects/p/assets/assets.json', 'nope.md']) assert.equal(readDoc(i, p), null, p);
  assert.match(readDoc(i, 'projects/p/README.md').text, /Project P/);
});

test('action items: open by default, filters, overdue, duplicates flagged, docs examples ignored', () => {
  const d = workspace();
  write(d, 'projects/p/meetings/2026-02-01-sync.md', fm({ type: 'meeting-notes' }, `${action('AI-2026-02-01-001')}${action('AI-2026-02-01-002', 'priority: high\n').replace('status: pending', 'status: done')}${action('AI-2026-02-01-003').replace('sam', 'Lee').replace('2026-02-10', '2026-03-30')}`));
  write(d, 'docs/example.md', fm({ project: 'internal', type: 'doc' }, action('AI-2026-02-01-009')));
  const i = idx(d);
  const today = '2026-02-15';
  assert.deepEqual(openActions(i, { today }).map((a) => a.id), ['AI-2026-02-01-001', 'AI-2026-02-01-003']);
  assert.deepEqual(openActions(i, { today, overdue: true }).map((a) => a.id), ['AI-2026-02-01-001']);
  assert.deepEqual(openActions(i, { today, assignee: 'LEE' }).map((a) => a.id), ['AI-2026-02-01-003']);
  assert.deepEqual(openActions(i, { today, status: 'done' }).map((a) => a.id), ['AI-2026-02-01-002']);
  assert.equal(openActions(i, { today, status: 'all' }).length, 3);
  assert.deepEqual(openActions(i, { today, dueBefore: '2026-02-28' }).map((a) => a.id), ['AI-2026-02-01-001']);
  assert.ok(!i.actions.some((a) => a.id === 'AI-2026-02-01-009'), 'ids in docs/ are examples, not items');
});

test('projects, overview and recent', () => {
  const d = workspace();
  write(d, 'projects/p/reports/audit.md', fm({ type: 'report', date: '2026-02-20' }));
  write(d, 'projects/p/notes/old.md', fm({ date: '2025-01-01' }));
  const i = idx(d);
  const p = listProjects(i);
  assert.equal(p.length, 1);
  assert.deepEqual([p[0].slug, p[0].name, p[0].client, p[0].docs], ['p', 'Project P', 'Client P', 3]);
  const o = projectOverview(i, 'p');
  assert.equal(o.documentsByType.report, 1);
  assert.ok(o.recent.some((x) => x.path === 'projects/p/reports/audit.md'));
  assert.equal(o.assets.total, 0);
  assert.equal(projectOverview(i, 'nope'), null);
  const r = recent(i, { days: 30, today: '2026-02-25' }).map((x) => x.path);
  assert.ok(r.includes('projects/p/reports/audit.md'), 'dated inside the window');
  assert.ok(!r.includes('projects/p/notes/old.md'), 'dated outside the window');
});

test('tb find / actions / recent CLI', () => {
  const d = workspace();
  write(d, 'projects/p/notes/n.md', fm({ title: '"Zebra stripes"' }, 'distinctiveword\n'));
  assert.match(tb(d, 'find', 'distinctiveword').out, /Zebra stripes/);
  assert.equal(JSON.parse(tb(d, 'find', 'distinctiveword', '--json').out)[0].path, 'projects/p/notes/n.md');
  assert.match(tb(d, 'find', 'nothingmatches').out, /No documents match/);
  assert.equal(tb(d, 'find').code, 2);
  assert.match(tb(d, 'actions').out, /No matching action items/);
  assert.equal(JSON.parse(tb(d, 'recent', '--days', '3650', '--json').out).length >= 1, true);
});
