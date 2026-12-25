import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { makeWorkspace, write, tb, doc } from './helpers.mjs';

test('new-project creates the skeleton, is idempotent and never overwrites', () => {
  const d = makeWorkspace();
  assert.equal(tb(d, 'new-project', 'acme-co', '--name', 'Acme Co', '--client', 'Acme Corp').code, 0);
  for (const p of ['README.md', 'meetings/.gitkeep', 'notes/.gitkeep', 'reports/.gitkeep', 'deliverables/.gitkeep', 'assets/assets.json', 'assets/thumbs/.gitkeep']) assert.ok(existsSync(join(d, 'projects/acme-co', p)), p);
  const readme = readFileSync(join(d, 'projects/acme-co/README.md'), 'utf8');
  assert.match(readme, /^---\ntitle: "Acme Co"/);
  assert.match(readme, /client: "Acme Corp"/);
  assert.ok(!readme.includes('COPY'), 'authoring note stripped');
  write(d, 'projects/acme-co/README.md', readme + '\nMY EDIT\n');
  const again = tb(d, 'new-project', 'acme-co');
  assert.equal(again.code, 0);
  assert.match(again.out, /already there/);
  assert.match(readFileSync(join(d, 'projects/acme-co/README.md'), 'utf8'), /MY EDIT/);
  assert.equal(tb(d, 'check').code, 0);
});

test('new-project rejects non-kebab slugs', () => {
  assert.equal(tb(makeWorkspace(), 'new-project', 'Not Kebab').code, 1);
});

test('new-meeting allocates the next free id across all projects', () => {
  const d = makeWorkspace();
  tb(d, 'new-project', 'one'); tb(d, 'new-project', 'two');
  const a = tb(d, 'new-meeting', 'one', 'kickoff', '--date', '2026-03-05');
  assert.match(a.out, /AI-2026-03-05-001/);
  const b = tb(d, 'new-meeting', 'two', 'sync', '--date', '2026-03-05');
  assert.match(b.out, /AI-2026-03-05-002/, 'second project continues the numbering for the same date');
  const f = readFileSync(join(d, 'projects/one/meetings/2026-03-05-kickoff.md'), 'utf8');
  assert.match(f, /^---\ntitle:/);
  assert.match(f, /date: 2026-03-05/);
  assert.ok(!f.includes('COPY'));
});

test('new-meeting refuses to overwrite and validates input', () => {
  const d = makeWorkspace();
  tb(d, 'new-project', 'one');
  assert.equal(tb(d, 'new-meeting', 'one', 'kickoff', '--date', '2026-03-05').code, 0);
  assert.equal(tb(d, 'new-meeting', 'one', 'kickoff', '--date', '2026-03-05').code, 1);
  assert.equal(tb(d, 'new-meeting', 'one', 'Bad Topic').code, 1);
  assert.equal(tb(d, 'new-meeting', 'one', 'ok', '--date', '2026-13-40').code, 1);
  assert.equal(tb(d, 'new-meeting', 'missing', 'ok').code, 1);
});

test('next-id counts ids found in tables and yaml blocks, per date', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/notes/x.md', doc({}, '| AI-2026-04-01-004 | thing |\n'));
  assert.equal(tb(d, 'next-id', '--date', '2026-04-01').out.trim(), 'AI-2026-04-01-005');
  assert.equal(tb(d, 'next-id', '--date', '2026-04-02').out.trim(), 'AI-2026-04-02-001');
  assert.equal(tb(d, 'next-id', '--date', '2026-04-02', '--count', '3').out.trim().split('\n').length, 3);
});

test('assets push --dry-run plans without needing rclone; status reports waiting files', () => {
  const d = makeWorkspace();
  tb(d, 'new-project', 'one');
  write(d, 'projects/one/assets/hero.psd', 'binary');
  const st = tb(d, 'assets', 'status', 'one');
  assert.match(st.out, /assets\/hero\.psd/);
  const dry = tb(d, 'assets', 'push', 'one', '--dry-run');
  assert.equal(dry.code, 0);
  assert.match(dry.out, /would upload\s+assets\/hero\.psd/);
  assert.match(dry.out, /team-storage:Projects\/one\/assets/);
});

test('assets push holds back restricted names', () => {
  const d = makeWorkspace({ restricted: { enabled: true, nameWords: ['invoice'], allow: [] } });
  tb(d, 'new-project', 'one');
  write(d, 'projects/one/assets/invoice-march.pdf', 'x');
  const r = tb(d, 'assets', 'push', 'one', '--dry-run');
  assert.match(r.out, /held back 1/);
  assert.doesNotMatch(r.out, /would upload/);
});

test('the shipped demo workspace passes its own checks', async () => {
  const { REPO } = await import('./helpers.mjs');
  const r = tb(REPO, 'check', '--strict');
  assert.equal(r.code, 0, r.out);
});
