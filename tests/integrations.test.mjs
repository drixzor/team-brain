import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeWorkspace, write, tb } from './helpers.mjs';
import { toCsv, toIcs, toMarkdown, toGithubIssues } from '../tools/lib/export.mjs';

const item = (o = {}) => ({ id: 'AI-2026-02-01-001', title: 'Do it', status: 'pending', assignee: 'sam', due: '2026-02-10', priority: 'medium', project: 'p', client: 'C', source: 'projects/p/meetings/m.md', overdue: false, ...o });

test('csv: RFC 4180 quoting and formula-injection guard', () => {
  const out = toCsv([item({ title: 'Say "hi", then leave', assignee: '=HYPERLINK("http://x")' }), item({ id: 'AI-2026-02-01-002', title: '-1+1', client: '@cmd' })]);
  const lines = out.split('\r\n');
  assert.equal(lines[0], 'id,title,status,assignee,due,priority,project,client,source');
  assert.ok(lines[1].includes('"Say ""hi"", then leave"'));
  assert.ok(lines[1].includes(`"'=HYPERLINK(""http://x"")"`), 'formula neutralised');
  assert.ok(lines[2].includes(",'-1+1,") && lines[2].includes(",'@cmd,"));
  assert.equal(out.endsWith('\r\n'), true);
});

test('ics: stable UID, all-day events, escaping, 75-octet folding, items without a due date skipped', () => {
  const long = 'A very long title, with; punctuation and an accent é '.repeat(4);
  const out = toIcs([item({ title: long }), item({ id: 'AI-2026-02-01-002', due: '' })], { stamp: new Date('2026-02-01T10:00:00Z') });
  assert.match(out, /^BEGIN:VCALENDAR\r\n/); assert.match(out, /END:VCALENDAR\r\n$/);
  assert.equal(out.split('BEGIN:VEVENT').length - 1, 1);
  assert.match(out, /UID:AI-2026-02-01-001@team-brain/);
  assert.match(out, /DTSTART;VALUE=DATE:20260210\r\nDTEND;VALUE=DATE:20260211/);
  assert.match(out, /DTSTAMP:20260201T100000Z/);
  for (const l of out.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, `line too long: ${l.length}`);
  const unfolded = out.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('SUMMARY:[AI-2026-02-01-001] A very long title\\, with\\; punctuation'));
});

test('ics: month-end due dates roll over correctly', () => {
  assert.match(toIcs([item({ due: '2026-02-28' })]), /DTEND;VALUE=DATE:20260301/);
  assert.match(toIcs([item({ due: '2026-12-31' })]), /DTEND;VALUE=DATE:20270101/);
});

test('github-issues: stable id in the title, labels, no blank-field noise', () => {
  const [a, b] = toGithubIssues([item(), item({ id: 'AI-2026-02-01-002', assignee: '', due: '', client: '' })]);
  assert.equal(a.title, '[AI-2026-02-01-001] Do it');
  assert.deepEqual(a.labels, ['priority:medium', 'project:p']);
  assert.match(a.body, /\*\*Assignee:\*\* sam/);
  assert.doesNotMatch(b.body, /Assignee|Due/);
  assert.doesNotMatch(b.body, /\n\n\n/);
  assert.match(b.body, /\*\*Project:\*\* p\n/);
});

test('markdown: checkboxes, overdue and grouping by project', () => {
  const md = toMarkdown([item({ overdue: true }), item({ id: 'AI-2026-02-01-003', status: 'done', project: 'a' })]);
  assert.ok(md.indexOf('## a') < md.indexOf('## p'));
  assert.match(md, /- \[x\] \*\*AI-2026-02-01-003\*\*/);
  assert.match(md, /- \[ \] \*\*AI-2026-02-01-001\*\* Do it — @sam · due 2026-02-10 \(overdue\)/);
});

function ws() {
  const d = makeWorkspace();
  tb(d, 'new-project', 'p', '--name', 'Project P', '--client', 'Client P');
  write(d, 'projects/p/meetings/2026-02-01-sync.md', `---\ntitle: "Sync"\ntype: meeting-notes\nproject: p\ndate: 2026-02-01\nstatus: active\n---\n\`\`\`yaml\nid: AI-2026-02-01-001\ntype: action-item\ntitle: "Ship the thing"\nstatus: pending\nassignee: sam\ndue: 2026-02-10\npriority: high\nproject: p\n\`\`\`\n\`\`\`yaml\nid: AI-2026-02-01-002\ntype: action-item\ntitle: "Old chore"\nstatus: done\nassignee: lee\ndue: 2026-02-02\npriority: low\nproject: p\n\`\`\`\n`);
  return d;
}

test('tb export: formats, filters, --out never overwrites, bad format fails', () => {
  const d = ws();
  assert.equal(JSON.parse(tb(d, 'export', 'actions', '--format', 'json', '--today', '2026-02-05').out).length, 1);
  assert.equal(JSON.parse(tb(d, 'export', 'actions', '--format', 'json', '--status', 'all').out).length, 2);
  assert.match(tb(d, 'export', 'actions', '--format', 'csv').out, /^id,title,status/);
  assert.match(tb(d, 'export', 'actions', '--format', 'ics', '--status', 'all').out, /BEGIN:VCALENDAR/);
  const first = tb(d, 'export', 'actions', '--format', 'md', '--out', 'exports/actions.md');
  assert.match(first.out, /Wrote 1 item/);
  assert.match(readFileSync(join(d, 'exports/actions.md'), 'utf8'), /Ship the thing/);
  const again = tb(d, 'export', 'actions', '--format', 'md', '--out', 'exports/actions.md');
  assert.equal(again.code, 1);
  assert.match(again.err, /already exists/);
  assert.equal(tb(d, 'export', 'actions', '--format', 'xml').code, 2);
  assert.equal(tb(d, 'export').code, 2);
});

// ---- digest, against a real git history with fixed dates and authors ----
function git(d, env, ...args) { return spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: d, encoding: 'utf8', env: { ...process.env, ...env } }); }
const as = (name, date) => ({ GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: `${name}@example.com`, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: `${name}@example.com`, GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z` });

test('digest: changed files from git with authors, overdue and due-soon, restricted files never listed', () => {
  const d = makeWorkspace({ restricted: { enabled: true, nameWords: ['pricing'], allow: [] } });
  tb(d, 'new-project', 'p', '--name', 'Project P', '--client', 'Client P');
  git(d, {}, 'init', '-q', '-b', 'main');
  write(d, 'projects/p/notes/old.md', '---\ntitle: "Old note"\ntype: note\nproject: p\ndate: 2026-01-01\nstatus: draft\n---\nx\n');
  git(d, as('Ana', '2026-01-01'), 'add', '-A'); git(d, as('Ana', '2026-01-01'), 'commit', '-q', '-m', 'old');
  write(d, 'projects/p/notes/new.md', '---\ntitle: "New note"\ntype: note\nproject: p\ndate: 2026-02-03\nstatus: draft\n---\nx\n');
  write(d, 'projects/p/notes/pricing-sheet.md', '---\ntitle: "Secret numbers"\ntype: note\nproject: p\ndate: 2026-02-03\nstatus: draft\n---\nx\n');
  write(d, 'projects/p/notes/hidden.md', '---\ntitle: "Hidden one"\ntype: note\nproject: p\ndate: 2026-02-03\nstatus: draft\naccess: restricted\n---\nx\n');
  write(d, 'projects/p/meetings/2026-02-01-sync.md', readFileSync(join(ws(), 'projects/p/meetings/2026-02-01-sync.md'), 'utf8'));
  git(d, as('Ben', '2026-02-03'), 'add', '-A', '-f'); git(d, as('Ben', '2026-02-03'), 'commit', '-q', '-m', 'new');
  write(d, 'projects/p/notes/new.md', '---\ntitle: "New note"\ntype: note\nproject: p\ndate: 2026-02-03\nstatus: draft\n---\nedited\n');
  git(d, as('Ana', '2026-02-04'), 'add', '-A'); git(d, as('Ana', '2026-02-04'), 'commit', '-q', '-m', 'edit');

  const out = tb(d, 'digest', '--today', '2026-02-08', '--days', '7').out;
  assert.match(out, /# Digest: .*2026-02-01 to 2026-02-08/);
  assert.match(out, /New note \(note, 2026-02-04, Ana and Ben\)/);
  assert.doesNotMatch(out, /Old note/, 'outside the window');
  assert.doesNotMatch(out, /Secret numbers|pricing-sheet|Hidden one|hidden\.md/, 'restricted files never appear');
  assert.match(out, /Due in the next 7 days \(1\)[\s\S]*Ship the thing/);
  assert.match(out, /Overdue \(0\)/);
  const later = tb(d, 'digest', '--today', '2026-02-20', '--days', '7').out;
  assert.match(later, /Overdue \(1\)[\s\S]*Ship the thing/);
  assert.match(later, /Nothing in this window/);
  const json = JSON.parse(tb(d, 'digest', '--today', '2026-02-08', '--format', 'json').out);
  assert.equal(json.source, 'git history');
  assert.deepEqual(json.changed.find((c) => c.title === 'New note').authors, ['Ana', 'Ben']);
});

test('digest works without git (falls back to document dates) and --out never overwrites', () => {
  const d = ws();
  const out = tb(d, 'digest', '--today', '2026-02-05', '--days', '7');
  assert.match(out.out, /document dates \(not a git repository\)/);
  assert.match(out.out, /Sync/);
  assert.match(tb(d, 'digest', '--today', '2026-02-05', '--out', 'reports/digest.md').out, /Wrote the digest/);
  assert.ok(existsSync(join(d, 'reports/digest.md')));
  assert.equal(tb(d, 'digest', '--today', '2026-02-05', '--out', 'reports/digest.md').code, 1);
});
