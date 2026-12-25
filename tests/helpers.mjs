import { mkdtempSync, mkdirSync, writeFileSync, cpSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
export const TB = join(REPO, 'tools', 'tb.mjs');

/** A fresh, empty workspace: config + templates, no projects. Not a git repo (checks fall back to a directory walk). */
export function makeWorkspace(configOverride = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tb-test-'));
  cpSync(join(REPO, '_templates'), join(dir, '_templates'), { recursive: true });
  const cfg = JSON.parse(readFileSync(join(REPO, 'team-brain.config.json'), 'utf8'));
  Object.assign(cfg, configOverride);
  writeFileSync(join(dir, 'team-brain.config.json'), JSON.stringify(cfg, null, 2));
  return dir;
}

export function write(dir, rel, content) {
  const f = join(dir, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, content);
  return f;
}

export function tb(dir, ...args) {
  const r = spawnSync(process.execPath, [TB, ...args], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

export const doc = (over = {}, body = '# Body\n') => {
  const d = { title: '"T"', type: 'note', project: 'p', date: '2026-01-02', status: 'draft', ...over };
  return `---\n${Object.entries(d).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}`;
};
export { existsSync, readFileSync };
