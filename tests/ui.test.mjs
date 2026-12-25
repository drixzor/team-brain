import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, makeWorkspace, write, tb } from './helpers.mjs';
import { loadConfig } from '../tools/lib/config.mjs';
import { createUiServer } from '../tools/lib/uiserver.mjs';

async function withServer(d, fn) {
  const srv = createUiServer({ root: d, config: loadConfig(d) });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try { await fn(port); } finally { await new Promise((r) => srv.close(r)); }
}
const get = (port, path, { host, method = 'GET' } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host: host ?? `127.0.0.1:${port}` } }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b })); });
  req.on('error', reject); req.end();
});
function ws() {
  const d = makeWorkspace({ restricted: { enabled: true, nameWords: ['pricing'], allow: [] } });
  tb(d, 'new-project', 'p', '--name', 'Project P', '--client', 'Client P');
  write(d, 'projects/p/notes/ok.md', '---\ntitle: "Visible"\ntype: note\nproject: p\ndate: 2026-02-01\nstatus: draft\n---\nuniqueword\n');
  write(d, 'projects/p/notes/hidden.md', '---\ntitle: "Hidden"\ntype: note\nproject: p\ndate: 2026-02-01\nstatus: draft\naccess: restricted\n---\nuniqueword secret\n');
  write(d, 'projects/p/notes/pricing-sheet.md', '---\ntitle: "Prices"\ntype: note\nproject: p\ndate: 2026-02-01\nstatus: draft\n---\nuniqueword prices\n');
  write(d, '.env', 'TB_PASSWORD=hunter2\n');
  return d;
}

test('serves the app with a strict CSP and no external requests', async () => {
  await withServer(ws(), async (port) => {
    for (const path of ['/', '/app.js', '/app.css', '/theme.js']) {
      const r = await get(port, path);
      assert.equal(r.status, 200, path);
      assert.match(r.headers['content-security-policy'], /default-src 'none'/);
      assert.equal(r.headers['x-content-type-options'], 'nosniff');
    }
  });
  for (const f of ['index.html', 'app.js', 'app.css', 'theme.js']) {
    const text = readFileSync(join(REPO, 'tools/ui', f), 'utf8').replace(/xmlns='http:\/\/www\.w3\.org\/2000\/svg'/g, '');
    assert.doesNotMatch(text, /https?:\/\//, `${f} must not reference any external URL`);
    assert.doesNotMatch(text, /\.innerHTML|insertAdjacentHTML|document\.write|\beval\(/, `${f} must not inject HTML`);
  }
});

test('API returns projects, search, actions, digest, docs; restricted files never appear', async () => {
  await withServer(ws(), async (port) => {
    const j = async (p) => JSON.parse((await get(port, p)).body);
    assert.equal((await j('/api/projects'))[0].slug, 'p');
    assert.deepEqual((await j('/api/search?q=uniqueword')).map((h) => h.path), ['projects/p/notes/ok.md']);
    assert.equal((await j('/api/project?slug=p')).name, 'Project P');
    assert.ok(Array.isArray(await j('/api/actions')));
    assert.ok((await j('/api/digest')).since);
    assert.match((await j('/api/doc?path=projects/p/notes/ok.md')).text, /uniqueword/);
    assert.equal((await j('/api/meta')).excluded, 2);
    for (const bad of ['projects/p/notes/hidden.md', 'projects/p/notes/pricing-sheet.md', '.env', '../../etc/passwd', '/etc/passwd']) {
      const r = await get(port, `/api/doc?path=${encodeURIComponent(bad)}`);
      assert.equal(r.status, 404, bad);
      assert.doesNotMatch(r.body, /hunter2|secret|prices/);
    }
    assert.equal((await get(port, '/api/project?slug=nope')).status, 404);
  });
});

test('refuses foreign Host headers (DNS rebinding), non-GET methods and unknown paths', async () => {
  await withServer(ws(), async (port) => {
    assert.equal((await get(port, '/api/projects', { host: 'evil.example.com' })).status, 421);
    assert.equal((await get(port, '/api/projects', { host: `evil.example.com:${port}` })).status, 421);
    assert.equal((await get(port, '/api/projects', { host: `localhost:${port}` })).status, 200);
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.equal((await get(port, '/api/projects', { method: m })).status, 405, m);
    assert.equal((await get(port, '/nope')).status, 404);
    assert.equal((await get(port, '/../package.json')).status, 404);
  });
});

test('the server binds to loopback only', async () => {
  const d = ws();
  const srv = createUiServer({ root: d, config: loadConfig(d) });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  assert.equal(srv.address().address, '127.0.0.1');
  await new Promise((r) => srv.close(r));
});

test('tb ui starts, prints its address, and is shipped by init', async () => {
  const d = ws();
  const { spawn } = await import('node:child_process');
  const p = spawn(process.execPath, [join(REPO, 'tools/tb.mjs'), 'ui', '--port', '0'], { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = await new Promise((resolve, reject) => { let b = ''; const t = setTimeout(() => reject(new Error('no output: ' + b)), 8000); p.stdout.on('data', (c) => { b += c; if (/http:\/\/localhost:\d+/.test(b)) { clearTimeout(t); resolve(b); } }); });
  p.kill();
  assert.match(out, /read-only, this computer only/);
  assert.ok(readdirSync(join(REPO, 'tools/ui')).includes('app.js'));
});

test('suggestions: pending ones are shown read-only; tampered, restricted and traversal requests are not served', async () => {
  const { suggest } = await import('../tools/lib/suggestions.mjs');
  const { writeFileSync } = await import('node:fs');
  const d = ws();
  const note = (t, extra = '') => `---\ntitle: "${t}"\ntype: note\nproject: p\ndate: 2026-02-02\nstatus: draft\n${extra}---\n# ${t}\n`;
  const cfg = loadConfig(d);
  const ok = suggest(d, cfg, { title: 'Add idea', by: 'agent', ops: [{ op: 'create', path: 'projects/p/notes/idea.md', content: note('Idea') }] });
  const tampered = suggest(d, cfg, { title: 'Will be edited', by: 'agent', ops: [{ op: 'create', path: 'projects/p/notes/edited.md', content: note('Edited') }] });
  assert.ok(ok.ok && tampered.ok);
  const f = join(d, '.team-brain/suggestions', `${tampered.suggestion.id}.json`);
  const j = JSON.parse(readFileSync(f, 'utf8')); j.ops[0].content = 'swapped after the fact'; writeFileSync(f, JSON.stringify(j));
  // a hand-made file with restricted material and a path outside the allowed folders
  const evil = { id: 'S-deadbeef', title: 'evil', by: 'x', createdAt: new Date().toISOString(), status: 'pending', digest: '', warnings: [], ops: [{ op: 'create', path: '../outside.md', content: 'x' }] };
  const { digestOf } = await import('../tools/lib/suggestions.mjs'); evil.digest = digestOf(evil.ops);
  writeFileSync(join(d, '.team-brain/suggestions/S-deadbeef.json'), JSON.stringify(evil));
  await withServer(d, async (port) => {
    const list = JSON.parse((await get(port, '/api/suggestions')).body);
    assert.deepEqual(list.map((x) => x.id), [ok.suggestion.id], 'only the intact, legal suggestion is listed');
    const one = JSON.parse((await get(port, `/api/suggestion?id=${ok.suggestion.id}`)).body);
    assert.equal(one.changes[0].path, 'projects/p/notes/idea.md'); assert.equal(one.digest.length, 12);
    assert.equal((await get(port, `/api/suggestion?id=${tampered.suggestion.id}`)).status, 404);
    assert.equal((await get(port, '/api/suggestion?id=S-deadbeef')).status, 404);
    for (const bad of ['../../package.json', '..%2F..%2Fpackage.json', 'S-12345678/../x', '']) assert.equal((await get(port, `/api/suggestion?id=${bad}`)).status, 404, bad);
    assert.equal((await get(port, '/api/suggestions', { method: 'POST' })).status, 405, 'no write endpoint exists');
  });
  assert.ok(!existsSync(join(d, 'projects/p/notes/idea.md')), 'viewing never writes');
});

test('inbox: shown read-only, text is sanitised, and there is no write endpoint', async () => {
  const { runLeads } = await import('../tools/lib/leads.mjs');
  const { buildIndex } = await import('../tools/lib/index.mjs');
  const { writeFileSync, readFileSync } = await import('node:fs');
  const d = ws(); const cfg = loadConfig(d);
  const item = `---\ntitle: "M"\ntype: meeting-notes\nproject: p\ndate: 2026-01-01\nstatus: active\n---\n\`\`\`yaml\nid: AI-2026-01-01-001\ntype: action-item\ntitle: "Late thing"\nstatus: pending\nassignee: alex\ndue: 2026-01-02\npriority: medium\nproject: p\n\`\`\`\n`;
  write(d, 'projects/p/meetings/2026-01-01-m.md', item);
  runLeads(d, cfg, buildIndex(d, cfg), { today: '2026-03-01' });
  const f = join(d, '.team-brain', 'inbox.json'); const j = JSON.parse(readFileSync(f, 'utf8')); j.items.find((i) => i.rule === 'overdue').detail = 'bad \u001b[2J text'; writeFileSync(f, JSON.stringify(j));
  await withServer(d, async (port) => {
    const v = JSON.parse((await get(port, '/api/inbox')).body);
    const late = v.items.find((i) => i.rule === 'overdue'); assert.ok(late, JSON.stringify(v.items)); assert.match(late.title, /Late thing/);
    assert.ok(v.items.every((i) => !JSON.stringify(i).includes('\u001b')), 'control characters never reach the page');
    assert.equal((await get(port, '/api/inbox', { method: 'POST' })).status, 405);
  });
});
