// The workspace linter. Every rule has an id so teams can baseline legacy violations
// (`tb check --update-baseline`) and adopt the conventions additively.
import { readFileSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, basename } from 'node:path';
import { parseFrontMatter, parseYamlLines } from './frontmatter.mjs';
import { listFiles, stagedFiles, isGitRepo } from './files.mjs';
import { isRealDate } from './ids.mjs';

export const TYPES = ['meeting-notes', 'note', 'report', 'doc', 'action-item', 'project'];
export const DOC_STATUS = ['draft', 'active', 'archived'];
export const ITEM_STATUS = ['pending', 'in-progress', 'done', 'cancelled'];
export const PRIORITY = ['low', 'medium', 'high'];
export const ACCESS = ['team', 'restricted'];
const RAW_MEDIA = /\.(psd|ai|aep|mov|mp4|webm|avi|wav|tiff?|zip|blend|sketch|indd)$/i;
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const NAME_EXEMPT = new Set(['README.md', 'LICENSE', '.gitkeep', 'assets.json']);
const SECRET_PATTERNS = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['API secret key (sk-…)', /\bsk-[A-Za-z0-9_-]{24,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
];
const TEXT_EXT = /\.(md|txt|json|ya?ml|html?|css|m?js|ts|sh|csv|env|toml)$/i;

const E = 'error', W = 'warning';

export function runCheck(root, config, opts = {}) {
  const prefix = config.conventions.idPrefix;
  const limit = config.conventions.maxFileSizeMB * 1024 * 1024;
  const checkPaths = config.conventions.checkPaths;
  const staged = opts.staged ? new Set(stagedFiles(root)) : null;
  const useIndex = (f) => staged && staged.has(f);

  const readText = (f) => {
    if (useIndex(f)) { try { return execFileSync('git', ['show', `:${f}`], { cwd: root, maxBuffer: 1 << 28 }).toString('utf8'); } catch { /* fall through */ } }
    return readFileSync(join(root, f), 'utf8');
  };
  const sizeOf = (f) => {
    if (useIndex(f)) { try { return Number(execFileSync('git', ['cat-file', '-s', `:${f}`], { cwd: root }).toString().trim()); } catch { /* fall through */ } }
    return statSync(join(root, f)).size;
  };

  const all = listFiles(root);
  const scope = (f) => !staged || staged.has(f);
  const violations = [];
  const add = (rule, file, message, severity = E) => { if (scope(file)) violations.push({ rule, file, message, severity }); };

  const inCheckPaths = (f) => checkPaths.some((p) => f === p || f.startsWith(`${p}/`));
  const mdFiles = all.filter((f) => /\.md$/i.test(f) && inCheckPaths(f));
  const idDefs = new Map(); // id -> [files]
  const idLine = new RegExp(`^id:\\s*["']?(${prefix}-\\d{4}-\\d{2}-\\d{2}-\\d{3})["']?\\s*$`);

  // ---- per-file rules -----------------------------------------------------
  for (const f of all) {
    // size + raw media (everything git would carry)
    let size = 0;
    try { size = sizeOf(f); } catch { continue; }
    if (size > limit) add('size/limit', f, `${(size / 1048576).toFixed(1)} MB exceeds the ${config.conventions.maxFileSizeMB} MB limit. Move it to assets/ and push it to remote storage.`);
    else if (RAW_MEDIA.test(f)) add('size/raw-media', f, 'Raw media / design source never belongs in git. Move it to assets/ and push it to remote storage.');

    // restricted material must stay out of the shared repo
    if (config.restricted.enabled && !config.restricted.allow.includes(f)) {
      const tokens = basename(f).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      const hit = config.restricted.nameWords.find((w) => tokens.includes(w) || tokens.includes(`${w}s`));
      if (hit) add('restricted/name', f, `Filename contains "${hit}": restricted material stays out of the shared repo (docs/ACCESS.md). Add it to restricted.allow if it is safe to share.`);
    }

    // naming (only inside projects/)
    if (f.startsWith('projects/')) {
      const parts = f.split('/').slice(1);
      parts.forEach((seg, i) => {
        const last = i === parts.length - 1;
        if (NAME_EXEMPT.has(seg) || seg.startsWith('.')) return;
        const stem = last ? seg.replace(/(\.[A-Za-z0-9]+)+$/, '') : seg;
        if (!KEBAB.test(stem) && !/^\d{4}-\d{2}-\d{2}-/.test(stem)) add('name/kebab-case', f, `"${seg}" is not kebab-case (lowercase words joined by hyphens, no spaces).`);
        else if (last && /(^|-)(v\d+|final\d*|copy)(-|$)/i.test(stem)) add('name/version-suffix', f, `"${seg}" looks like a version suffix. Git is the version history; keep one file.`, W);
      });
    }

    // secrets (text files only, bounded)
    if (TEXT_EXT.test(f) && size <= 1048576 && f !== '.env.example') {
      let text = '';
      try { text = readText(f); } catch { continue; }
      for (const [label, re] of SECRET_PATTERNS) if (re.test(text)) add('secret/pattern', f, `Looks like a ${label}. Remove it and rotate the credential.`);
    }
  }

  // ---- markdown front-matter + meetings + action items ---------------------
  for (const f of mdFiles) {
    let text;
    try { text = readText(f); } catch { continue; }
    const slugMatch = /^projects\/([^/]+)\//.exec(f);
    const { data, body, problem } = parseFrontMatter(text);

    if (problem) {
      const why = { bom: 'The file starts with a BOM.', 'leading-blank': 'A blank line comes before the front-matter.', missing: 'No front-matter block found.', unterminated: 'The front-matter block is never closed with ---.' }[problem];
      add('fm/missing', f, `${why} Front-matter must be the literal first bytes of the file (docs/METADATA-SCHEMA.md).`);
    } else {
      validateDoc(f, data, slugMatch?.[1], add, config);
      if (/^projects\/[^/]+\/meetings\/.+\.md$/.test(f)) validateMeeting(f, data, add);
    }

    if (slugMatch && /\{\{[^}]+\}\}/.test(text)) add('template/unfilled', f, 'Contains an unfilled {{PLACEHOLDER}}.', W);

    // Action items are only *defined* inside projects/. Examples in docs/ must not count as real, duplicate ids.
    if (!slugMatch) continue;
    // collect + validate action-item definitions (front-matter or fenced yaml blocks)
    const blocks = [];
    if (data && data.type === 'action-item') blocks.push({ data, where: 'front-matter' });
    for (const m of body.matchAll(/```ya?ml\r?\n([\s\S]*?)```/g)) {
      const d = parseYamlLines(m[1].split(/\r?\n/));
      if (d.type === 'action-item') blocks.push({ data: d, where: 'yaml block' });
    }
    for (const line of text.split(/\r?\n/)) {
      const m = idLine.exec(line);
      if (m) { if (!idDefs.has(m[1])) idDefs.set(m[1], []); idDefs.get(m[1]).push(f); }
    }
    for (const { data: d, where } of blocks) validateActionItem(f, d, where, add, prefix);
  }

  for (const [id, files] of idDefs) {
    if (files.length > 1) for (const f of new Set(files)) add('ai/id-duplicate', f, `Action-item id ${id} is defined ${files.length} times (${[...new Set(files)].join(', ')}). IDs must be unique and stable.`);
  }

  // ---- baseline -----------------------------------------------------------
  const baselineFile = join(root, '.tb-baseline.json');
  const baseline = existsSync(baselineFile) ? new Set(JSON.parse(readFileSync(baselineFile, 'utf8')).entries ?? []) : new Set();
  const key = (v) => `${v.rule}::${v.file}`;
  if (opts.updateBaseline) {
    const entries = [...new Set(violations.filter((v) => v.severity === E).map(key))].sort();
    writeFileSync(baselineFile, JSON.stringify({ version: 1, note: 'Grandfathered violations. Remove an entry once the file is fixed.', entries }, null, 2) + '\n');
    return { violations: [], baselined: entries.length, filesChecked: all.length, mdChecked: mdFiles.length, wroteBaseline: true };
  }
  const live = violations.filter((v) => !baseline.has(key(v)));
  return { violations: live, baselined: violations.length - live.length, filesChecked: all.length, mdChecked: mdFiles.length };
}

function validateDoc(f, d, slug, add, config) {
  const req = ['title', 'type', 'project', 'date', 'status'];
  const isItem = d.type === 'action-item';
  const required = isItem ? ['id', 'type', 'title', 'status', 'project'] : req;
  for (const k of required) if (d[k] === undefined || d[k] === null || d[k] === '') add('fm/required', f, `Front-matter is missing required field "${k}".`);
  if (d.type && !TYPES.includes(d.type)) add('fm/type', f, `type "${d.type}" is not in the vocabulary (${TYPES.join(', ')}).`);
  if (d.status && !isItem && !DOC_STATUS.includes(d.status)) add('fm/status', f, `status "${d.status}" must be one of ${DOC_STATUS.join(', ')}.`);
  if (d.status && isItem && !ITEM_STATUS.includes(d.status)) add('fm/status', f, `status "${d.status}" must be one of ${ITEM_STATUS.join(', ')}.`);
  if (d.date && !isRealDate(String(d.date))) add('fm/date', f, `date "${d.date}" must be a real ISO-8601 date (YYYY-MM-DD).`);
  if (d.access && !ACCESS.includes(d.access)) add('fm/access', f, `access "${d.access}" must be one of ${ACCESS.join(', ')}.`);
  if (config.restricted.enabled && d.access === 'restricted' && !config.restricted.allow.includes(f)) add('restricted/front-matter', f, 'access: restricted files stay out of the shared repo (docs/ACCESS.md).');
  if (slug && d.project && d.project !== slug) add('fm/project-mismatch', f, `project "${d.project}" does not match its folder "${slug}".`);
  if (d.type === 'project' && slug && !/^projects\/[^/]+\/README\.md$/.test(f)) add('fm/project-location', f, 'type: project belongs in projects/<slug>/README.md.', W);
}

function validateMeeting(f, d, add) {
  const m = /\/(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/.exec(f);
  if (!m) { add('meeting/filename', f, 'Meeting files must be named YYYY-MM-DD-topic-slug.md.'); return; }
  if (d.date && String(d.date) !== m[1]) add('meeting/date-mismatch', f, `front-matter date ${d.date} does not match the filename date ${m[1]}.`);
  if (d.type && d.type !== 'meeting-notes') add('meeting/type', f, 'Files in meetings/ must be type: meeting-notes.');
}

function validateActionItem(f, d, where, add, prefix) {
  const label = `Action item (${where})`;
  for (const k of ['id', 'title', 'status', 'project']) if (!d[k]) add('ai/required', f, `${label} is missing "${k}".`);
  if (d.id && !new RegExp(`^${prefix}-\\d{4}-\\d{2}-\\d{2}-\\d{3}$`).test(d.id)) add('ai/id-format', f, `${label} id "${d.id}" must look like ${prefix}-YYYY-MM-DD-NNN.`);
  if (d.status && !ITEM_STATUS.includes(d.status)) add('ai/status', f, `${label} status "${d.status}" must be one of ${ITEM_STATUS.join(', ')}.`);
  if (d.priority && !PRIORITY.includes(d.priority)) add('ai/priority', f, `${label} priority "${d.priority}" must be one of ${PRIORITY.join(', ')}.`);
  if (d.due && !isRealDate(String(d.due))) add('ai/due', f, `${label} due "${d.due}" must be YYYY-MM-DD.`);
}

export { isGitRepo };
