// Minimal YAML front-matter parser. Deliberately tiny and dependency-free.
// Supports: `key: value` scalars (quoted or bare), `null`/`~`/empty, booleans,
// inline lists `[a, b]`, block lists (`- item`), and `# comments`.
// It is NOT a full YAML parser: nested maps and multi-line strings are out of scope,
// which is exactly why the schema (docs/METADATA-SCHEMA.md) keeps front-matter flat.

function stripComment(v) {
  let q = null;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (q) { if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '#' && (i === 0 || /\s/.test(v[i - 1]))) return v.slice(0, i);
  }
  return v;
}

function splitList(inner) {
  const out = [];
  let cur = '', q = null;
  for (const c of inner) {
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === ',') { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() !== '') out.push(cur);
  return out;
}

export function parseScalar(raw) {
  const v = stripComment(raw).trim();
  if (v === '' || v === '~' || v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v.startsWith('[') && v.endsWith(']')) return splitList(v.slice(1, -1)).map(parseScalar);
  if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2) || (v.startsWith("'") && v.endsWith("'") && v.length >= 2)) {
    return v.slice(1, -1).replace(/\\"/g, '"');
  }
  return v;
}

/** Parse flat `key: value` lines (with optional block lists) into an object. */
export function parseYamlLines(lines) {
  const data = {};
  let listKey = null;
  for (const line of lines) {
    if (/^\s*#/.test(line) || line.trim() === '') continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) { data[listKey].push(parseScalar(item[1])); continue; }
    const m = /^([A-Za-z_][\w-]*):(?:\s+(.*)|\s*)$/.exec(line);
    if (!m) { listKey = null; continue; }
    const [, key, rest = ''] = m;
    if (stripComment(rest).trim() === '') { data[key] = []; listKey = key; continue; } // list items may follow
    listKey = null;
    data[key] = parseScalar(rest);
  }
  // A key with no value and no list items is null, not [].
  for (const k of Object.keys(data)) if (Array.isArray(data[k]) && data[k].length === 0) data[k] = null;
  return data;
}

/**
 * Split a markdown file into front-matter and body.
 * `problem` explains why front-matter was not found, so callers can give a precise message.
 */
export function parseFrontMatter(text) {
  if (text.charCodeAt(0) === 0xfeff) return { data: null, body: text, problem: 'bom' };
  if (/^\s*\n---/.test(text) && !/^---/.test(text)) return { data: null, body: text, problem: 'leading-blank' };
  const open = /^---[ \t]*\r?\n/.exec(text);
  if (!open) return { data: null, body: text, problem: 'missing' };
  const rest = text.slice(open[0].length);
  const close = /^---[ \t]*\r?$/m.exec(rest);
  if (!close) return { data: null, body: text, problem: 'unterminated' };
  const block = rest.slice(0, close.index);
  const body = rest.slice(close.index + close[0].length).replace(/^\r?\n/, '');
  return { data: parseYamlLines(block.split(/\r?\n/)), body, problem: null };
}
