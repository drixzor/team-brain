import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULTS = {
  configured: false,
  workspace: { name: 'My Workspace', projectNoun: 'project', counterpartyNoun: 'client' },
  conventions: { idPrefix: 'AI', maxFileSizeMB: 5, checkPaths: ['projects', 'docs'] },
  storage: { remote: 'team-storage', basePath: 'Projects', assetsSubfolder: 'assets' },
  approvals: { required: false, requireTty: true },
  leads: { enabled: ['delivery', 'hygiene'], dueSoonDays: 3, staleDays: 21, suggestionWaitDays: 3 },
  restricted: {
    enabled: false,
    nameWords: ['proposal', 'quotation', 'quote', 'offer', 'pricing', 'invoice', 'agreement', 'contract', 'budget', 'payroll', 'salary', 'receipt', 'retainer', 'revenue', 'nda'],
    allow: [],
  },
};

function merge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? merge(base[k], v) : v;
  }
  return out;
}

/** The workspace root is the directory that holds team-brain.config.json (searching upward from cwd). */
export function findRoot(start = process.cwd()) {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, 'team-brain.config.json'))) return dir;
    const parent = join(dir, '..');
    if (parent === dir) return start;
    dir = parent;
  }
}

export function loadConfig(root) {
  const file = join(root, 'team-brain.config.json');
  if (!existsSync(file)) return structuredClone(DEFAULTS);
  try {
    return merge(DEFAULTS, JSON.parse(readFileSync(file, 'utf8')));
  } catch (e) {
    throw new Error(`team-brain.config.json is not valid JSON: ${e.message}`);
  }
}
