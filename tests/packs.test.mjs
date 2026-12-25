import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, makeWorkspace, write, tb } from './helpers.mjs';
import { parseFrontMatter } from '../tools/lib/frontmatter.mjs';
import { TYPES } from '../tools/lib/check.mjs';

const PACKS = readdirSync(join(REPO, 'packs'));
const AGENTS = '# Rules\n\nSome rules.\n\n## Pointers\n\n- docs\n';

function ws() {
  const d = makeWorkspace();
  cpSync(join(REPO, 'packs'), join(d, 'packs'), { recursive: true });
  writeFileSync(join(d, 'AGENTS.md'), AGENTS);
  tb(d, 'new-project', 'demo', '--name', 'Demo Project', '--client', 'Demo Client');
  return d;
}
const cfg = (d) => JSON.parse(readFileSync(join(d, 'team-brain.config.json'), 'utf8'));

test('there are packs to test', () => assert.ok(PACKS.length >= 4, PACKS.join(',')));

for (const name of PACKS) {
  test(`pack contract: ${name}`, () => {
    const dir = join(REPO, 'packs', name);
    const meta = JSON.parse(readFileSync(join(dir, 'pack.json'), 'utf8'));
    assert.equal(meta.name, name);
    assert.ok(meta.title && meta.description);
    assert.ok(meta.workspace.projectNoun && meta.workspace.counterpartyNoun);
    for (const w of meta.restrictedWords ?? []) assert.match(w, /^[a-z0-9]+$/, `restricted word "${w}" must be one lowercase token`);
    assert.match(readFileSync(join(dir, 'ADDENDUM.md'), 'utf8'), /^## Pack: /);
    const templates = readdirSync(join(dir, '_templates')).filter((f) => f.endsWith('.md'));
    assert.ok(templates.length >= 1);
    for (const t of templates) {
      const text = readFileSync(join(dir, '_templates', t), 'utf8');
      const { data } = parseFrontMatter(text);
      assert.ok(data, `${t}: front-matter must be the first bytes`);
      assert.ok(TYPES.includes(data.type), `${t}: type "${data.type}" is outside the closed vocabulary`);
      assert.equal(data.project, '{{project-slug}}', `${t}: project must be {{project-slug}}`);
      assert.match(text, /Target: projects\/\{\{project-slug\}\}\/(notes|reports|deliverables)\/\{\{slug\}\}\.md/, `${t}: needs a Target line`);
      assert.ok(!/\b(AI-\d{4}-\d{2}-\d{2}-\d{3})\b/.test(text), `${t}: must not hard-code an action item id`);
    }
  });

  test(`pack ${name}: apply is idempotent and every template makes a valid document`, () => {
    const d = ws();
    const meta = JSON.parse(readFileSync(join(REPO, 'packs', name, 'pack.json'), 'utf8'));
    const before = cfg(d);

    const first = tb(d, 'pack', 'apply', name);
    assert.equal(first.code, 0, first.out + first.err);
    const c = cfg(d);
    assert.equal(c.workspace.projectNoun, meta.workspace.projectNoun);
    assert.equal(c.restricted.enabled, true);
    for (const w of [...before.restricted.nameWords, ...meta.restrictedWords]) assert.ok(c.restricted.nameWords.includes(w), `${w} kept/added`);
    const agents = readFileSync(join(d, 'AGENTS.md'), 'utf8');
    assert.equal(agents.split(`team-brain:pack ${name}:start`).length - 1, 1);
    assert.ok(agents.indexOf(`pack ${name}:start`) < agents.indexOf('## Pointers'), 'block sits before Pointers');
    assert.ok(agents.startsWith('# Rules\n\nSome rules.'), 'existing content untouched');

    const second = tb(d, 'pack', 'apply', name);
    assert.equal(second.code, 0);
    assert.match(second.out, /AGENTS.md section unchanged/);
    assert.deepEqual(cfg(d), c, 'config unchanged on re-apply');
    assert.equal(readFileSync(join(d, 'AGENTS.md'), 'utf8'), agents);

    for (const t of readdirSync(join(REPO, 'packs', name, '_templates'))) {
      const slug = `sample-${t.replace(/\.md$/, '')}`;
      const r = tb(d, 'new-doc', 'demo', t.replace(/\.md$/, ''), slug, '--title', 'A Title', '--date', '2026-03-02');
      assert.equal(r.code, 0, `${t}: ${r.out}${r.err}`);
      const rel = /Created (\S+)/.exec(r.out)[1];
      let text = readFileSync(join(d, rel), 'utf8');
      assert.doesNotMatch(text, /COPY, don't edit/, 'authoring note stripped');
      assert.doesNotMatch(text, /\{\{(project-slug|slug|YYYY-MM-DD)\}\}/, 'known placeholders filled');
      assert.match(text, /Demo Client|Demo Project|A Title/, 'filled from README / --title');
      writeFileSync(join(d, rel), text.replace(/\{\{[^}]+\}\}/g, 'x'));
    }
    const readme = join(d, 'projects/demo/README.md'); // new-project leaves fill-ins for a person; fill them here
    writeFileSync(readme, readFileSync(readme, 'utf8').replace(/\{\{[^}]+\}\}/g, 'x'));
    const check = tb(d, 'check', '--strict');
    assert.equal(check.code, 0, check.out);
  });
}

test('pack apply --dry-run changes nothing; unknown pack fails clearly', () => {
  const d = ws();
  const snap = readFileSync(join(d, 'AGENTS.md'), 'utf8') + JSON.stringify(cfg(d));
  const r = tb(d, 'pack', 'apply', 'law', '--dry-run');
  assert.match(r.out, /Would apply pack/);
  assert.equal(readFileSync(join(d, 'AGENTS.md'), 'utf8') + JSON.stringify(cfg(d)), snap);
  assert.ok(!existsSync(join(d, '_templates', 'matter-intake.md')));
  const bad = tb(d, 'pack', 'apply', 'nope');
  assert.equal(bad.code, 1);
  assert.match(bad.err, /No pack named "nope"/);
  assert.equal(tb(d, 'pack', 'apply', '../x').code, 1);
});

test('pack apply keeps an existing template of the same name', () => {
  const d = ws();
  write(d, '_templates/matter-intake.md', 'MINE');
  tb(d, 'pack', 'apply', 'law');
  assert.equal(readFileSync(join(d, '_templates/matter-intake.md'), 'utf8'), 'MINE');
});

test('the restricted guard added by a pack really blocks a law-pack word in a file name', () => {
  const d = ws();
  tb(d, 'pack', 'apply', 'law');
  write(d, 'projects/demo/notes/settlement-strategy.md', '---\ntitle: "S"\ntype: note\nproject: demo\ndate: 2026-03-02\nstatus: draft\n---\nx\n');
  const r = tb(d, 'check');
  assert.equal(r.code, 1);
  assert.match(r.out, /restricted\/name/);
});

test('new-doc safety: existing file, unknown project, bad slug, template without target, wrong-purpose templates', () => {
  const d = ws();
  assert.equal(tb(d, 'new-doc', 'demo', 'note', 'first').code, 0);
  const again = tb(d, 'new-doc', 'demo', 'note', 'first');
  assert.equal(again.code, 1); assert.match(again.err, /already exists/);
  assert.match(tb(d, 'new-doc', 'ghost', 'note', 'x').err, /does not exist/);
  assert.equal(tb(d, 'new-doc', 'demo', 'note', 'Bad Slug').code, 1);
  assert.match(tb(d, 'new-doc', 'demo', 'meeting-notes', 'x').err, /new-meeting/);
  write(d, '_templates/no-target.md', '---\ntitle: "T"\ntype: note\nproject: {{project-slug}}\n---\nbody\n');
  assert.match(tb(d, 'new-doc', 'demo', 'no-target', 'x').err, /no "Target:/);
  write(d, '_templates/escape.md', '---\ntitle: "T"\ntype: note\nproject: {{project-slug}}\n---\n<!-- Target: projects/other/../../escape.md -->\n');
  assert.match(tb(d, 'new-doc', 'demo', 'escape', 'x').err, /outside projects\/demo/);
  assert.ok(!existsSync(join(d, '..', 'escape.md')));
  assert.equal(tb(d, 'new-doc', 'demo').code, 2);
});

test('init --pack applies a pack to the new workspace', () => {
  const r = tb(makeWorkspace(), 'init', join(makeWorkspace(), 'fresh'), '--pack', 'law', '--no-git');
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /pack law/);
});
