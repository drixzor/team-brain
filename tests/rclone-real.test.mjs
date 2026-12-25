// Integration tests against the REAL rclone binary (skipped when rclone is not installed).
// The remote is rclone's `local` backend, defined through environment variables, so no config
// file or cloud account is needed. CI installs rclone on Linux and macOS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeWorkspace, write, tb, tbEnv } from './helpers.mjs';

const probe = spawnSync('rclone', ['version'], { encoding: 'utf8' });
const hasRclone = !probe.error && probe.status === 0 && /^rclone v/.test(probe.stdout);
const skip = !hasRclone ? 'real rclone not installed' : process.platform === 'win32' ? 'local-backend paths differ on Windows' : false;

function setup() {
  const store = mkdtempSync(join(tmpdir(), 'tb-real-store-'));
  const d = makeWorkspace({ storage: { remote: 'tbtest', basePath: join(store, 'Projects'), assetsSubfolder: 'assets' } });
  const env = { RCLONE_CONFIG_TBTEST_TYPE: 'local' };
  return { d, store, env };
}

test('real rclone: storage test --write passes and leaves nothing behind', { skip }, () => {
  const { d, store, env } = setup();
  const r = tbEnv(d, env, 'storage', 'test', '--write');
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /can write/);
  assert.match(r.out, /removed its own probe file/);
  const left = spawnSync('find', [store, '-type', 'f'], { encoding: 'utf8' }).stdout.trim();
  assert.equal(left, '', 'probe file removed');
});

test('real rclone: push verifies, records, skips on repeat, and never overwrites', { skip }, () => {
  const { d, store, env } = setup();
  tb(d, 'new-project', 'one');
  write(d, 'projects/one/assets/hero.psd', 'v1 bytes');
  write(d, 'projects/one/assets/raw/clip.mov', 'clip bytes');
  const first = tbEnv(d, env, 'assets', 'push', 'one');
  assert.equal(first.code, 0, first.out + first.err);
  assert.match(first.out, /Uploaded 2/);
  const m = JSON.parse(readFileSync(join(d, 'projects/one/assets/assets.json'), 'utf8'));
  assert.deepEqual(m.assets.map((a) => a.state), ['verified', 'verified'], 'rclone check confirmed both copies');
  assert.equal(readFileSync(join(store, 'Projects/one/assets/hero.psd'), 'utf8'), 'v1 bytes');

  assert.match(tbEnv(d, env, 'assets', 'push', 'one').out, /Uploaded 0, skipped 2/);

  write(d, 'projects/one/assets/hero.psd', 'v2 bytes');
  const changed = tbEnv(d, env, 'assets', 'push', 'one');
  assert.match(changed.out, /conflicts 1/);
  assert.equal(readFileSync(join(store, 'Projects/one/assets/hero.psd'), 'utf8'), 'v1 bytes', 'remote untouched');
});

test('real rclone: a different file already at the remote path is a conflict, not an overwrite', { skip }, () => {
  const { d, store, env } = setup();
  tb(d, 'new-project', 'one');
  write(store, 'Projects/one/assets/hero.psd', 'SOMEONE ELSES FILE');
  write(d, 'projects/one/assets/hero.psd', 'mine');
  const r = tbEnv(d, env, 'assets', 'push', 'one');
  assert.match(r.out, /conflicts 1/);
  assert.equal(readFileSync(join(store, 'Projects/one/assets/hero.psd'), 'utf8'), 'SOMEONE ELSES FILE');
});

test('real rclone: pull downloads missing files and never overwrites local edits', { skip }, () => {
  const { d, env } = setup();
  tb(d, 'new-project', 'one');
  write(d, 'projects/one/assets/a.psd', 'remote a');
  assert.equal(tbEnv(d, env, 'assets', 'push', 'one').code, 0);

  const other = makeWorkspace(JSON.parse(readFileSync(join(d, 'team-brain.config.json'), 'utf8')));
  tb(other, 'new-project', 'one');
  assert.equal(tbEnv(other, env, 'assets', 'pull', 'one').code, 0);
  assert.equal(readFileSync(join(other, 'projects/one/assets/a.psd'), 'utf8'), 'remote a');
  write(other, 'projects/one/assets/a.psd', 'LOCAL EDIT');
  tbEnv(other, env, 'assets', 'pull', 'one');
  assert.equal(readFileSync(join(other, 'projects/one/assets/a.psd'), 'utf8'), 'LOCAL EDIT');
  assert.ok(!existsSync(join(other, 'projects/one/assets/assets.json.tmp')));
});

test('real rclone: unknown remote is reported with a hint', { skip }, () => {
  const d = makeWorkspace();
  const r = tbEnv(d, {}, 'storage', 'test');
  assert.equal(r.code, 1);
  assert.match(r.out, /remote "team-storage" is configured in rclone/);
});
