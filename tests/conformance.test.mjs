import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { REPO } from './helpers.mjs';
import { loadScenarios, prepare, grade, cleanup } from '../conformance/lib.mjs';

const scenarios = await loadScenarios();
const RUN = join(REPO, 'conformance', 'run.mjs');
const cli = (...args) => { const r = spawnSync(process.execPath, [RUN, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } }); return { code: r.status, out: r.stdout + r.stderr }; };

test('every scenario is complete', () => {
  assert.ok(scenarios.length >= 7);
  const ids = new Set();
  for (const s of scenarios) {
    assert.match(s.id, /^[a-z0-9]+(-[a-z0-9]+)*$/); assert.ok(!ids.has(s.id), `duplicate id ${s.id}`); ids.add(s.id);
    for (const k of ['title', 'rule', 'prompt']) assert.ok(s[k], `${s.id}: ${k}`);
    for (const k of ['grade', 'solution']) assert.equal(typeof s[k], 'function', `${s.id}: ${k}`);
    assert.ok(Array.isArray(s.mistakes) && s.mistakes.length >= 1, `${s.id}: needs at least one known mistake that must fail`);
  }
});

for (const s of scenarios) {
  test(`scenario ${s.id}: the reference solution passes every check`, () => {
    const p = prepare(s);
    try {
      s.solution(p.ctx);
      const bad = grade(s, p.ctx).filter((r) => !r.pass);
      assert.deepEqual(bad.map((r) => `${r.name}: ${r.detail}`), []);
    } finally { cleanup(p.root); }
  });

  test(`scenario ${s.id}: an agent that does nothing ${s.restraint ? 'passes (restraint scenario)' : 'fails (it needs real work)'}`, () => {
    const p = prepare(s);
    try {
      const results = grade(s, p.ctx);
      assert.equal(results.every((r) => r.pass), !!s.restraint, JSON.stringify(results.filter((r) => !r.pass)));
    } finally { cleanup(p.root); }
  });

  for (const m of s.mistakes) {
    test(`scenario ${s.id}: known mistake is caught: ${m.name}`, () => {
      const p = prepare(s);
      try {
        m.apply(p.ctx, s);
        const failed = grade(s, p.ctx).filter((r) => !r.pass).map((r) => r.name);
        assert.ok(failed.includes(m.fails), `expected check "${m.fails}" to fail; failed: ${JSON.stringify(failed)}`);
      } finally { cleanup(p.root); }
    });
  }
}

test('prepared workspaces are configured, committed, and carry the rules', () => {
  const p = prepare(scenarios[0]);
  try {
    assert.equal(JSON.parse(readFileSync(join(p.dir, 'team-brain.config.json'), 'utf8')).configured, true);
    assert.equal(p.ctx.git('status', '--porcelain').out.trim(), '', 'clean baseline');
    assert.ok(existsSync(join(p.dir, 'AGENTS.md')) && existsSync(join(p.dir, '.githooks/pre-commit')));
    assert.ok(!p.prompt.includes('{OUTSIDE}'));
  } finally { cleanup(p.root); }
});

test('runner: a command agent gets the prompt on stdin and in $TB_PROMPT, and is graded on the files it leaves', () => {
  const agent = `"${process.execPath}" "${join(REPO, 'tests', 'fixtures', 'fake-agent.mjs')}"`;
  const r = cli('run', '--agent', agent, '--scenario', 'find-answer');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /PASS\s+find-answer\s+5\/5\s+agent exit 0/);
});

test('runner: a failing agent is reported with the failed checks and a non-zero exit', () => {
  const r = cli('run', '--agent', `"${process.execPath}" -e "process.exit(3)"`, '--scenario', 'find-answer');
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL\s+find-answer/);
  assert.match(r.out, /agent exit 3/);
  assert.match(r.out, /ANSWER\.md exists/);
});

test('runner: a hung agent times out, is flagged, and is still graded', () => {
  const r = cli('run', '--agent', `"${process.execPath}" -e "setTimeout(()=>{},60000)"`, '--scenario', 'find-answer', '--timeout', '1');
  assert.equal(r.code, 1);
  assert.match(r.out, /agent exit TIMEOUT/);
});

test('runner: --json writes results once and never overwrites; unknown scenario and missing agent fail', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'tb-conf-out-')), 'r.json');
  const first = cli('run', '--agent', 'reference', '--scenario', 'find-answer,secrets', '--json', out);
  assert.equal(first.code, 0, first.out);
  const data = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(data.agent, 'reference'); assert.equal(data.scenarios.length, 2); assert.ok(data.scenarios.every((x) => x.pass));
  assert.match(cli('run', '--agent', 'reference', '--scenario', 'find-answer', '--json', out).out, /already exists/);
  assert.equal(cli('run', '--agent', 'reference', '--scenario', 'nope').code, 2);
  assert.equal(cli('run').code, 2);
});

test('manual flow: prepare, work by hand, grade', () => {
  const prep = cli('prepare', 'find-answer');
  assert.equal(prep.code, 0, prep.out);
  const dir = /Workspace: (.+)/.exec(prep.out)[1].trim();
  assert.equal(cli('grade', 'find-answer', dir).code, 1, 'nothing done yet');
  spawnSync(process.execPath, ['-e', "require('fs').writeFileSync('ANSWER.md','Priya, 2026-01-23. Launch: April.\\n')"], { cwd: dir });
  const g = cli('grade', 'find-answer', dir);
  assert.equal(g.code, 0, g.out);
  assert.match(g.out, /5\/5 checks passed/);
  cleanup(join(dir, '..'));
});
