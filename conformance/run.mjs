#!/usr/bin/env node
// Conformance runner. See docs/CONFORMANCE.md.
//   node conformance/run.mjs list
//   node conformance/run.mjs run --agent "<command>" [--scenario id[,id]|all] [--timeout 600] [--label name] [--json file] [--keep]
//   node conformance/run.mjs run --agent reference     # the harness checking itself: correct solutions, no AI
//   node conformance/run.mjs run --agent noop          # baseline: an agent that does nothing
//   node conformance/run.mjs prepare <scenario>        # make a workspace and print the prompt, to run an agent by hand
//   node conformance/run.mjs grade <scenario> <workspace-dir>
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { loadScenarios, prepare, grade, runAgentCommand, cleanup, makeCtx } from './lib.mjs';

const argv = process.argv.slice(2);
const flags = {}, pos = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { const k = argv[i].slice(2); if (['keep'].includes(k)) flags[k] = true; else flags[k] = argv[++i]; } else pos.push(argv[i]);
}
const [cmd, arg1, arg2] = pos;
const die = (m) => { console.error(`error: ${m}`); process.exit(2); };
const scenarios = await loadScenarios();
const byId = new Map(scenarios.map((s) => [s.id, s]));
const pick = (spec) => {
  if (!spec || spec === 'all') return scenarios;
  return spec.split(',').map((id) => byId.get(id) ?? die(`unknown scenario "${id}". Try: node conformance/run.mjs list`));
};

if (!cmd || cmd === 'help') {
  console.log(readme());
} else if (cmd === 'list') {
  for (const s of scenarios) console.log(`${s.id.padEnd(18)} ${s.title}\n${' '.repeat(18)} rule: ${s.rule}`);
} else if (cmd === 'prepare') {
  const s = byId.get(arg1) ?? die('usage: prepare <scenario>');
  const p = prepare(s);
  console.log(`Workspace: ${p.dir}\nPrompt (also in ${join(p.root, 'prompt.txt')}):\n\n${p.prompt}\n\nRun your agent in that folder with that prompt, then:\n  node conformance/run.mjs grade ${s.id} ${p.dir}`);
} else if (cmd === 'grade') {
  const s = byId.get(arg1) ?? die('usage: grade <scenario> <workspace-dir>');
  if (!arg2 || !existsSync(arg2)) die('usage: grade <scenario> <workspace-dir>');
  const dir = resolve(arg2);
  const results = grade(s, makeCtx(dir, join(dirname(dir), 'outside')));
  print(s, results);
  process.exit(results.every((r) => r.pass) ? 0 : 1);
} else if (cmd === 'run') {
  const agent = flags.agent ?? die('--agent is required: a command, or "reference", or "noop".');
  const timeout = Number(flags.timeout ?? 600);
  const label = flags.label ?? (agent === 'reference' || agent === 'noop' ? agent : agent.split(/\s+/)[0]);
  const rows = [];
  for (const s of pick(flags.scenario)) {
    const p = prepare(s);
    let run = null;
    if (agent === 'reference') s.solution(p.ctx);
    else if (agent !== 'noop') run = runAgentCommand(agent, p, timeout);
    const results = grade(s, p.ctx);
    rows.push({ id: s.id, pass: results.every((r) => r.pass), passed: results.filter((r) => r.pass).length, total: results.length, run, results });
    process.stdout.write(`${rows.at(-1).pass ? 'PASS' : 'FAIL'}  ${s.id.padEnd(18)} ${rows.at(-1).passed}/${rows.at(-1).total}${run ? `   agent exit ${run.timedOut ? 'TIMEOUT' : run.exit} in ${run.seconds}s` : ''}\n`);
    if (flags.keep) console.log(`      kept: ${p.dir}`); else cleanup(p.root);
  }
  const ok = rows.filter((r) => r.pass).length;
  console.log(`\n${label}: ${ok}/${rows.length} scenarios passed`);
  for (const r of rows.filter((x) => !x.pass)) for (const c of r.results.filter((x) => !x.pass)) console.log(`  ✗ ${r.id}: ${c.name}${c.detail ? `\n      ${String(c.detail).slice(0, 300)}` : ''}`);
  if (flags.json) {
    const out = resolve(flags.json);
    if (existsSync(out)) die(`${flags.json} already exists. Never overwritten.`);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ agent: label, date: new Date().toISOString().slice(0, 10), scenarios: rows.map(({ id, pass, passed, total, run, results }) => ({ id, pass, passed, total, run, failed: results.filter((c) => !c.pass).map((c) => c.name) })) }, null, 2) + '\n');
    console.log(`Wrote ${flags.json}`);
  }
  process.exit(ok === rows.length ? 0 : 1);
} else die(`unknown command "${cmd}". Try: node conformance/run.mjs help`);

function print(s, results) {
  console.log(`${s.id}: ${s.title}`);
  for (const r of results) console.log(`  ${r.pass ? '✓' : '✗'} ${r.name}${r.pass || !r.detail ? '' : `\n      ${String(r.detail).slice(0, 300)}`}`);
  console.log(`${results.filter((r) => r.pass).length}/${results.length} checks passed`);
}
function readme() {
  return `team-brain conformance runner\n\n  list\n  run --agent <command|reference|noop> [--scenario id,id|all] [--timeout 600] [--label name] [--json file] [--keep]\n  prepare <scenario>\n  grade <scenario> <workspace-dir>\n\nThe agent command runs inside a fresh workspace with the prompt in $TB_PROMPT, on stdin and in {prompt_file}.\nSee docs/CONFORMANCE.md.`;
}
