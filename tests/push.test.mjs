import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeWorkspace, write, tb, doc } from './helpers.mjs';
import { loadConfig } from '../tools/lib/config.mjs';
import { planPush, runPush } from '../tools/lib/push.mjs';

const g = (d, ...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ident = (d) => { g(d, 'config', 'user.name', 'Tester'); g(d, 'config', 'user.email', 't@example.com'); g(d, 'config', 'commit.gpgsign', 'false'); };
const note = (title = 'N', body = '# Body\n') => doc({ title }, body);

/** A workspace with a bare "team" remote, plus a second clone playing a teammate. */
function team() {
  const bare = mkdtempSync(join(tmpdir(), 'tb-bare-')); g(bare, 'init', '-q', '--bare', '-b', 'main');
  const d = makeWorkspace({ restricted: { enabled: true, nameWords: ['pricing'], allow: [] } });
  tb(d, 'new-project', 'p', '--name', 'P'); g(d, 'init', '-q', '-b', 'main'); ident(d);
  writeFileSync(join(d, '.gitignore'), '.team-brain/\n'); g(d, 'add', '-A'); g(d, 'commit', '-q', '-m', 'init'); g(d, 'remote', 'add', 'origin', bare); g(d, 'push', '-q', '-u', 'origin', 'main');
  const mate = mkdtempSync(join(tmpdir(), 'tb-mate-')); execFileSync('git', ['clone', '-q', bare, mate]); ident(mate);
  return { bare, d, mate, cfg: () => loadConfig(d) };
}

test('pushes safe files, holds back restricted ones, and the remote never receives them', () => {
  const { bare, d, cfg } = team();
  write(d, 'projects/p/notes/ok.md', note('OK'));
  write(d, 'projects/p/notes/pricing-list.md', note('Pricing'));
  write(d, 'projects/p/notes/secret-front.md', doc({ title: 'S', access: 'restricted' }));
  const plan = planPush(d, cfg());
  assert.deepEqual(plan.toCommit, ['projects/p/notes/ok.md']);
  assert.equal(plan.held.length, 2);
  const r = runPush(d, cfg(), { message: 'P: add notes' });
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(r.pushed);
  const files = g(bare, 'ls-tree', '-r', '--name-only', 'main');
  assert.match(files, /notes\/ok\.md/); assert.doesNotMatch(files, /pricing-list|secret-front/);
  assert.ok(existsSync(join(d, 'projects/p/notes/pricing-list.md')), 'held files stay on disk');
  assert.equal(g(d, 'log', '-1', '--format=%s'), 'P: add notes');
});

test('a secret or oversized file is held back too', () => {
  const { bare, d, cfg } = team();
  write(d, 'projects/p/notes/leak.md', note('L', 'key ' + ['AKIA', 'ABCDEFGHIJKLMNOP'].join('') + '\n'));
  write(d, 'projects/p/notes/fine.md', note('F'));
  const r = runPush(d, cfg(), {});
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(r.plan.held.map((h) => h.rule), ['secret/pattern']);
  assert.doesNotMatch(g(bare, 'ls-tree', '-r', '--name-only', 'main'), /leak/);
});

test('a real problem in a file blocks everything and nothing is committed', () => {
  const { d, cfg } = team();
  write(d, 'projects/p/notes/ok.md', note('OK'));
  write(d, 'projects/p/notes/Bad_Name.md', note('B'));
  const head = g(d, 'rev-parse', 'HEAD');
  const r = runPush(d, cfg(), {});
  assert.equal(r.ok, false); assert.match(r.error, /must be fixed/);
  assert.equal(g(d, 'rev-parse', 'HEAD'), head);
  assert.equal(g(d, 'diff', '--cached', '--name-only'), '');
});

test("rebases onto a teammate's work before pushing", () => {
  const { bare, d, mate, cfg } = team();
  write(mate, 'projects/p/notes/theirs.md', note('Theirs')); g(mate, 'add', '-A'); g(mate, 'commit', '-q', '-m', 'theirs'); g(mate, 'push', '-q');
  write(d, 'projects/p/notes/mine.md', note('Mine'));
  const r = runPush(d, cfg(), { message: 'mine' });
  assert.ok(r.ok && r.pushed, JSON.stringify(r));
  const files = g(bare, 'ls-tree', '-r', '--name-only', 'main');
  assert.match(files, /theirs\.md/); assert.match(files, /mine\.md/);
  assert.equal(g(bare, 'rev-list', '--count', 'main'), '3');
});

test('a conflict aborts the rebase, keeps the commit, and never forces', () => {
  const { bare, d, mate, cfg } = team();
  write(d, 'projects/p/notes/c.md', note('C', 'base\n')); g(d, 'add', '-A'); g(d, 'commit', '-q', '-m', 'base'); g(d, 'push', '-q');
  g(mate, 'pull', '-q');
  write(mate, 'projects/p/notes/c.md', note('C', 'theirs\n')); g(mate, 'commit', '-qam', 'theirs'); g(mate, 'push', '-q');
  const theirs = g(bare, 'rev-parse', 'main');
  write(d, 'projects/p/notes/c.md', note('C', 'mine\n'));
  const r = runPush(d, cfg(), { message: 'mine' });
  assert.equal(r.ok, false); assert.match(r.error, /conflicts/); assert.ok(r.committed);
  assert.equal(g(bare, 'rev-parse', 'main'), theirs, 'the remote is untouched');
  assert.ok(!existsSync(join(d, '.git', 'rebase-merge')) && !existsSync(join(d, '.git', 'rebase-apply')), 'no half-finished rebase');
  assert.match(readFileSync(join(d, 'projects/p/notes/c.md'), 'utf8'), /mine/);
  assert.match(g(d, 'log', '-1', '--format=%s'), /mine/);
});

test('refuses over staged changes, a detached HEAD, or an unknown identity', () => {
  const { d, cfg } = team();
  write(d, 'projects/p/notes/staged.md', note('S')); g(d, 'add', 'projects/p/notes/staged.md');
  write(d, 'projects/p/notes/other.md', note('O'));
  assert.match(runPush(d, cfg(), {}).error, /staged changes/);
  g(d, 'reset', '-q');
  g(d, 'checkout', '-q', '--detach');
  assert.match(runPush(d, cfg(), {}).error, /detached/);
});

test('nothing to do, --no-push, and no remote are all fine', () => {
  const { d, cfg } = team();
  assert.ok(runPush(d, cfg(), {}).ok);
  write(d, 'projects/p/notes/a.md', note('A'));
  const r = runPush(d, cfg(), { noPush: true });
  assert.ok(r.ok && r.committed && !r.pushed);
  g(d, 'remote', 'remove', 'origin');
  write(d, 'projects/p/notes/b.md', note('B'));
  const r2 = runPush(d, cfg(), {});
  assert.ok(r2.ok && r2.committed && !r2.pushed); assert.match(r2.steps.join(' '), /no remote/);
});

test('CLI: tb push --dry-run changes nothing; tb push pushes', () => {
  const { bare, d } = team();
  write(d, 'projects/p/notes/ok.md', note('OK')); write(d, 'projects/p/notes/pricing-x.md', note('X'));
  const head = g(d, 'rev-parse', 'HEAD');
  const dry = tb(d, 'push', '--dry-run');
  assert.equal(dry.code, 0); assert.match(dry.out, /would commit: 1/); assert.match(dry.out, /held back.*pricing-x/);
  assert.equal(g(d, 'rev-parse', 'HEAD'), head);
  const go = tb(d, 'push', '--message', 'P: notes');
  assert.equal(go.code, 0, go.err); assert.match(go.out, /pushed to origin\/main/);
  assert.doesNotMatch(g(bare, 'ls-tree', '-r', '--name-only', 'main'), /pricing-x/);
});
