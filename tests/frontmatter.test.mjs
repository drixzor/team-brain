import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontMatter, parseScalar } from '../tools/lib/frontmatter.mjs';

test('parses scalars, quotes, lists and null', () => {
  const { data, body, problem } = parseFrontMatter('---\ntitle: "A: b # not a comment"\nstatus: draft # trailing comment\ntags: [one, "two words", three]\nowner:\ncrm: null\nflag: true\n---\nHello\n');
  assert.equal(problem, null);
  assert.equal(data.title, 'A: b # not a comment');
  assert.equal(data.status, 'draft');
  assert.deepEqual(data.tags, ['one', 'two words', 'three']);
  assert.equal(data.owner, null);
  assert.equal(data.crm, null);
  assert.equal(data.flag, true);
  assert.equal(body, 'Hello\n');
});

test('parses block lists', () => {
  const { data } = parseFrontMatter('---\ntitle: x\ntags:\n  - a\n  - b\nnext: y\n---\n');
  assert.deepEqual(data.tags, ['a', 'b']);
  assert.equal(data.next, 'y');
});

test('reports why front-matter is missing', () => {
  assert.equal(parseFrontMatter('# no fm\n').problem, 'missing');
  assert.equal(parseFrontMatter('\uFEFF---\ntitle: x\n---\n').problem, 'bom');
  assert.equal(parseFrontMatter('\n---\ntitle: x\n---\n').problem, 'leading-blank');
  assert.equal(parseFrontMatter('---\ntitle: x\n').problem, 'unterminated');
});

test('handles CRLF', () => {
  const { data, problem } = parseFrontMatter('---\r\ntitle: x\r\ntype: note\r\n---\r\nbody');
  assert.equal(problem, null);
  assert.equal(data.type, 'note');
});

test('parseScalar', () => {
  assert.equal(parseScalar("'quoted'"), 'quoted');
  assert.equal(parseScalar('~'), null);
});
