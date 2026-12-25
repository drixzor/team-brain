// Stable action-item IDs:  <PREFIX>-YYYY-MM-DD-NNN
// NNN is the next free zero-padded number for that date across the whole workspace.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function idPattern(prefix) {
  return new RegExp(`\\b${prefix}-(\\d{4}-\\d{2}-\\d{2})-(\\d{3})\\b`, 'g');
}

/** Every ID mentioned anywhere in the given markdown files (table rows included), so allocation never collides. */
export function usedNumbers(root, mdFiles, prefix) {
  const used = new Map(); // date -> Set<number>
  for (const f of mdFiles) {
    let text;
    try { text = readFileSync(join(root, f), 'utf8'); } catch { continue; }
    for (const m of text.matchAll(idPattern(prefix))) {
      if (!used.has(m[1])) used.set(m[1], new Set());
      used.get(m[1]).add(Number(m[2]));
    }
  }
  return used;
}

export function nextIds(used, prefix, date, count = 1) {
  const taken = used.get(date) ?? new Set();
  let n = taken.size ? Math.max(...taken) : 0;
  const ids = [];
  for (let i = 0; i < count; i++) { n += 1; ids.push(`${prefix}-${date}-${String(n).padStart(3, '0')}`); }
  return ids;
}

export function isRealDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
