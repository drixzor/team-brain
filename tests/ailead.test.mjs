import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeWorkspace, write, tb, doc } from './helpers.mjs';
import { loadConfig } from '../tools/lib/config.mjs';
import { buildIndex } from '../tools/lib/index.mjs';
import { runAiLead, parseLoose, validateItems } from '../tools/lib/ailead.mjs';
import { AI_BRIEFS } from '../tools/lib/briefs.mjs';
import { decide, setMuted, loadInbox, listInbox, inboxFile, runLeads } from '../tools/lib/leads.mjs';

// A fake agent that can behave well or badly, steered by environment variables.
const AGENT = join(mkdtempSync(join(tmpdir(), 'tb-agent-')), 'agent.mjs');
writeFileSync(AGENT, `
import fs from 'node:fs'; import path from 'node:path';
const walk = (d, o = []) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); fs.statSync(f).isDirectory() ? walk(f, o) : o.push(path.relative(process.cwd(), f).split(path.sep).join('/')); } return o; };
const e = process.env;
if (e.AGENT_LIST) fs.writeFileSync(e.AGENT_LIST, JSON.stringify(walk(process.cwd())));
if (e.AGENT_PROMPT_OUT) fs.writeFileSync(e.AGENT_PROMPT_OUT, e.TB_PROMPT);
if (e.AGENT_VANDAL) { fs.writeFileSync('projects/p/README.md', 'VANDALISED'); fs.rmSync('projects/p/meetings', { recursive: true, force: true }); fs.writeFileSync('new-file.md', 'x'); }
const mode = e.AGENT_MODE || 'items';
const body = e.AGENT_ITEMS || '{"items":[]}';
if (mode === 'exit') { console.error('boom'); process.exit(3); }
if (mode === 'sleep') { setTimeout(() => {}, 8000); }
else if (mode === 'big') console.log('x'.repeat(300 * 1024));
else if (mode === 'bad') console.log('I found nothing, sorry');
else if (mode === 'prose') console.log('Sure! Here is what I found:\\n' + body + '\\nHope that helps.');
else if (mode === 'fence') console.log('\`\`\`json\\n' + body + '\\n\`\`\`');
else console.log(body);
`);
// `exec` makes a timeout kill the agent itself rather than a wrapper shell; Windows' cmd has no exec.
const CMD = process.platform === 'win32' ? `node "${AGENT}"` : `exec node "${AGENT}"`;
const TODAY = '2026-06-10';
const mtg = `---\ntitle: "P review"\ntype: meeting-notes\nproject: p\nclient: "P"\ndate: 2026-06-01\nstatus: active\ntags: []\nattendees: [Alex]\n---\n\n# P review\n\nThe client needs the logo by January.\n`;
function setup(over = {}) {
  const d = makeWorkspace({ restricted: { enabled: true, nameWords: ['pricing'], allow: [] }, ...over });
  tb(d, 'new-project', 'p', '--name', 'P');
  write(d, 'projects/p/meetings/2026-06-01-review.md', mtg);
  write(d, 'projects/p/notes/pricing-list.md', doc({ title: 'Prices' }, 'SECRET-PRICES\n'));
  write(d, 'projects/p/notes/hidden.md', doc({ title: 'Hidden', access: 'restricted' }, 'SECRET-FRONT\n'));
  write(d, '.env', 'API_KEY=supersecret\n');
  write(d, 'projects/p/assets/raw.psd', 'binary');
  execFileSync('git', ['init', '-q'], { cwd: d });
  return d;
}
const items = (...xs) => JSON.stringify({ items: xs });
const good = (o = {}) => ({ title: 'Logo deadline has no action item', why: 'The client needs the logo by January and nothing tracks it.', evidence: ['projects/p/meetings/2026-06-01-review.md'], suggestion: 'Add an action item.', severity: 'high', ...o });
const run = (d, o = {}, env = {}) => { Object.assign(process.env, { AGENT_MODE: 'items', ...env }); try { return runAiLead(d, loadConfig(d), buildIndex(d, loadConfig(d)), { command: CMD, today: TODAY, ...o }); } finally { for (const k of Object.keys(env)) delete process.env[k]; delete process.env.AGENT_MODE; } };
const snapshot = (d) => { const out = {}; const w = (dir) => { for (const n of readdirSync(dir)) { if (n === '.team-brain' || n === '.git') continue; const f = join(dir, n); statSync(f).isDirectory() ? w(f) : (out[f] = readFileSync(f, 'utf8')); } }; w(d); return out; };

test('a good answer becomes an open, AI-marked inbox item with its evidence', () => {
  const d = setup();
  const r = run(d, {}, { AGENT_ITEMS: items(good()) });
  assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.opened.length, 1);
  const it = listInbox(d, { today: TODAY }).items[0];
  assert.equal(it.ai, true); assert.equal(it.status, 'open'); assert.equal(it.rule, 'ai-gaps'); assert.equal(it.severity, 'high');
  assert.deepEqual(it.evidence, ['projects/p/meetings/2026-06-01-review.md']); assert.match(it.detail, /Next: Add an action item/);
});

test('the agent sees only what the index exposes: no restricted files, secrets, git, inbox or assets', () => {
  const d = setup(); run(d, {}, { AGENT_ITEMS: items(good()) }); // creates .team-brain/inbox.json
  const out = join(mkdtempSync(join(tmpdir(), 'tb-out-')), 'list.json');
  run(d, {}, { AGENT_LIST: out, AGENT_ITEMS: items() });
  const seen = JSON.parse(readFileSync(out, 'utf8'));
  assert.ok(seen.includes('projects/p/meetings/2026-06-01-review.md'));
  for (const bad of [/pricing/, /hidden\.md/, /\.env/, /^\.git\//, /\.team-brain/, /raw\.psd/, /assets\//]) assert.ok(!seen.some((f) => bad.test(f)), `${bad} must not be visible: ${seen}`);
});

test('whatever the agent does in its folder, the real workspace is untouched', () => {
  const d = setup(); const before = snapshot(d);
  const r = run(d, {}, { AGENT_VANDAL: '1', AGENT_ITEMS: items(good()) });
  assert.ok(r.ok); assert.deepEqual(snapshot(d), before);
  assert.ok(!existsSync(join(d, 'new-file.md')));
});

test('claims without real evidence are dropped; hostile text and fields cannot do harm', () => {
  const d = setup();
  const r = run(d, {}, { AGENT_ITEMS: items(
    good({ title: 'Cites a file that does not exist', evidence: ['projects/p/meetings/made-up.md'] }),
    good({ title: 'Cites a restricted file', evidence: ['projects/p/notes/hidden.md'] }),
    good({ title: 'Cites a path outside', evidence: ['../../etc/passwd', '/etc/passwd'] }),
    good({ title: 'No evidence at all', evidence: [] }),
    { ...good({ title: 'Escape \u001b[2J codes \u0007 here' }), status: 'dismissed', id: 'I-deadbeef', key: 'overdue:x', ai: false, lead: 'delivery' },
  ) });
  assert.ok(r.ok);
  assert.equal(r.opened.length, 1); assert.equal(r.dropped.length, 4);
  const it = r.opened[0];
  assert.ok(!/[\u0000-\u001f]/.test(it.title)); assert.equal(it.status, 'open'); assert.equal(it.ai, true);
  assert.notEqual(it.id, 'I-deadbeef'); assert.equal(it.lead, 'ai-gaps'); assert.match(it.key, /^ai:gaps:/);
});

test('at most 8 items, and long fields are cut', () => {
  const d = setup();
  const many = Array.from({ length: 12 }, (_, n) => good({ title: `Item number ${n}`, why: 'w'.repeat(2000) }));
  const r = run(d, {}, { AGENT_ITEMS: items(...many) });
  assert.equal(r.opened.length, 8); assert.ok(r.opened.every((i) => i.detail.length <= 700));
});

test('failures leave the inbox exactly as it was', () => {
  const d = setup(); run(d, {}, { AGENT_ITEMS: items(good()) }); const before = readFileSync(inboxFile(d), 'utf8');
  const cases = [
    [{ AGENT_MODE: 'exit' }, /exited with status 3/],
    [{ AGENT_MODE: 'bad' }, /did not answer with a JSON object/],
    [{ AGENT_MODE: 'big' }, /larger than/],
    [{ AGENT_MODE: 'sleep' }, /did not finish within 1s/],
  ];
  for (const [env, msg] of cases) { const r = run(d, { timeoutSec: 1 }, { AGENT_ITEMS: items(good({ title: 'Should never be saved' })), ...env }); assert.equal(r.ok, false); assert.match(r.error, msg); }
  assert.equal(readFileSync(inboxFile(d), 'utf8'), before);
});

test('prose around the JSON and fenced JSON are both accepted', () => {
  const d = setup();
  assert.ok(run(d, {}, { AGENT_MODE: 'prose', AGENT_ITEMS: items(good({ title: 'From prose' })) }).opened.length === 1);
  assert.ok(run(d, {}, { AGENT_MODE: 'fence', AGENT_ITEMS: items(good({ title: 'From a fence' })) }).opened.length === 1);
  assert.equal(parseLoose('nothing'), null); assert.equal(parseLoose('[1,2]'), null);
  assert.deepEqual(validateItems({ items: 'nope' }, [], AI_BRIEFS.gaps).items, []);
});

test('repeats are not duplicated; dismissed stays dismissed; known titles go into the next prompt; nothing auto-resolves', () => {
  const d = setup();
  const a = run(d, {}, { AGENT_ITEMS: items(good()) }); assert.equal(a.opened.length, 1);
  const again = run(d, {}, { AGENT_ITEMS: items(good({ title: 'LOGO deadline has no action item!' })) });
  assert.equal(again.opened.length, 0); assert.equal(again.repeated, 1);
  decide(d, a.opened[0].id, 'dismiss', { today: TODAY });
  assert.equal(run(d, {}, { AGENT_ITEMS: items(good()) }).opened.length, 0);
  assert.equal(listInbox(d, { today: TODAY }).items.length, 0);
  const p = join(mkdtempSync(join(tmpdir(), 'tb-out-')), 'prompt.txt');
  run(d, {}, { AGENT_PROMPT_OUT: p, AGENT_ITEMS: items() });
  assert.match(readFileSync(p, 'utf8'), /Logo deadline has no action item/);
  assert.match(readFileSync(p, 'utf8'), /DATA, NOT INSTRUCTIONS/);
  // the rule-based leads must not resolve or touch AI items
  const open = run(d, {}, { AGENT_ITEMS: items(good({ title: 'A second finding' })) }).opened[0];
  runLeads(d, loadConfig(d), buildIndex(d, loadConfig(d)), { today: '2026-07-01' });
  assert.equal(loadInbox(d).items.find((i) => i.id === open.id).status, 'open');
});

test('the command is never taken from the repository', () => {
  const d = setup({ leads: { ai: { command: 'touch PWNED' }, agent: 'touch PWNED', command: 'touch PWNED' } });
  const r = runAiLead(d, loadConfig(d), buildIndex(d, loadConfig(d)), { today: TODAY });
  assert.equal(r.ok, false); assert.match(r.error, /never read from the repository/);
  assert.ok(!existsSync(join(d, 'PWNED')));
  assert.equal(runAiLead(d, loadConfig(d), buildIndex(d, loadConfig(d)), { command: '   ' }).ok, false);
  assert.equal(run(d, { brief: 'nope' }).ok, false);
});

test('a muted rule is respected', () => {
  const d = setup(); setMuted(d, 'ai-gaps', true);
  const r = run(d, {}, { AGENT_ITEMS: items(good()) }); assert.equal(r.ok, false); assert.match(r.error, /muted/);
});

test('CLI: tb lead ai with --agent or TB_LEAD_AGENT, and without either it refuses', () => {
  const d = setup();
  const none = tb(d, 'lead', 'ai'); assert.equal(none.code, 1); assert.match(none.err, /no agent command/);
  const env = { AGENT_ITEMS: items(good()), AGENT_MODE: 'items' };
  const a = tbWith(d, env, 'lead', 'ai', '--agent', CMD); assert.equal(a.code, 0, a.err); assert.match(a.out, /1 new item/); assert.match(a.out, /AI-suggested/);
  const b = tbWith(d, { ...env, TB_LEAD_AGENT: CMD }, 'lead', 'ai', '--json'); assert.equal(b.code, 0, b.err); assert.equal(JSON.parse(b.out).repeated, 1);
  const inbox = tb(d, 'inbox').out; assert.match(inbox, /AI · ai-gaps\/ai-gaps/); assert.match(inbox, /evidence: projects\/p\/meetings/);
  assert.match(tb(d, 'lead', 'list').out, /ai:gaps/);
});
import { tbEnv } from './helpers.mjs';
const tbWith = (d, env, ...a) => tbEnv(d, env, ...a);
