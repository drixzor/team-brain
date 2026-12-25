import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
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
