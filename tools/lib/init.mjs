// `tb init` — copy the team-brain scaffold into a directory. Never overwrites: existing files are skipped
// (so it also works for adopting a folder that already has content).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, statSync, chmodSync } from 'node:fs';
import { join, dirname, relative, resolve, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// What a workspace gets. Deliberately excludes this project's own tests, changelog, community files, README
// artwork and CI matrix: a workspace is not a fork of the tool.
const FILES = [
  'AGENTS.md', 'CLAUDE.md', '.aider.conf.yml', '.env.example', '.gitattributes',
  'team-brain.config.json', 'plans/ANCHORS.md',
  '.cursor/rules/always.mdc', '.cursor/mcp.json', '.mcp.json', '.github/copilot-instructions.md', '.gemini/settings.json',
  '.githooks/pre-commit',
];
const TREES = [
  { dir: '.claude/skills', all: true },
  { dir: '_templates', all: true },
  { dir: 'packs', all: true },
  { dir: 'tools', all: true, skip: (rel) => rel.startsWith('tools/scaffold') },
  { dir: 'docs', all: true, skip: (rel) => rel.startsWith('docs/assets') },
];
const EXAMPLE = 'projects/acme-example';

const WORKFLOW = `name: check
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: node tools/tb.mjs check --strict
`;

function* walk(dir, base = dir) {
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) yield* walk(abs, base);
    else yield relative(base, abs).split('\\').join('/');
  }
}

export function initWorkspace(targetArg, { name, example = false, git = true, dryRun = false } = {}) {
  const target = resolve(targetArg || '.');
  const plan = [];
  const add = (rel) => plan.push(rel);
  for (const f of FILES) if (existsSync(join(PKG, f))) add(f);
  for (const t of TREES) for (const rel of walk(join(PKG, t.dir), PKG)) if (!(t.skip && t.skip(rel))) add(rel);
  if (example) for (const rel of walk(join(PKG, EXAMPLE), PKG)) add(rel);
  add('.gitignore'); // shipped as tools/scaffold/gitignore: npm drops files named .gitignore when packing
  add('.github/workflows/check.yml');
  add('package.json');

  const result = { target, created: [], skipped: [], git: null, dryRun };
  for (const rel of plan) {
    const dest = join(target, rel);
    if (existsSync(dest)) { result.skipped.push(rel); continue; }
    result.created.push(rel);
    if (dryRun) continue;
    mkdirSync(dirname(dest), { recursive: true });
    if (rel === '.github/workflows/check.yml') writeFileSync(dest, WORKFLOW);
    else if (rel === '.gitignore') copyFileSync(join(PKG, 'tools', 'scaffold', 'gitignore'), dest);
    else if (rel === 'package.json') {
      writeFileSync(dest, JSON.stringify({
        name: (basename(target) || 'workspace').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'workspace',
        private: true, type: 'module', engines: { node: '>=20' },
        scripts: { tb: 'node tools/tb.mjs', check: 'node tools/tb.mjs check', 'hooks:install': 'node tools/tb.mjs hooks install' },
      }, null, 2) + '\n');
    } else if (rel === 'team-brain.config.json' && name) {
      const cfg = JSON.parse(readFileSync(join(PKG, rel), 'utf8'));
      cfg.workspace.name = name;
      writeFileSync(dest, JSON.stringify(cfg, null, 2) + '\n');
    } else copyFileSync(join(PKG, rel), dest);
    if (rel === '.githooks/pre-commit' || rel.endsWith('.sh')) chmodSync(dest, 0o755);
  }

  if (git && !dryRun) {
    try {
      const inRepo = (() => { try { execFileSync('git', ['rev-parse', '--git-dir'], { cwd: target, stdio: 'ignore' }); return true; } catch { return false; } })();
      if (!inRepo) execFileSync('git', ['init', '-b', 'main'], { cwd: target, stdio: 'ignore' });
      execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: target, stdio: 'ignore' });
      result.git = inRepo ? 'hooks enabled in existing repository' : 'repository created, hooks enabled';
    } catch { result.git = 'git not available: run `git init` and `node tools/tb.mjs hooks install` yourself'; }
  }
  return result;
}
