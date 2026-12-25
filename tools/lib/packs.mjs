// Vertical packs: data-only presets (vocabulary, restricted words, templates, an AGENTS.md section).
// A pack never adds code and never changes the frozen front-matter schema or the `type:` vocabulary.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const markers = (name) => [`<!-- team-brain:pack ${name}:start -->`, `<!-- team-brain:pack ${name}:end -->`];

export function listPacks(packsDir) {
  if (!existsSync(packsDir)) return [];
  return readdirSync(packsDir).filter((n) => statSync(join(packsDir, n)).isDirectory() && existsSync(join(packsDir, n, 'pack.json'))).sort()
    .map((name) => ({ name, ...readPack(packsDir, name) }));
}

export function readPack(packsDir, name) {
  if (!KEBAB.test(name)) throw new Error(`"${name}" is not a valid pack name.`);
  const dir = join(packsDir, name);
  const file = join(dir, 'pack.json');
  if (!existsSync(file)) throw new Error(`No pack named "${name}". See: tb pack list`);
  let meta;
  try { meta = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`packs/${name}/pack.json is not valid JSON: ${e.message}`); }
  const addendum = existsSync(join(dir, 'ADDENDUM.md')) ? readFileSync(join(dir, 'ADDENDUM.md'), 'utf8').trim() : '';
  const tdir = join(dir, '_templates');
  const templates = existsSync(tdir) ? readdirSync(tdir).filter((f) => f.endsWith('.md')).sort() : [];
  return { dir, meta, addendum, templates };
}

/** Apply a pack to a workspace. Idempotent: templates are never overwritten, the AGENTS.md block is replaced in place. */
export function applyPack({ packsDir, root, name, dryRun = false }) {
  const { dir, meta, addendum, templates } = readPack(packsDir, name);
  const report = { name, title: meta.title ?? name, config: [], templates: { created: [], kept: [] }, agents: null, dryRun };

  // 1. config: vocabulary + restricted words (union, never removed)
  const cfgFile = join(root, 'team-brain.config.json');
  const cfg = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, 'utf8')) : {};
  cfg.workspace ??= {};
  for (const k of ['projectNoun', 'counterpartyNoun']) {
    const v = meta.workspace?.[k];
    if (v && cfg.workspace[k] !== v) { report.config.push(`workspace.${k}: ${cfg.workspace[k] ?? '(default)'} → ${v}`); cfg.workspace[k] = v; }
  }
  if (meta.restrictedWords?.length) {
    cfg.restricted ??= {};
    if (!cfg.restricted.enabled) { cfg.restricted.enabled = true; report.config.push('restricted.enabled: → true'); }
    const have = new Set(cfg.restricted.nameWords ?? []);
    const added = meta.restrictedWords.filter((w) => !have.has(w));
    if (added.length) { cfg.restricted.nameWords = [...(cfg.restricted.nameWords ?? []), ...added]; report.config.push(`restricted.nameWords: + ${added.join(', ')}`); }
    cfg.restricted.allow ??= [];
  }

  // 2. templates (never overwrite)
  for (const t of templates) {
    const dest = join(root, '_templates', t);
    if (existsSync(dest)) { report.templates.kept.push(t); continue; }
    report.templates.created.push(t);
    if (!dryRun) { mkdirSync(join(root, '_templates'), { recursive: true }); copyFileSync(join(dir, '_templates', t), dest); }
  }

  // 3. AGENTS.md block
  if (addendum) {
    const agents = join(root, 'AGENTS.md');
    const [open, close] = markers(name);
    const block = `${open}\n${addendum}\n${close}`;
    let text = existsSync(agents) ? readFileSync(agents, 'utf8') : '';
    const a = text.indexOf(open), b = text.indexOf(close);
    if (a >= 0 && b > a) {
      const next = text.slice(0, a) + block + text.slice(b + close.length);
      report.agents = next === text ? 'unchanged' : 'updated';
      text = next;
    } else {
      const at = text.indexOf('\n## Pointers');
      text = at >= 0 ? `${text.slice(0, at)}\n${block}\n${text.slice(at)}` : `${text.replace(/\s*$/, '\n')}\n${block}\n`;
      report.agents = 'added';
    }
    if (!dryRun) writeFileSync(agents, text);
  }

  if (!dryRun && report.config.length) writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');
  return report;
}
