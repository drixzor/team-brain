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
  assert.match(tb(d, 'suggestions', 'show', j.id).out, /NEW\s+projects\/p\/notes\/a\.md/);
  assert.equal(digestOf(list.length ? getSuggestion(d, j.id).ops : []), j.digest);
});

test('the suggestions folder is gitignored in the scaffold', () => {
  assert.match(readFileSync(new URL('../tools/scaffold/gitignore', import.meta.url), 'utf8'), /^\.team-brain\/$/m);
});

// ---------------------------------------------------------------- edits and undo
import { undoPlan, undo, describeChanges, viewable } from '../tools/lib/suggestions.mjs';
const propose = suggest;
import { unifiedDiff } from '../tools/lib/diff.mjs';
import { createHash } from 'node:crypto';
const sha = (t) => createHash('sha256').update(t).digest('hex');
const edit = (path, content) => ({ op: 'edit', path, content });
const note = (body = '# Body\n', over = {}) => doc(over, body);

test('diff: unchanged is empty, changes show context, huge rewrites still correct', () => {
  assert.equal(unifiedDiff('a\nb', 'a\nb', 'x.md'), '');
  const d = unifiedDiff('1\n2\n3\n4\n5\n6\n7\n8\n9\n', '1\n2\n3\n4\nFIVE\n6\n7\n8\n9\n', 'x.md');
  assert.match(d, /^--- a\/x\.md\n\+\+\+ b\/x\.md\n@@ /); assert.match(d, /\n-5\n\+FIVE\n/);
  const big = Array.from({ length: 3000 }, (_, i) => `a${i}`).join('\n'), big2 = Array.from({ length: 3000 }, (_, i) => `b${i}`).join('\n');
  const d2 = unifiedDiff(big, big2, 'x.md');
  assert.ok(d2.includes('-a0') && d2.includes('+b2999'));
});

test('an edit is saved as pending, changes nothing, and shows an exact diff', () => {
  const d = setup(); write(d, 'projects/p/notes/n.md', note('line one\nline two\nline three\n'));
  const r = suggest(d, cfg(d), { title: 'Fix line two', ops: [edit('projects/p/notes/n.md', note('line one\nline 2\nline three\n'))] });
  assert.ok(r.ok, JSON.stringify(r.problems));
  assert.equal(r.suggestion.ops[0].base, sha(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8')));
  assert.match(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8'), /line two/);
  const c = describeChanges(d, cfg(d), r.suggestion)[0];
  assert.equal(c.op, 'edit'); assert.match(c.diff, /-line two\n\+line 2/); assert.equal(c.stale, false);
});

test('approve applies an edit exactly, and undo puts the file back byte for byte', () => {
  const d = setup(); const original = note('keep me\nchange me\n'); write(d, 'projects/p/notes/n.md', original);
  const after = note('keep me\nchanged\n');
  const r = propose(d, cfg(d), { ops: [edit('projects/p/notes/n.md', after), op('projects/p/notes/new.md', note())] });
  assert.ok(approve(d, cfg(d), r.suggestion.id, { digest: r.suggestion.digest }).ok);
  assert.equal(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8'), after);
  assert.ok(existsSync(join(d, 'projects/p/notes/new.md')));
  const plan = undoPlan(d, cfg(d), r.suggestion.id); assert.ok(plan.ok, JSON.stringify(plan));
  assert.equal(undo(d, cfg(d), r.suggestion.id, { digest: 'deadbeefdead' }).ok, false, 'wrong digest');
  assert.ok(undo(d, cfg(d), r.suggestion.id, { digest: plan.digest, by: 'alex' }).ok);
  assert.equal(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8'), original, 'restored byte for byte');
  assert.ok(!existsSync(join(d, 'projects/p/notes/new.md')), 'the file the suggestion created is removed');
  assert.equal(getSuggestion(d, r.suggestion.id).status, 'undone');
  assert.equal(undo(d, cfg(d), r.suggestion.id, {}).ok, false, 'cannot undo twice');
});

test('a stale edit is refused: the file changed after it was suggested', () => {
  const d = setup(); write(d, 'projects/p/notes/n.md', note('v1\n'));
  const r = propose(d, cfg(d), { ops: [edit('projects/p/notes/n.md', note('v1 plus mine\n'))] });
  write(d, 'projects/p/notes/n.md', note('v1 plus a teammate\n'));
  assert.equal(describeChanges(d, cfg(d), r.suggestion)[0].stale, true);
  const a = approve(d, cfg(d), r.suggestion.id, {});
  assert.equal(a.ok, false); assert.ok(a.problems.some((x) => x.rule === 'suggestion/stale'), JSON.stringify(a));
  assert.match(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8'), /teammate/, "the teammate's work is untouched");
});

test('edits that must be refused, and nothing is saved', () => {
  const d = setup({ restricted: { enabled: true, nameWords: ['pricing'], allow: [] } });
  write(d, 'projects/p/notes/n.md', note('hello\n'));
  write(d, 'projects/p/notes/secretish.md', note('hello\n', { access: 'restricted' }));
  write(d, 'projects/p/notes/pricing-list.md', note('hello\n'));
  mkdirSync(join(d, 'outside'), { recursive: true }); write(d, 'outside/target.md', note('hello\n'));
  let linked = true; try { symlinkSync(join(d, 'outside/target.md'), join(d, 'projects/p/notes/link.md')); } catch { linked = false; }
  const cases = [
    ['a missing file', edit('projects/p/notes/nope.md', note()), 'suggestion/missing'],
    ['no change', edit('projects/p/notes/n.md', note('hello\n')), 'suggestion/no-change'],
    ['a restricted file (front-matter)', edit('projects/p/notes/secretish.md', note('x\n', { access: 'restricted' })), 'suggestion/restricted'],
    ['a restricted file (name)', edit('projects/p/notes/pricing-list.md', note('changed\n')), 'suggestion/restricted'],
    ['making a file restricted', edit('projects/p/notes/n.md', note('hello\n', { access: 'restricted' })), 'suggestion/restricted'],
    ['a path outside the checked folders', edit('outside/target.md', note('changed\n')), 'suggestion/path'],
    ['a traversal path', edit('projects/../outside/target.md', note('changed\n')), 'suggestion/path'],
    ['a non-markdown file', edit('projects/p/notes/n.txt', 'x'), 'suggestion/path'],
    ['breaking the front-matter', edit('projects/p/notes/n.md', '# no front-matter any more\n'), null],
    ['adding a secret', edit('projects/p/notes/n.md', note('key ' + ['AKIA', 'ABCDEFGHIJKLMNOP'].join('') + '\n')), 'secret/pattern'],
  ];
  if (linked) cases.push(['writing through a symlink', edit('projects/p/notes/link.md', note('changed\n')), 'suggestion/symlink']);
  for (const [name, o, rule] of cases) {
    const r = propose(d, cfg(d), { ops: [o] });
    assert.equal(r.ok, false, `${name} must be refused`);
    if (rule) assert.ok(errors(r).includes(rule), `${name}: expected ${rule}, got ${errors(r)}`);
  }
  assert.match(readFileSync(join(d, 'outside/target.md'), 'utf8'), /hello/);
  noState(d);
});

test('an edit may fix a legacy file that already had problems; only NEW violations count', () => {
  const d = setup(); write(d, 'projects/p/notes/legacy.md', 'old file, no front-matter at all\n');
  const r = propose(d, cfg(d), { ops: [edit('projects/p/notes/legacy.md', 'old file, no front-matter at all\nand one more line\n')] });
  assert.ok(r.ok, JSON.stringify(r.problems));
  const fixed = propose(d, cfg(d), { ops: [edit('projects/p/notes/legacy.md', note('now it has front-matter\n'))] });
  assert.ok(fixed.ok, JSON.stringify(fixed.problems));
});

test('undo cannot discard later work, and a doctored record is refused', () => {
  const d = setup(); write(d, 'projects/p/notes/n.md', note('one\n'));
  const r = propose(d, cfg(d), { ops: [edit('projects/p/notes/n.md', note('two\n'))] });
  assert.equal(undoPlan(d, cfg(d), r.suggestion.id).ok, false, 'pending cannot be undone');
  approve(d, cfg(d), r.suggestion.id, {});
  write(d, 'projects/p/notes/n.md', note('two, then a teammate kept working\n'));
  const u = undo(d, cfg(d), r.suggestion.id, {});
  assert.equal(u.ok, false); assert.match(u.error, /changed since/);
  assert.match(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8'), /teammate kept working/);
  // doctored record: replace the saved "before" with other text
  const d2 = setup(); write(d2, 'projects/p/notes/n.md', note('one\n'));
  const r2 = propose(d2, cfg(d2), { ops: [edit('projects/p/notes/n.md', note('two\n'))] }); approve(d2, cfg(d2), r2.suggestion.id, {});
  const f = join(d2, '.team-brain/suggestions', `${r2.suggestion.id}.json`); const j = JSON.parse(readFileSync(f, 'utf8')); j.applied[0].before = 'evil replacement\n'; writeFileSync(f, JSON.stringify(j));
  const u2 = undo(d2, cfg(d2), r2.suggestion.id, {}); assert.equal(u2.ok, false); assert.match(u2.error, /modified/);
  assert.match(readFileSync(join(d2, 'projects/p/notes/n.md'), 'utf8'), /two/);
});

test('CLI: undo needs a terminal; show prints the diff; --json carries the changes', () => {
  const d = makeWorkspace(); tb(d, 'new-project', 'p', '--name', 'P'); write(d, 'projects/p/notes/n.md', note('a\nb\n'));
  const r = propose(d, cfg(d), { ops: [edit('projects/p/notes/n.md', note('a\nB\n'))] });
  assert.match(tb(d, 'suggestions', 'show', r.suggestion.id).out, /EDIT projects\/p\/notes\/n\.md[\s\S]*-b\n\+B/);
  assert.equal(JSON.parse(tb(d, 'suggestions', 'show', r.suggestion.id, '--json').out).changes[0].op, 'edit');
  approve(d, cfg(d), r.suggestion.id, {});
  const u = tb(d, 'suggestions', 'undo', r.suggestion.id);
  assert.equal(u.code, 3); assert.match(u.err, /person at a terminal/);
  assert.match(readFileSync(join(d, 'projects/p/notes/n.md'), 'utf8'), /B/);
});

test('viewing: an edit of a restricted file is not viewable and never shows a diff', () => {
  const d = setup({ restricted: { enabled: true, nameWords: ['pricing'], allow: [] } }); write(d, 'projects/p/notes/n.md', note('hello\n'));
  const r = propose(d, cfg(d), { ops: [edit('projects/p/notes/n.md', note('hello again\n'))] });
  assert.equal(viewable(d, cfg(d), r.suggestion), true);
  write(d, 'projects/p/notes/n.md', note('hello\n', { access: 'restricted' })); // the file became restricted afterwards
  assert.equal(viewable(d, cfg(d), r.suggestion), false);
  assert.match(describeChanges(d, cfg(d), r.suggestion)[0].note, /not shown/);
  assert.equal(describeChanges(d, cfg(d), r.suggestion)[0].diff, '');
});
