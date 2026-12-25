import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { REPO, makeWorkspace, write, tb } from './helpers.mjs';

const SERVER = join(REPO, 'tools', 'mcp.mjs');

/** Send lines to a fresh server and collect `expect` JSON responses (or time out). */
function talk(root, lines, expect, extra = []) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [SERVER, '--root', root, ...extra], { stdio: ['pipe', 'pipe', 'pipe'] });
    const got = []; let buf = '', err = '';
    const done = () => { p.kill(); resolve(got); };
    const timer = setTimeout(() => { p.kill(); reject(new Error(`timeout; got ${got.length}/${expect}; stderr: ${err}`)); }, 8000);
    p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) got.push(JSON.parse(l)); if (got.length >= expect) { clearTimeout(timer); return done(); } } });
    p.stderr.on('data', (c) => { err += c; });
    p.stdin.write(lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  });
}
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
const init = rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
const call = (id, name, args) => rpc(id, 'tools/call', { name, arguments: args });
const payload = (res) => JSON.parse(res.result.content[0].text);

function ws() {
  const d = makeWorkspace();
  tb(d, 'new-project', 'p', '--name', 'Project P', '--client', 'Client P');
  write(d, 'projects/p/notes/n.md', '---\ntitle: "Zebra stripes"\ntype: note\nproject: p\ndate: 2026-02-01\nstatus: draft\n---\ndistinctiveword here\n');
  write(d, 'projects/p/notes/hidden.md', '---\ntitle: "Hidden"\ntype: note\nproject: p\ndate: 2026-02-01\nstatus: draft\naccess: restricted\n---\ndistinctiveword secret\n');
  return d;
}

test('initialize negotiates the protocol version and advertises tools only', async () => {
  const [r, r2] = await talk(ws(), [init, rpc(2, 'initialize', { protocolVersion: '1999-01-01' })], 2);
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.equal(r.result.serverInfo.name, 'team-brain');
  assert.deepEqual(Object.keys(r.result.capabilities), ['tools']);
  assert.equal(r2.result.protocolVersion, '2025-06-18', 'unknown versions fall back to the newest supported');
});

test('tools/list exposes six read-only tools with schemas', async () => {
  const [, list] = await talk(ws(), [init, { jsonrpc: '2.0', method: 'notifications/initialized' }, rpc(2, 'tools/list')], 2);
  const names = list.result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['tb_actions', 'tb_projects', 'tb_project', 'tb_read', 'tb_recent', 'tb_search'].sort());
  for (const t of list.result.tools) { assert.equal(t.annotations.readOnlyHint, true); assert.equal(t.inputSchema.type, 'object'); assert.ok(t.description.length > 20); assert.equal(t.run, undefined); }
});

test('search, read and projects work end to end and never leak restricted files', async () => {
  const d = ws();
  const res = await talk(d, [init, call(2, 'tb_search', { query: 'distinctiveword' }), call(3, 'tb_read', { path: 'projects/p/notes/n.md' }), call(4, 'tb_read', { path: 'projects/p/notes/hidden.md' }), call(5, 'tb_projects', {}), call(6, 'tb_project', { project: 'p' })], 6);
  assert.deepEqual(payload(res[1]).map((h) => h.path), ['projects/p/notes/n.md']);
  assert.match(payload(res[2]).text, /distinctiveword here/);
  assert.equal(res[3].result.isError, true);
  assert.doesNotMatch(JSON.stringify(res), /distinctiveword secret/);
  assert.equal(payload(res[4])[0].slug, 'p');
  assert.equal(payload(res[5]).name, 'Project P');
});

test('errors: unknown tool, unknown method, missing argument, bad JSON, unknown project', async () => {
  const res = await talk(ws(), [init, call(2, 'nope', {}), rpc(3, 'resources/list'), call(4, 'tb_search', {}), '{not json', call(5, 'tb_project', { project: 'zzz' })], 6);
  assert.equal(res[1].error.code, -32602);
  assert.equal(res[2].error.code, -32601);
  assert.equal(res[3].result.isError, true);
  assert.match(res[3].result.content[0].text, /query/);
  assert.equal(res[4].error.code, -32700);
  assert.equal(res[5].result.isError, true);
});

test('notifications get no reply and the server answers ping', async () => {
  const res = await talk(ws(), [{ jsonrpc: '2.0', method: 'notifications/initialized' }, rpc(7, 'ping')], 1);
  assert.equal(res[0].id, 7);
});

test('by default there is no writing tool at all', async () => {
  const [, list] = await talk(ws(), [init, rpc(2, 'tools/list')], 2);
  assert.equal(list.result.tools.length, 6);
  assert.ok(list.result.tools.every((t) => t.annotations.readOnlyHint === true));
  assert.ok(!list.result.tools.some((t) => /suggest|approve|write/.test(t.name)));
});

test('--allow-suggest adds exactly one tool; it saves a pending suggestion and writes nothing', async () => {
  const d = ws();
  const good = { title: 'Log a note', files: [{ path: 'projects/p/notes/new-idea.md', content: '---\ntitle: "New idea"\ntype: note\nproject: p\ndate: 2026-02-02\nstatus: draft\n---\n# New idea\n' }] };
  const bad = { title: 'Overwrite', files: [{ path: 'projects/p/notes/n.md', content: 'x' }, { path: '../escape.md', content: 'x' }] };
  const [, list, ok, refused] = await talk(d, [init, rpc(2, 'tools/list'), call(3, 'tb_suggest', good), call(4, 'tb_suggest', bad)], 4, ['--allow-suggest']);
  const names = list.result.tools.map((t) => t.name);
  assert.equal(names.length, 7); assert.ok(names.includes('tb_suggest')); assert.ok(!names.some((n) => /approve|apply/.test(n)));
  assert.equal(list.result.tools.find((t) => t.name === 'tb_suggest').annotations.readOnlyHint, false);
  const v = payload(ok);
  assert.ok(v.saved && /^S-[0-9a-f]{8}$/.test(v.id));
  assert.match(v.next, /Nothing has been written/);
  const { existsSync } = await import('node:fs');
  assert.ok(!existsSync(join(d, 'projects/p/notes/new-idea.md')), 'the workspace must be untouched');
  assert.equal(refused.result.isError, true);
  const rules = payload(refused).problems.map((p) => p.rule);
  assert.ok(rules.includes('suggestion/exists') && rules.includes('suggestion/path'), rules.join(','));
  assert.equal(JSON.parse(tb(d, 'suggestions', 'list', '--json').out).length, 1, 'only the valid suggestion was saved');
});

test('tb_suggest can suggest an edit; the workspace file is untouched and the diff is what a person will see', async () => {
  const d = ws();
  const edited = '---\ntitle: "Zebra stripes"\ntype: note\nproject: p\ndate: 2026-02-01\nstatus: draft\n---\nedited body\n';
  const [, r] = await talk(d, [init, call(2, 'tb_suggest', { title: 'Edit the note', files: [{ path: 'projects/p/notes/n.md', content: edited, edit: true }] })], 2, ['--allow-suggest']);
  assert.equal(payload(r).saved, true);
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8'), /distinctiveword/, 'untouched');
  const shown = JSON.parse(tb(d, 'suggestions', 'show', payload(r).id, '--json').out);
  assert.equal(shown.changes[0].op, 'edit'); assert.match(shown.changes[0].diff, /-distinctiveword here\n\+edited body/);
});
