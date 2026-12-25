// A small unified-diff generator (no dependencies). Used to show a person exactly what an edit changes.
// Common head and tail are trimmed first; the middle is diffed with a line-level LCS. If the middle is too big for that,
// it is shown as one replaced block, which is always correct, just less compact.
const MAX_CELLS = 4_000_000;

export function diffLines(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const head = a.slice(0, s).map((t) => ({ k: ' ', t }));
  const tail = a.slice(ea).map((t) => ({ k: ' ', t }));
  const A = a.slice(s, ea), B = b.slice(s, eb);
  let mid;
  if ((A.length + 1) * (B.length + 1) > MAX_CELLS) mid = [...A.map((t) => ({ k: '-', t })), ...B.map((t) => ({ k: '+', t }))];
  else {
    const w = B.length + 1;
    const L = new Uint32Array((A.length + 1) * w);
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i * w + j] = A[i] === B[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    mid = []; let i = 0, j = 0;
    while (i < A.length && j < B.length) {
      if (A[i] === B[j]) { mid.push({ k: ' ', t: A[i] }); i++; j++; }
      else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) mid.push({ k: '-', t: A[i++] });
      else mid.push({ k: '+', t: B[j++] });
    }
    while (i < A.length) mid.push({ k: '-', t: A[i++] });
    while (j < B.length) mid.push({ k: '+', t: B[j++] });
  }
  return [...head, ...mid, ...tail];
}

/** Unified diff text with 3 lines of context, or '' when nothing changed. */
export function unifiedDiff(oldText, newText, path, context = 3) {
  if (oldText === newText) return '';
  const rows = diffLines(oldText.split('\n'), newText.split('\n'));
  const keep = new Array(rows.length).fill(false);
  rows.forEach((r, i) => { if (r.k !== ' ') for (let d = -context; d <= context; d++) if (rows[i + d]) keep[i + d] = true; });
  let ln = [1, 1]; const pos = rows.map((r) => { const p = [...ln]; if (r.k !== '+') ln[0]++; if (r.k !== '-') ln[1]++; return p; });
  const out = [`--- a/${path}`, `+++ b/${path}`];
  for (let i = 0; i < rows.length;) {
    if (!keep[i]) { i++; continue; }
    let j = i; while (j < rows.length && keep[j]) j++;
    const seg = rows.slice(i, j);
    const oldN = seg.filter((r) => r.k !== '+').length, newN = seg.filter((r) => r.k !== '-').length;
    out.push(`@@ -${pos[i][0]},${oldN} +${pos[i][1]},${newN} @@`);
    for (const r of seg) out.push(`${r.k}${r.t}`);
    i = j;
  }
  return out.join('\n');
}
