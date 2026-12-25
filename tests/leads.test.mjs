import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeWorkspace, write, tb, doc } from './helpers.mjs';
import { loadConfig } from '../tools/lib/config.mjs';
import { buildIndex } from '../tools/lib/index.mjs';
import { runLeads, decide, setMuted, listInbox, loadInbox, inboxFile } from '../tools/lib/leads.mjs';
import { suggest } from '../tools/lib/suggestions.mjs';

const TODAY = '2026-06-10';
const item = (id, o = {}) => `\`\`\`yaml\nid: ${id}\ntype: action-item\ntitle: "${o.title ?? 'Do it'}"\nstatus: ${o.status ?? 'pending'}\n${o.assignee === '' ? '' : `assignee: ${o.assignee ?? 'alex'}\n`}due: ${o.due ?? '2026-06-30'}\npriority: medium\nproject: p\nclient: "P"\nsource-meeting: projects/p/meetings/2026-06-01-review.md\n\`\`\`\n`;
const meetingDoc = (body) => `---\ntitle: "P review"\ntype: meeting-notes\nproject: p\nclient: "P"\ndate: 2026-06-01\nstatus: active\ntags: []\nattendees: [Alex]\n---\n\n# P review\n\n## Action items\n\n${body}`;
function setup(items, over = {}) {
  const d = makeWorkspace({ approvals: { requireTty: false }, ...over });
  tb(d, 'new-project', 'p', '--name', 'P');
  write(d, 'projects/p/meetings/2026-06-01-review.md', meetingDoc(items));
  return d;
}
const run = (d, o = {}) => runLeads(d, loadConfig(d), buildIndex(d, loadConfig(d)), { today: TODAY, ...o });
const titles = (r) => r.opened.map((i) => i.title).sort();
const snapshot = (d) => { const out = {}; const w = (dir) => { for (const n of readdirSync(dir)) { if (n === '.team-brain') continue; const f = join(dir, n); statSync(f).isDirectory() ? w(f) : (out[f] = readFileSync(f, 'utf8')); } }; w(d); return out; };

test('delivery lead: overdue, due soon and unassigned each become one inbox item', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01', title: 'Late one' }) + item('AI-2026-06-01-002', { due: '2026-06-12', title: 'Soon one' }) + item('AI-2026-06-01-003', { due: '2026-09-01', assignee: '', title: 'Orphan' }) + item('AI-2026-06-01-004', { due: '2026-06-01', status: 'done', title: 'Finished' }));
  const r = run(d);
  assert.deepEqual(titles(r), ['Due 2026-06-12: Soon one', 'No owner: Orphan', 'Overdue: Late one']);
  assert.equal(r.opened.find((i) => i.rule === 'overdue').severity, 'high');
  assert.equal(listInbox(d, { today: TODAY }).items[0].rule, 'overdue', 'high severity first');
});

test('running again is idempotent; fixing the cause resolves the item', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01' }));
  assert.equal(run(d).opened.length, 1);
  const r2 = run(d); assert.equal(r2.opened.length, 0); assert.equal(r2.stillOpen, 1);
  write(d, 'projects/p/meetings/2026-06-01-review.md', meetingDoc(item('AI-2026-06-01-001', { due: '2026-06-01', status: 'done' })));
  const r3 = run(d); assert.equal(r3.resolved.length, 1);
  assert.equal(listInbox(d, { today: TODAY }).items.length, 0);
});

test('dismissed stays dismissed, snoozed returns on its date, done comes back if it reappears', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01' }) + item('AI-2026-06-01-002', { due: '2026-06-02' }) + item('AI-2026-06-01-003', { due: '2026-06-03' }));
  const [a, b, c] = run(d).opened.sort((x, y) => x.title.localeCompare(y.title));
  decide(d, a.id, 'dismiss', { today: TODAY }); decide(d, b.id, 'snooze', { until: '2026-06-15', today: TODAY }); decide(d, c.id, 'done', { today: TODAY });
  const r = run(d, { today: '2026-06-11' });
  assert.deepEqual(r.reopened.map((i) => i.id), [c.id], 'done + still true = back');
  assert.equal(listInbox(d, { today: '2026-06-11' }).items.length, 1);
  const r2 = run(d, { today: '2026-06-15' });
  assert.deepEqual(r2.reopened.map((i) => i.id), [b.id], 'snooze ended');
  assert.ok(!listInbox(d, { today: '2026-06-15' }).items.some((i) => i.id === a.id), 'dismissed never returns');
});

test('snooze needs a real future date; unknown ids and actions are refused', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01' }));
  const [i] = run(d).opened;
  for (const o of [{}, { until: '2026-06-01' }, { until: 'tomorrow' }, { until: '2026-13-45' }]) assert.equal(decide(d, i.id, 'snooze', { today: TODAY, ...o }).ok, false);
  assert.equal(decide(d, 'I-00000000', 'done').ok, false);
  assert.equal(decide(d, i.id, 'explode').ok, false);
  assert.equal(decide(d, i.id, 'snooze', { days: 3, today: TODAY }).item.until, '2026-06-13');
});

test('learning is only an offer: after 3 dismissals of one rule, mute is suggested, never applied', () => {
  const d = setup([1, 2, 3, 4].map((n) => item(`AI-2026-06-01-00${n}`, { due: `2026-06-0${n}` })).join(''));
  const items = run(d).opened;
  let last;
  for (const i of items.slice(0, 3)) last = decide(d, i.id, 'dismiss', { today: TODAY });
  assert.deepEqual(last.offerMute, { rule: 'overdue', count: 3 });
  assert.deepEqual(loadInbox(d).muted, [], 'nothing muted automatically');
  assert.equal(setMuted(d, 'nope', true).ok, false);
  setMuted(d, 'overdue', true);
  assert.equal(listInbox(d, { today: TODAY }).items.length, 0, 'muting dismisses what is open');
  write(d, 'projects/p/meetings/2026-06-02-more.md', meetingDoc(item('AI-2026-06-02-001', { due: '2026-06-01' })).replace('2026-06-01', '2026-06-02'));
  const r = run(d); assert.ok(r.muted >= 1); assert.equal(r.opened.filter((i) => i.rule === 'overdue').length, 0);
  setMuted(d, 'overdue', false); assert.deepEqual(loadInbox(d).muted, []);
});

test('stale project and hygiene leads; unknown lead is refused', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2027-01-01' }));
  const r = run(d, { today: '2027-06-01' });
  assert.ok(r.opened.some((i) => i.rule === 'stale-project'));
  write(d, 'projects/p/notes/Bad_Name.md', doc({ title: 'x' }));
  const r2 = run(d, { only: 'hygiene' }); assert.ok(r2.opened.some((i) => i.rule === 'check-errors'));
  const s = suggest(d, loadConfig(d), { by: 'agent', ops: [{ op: 'create', path: 'projects/p/notes/new-idea.md', content: doc({ title: 'New' }) }] });
  assert.ok(s.ok, JSON.stringify(s.problems));
  const waiting = run(d, { only: 'hygiene', today: '2099-01-01' });
  assert.ok(waiting.opened.some((i) => i.rule === 'suggestion-waiting' && i.detail.includes(s.suggestion.id)));
  assert.equal(run(d, { only: 'nope' }).ok, false);
});

test('leads only read: the workspace is byte-for-byte unchanged, and the inbox is gitignored state', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01' }));
  const before = snapshot(d); run(d); run(d);
  assert.deepEqual(snapshot(d), before);
  assert.ok(inboxFile(d).includes('.team-brain'));
  const gi = readFileSync(join(process.cwd(), '.gitignore'), 'utf8'); assert.match(gi, /^\.team-brain\/$/m);
});

test('restricted material never reaches the inbox', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01', title: 'Visible' }), { restricted: { enabled: true, nameWords: ['pricing'], allow: [] } });
  write(d, 'projects/p/meetings/2026-06-02-pricing-call.md', meetingDoc(item('AI-2026-06-02-001', { due: '2026-06-01', title: 'SECRET-PRICE-ITEM' })).replace('2026-06-01', '2026-06-02'));
  write(d, 'projects/p/meetings/2026-06-03-hidden.md', `---\ntitle: "H"\ntype: meeting-notes\nproject: p\ndate: 2026-06-03\nstatus: active\naccess: restricted\n---\n${item('AI-2026-06-03-001', { due: '2026-06-01', title: 'SECRET-FRONT-ITEM' })}`);
  run(d);
  const raw = readFileSync(inboxFile(d), 'utf8');
  assert.match(raw, /Visible/); assert.doesNotMatch(raw, /SECRET/);
});

test('control characters in workspace text are stripped before they reach the inbox or the terminal', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01', title: 'Hello \u001b[31mRED\u001b]0;pwned\u0007 world' }));
  const r = run(d);
  assert.doesNotMatch(JSON.stringify(r.opened), /\\u001b|\\u0007/);
  const out = tb(d, 'inbox').out;
  assert.ok(!out.includes('\u001b]') && !out.includes('\u0007'), 'no escape sequences from the file reach the terminal');
  // a hand-edited inbox file is sanitised on the way out as well
  const f = inboxFile(d); const j = JSON.parse(readFileSync(f, 'utf8')); j.items[0].title = 'evil \u001b[2J clear'; writeFileSync(f, JSON.stringify(j));
  assert.ok(!tb(d, 'inbox').out.includes('\u001b[2J'));
});

test('CLI: lead list/run, inbox, done, snooze, mute, json', () => {
  const d = setup(item('AI-2026-06-01-001', { due: '2026-06-01', title: 'Late' }));
  assert.match(tb(d, 'inbox').out, /have not run yet/);
  assert.match(tb(d, 'lead', 'list').out, /delivery[\s\S]*overdue[\s\S]*hygiene/);
  const run1 = tb(d, 'lead', 'run', '--today', TODAY); assert.equal(run1.code, 0); assert.match(run1.out, /1 new/);
  const v = JSON.parse(tb(d, 'inbox', '--json').out); assert.equal(v.items.length, 1);
  const id = v.items[0].id;
  assert.equal(tb(d, 'inbox', 'snooze', id).code, 2);
  assert.match(tb(d, 'inbox', 'snooze', id, '--days', '2').out, /snoozed until/);
  assert.match(tb(d, 'inbox', 'done', id).out, /is now done/);
  assert.equal(tb(d, 'inbox', 'mute', 'nonsense').code, 2);
  assert.match(tb(d, 'inbox', 'mute', 'overdue').out, /muted rules: overdue/);
  assert.equal(tb(d, 'lead', 'run', '--lead', 'nope').code, 2);
});
