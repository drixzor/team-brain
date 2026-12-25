import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdirSync, symlinkSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeWorkspace, write, tb, doc } from './helpers.mjs';
import { loadConfig } from '../tools/lib/config.mjs';
import { suggest, approve, reject, getSuggestion, listSuggestions, validateOps, digestOf } from '../tools/lib/suggestions.mjs';

const meeting = (id = 'AI-2026-02-01-001', extra = '') => `---\ntitle: "P — review"\ntype: meeting-notes\nproject: p\nclient: "P"\ndate: 2026-02-01\nstatus: active\ntags: []\nattendees: [Alex]\n---\n\n# P — review\n\n## Action items\n\n\`\`\`yaml\nid: ${id}\ntype: action-item\ntitle: "Do it"\nstatus: pending\nassignee: alex\ndue: 2026-02-10\npriority: medium\nproject: p\nclient: "P"\nsource-meeting: projects/p/meetings/2026-02-01-review.md\n\`\`\`\n${extra}`;
const setup = (over = {}) => { const d = makeWorkspace({ approvals: { requireTty: false }, ...over }); tb(d, 'new-project', 'p', '--name', 'P'); return d; };
const cfg = (d) => loadConfig(d);
const op = (path, content) => ({ op: 'create', path, content });
const errors = (r) => r.problems.filter((p) => p.severity === 'error').map((p) => p.rule);
const noState = (d) => assert.ok(!existsSync(join(d, '.team-brain')) || readdirSync(join(d, '.team-brain', 'suggestions')).length === 0, 'a refused suggestion must not be saved');

test('a valid suggestion is saved as pending and writes nothing', () => {
  const d = setup();
  const r = suggest(d, cfg(d), { title: 'Log review', by: 'agent', ops: [op('projects/p/meetings/2026-02-01-review.md', meeting())] });
  assert.ok(r.ok, JSON.stringify(r.problems));
  assert.match(r.suggestion.id, /^S-[0-9a-f]{8}$/);
  assert.equal(r.suggestion.status, 'pending');
  assert.ok(!existsSync(join(d, 'projects/p/meetings/2026-02-01-review.md')));
  assert.equal(listSuggestions(d).length, 1);
});

test('every kind of unsafe or invalid suggestion is refused and nothing is saved', () => {
  const d = setup({ restricted: { enabled: true, nameWords: ['proposal', 'pricing'], allow: [] } });
  mkdirSync(join(d, 'outside'), { recursive: true });
  try { symlinkSync(join(d, 'outside'), join(d, 'projects/p/linked')); } catch { /* symlinks may be unavailable: that case is skipped below */ }
  const big = 'x'.repeat(200 * 1024 + 1);
  const cases = [
    ['overwriting an existing file', [op('projects/p/README.md', doc())], 'suggestion/exists'],
    ['".." traversal', [op('projects/../outside/x.md', doc())], 'suggestion/path'],
    ['an absolute path', [op('/tmp/x.md', doc())], 'suggestion/path'],
    ['a windows drive path', [op('C:/x.md', doc())], 'suggestion/path'],
    ['backslashes', [op('projects\\p\\x.md', doc())], 'suggestion/path'],
    ['a hidden folder', [op('projects/.hidden/x.md', doc())], 'suggestion/path'],
    ['a non-markdown file', [op('projects/p/notes/run.sh', 'echo hi')], 'suggestion/path'],
    ['a path outside the checked folders', [op('scripts/x.md', doc())], 'suggestion/path'],
    ['the same path twice', [op('projects/p/notes/a.md', doc()), op('projects/p/notes/a.md', doc())], 'suggestion/duplicate'],
    ['a NUL byte', [op('projects/p/notes/a.md', 'a\0b')], 'suggestion/content'],
    ['content over 200 KB', [op('projects/p/notes/a.md', big)], 'suggestion/size'],
    ['restricted front-matter', [op('projects/p/notes/a.md', doc({ access: 'restricted' }))], 'suggestion/restricted'],
    ['a restricted file name', [op('projects/p/notes/pricing-sheet.md', doc())], 'restricted/name'],
    ['a secret in the content', [op('projects/p/notes/a.md', doc({}, 'key ' + ['AKIA', 'ABCDEFGHIJKLMNOP'].join('') + '\n'))], 'secret/pattern'],
    ['missing front-matter', [op('projects/p/notes/a.md', '# no front-matter\n')], null],
    ['a kebab-case violation', [op('projects/p/notes/Bad Name.md', doc())], 'name/kebab-case'],
    ['an operation other than create', [{ op: 'delete', path: 'projects/p/notes/a.md', content: '' }], 'suggestion/op'],
    ['an empty suggestion', [], 'suggestion/empty'],
    ['too many files', Array.from({ length: 21 }, (_, i) => op(`projects/p/notes/n${i}.md`, doc())), 'suggestion/too-many'],
  ];
  for (const [name, ops, rule] of cases) {
    const r = suggest(d, cfg(d), { ops });
    assert.equal(r.ok, false, `${name} must be refused`);
    if (rule) assert.ok(errors(r).includes(rule), `${name}: expected ${rule}, got ${errors(r)}`);
  }
  if (existsSync(join(d, 'projects/p/linked'))) assert.ok(errors(suggest(d, cfg(d), { ops: [op('projects/p/linked/x.md', doc())] })).includes('suggestion/symlink'));
  noState(d);
});

test('approve is refused without a terminal by default, and writes nothing', () => {
  const d = makeWorkspace(); tb(d, 'new-project', 'p', '--name', 'P'); // requireTty stays true
  const r = suggest(d, cfg(d), { ops: [op('projects/p/notes/a.md', doc())] });
  const a = tb(d, 'suggestions', 'approve', r.suggestion.id);
  assert.equal(a.code, 3); assert.match(a.err, /person at a terminal/);
  assert.ok(!existsSync(join(d, 'projects/p/notes/a.md')));
  assert.equal(getSuggestion(d, r.suggestion.id).status, 'pending');
});

test('approve writes exactly the suggested files, passes tb check, and cannot be repeated', () => {
  const d = setup();
  const content = meeting();
  const r = suggest(d, cfg(d), { ops: [op('projects/p/meetings/2026-02-01-review.md', content), op('projects/p/notes/idea.md', doc())] });
  const a = approve(d, cfg(d), r.suggestion.id, { digest: r.suggestion.digest, by: 'alex' });
  assert.ok(a.ok, JSON.stringify(a));
  assert.equal(readFileSync(join(d, 'projects/p/meetings/2026-02-01-review.md'), 'utf8'), content);
  assert.equal(getSuggestion(d, r.suggestion.id).status, 'applied');
  assert.equal(getSuggestion(d, r.suggestion.id).appliedBy, 'alex');
  assert.equal(tb(d, 'check').code, 0, 'applied files must pass tb check');
  assert.equal(approve(d, cfg(d), r.suggestion.id, {}).ok, false, 'approving twice must fail');
  assert.equal(listSuggestions(d, { status: 'pending' }).length, 0);
});

test('a wrong or short digest is refused', () => {
  const d = setup();
  const r = suggest(d, cfg(d), { ops: [op('projects/p/notes/a.md', doc())] });
  for (const bad of ['deadbeefdead', r.suggestion.digest.slice(0, 4), '']) assert.equal(approve(d, cfg(d), r.suggestion.id, { digest: bad }).ok, false, `digest "${bad}"`);
  assert.ok(!existsSync(join(d, 'projects/p/notes/a.md')));
});

test('a suggestion edited after it was created is refused', () => {
  const d = setup();
  const r = suggest(d, cfg(d), { ops: [op('projects/p/notes/a.md', doc())] });
  const file = join(d, '.team-brain/suggestions', `${r.suggestion.id}.json`);
  const j = JSON.parse(readFileSync(file, 'utf8')); j.ops[0].content = doc({}, '# swapped after review\n'); writeFileSync(file, JSON.stringify(j));
  const a = approve(d, cfg(d), r.suggestion.id, {});
  assert.equal(a.ok, false); assert.match(a.error, /modified after/);
  assert.ok(!existsSync(join(d, 'projects/p/notes/a.md')));
});

test('approving re-validates: all-or-nothing when one target appeared in the meantime', () => {
  const d = setup();
  const r = suggest(d, cfg(d), { ops: [op('projects/p/notes/first.md', doc()), op('projects/p/notes/second.md', doc())] });
  write(d, 'projects/p/notes/second.md', doc({}, '# someone got there first\n'));
  const a = approve(d, cfg(d), r.suggestion.id, {});
  assert.equal(a.ok, false);
  assert.ok(!existsSync(join(d, 'projects/p/notes/first.md')), 'the first file must not be written when the second cannot be');
  assert.equal(readFileSync(join(d, 'projects/p/notes/second.md'), 'utf8').includes('got there first'), true, 'the existing file is untouched');
});

test('two suggestions claiming the same action-item id cannot both be applied', () => {
  const d = setup();
  const a = suggest(d, cfg(d), { ops: [op('projects/p/meetings/2026-02-01-a.md', meeting('AI-2026-02-01-001'))] });
  const b = suggest(d, cfg(d), { ops: [op('projects/p/meetings/2026-02-01-b.md', meeting('AI-2026-02-01-001'))] });
  assert.ok(a.ok && b.ok, 'each is fine on its own');
  assert.ok(approve(d, cfg(d), a.suggestion.id, {}).ok);
  const second = approve(d, cfg(d), b.suggestion.id, {});
  assert.equal(second.ok, false);
  assert.ok(second.problems.some((p) => p.rule === 'ai/id-duplicate'), JSON.stringify(second));
  assert.ok(!existsSync(join(d, 'projects/p/meetings/2026-02-01-b.md')));
});

test('reject keeps everything unwritten and blocks later approval', () => {
  const d = setup();
  const r = suggest(d, cfg(d), { ops: [op('projects/p/notes/a.md', doc())] });
  assert.ok(reject(d, r.suggestion.id, { reason: 'not now', by: 'alex' }).ok);
  assert.equal(getSuggestion(d, r.suggestion.id).status, 'rejected');
  assert.equal(approve(d, cfg(d), r.suggestion.id, {}).ok, false);
  assert.ok(!existsSync(join(d, 'projects/p/notes/a.md')));
});

test('suggestion ids are validated, so they cannot be used to read other files', () => {
  const d = setup();
  write(d, 'secret.json', '{"id":"../secret"}');
  for (const id of ['../secret', '../../etc/passwd', 'S-xyz', '', 'S-12345678/../../x']) assert.equal(getSuggestion(d, id), null, id);
  assert.notEqual(tb(d, 'suggestions', 'show', '../secret').code, 0);
});

test('CLI: suggest from stdin spec, list, show; --json is machine readable', async () => {
  const d = setup();
  const { spawnSync } = await import('node:child_process');
  const { TB } = await import('./helpers.mjs');
  const spec = JSON.stringify({ title: 'Two notes', by: 'agent', ops: [{ path: 'projects/p/notes/a.md', content: doc() }, { path: 'projects/p/notes/b.md', content: doc() }] });
  const r = spawnSync(process.execPath, [TB, 'suggest', '--spec', '-', '--json'], { cwd: d, input: spec, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout); assert.ok(j.ok && /^S-/.test(j.id));
  const list = JSON.parse(tb(d, 'suggestions', 'list', '--json').out);
  assert.equal(list.length, 1); assert.deepEqual(list[0].files.sort(), ['projects/p/notes/a.md', 'projects/p/notes/b.md']);
  assert.match(tb(d, 'suggestions', 'show', j.id).out, /\+\+\+ projects\/p\/notes\/a\.md/);
  assert.equal(digestOf(list.length ? getSuggestion(d, j.id).ops : []), j.digest);
});

test('the suggestions folder is gitignored in the scaffold', () => {
  assert.match(readFileSync(new URL('../tools/scaffold/gitignore', import.meta.url), 'utf8'), /^\.team-brain\/$/m);
});
