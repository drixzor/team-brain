import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeWorkspace, write, tb, tbEnv, fakeRclone } from './helpers.mjs';

const skip = process.platform === 'win32' ? 'fake rclone needs a POSIX shell' : false;
const remoteDir = () => mkdtempSync(join(tmpdir(), 'tb-remote-'));

test('storage test: fails clearly when rclone is missing', { skip }, () => {
  const d = makeWorkspace();
  const r = tbEnv(d, { PATH: '/nonexistent' }, 'storage', 'test');
  assert.equal(r.code, 1);
  assert.match(r.out, /rclone is installed/);
  assert.match(r.out, /rclone\.org\/install/);
});

test('storage test: unknown remote lists the remotes it does know', { skip }, () => {
  const d = makeWorkspace();
  const r = tbEnv(d, fakeRclone(remoteDir(), { FAKE_REMOTES: 'other-remote' }), 'storage', 'test');
  assert.equal(r.code, 1);
  assert.match(r.out, /not found\. Known remotes: other-remote/);
  assert.match(r.out, /docs\/STORAGE-PROVIDERS\.md/);
});

test('storage test: connects, notes that the base path is created on first push, skips write by default', { skip }, () => {
  const d = makeWorkspace();
  const r = tbEnv(d, fakeRclone(remoteDir()), 'storage', 'test');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /can connect and list the remote/);
  assert.match(r.out, /created by the first push/);
  assert.match(r.out, /write access.*not tested/);
});

test('storage test --write uploads, reads back and removes only its own probe file', { skip }, () => {
  const d = makeWorkspace();
  const remote = remoteDir();
  const env = fakeRclone(remote);
  const r = tbEnv(d, env, 'storage', 'test', '--write');
  assert.equal(r.code, 0, r.out);
  for (const s of ['can write', 'can read back', 'removed its own probe file']) assert.match(r.out, new RegExp(s));
  const base = join(remote, 'Projects');
  assert.deepEqual(existsSync(base) ? readdirSync(base) : [], [], 'probe is gone, nothing else was touched');
});

test('storage test --write never deletes other files in the base path', { skip }, () => {
  const d = makeWorkspace();
  const remote = remoteDir();
  write(remote, 'Projects/keep-me.txt', 'precious');
  assert.equal(tbEnv(d, fakeRclone(remote), 'storage', 'test', '--write').code, 0);
  assert.equal(readFileSync(join(remote, 'Projects/keep-me.txt'), 'utf8'), 'precious');
});

test('storage test: auth and network failures get a specific hint', { skip }, () => {
  const d = makeWorkspace();
  const auth = tbEnv(d, fakeRclone(remoteDir(), { FAKE_FAIL: 'auth' }), 'storage', 'test');
  assert.equal(auth.code, 1);
  assert.match(auth.out, /Credentials were rejected/);
  const net = tbEnv(d, fakeRclone(remoteDir(), { FAKE_FAIL: 'net' }), 'storage', 'test');
  assert.match(net.out, /Could not reach the server/);
});

test('assets push: uploads, verifies, records; second push skips; changed file is a conflict', { skip }, () => {
  const d = makeWorkspace();
  const remote = remoteDir();
  const env = fakeRclone(remote);
  tb(d, 'new-project', 'one', '--name', 'One');
  write(d, 'projects/one/assets/hero.psd', 'v1');
  write(d, 'projects/one/assets/raw/clip.mov', 'clip');
  const first = tbEnv(d, env, 'assets', 'push', 'one');
  assert.equal(first.code, 0, first.out);
  assert.match(first.out, /Uploaded 2/);
  const manifest = JSON.parse(readFileSync(join(d, 'projects/one/assets/assets.json'), 'utf8'));
  assert.deepEqual(manifest.assets.map((a) => [a.file, a.state]), [['assets/hero.psd', 'verified'], ['assets/raw/clip.mov', 'verified']]);
  assert.equal(manifest.assets[0].remote_path, 'Projects/one/assets/hero.psd');
  assert.match(manifest.assets[0].sha256, /^[0-9a-f]{64}$/);
  assert.equal(readFileSync(join(remote, 'Projects/one/assets/hero.psd'), 'utf8'), 'v1');

  assert.match(tbEnv(d, env, 'assets', 'push', 'one').out, /Uploaded 0, skipped 2/);

  write(d, 'projects/one/assets/hero.psd', 'v2');
  const changed = tbEnv(d, env, 'assets', 'push', 'one');
  assert.match(changed.out, /conflicts 1/);
  assert.equal(readFileSync(join(remote, 'Projects/one/assets/hero.psd'), 'utf8'), 'v1', 'remote copy untouched');
});

test('assets push never overwrites a different file that is already on the remote', { skip }, () => {
  const d = makeWorkspace();
  const remote = remoteDir();
  tb(d, 'new-project', 'one');
  write(remote, 'Projects/one/assets/hero.psd', 'SOMEONE ELSES FILE');
  write(d, 'projects/one/assets/hero.psd', 'mine');
  const r = tbEnv(d, fakeRclone(remote), 'assets', 'push', 'one');
  assert.match(r.out, /conflicts 1/);
  assert.equal(readFileSync(join(remote, 'Projects/one/assets/hero.psd'), 'utf8'), 'SOMEONE ELSES FILE');
  assert.equal(JSON.parse(readFileSync(join(d, 'projects/one/assets/assets.json'), 'utf8')).assets.length, 0, 'nothing recorded for a file we did not upload');
});

test('assets push records an identical file that is already on the remote without re-uploading', { skip }, () => {
  const d = makeWorkspace();
  const remote = remoteDir();
  tb(d, 'new-project', 'one');
  write(remote, 'Projects/one/assets/hero.psd', 'same bytes');
  write(d, 'projects/one/assets/hero.psd', 'same bytes');
  const r = tbEnv(d, fakeRclone(remote), 'assets', 'push', 'one');
  assert.match(r.out, /already there 1/);
  const rec = JSON.parse(readFileSync(join(d, 'projects/one/assets/assets.json'), 'utf8')).assets[0];
  assert.deepEqual([rec.state, rec.origin], ['verified', 'reconciled']);
});

test('assets push honours storage_folder from the project README', { skip }, () => {
  const d = makeWorkspace();
  const remote = remoteDir();
  tb(d, 'new-project', 'one');
  const readme = join(d, 'projects/one/README.md');
  write(d, 'projects/one/README.md', readFileSync(readme, 'utf8').replace(/storage_folder:.*/, 'storage_folder: Client_One'));
  write(d, 'projects/one/assets/a.psd', 'x');
  tbEnv(d, fakeRclone(remote), 'assets', 'push', 'one');
  assert.ok(existsSync(join(remote, 'Projects/Client_One/assets/a.psd')));
});

test('assets pull downloads missing files and never overwrites local ones', { skip }, () => {
  const d = makeWorkspace();
  const remote = remoteDir();
  const env = fakeRclone(remote);
  tb(d, 'new-project', 'one');
  write(d, 'projects/one/assets/a.psd', 'remote-a');
  tbEnv(d, env, 'assets', 'push', 'one');

  const other = makeWorkspace();
  tb(other, 'new-project', 'one');
  write(other, 'projects/one/assets/b.psd', 'local-b');
  tbEnv(other, env, 'assets', 'pull', 'one');
  assert.equal(readFileSync(join(other, 'projects/one/assets/a.psd'), 'utf8'), 'remote-a');

  write(other, 'projects/one/assets/a.psd', 'LOCAL EDIT');
  tbEnv(other, env, 'assets', 'pull', 'one');
  assert.equal(readFileSync(join(other, 'projects/one/assets/a.psd'), 'utf8'), 'LOCAL EDIT');
});
