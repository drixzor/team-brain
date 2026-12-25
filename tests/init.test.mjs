import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const TB = join(import.meta.dirname, '..', 'tools', 'tb.mjs');
const run = (cwd, ...args) => {
  const r = spawnSync(process.execPath, [TB, ...args], { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  return { code: r.status, out: r.stdout + r.stderr };
};
const fresh = () => join(mkdtempSync(join(tmpdir(), 'tb-init-')), 'space');

test('init creates a workspace that passes its own strict check', () => {
  const d = fresh();
  const r = run(tmpdir(), 'init', d, '--name', 'Acme Studio', '--example', '--no-git');
  assert.equal(r.code, 0, r.out);
  for (const f of ['AGENTS.md', 'CLAUDE.md', 'team-brain.config.json', '_templates/meeting-notes.md', 'tools/tb.mjs', '.githooks/pre-commit', 'docs/CONVENTIONS.md', 'projects/acme-example/README.md', 'package.json']) {
    assert.ok(existsSync(join(d, f)), `${f} should exist`);
  }
  assert.equal(JSON.parse(readFileSync(join(d, 'team-brain.config.json'), 'utf8')).workspace.name, 'Acme Studio');
  const c = run(d, 'check', '--strict');
  assert.equal(c.code, 0, c.out);
});

test('init leaves out the tool\'s own tests, changelog and artwork', () => {
  const d = fresh();
  run(tmpdir(), 'init', d, '--no-git');
  for (const f of ['tests', 'CHANGELOG.md', 'CONTRIBUTING.md', 'docs/assets', 'LICENSE', 'projects/acme-example']) assert.ok(!existsSync(join(d, f)), `${f} must not be copied`);
});

test('init never overwrites existing files and says what it kept', () => {
  const d = fresh();
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'AGENTS.md'), 'MY OWN RULES');
  const r = run(tmpdir(), 'init', d, '--no-git');
  assert.equal(readFileSync(join(d, 'AGENTS.md'), 'utf8'), 'MY OWN RULES');
  assert.match(r.out, /skipped 1 that already exist/);
  const again = run(tmpdir(), 'init', d, '--no-git');
  assert.match(again.out, /Created 0 file/);
});

test('init --dry-run writes nothing', () => {
  const d = fresh();
  const r = run(tmpdir(), 'init', d, '--dry-run');
  assert.match(r.out, /Would create \d+ file/);
  assert.ok(!existsSync(d));
});

test('init sets up git and the hook, and the hook blocks a bad commit', { skip: process.platform === 'win32' ? 'hook needs a POSIX shell' : false }, () => {
  const d = fresh();
  assert.equal(run(tmpdir(), 'init', d).code, 0);
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: d, encoding: 'utf8' });
  assert.equal(git('config', 'core.hooksPath').stdout.trim(), '.githooks');
  assert.ok(statSync(join(d, '.githooks/pre-commit')).mode & 0o111, 'hook is executable');
  mkdirSync(join(d, 'projects/p'), { recursive: true });
  writeFileSync(join(d, 'projects/p/Bad Name.md'), 'no front matter');
  git('add', 'projects/p/Bad Name.md');
  const c = git('commit', '-m', 'bad');
  assert.notEqual(c.status, 0, 'commit should be refused');
});

test('the shipped gitignore copy matches the repo .gitignore (npm drops real .gitignore files)', () => {
  const root = join(import.meta.dirname, '..');
  assert.equal(readFileSync(join(root, 'tools/scaffold/gitignore'), 'utf8'), readFileSync(join(root, '.gitignore'), 'utf8'));
  const d = fresh();
  run(tmpdir(), 'init', d, '--no-git');
  assert.ok(existsSync(join(d, '.gitignore')) && !existsSync(join(d, 'tools/scaffold')));
});

test('init ships the MCP client configs and the server', () => {
  const d = fresh();
  run(tmpdir(), 'init', d, '--no-git');
  for (const f of ['.mcp.json', '.cursor/mcp.json', 'tools/mcp.mjs', 'tools/lib/index.mjs', 'docs/MCP.md']) assert.ok(existsSync(join(d, f)), f);
  assert.equal(JSON.parse(readFileSync(join(d, '.mcp.json'), 'utf8')).mcpServers['team-brain'].args[0], 'tools/mcp.mjs');
  assert.equal(JSON.parse(readFileSync(join(d, '.gemini/settings.json'), 'utf8')).mcpServers['team-brain'].command, 'node');
});

test('nothing the scaffold ships trips the restricted-name guard it also ships', async () => {
  // Regression: a tool file named after a default restricted word would be flagged in every workspace that turns the guard on.
  const { mkdtempSync, readFileSync: rf, writeFileSync: wf } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join: j } = await import('node:path');
  const { initWorkspace } = await import('../tools/lib/init.mjs');
  const { tb } = await import('./helpers.mjs');
  const d = j(mkdtempSync(j(tmpdir(), 'tb-names-')), 'w');
  initWorkspace(d, { name: 'Names', example: true, git: false });
  const cfgFile = j(d, 'team-brain.config.json');
  const cfg = JSON.parse(rf(cfgFile, 'utf8')); cfg.restricted = { ...(cfg.restricted ?? {}), enabled: true }; wf(cfgFile, JSON.stringify(cfg, null, 2));
  const res = JSON.parse(tb(d, 'check', '--json').out);
  const hits = res.violations.filter((v) => v.rule === 'restricted/name');
  assert.deepEqual(hits.map((v) => v.file), [], 'shipped files must not contain a default restricted word in their name');
});
