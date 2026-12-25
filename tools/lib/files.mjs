import { execFileSync } from 'node:child_process';
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.tb']);

export function isGitRepo(root) {
  try { execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'pipe' }); return true; } catch { return false; }
}

function walk(root, dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const rel = relative(root, full).split(sep).join('/');
    // Mirror the .gitignore: a project's assets/ holds only the manifest and thumbnails in git.
    if (/^projects\/[^/]+\/assets\//.test(rel) && !/^projects\/[^/]+\/assets\/(assets\.json$|thumbs\/)/.test(rel)) continue;
    const st = statSync(full);
    if (st.isDirectory()) walk(root, full, out); else out.push(rel);
  }
}

/** Files that are, or would be, in git: tracked + untracked-but-not-ignored. Falls back to a directory walk. */
export function listFiles(root) {
  if (isGitRepo(root)) {
    const raw = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, maxBuffer: 1 << 28 }).toString('utf8');
    return [...new Set(raw.split('\0').filter(Boolean))].filter((f) => existsSync(join(root, f))).sort();
  }
  const out = [];
  walk(root, root, out);
  return out.sort();
}

export function stagedFiles(root) {
  const raw = execFileSync('git', ['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACMR', '-z'], { cwd: root, maxBuffer: 1 << 26 }).toString('utf8');
  return raw.split('\0').filter(Boolean);
}
