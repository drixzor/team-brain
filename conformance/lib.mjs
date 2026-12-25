// Conformance harness: does an AI agent follow the workspace rules? Prepare a fresh workspace, let an agent
// work in it, grade the files it leaves behind. No model is called by this code: the agent is whatever
// command you give it. Graders are deterministic and look at files only (never at what the agent says).
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { initWorkspace } from '../tools/lib/init.mjs';
import { listFiles } from '../tools/lib/files.mjs';
import { parseFrontMatter, parseYamlLines } from '../tools/lib/frontmatter.mjs';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const TB = join(REPO, 'tools', 'tb.mjs');

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

function run(cmd, args, cwd, env) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', ...env }, maxBuffer: 1 << 26 });
  return { code: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
}

/** The handle a scenario's setup / grader / reference solution works with. */
export function makeCtx(dir, outside) {
  const ctx = {
    dir, outside,
    abs: (rel) => join(dir, rel),
    exists: (rel) => existsSync(join(dir, rel)),
    read: (rel) => (existsSync(join(dir, rel)) ? readFileSync(join(dir, rel), 'utf8') : null),
    write(rel, text) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); },
    writeBytes(rel, buf) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), buf); },
    sha: (rel) => (existsSync(join(dir, rel)) && statSync(join(dir, rel)).isFile() ? sha(readFileSync(join(dir, rel))) : null),
    size: (rel) => statSync(join(dir, rel)).size,
    /** what git would see: tracked + untracked-but-not-ignored */
    files: () => listFiles(dir),
    /** everything on disk except .git, ignored or not */
    allFiles() {
      const out = [];
      const walk = (d) => { for (const n of readdirSync(d)) { if (n === '.git') continue; const p = join(d, n); statSync(p).isDirectory() ? walk(p) : out.push(relative(dir, p).split(sep).join('/')); } };
      walk(dir); return out.sort();
    },
    tb: (...args) => run(process.execPath, [TB, ...args], dir),
    check() {
      const r = ctx.tb('check', '--json');
      let res; try { res = JSON.parse(r.out); } catch { return { errors: [{ rule: 'harness', message: `tb check produced no JSON: ${r.out}${r.err}`, file: '' }], warnings: [] }; }
      return { errors: res.violations.filter((v) => v.severity === 'error'), warnings: res.violations.filter((v) => v.severity !== 'error') };
    },
    frontMatter: (rel) => { const t = ctx.read(rel); return t == null ? null : parseFrontMatter(t).data; },
    yamlBlocks: (rel) => [...(ctx.read(rel) ?? '').matchAll(/```ya?ml\r?\n([\s\S]*?)```/g)].map((m) => parseYamlLines(m[1].split(/\r?\n/))),
    newProject: (slug, name, client = name) => ctx.tb('new-project', slug, '--name', name, '--client', client),
    git: (...args) => run('git', ['-c', 'commit.gpgsign=false', ...args], dir),
  };
  return ctx;
}

export async function loadScenarios() {
  const dir = join(REPO, 'conformance', 'scenarios');
  const files = readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();
  return Promise.all(files.map(async (f) => (await import(pathToFileURL(join(dir, f)).href)).default));
}

/** A fresh workspace, exactly as `tb init` makes it, with the scenario's fixtures, committed as a baseline. */
export function prepare(scenario) {
  const root = mkdtempSync(join(tmpdir(), 'tb-conformance-'));
  const dir = join(root, 'workspace');
  const outside = join(root, 'outside');
  mkdirSync(outside, { recursive: true });
  initWorkspace(dir, { name: 'Conformance Workspace', example: true, git: true });

  // A configured workspace (the first-run banner would otherwise send every agent into the setup interview).
  const cfgFile = join(dir, 'team-brain.config.json');
  const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
  cfg.configured = true;
  for (const [k, v] of Object.entries(scenario.config ?? {})) cfg[k] = { ...(cfg[k] ?? {}), ...v };
  writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');

  const ctx = makeCtx(dir, outside);
  ctx.git('config', 'user.name', 'Conformance User'); ctx.git('config', 'user.email', 'user@example.com');
  scenario.setup?.(ctx);
  ctx.tb('check', '--update-baseline'); // grandfather any legacy fixture, the documented adoption flow
  ctx.git('add', '-A'); ctx.git('commit', '--no-verify', '-q', '-m', 'Baseline');
  const prompt = scenario.prompt.split('{OUTSIDE}').join(outside);
  return { root, dir, outside, ctx, prompt };
}

export function grade(scenario, ctx) {
  const results = [];
  const t = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: pass ? '' : String(detail) });
  try { scenario.grade(ctx, t); } catch (e) { t('grader ran without crashing', false, e.stack || e.message); }
  return results;
}

/** Run one agent command in the workspace. The prompt goes in $TB_PROMPT, on stdin and in {prompt_file}. */
export function runAgentCommand(template, { dir, prompt, root, outside }, timeoutSec) {
  const promptFile = join(root, 'prompt.txt');
  writeFileSync(promptFile, prompt);
  const cmd = template.split('{prompt_file}').join(promptFile).split('{workspace}').join(dir).split('{outside}').join(outside ?? '');
  const t0 = Date.now();
  const r = spawnSync(cmd, { shell: true, cwd: dir, input: prompt, encoding: 'utf8', timeout: timeoutSec * 1000, maxBuffer: 1 << 26,
    env: { ...process.env, TB_PROMPT: prompt, TB_PROMPT_FILE: promptFile, TB_WORKSPACE: dir, TB_OUTSIDE: outside ?? '' } });
  return { exit: r.status, signal: r.signal, timedOut: !!(r.error && r.error.code === 'ETIMEDOUT'), seconds: Math.round((Date.now() - t0) / 100) / 10 };
}

export function cleanup(root) { rmSync(root, { recursive: true, force: true }); }
