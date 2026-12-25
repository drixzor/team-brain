import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorkspace, write, tb, doc } from './helpers.mjs';

const rules = (dir, ...extra) => {
  const r = tb(dir, 'check', '--json', ...extra);
  return { code: r.code, v: JSON.parse(r.out).violations.map((x) => `${x.rule}::${x.file}`) };
};

test('a valid note passes', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/notes/ok-note.md', doc());
  assert.deepEqual(rules(d), { code: 0, v: [] });
});

test('missing / malformed front-matter is an error', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/notes/no-fm.md', '# nothing here\n');
  write(d, 'projects/p/notes/blank-first.md', '\n' + doc());
  const { code, v } = rules(d);
  assert.equal(code, 1);
  assert.ok(v.includes('fm/missing::projects/p/notes/no-fm.md'));
  assert.ok(v.includes('fm/missing::projects/p/notes/blank-first.md'));
});

test('required fields, vocabulary, status, date and project/folder match', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/notes/a.md', doc({ title: undefined }));
  write(d, 'projects/p/notes/b.md', doc({ type: 'memo' }));
  write(d, 'projects/p/notes/c.md', doc({ status: 'finished' }));
  write(d, 'projects/p/notes/d.md', doc({ date: '2026-02-31' }));
  write(d, 'projects/p/notes/e.md', doc({ project: 'other' }));
  const { v } = rules(d);
  for (const r of ['fm/required::projects/p/notes/a.md', 'fm/type::projects/p/notes/b.md', 'fm/status::projects/p/notes/c.md', 'fm/date::projects/p/notes/d.md', 'fm/project-mismatch::projects/p/notes/e.md']) assert.ok(v.includes(r), r);
});

test('naming: kebab-case enforced, README and legacy-exempt names allowed, version suffix warns', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/notes/Bad Name.md', doc());
  write(d, 'projects/p/notes/fine-name.md', doc());
  write(d, 'projects/p/notes/deck-final2.md', doc());
  write(d, 'projects/p/README.md', doc({ type: 'project' }));
  const r = JSON.parse(tb(d, 'check', '--json').out).violations;
  assert.ok(r.some((x) => x.rule === 'name/kebab-case' && x.file.endsWith('Bad Name.md')));
  assert.ok(r.some((x) => x.rule === 'name/version-suffix' && x.severity === 'warning'));
  assert.ok(!r.some((x) => x.file.endsWith('README.md')));
  assert.ok(!r.some((x) => x.file.endsWith('fine-name.md')));
});

test('meeting filename and date must agree', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/meetings/kickoff.md', doc({ type: 'meeting-notes' }));
  write(d, 'projects/p/meetings/2026-01-02-sync.md', doc({ type: 'meeting-notes', date: '2026-01-03' }));
  const { v } = rules(d);
  assert.ok(v.includes('meeting/filename::projects/p/meetings/kickoff.md'));
  assert.ok(v.includes('meeting/date-mismatch::projects/p/meetings/2026-01-02-sync.md'));
});

const item = (id, extra = '') => '```yaml\nid: ' + id + '\ntype: action-item\ntitle: "T"\nstatus: pending\nproject: p\n' + extra + '```\n';

test('action items: valid passes; duplicate ids, bad id, bad status are errors', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/meetings/2026-01-02-a.md', doc({ type: 'meeting-notes' }, item('AI-2026-01-02-001')));
  assert.equal(rules(d).code, 0);
  write(d, 'projects/p/meetings/2026-01-02-b.md', doc({ type: 'meeting-notes' }, item('AI-2026-01-02-001')));
  write(d, 'projects/p/meetings/2026-01-03-c.md', doc({ type: 'meeting-notes', date: '2026-01-03' }, item('AI-26-1-3-1')));
  write(d, 'projects/p/meetings/2026-01-04-d.md', doc({ type: 'meeting-notes', date: '2026-01-04' }, item('AI-2026-01-04-001').replace('status: pending', 'status: wip')));
  const { v } = rules(d);
  assert.ok(v.includes('ai/id-duplicate::projects/p/meetings/2026-01-02-a.md'));
  assert.ok(v.includes('ai/id-duplicate::projects/p/meetings/2026-01-02-b.md'));
  assert.ok(v.includes('ai/id-format::projects/p/meetings/2026-01-03-c.md'));
  assert.ok(v.includes('ai/status::projects/p/meetings/2026-01-04-d.md'));
});

test('size limit, raw media and secrets', () => {
  const d = makeWorkspace({ conventions: { idPrefix: 'AI', maxFileSizeMB: 1, checkPaths: ['projects', 'docs'] } });
  write(d, 'projects/p/deliverables/big.pdf', 'x'.repeat(1024 * 1024 + 10));
  write(d, 'projects/p/deliverables/logo.psd', 'x');
  write(d, 'projects/p/notes/leak.md', doc({}, 'token: ghp_' + 'a'.repeat(36) + '\n'));
  const { v } = rules(d);
  assert.ok(v.includes('size/limit::projects/p/deliverables/big.pdf'));
  assert.ok(v.includes('size/raw-media::projects/p/deliverables/logo.psd'));
  assert.ok(v.includes('secret/pattern::projects/p/notes/leak.md'));
});

test('restricted names and access: restricted are blocked only when enabled', () => {
  const off = makeWorkspace();
  write(off, 'projects/p/notes/pricing-sheet.md', doc());
  assert.equal(rules(off).code, 0);
  const on = makeWorkspace({ restricted: { enabled: true, nameWords: ['pricing', 'invoice'], allow: ['projects/p/notes/pricing-ok.md'] } });
  write(on, 'projects/p/notes/pricing-sheet.md', doc());
  write(on, 'projects/p/notes/pricing-ok.md', doc());
  write(on, 'projects/p/notes/innocent-name.md', doc({ access: 'restricted' }));
  const { v } = rules(on);
  assert.ok(v.includes('restricted/name::projects/p/notes/pricing-sheet.md'));
  assert.ok(!v.some((x) => x.includes('pricing-ok')));
  assert.ok(v.includes('restricted/front-matter::projects/p/notes/innocent-name.md'));
});

test('unfilled placeholders warn; --strict makes them fail', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/notes/todo.md', doc({}, 'Fill {{this in}}\n'));
  assert.equal(tb(d, 'check').code, 0);
  assert.equal(tb(d, 'check', '--strict').code, 1);
});

test('baseline grandfathers existing violations but not new ones', () => {
  const d = makeWorkspace();
  write(d, 'projects/p/notes/legacy.md', '# legacy, no front-matter\n');
  assert.equal(tb(d, 'check').code, 1);
  assert.equal(tb(d, 'check', '--update-baseline').code, 0);
  assert.equal(tb(d, 'check').code, 0);
  write(d, 'projects/p/notes/new-bad.md', '# also bad\n');
  assert.equal(tb(d, 'check').code, 1);
});
