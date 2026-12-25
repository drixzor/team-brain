// Dev helper: renders docs/assets/demo.gif from docs/assets/src/shots/demo.ansi (real `tb` output, see capture.sh).
// Needs Playwright and Pillow (dev-only, deliberately NOT dependencies of this repo):
//   bash docs/assets/src/capture.sh && node docs/assets/src/demo.mjs
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const SRC = dirname(fileURLToPath(import.meta.url));
const OUT = join(SRC, '..', 'demo.gif');
const VISIBLE_LINES = 26;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const COLORS = { 31: '#ff7b72', 32: '#7ee787', 33: '#e3b341', 36: '#79c0ff' };
function lineHtml(line, state) {
  if (line.startsWith('$ ')) return `<div><span style="color:#7ee787">$</span> <span style="color:#f0f6fc;font-weight:600">${esc(line.slice(2))}</span></div>`;
  let out = '';
  for (const part of line.split(/(\u001b\[\d+m)/)) {
    const m = /^\u001b\[(\d+)m$/.exec(part);
    if (m) { const c = Number(m[1]); if (c === 1) state.bold = true; else if (c === 2) state.dim = true; else if (c === 22) { state.bold = false; state.dim = false; } else if (COLORS[c]) state.color = COLORS[c]; else if (c === 39) state.color = null; continue; }
    if (!part) continue;
    const style = [state.bold && 'font-weight:700', state.dim && 'opacity:.55', state.color && `color:${state.color}`].filter(Boolean).join(';');
    out += style ? `<span style="${style}">${esc(part)}</span>` : esc(part);
  }
  return `<div>${out || '&nbsp;'}</div>`;
}
function page(lines) {
  const state = { bold: false, dim: false, color: null };
  const body = lines.map((l) => lineHtml(l, state)).join('');
  return `<!doctype html><meta charset="utf-8"><style>
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,sans-serif}
  .mono{font-family:'JetBrains Mono','DejaVu Sans Mono',monospace}
  #frame{display:inline-block;padding:34px 38px;background:linear-gradient(135deg,#1e1b4b 0%,#4c1d95 55%,#6d28d9 100%)}
  .win{width:1030px;background:#0d1117;border:1px solid #30363d;border-radius:12px;box-shadow:0 24px 48px rgba(0,0,0,.45);overflow:hidden}
  .bar{display:flex;align-items:center;gap:8px;padding:12px 15px;background:#161b22;border-bottom:1px solid #30363d}
  .dot{width:12px;height:12px;border-radius:50%} .t{flex:1;text-align:center;color:#8b949e;font-size:13px;margin-right:44px}
  .body{height:${VISIBLE_LINES * 23 + 40}px;padding:20px 24px;overflow:hidden;font-size:13.5px;line-height:23px;color:#c9d1d9;white-space:pre}
  </style><div id="frame"><div class="win"><div class="bar"><i class="dot" style="background:#ff5f56"></i><i class="dot" style="background:#ffbd2e"></i><i class="dot" style="background:#27c93f"></i><span class="t">fjord-studio — a new workspace in a minute</span></div><div class="body mono">${body}</div></div></div>`;
}

// ---- script -> timed frames ----
const raw = readFileSync(join(SRC, 'shots', 'demo.ansi'), 'utf8').replace(/\s+$/, '').split('\n');
const groups = []; // { cmd, out[] }
for (const l of raw) { if (l.startsWith('$ ')) groups.push({ cmd: l.slice(2), out: [] }); else groups.at(-1).out.push(l); }

const frames = []; // { lines, ms }
let screen = [];
const view = (lines) => lines.slice(-VISIBLE_LINES);
const push = (lines, ms) => frames.push({ lines: view(lines), ms });
push([], 500);
groups.forEach((g, gi) => {
  const typed = Math.max(3, Math.ceil(g.cmd.length / 14));
  for (let k = 1; k <= typed; k++) push([...screen, '$ ' + g.cmd.slice(0, Math.ceil((g.cmd.length * k) / typed)) + (k < typed ? '▌' : '')], k < typed ? 90 : 450);
  screen = [...screen, '$ ' + g.cmd];
  const chunk = 4;
  for (let i = 0; i < g.out.length; i += chunk) { screen = [...screen, ...g.out.slice(i, i + chunk)]; push(screen, i + chunk < g.out.length ? 160 : (gi === groups.length - 1 ? 4500 : 1100)); }
  if (!g.out.length) { screen = [...screen]; push(screen, 500); }
});

const tmp = mkdtempSync(join(tmpdir(), 'tb-demo-'));
const browser = await chromium.launch();
try {
  const p = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 1 });
  const durations = [];
  for (let i = 0; i < frames.length; i++) {
    const file = join(tmp, 'p.html');
    writeFileSync(file, page(frames[i].lines));
    await p.goto(pathToFileURL(file).href);
    await p.locator('#frame').screenshot({ path: join(tmp, `f${String(i).padStart(3, '0')}.png`) });
    durations.push(frames[i].ms);
  }
  writeFileSync(join(tmp, 'durations.json'), JSON.stringify(durations));
} finally { await browser.close(); }

// assemble with Pillow: one shared palette (built from a sample of frames) keeps the file small and flicker-free
writeFileSync(join(tmp, 'assemble.py'), `
import glob, json, os, sys
from PIL import Image
d = sys.argv[1]; out = sys.argv[2]
files = sorted(glob.glob(os.path.join(d, 'f*.png')))
durs = json.load(open(os.path.join(d, 'durations.json')))
imgs = [Image.open(f).convert('RGB') for f in files]
w, h = imgs[0].size
sheet = Image.new('RGB', (w, h * 4))
for i, idx in enumerate([0, len(imgs) // 3, 2 * len(imgs) // 3, len(imgs) - 1]): sheet.paste(imgs[idx], (0, i * h))
pal = sheet.quantize(colors=128, method=Image.Quantize.FASTOCTREE)
frames = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in imgs]
frames[0].save(out, save_all=True, append_images=frames[1:], duration=durs, loop=0, optimize=True, disposal=1)
print(len(frames), 'frames,', os.path.getsize(out) // 1024, 'KB')
`);
try { execFileSync('python3', ['-I', join(tmp, 'assemble.py'), tmp, OUT], { stdio: 'inherit' }); }
finally { rmSync(tmp, { recursive: true, force: true }); }
