// Dev helper: renders the README images from docs/assets/src/shots/* and docs/assets/logos/*.
// Needs Playwright (a dev-only tool, deliberately NOT a dependency of this repo):
//   npm i -g playwright   (or any install Node can resolve), then:  node docs/assets/src/render.mjs
import { readFileSync, writeFileSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const SRC = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(SRC, '..');
const SHOTS = join(SRC, 'shots');
const logo = (name) => pathToFileURL(join(ASSETS, 'logos', `${name}.svg`)).href;
const mark = pathToFileURL(join(ASSETS, 'logo.svg')).href;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const BASE_CSS = `
  *{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
  .mono{font-family:'JetBrains Mono','DejaVu Sans Mono',monospace}`;

// ---------- ANSI -> HTML ----------
const COLORS = { 31: '#ff7b72', 32: '#7ee787', 33: '#e3b341', 36: '#79c0ff' };
const ansiState = { bold: false, dim: false, color: null };
function ansiToHtml(text) {
  let out = '';
  for (const part of text.split(/(\u001b\[\d+m)/)) {
    const m = /^\u001b\[(\d+)m$/.exec(part);
    if (m) {
      const c = Number(m[1]);
      if (c === 1) ansiState.bold = true; else if (c === 2) ansiState.dim = true; else if (c === 22) { ansiState.bold = false; ansiState.dim = false; }
      else if (COLORS[c]) ansiState.color = COLORS[c]; else if (c === 39) ansiState.color = null;
      continue;
    }
    if (!part) continue;
    const { bold, dim, color } = ansiState;
    const style = [bold && 'font-weight:700', dim && 'opacity:.55', color && `color:${color}`].filter(Boolean).join(';');
    out += style ? `<span style="${style}">${esc(part)}</span>` : esc(part);
  }
  return out;
}
const termBody = (ansi) => { Object.assign(ansiState, { bold: false, dim: false, color: null }); return ansi.replace(/\s+$/, '').split('\n').map((line) => {
  if (line.startsWith('$ ')) return `<div><span style="color:#7ee787">$</span> <span style="color:#f0f6fc;font-weight:600">${esc(line.slice(2))}</span></div>`;
  return `<div>${ansiToHtml(line) || '&nbsp;'}</div>`;
}).join(''); };

function windowHtml({ title, body, width = 1000 }) {
  return `<!doctype html><meta charset="utf-8"><style>${BASE_CSS}
  #frame{display:inline-block;padding:44px 48px;background:linear-gradient(135deg,#1e1b4b 0%,#4c1d95 55%,#6d28d9 100%)}
  .win{width:${width}px;background:#0d1117;border:1px solid #30363d;border-radius:14px;box-shadow:0 30px 60px rgba(0,0,0,.45);overflow:hidden}
  .bar{display:flex;align-items:center;gap:8px;padding:13px 16px;background:#161b22;border-bottom:1px solid #30363d}
  .dot{width:12px;height:12px;border-radius:50%} .t{flex:1;text-align:center;color:#8b949e;font-size:13px;margin-right:44px}
  .body{padding:22px 26px 26px;font-size:14.5px;line-height:23px;color:#c9d1d9;white-space:pre-wrap;word-break:break-word}
  </style><div id="frame"><div class="win"><div class="bar"><i class="dot" style="background:#ff5f56"></i><i class="dot" style="background:#ffbd2e"></i><i class="dot" style="background:#27c93f"></i><span class="t">${esc(title)}</span></div><div class="body mono">${body}</div></div></div>`;
}

// ---------- the markdown "editor" card ----------
function mdBody(text) {
  let fm = 0, fence = false;
  return text.replace(/\s+$/, '').split('\n').map((line) => {
    const e = esc(line) || '&nbsp;';
    if (line === '---' && fm < 2) { fm += 1; return `<div style="opacity:.5">${e}</div>`; }
    if (fm === 1 || fence) {
      if (line.startsWith('```')) { fence = false; return `<div style="opacity:.5">${e}</div>`; }
      const kv = /^([A-Za-z_-]+):(.*)$/.exec(line);
      if (kv) return `<div><span style="color:#79c0ff">${esc(kv[1])}</span>:<span style="color:#a5d6ff">${esc(kv[2])}</span></div>`;
      return `<div>${e}</div>`;
    }
    if (line.startsWith('```')) { fence = true; return `<div style="opacity:.5">${e}</div>`; }
    if (/^#{1,3} /.test(line)) return `<div style="color:#ffa657;font-weight:700">${e}</div>`;
    if (line.startsWith('|')) return `<div style="color:#c9d1d9">${e.replace(/\|/g, '<span style="opacity:.45">|</span>')}</div>`;
    return `<div>${e}</div>`;
  }).join('');
}

// ---------- "works with" strips ----------
const tile = ({ name, icon, text, sub }) => `<div class="tile">
  <div class="ico ${icon ? '' : 'txt'}">${icon ? `<img src="${logo(icon)}" height="40" width="40">` : esc(text)}</div>
  <div class="nm">${esc(name)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`;
const stripHtml = (items, cols, width) => `<!doctype html><meta charset="utf-8"><style>${BASE_CSS}
  #frame{display:inline-block;padding:6px;background:#fff}
  .card{width:${width}px;background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:28px 24px 22px;display:grid;grid-template-columns:repeat(${cols},1fr);gap:26px 8px}
  .tile{display:flex;flex-direction:column;align-items:center;text-align:center}
  .ico{height:64px;width:64px;border-radius:16px;background:#f6f7f9;border:1px solid #eceef2;display:flex;align-items:center;justify-content:center}
  .ico img{display:block} .ico.txt{width:auto;min-width:64px;padding:0 16px;font-weight:700;font-size:15px;color:#374151;letter-spacing:-.01em;white-space:nowrap}
  .nm{margin-top:10px;font-size:14px;font-weight:600;color:#111827} .sub{font-size:12px;color:#6b7280;margin-top:2px}
  </style><div id="frame"><div class="card">${items.map(tile).join('')}</div></div>`;

const AI = [
  { name: 'Claude Code', icon: 'claude', sub: 'CLAUDE.md → AGENTS.md' },
  { name: 'OpenAI Codex', text: 'Codex', sub: 'reads AGENTS.md' },
  { name: 'Cursor', icon: 'cursor', sub: 'reads AGENTS.md' },
  { name: 'GitHub Copilot', icon: 'github-copilot', sub: 'reads AGENTS.md' },
  { name: 'Windsurf', icon: 'windsurf', sub: 'reads AGENTS.md' },
  { name: 'Gemini CLI', icon: 'google-gemini', sub: 'one-line config' },
  { name: 'Aider', text: 'Aider', sub: 'one-line config' },
  { name: 'Any agent', text: 'AGENTS.md', sub: 'or local models' },
];
const STORAGE = [
  { name: 'Amazon S3', text: 'S3' }, { name: 'Backblaze B2', icon: 'backblaze' }, { name: 'Cloudflare R2', icon: 'cloudflare' },
  { name: 'Google Drive', icon: 'google-drive' }, { name: 'Dropbox', icon: 'dropbox' }, { name: 'OneDrive', text: 'OneDrive' },
  { name: 'Nextcloud', icon: 'nextcloud' }, { name: 'MinIO', icon: 'minio' }, { name: 'Wasabi', icon: 'wasabi' },
  { name: 'SFTP', text: 'SFTP' }, { name: 'Local / NAS', text: 'Folder' }, { name: '+ 60 more', icon: 'rclone', sub: 'via rclone' },
];

// ---------- banner ----------
const nodes = [[1010, 70, 9], [1120, 150, 6], [940, 200, 7], [1060, 255, 11], [1180, 85, 5], [880, 110, 5], [1150, 290, 6], [980, 310, 5]];
const edges = [[0, 1], [0, 2], [2, 3], [1, 3], [0, 4], [0, 5], [3, 6], [3, 7], [2, 5], [1, 4]];
const bannerHtml = `<!doctype html><meta charset="utf-8"><style>${BASE_CSS}
  #frame{width:1280px;height:360px;position:relative;overflow:hidden;color:#fff;
    background:radial-gradient(900px 420px at 88% 20%,rgba(147,51,234,.55),transparent 60%),radial-gradient(700px 400px at 0% 110%,rgba(79,70,229,.55),transparent 60%),#0b1020}
  .grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px);background-size:44px 44px;
    -webkit-mask-image:linear-gradient(90deg,transparent 30%,#000 100%);mask-image:linear-gradient(90deg,transparent 30%,#000 100%)}
  .copy{position:absolute;left:72px;top:58px;width:760px}
  .brand{display:flex;align-items:center;gap:22px} .brand img{width:92px;height:92px;border-radius:24px;box-shadow:0 14px 40px rgba(99,70,229,.55)}
  h1{margin:0;font-size:78px;line-height:1;letter-spacing:-.035em;font-weight:800}
  .tag{margin:26px 0 0;font-size:26px;line-height:1.35;color:#d6dbff;font-weight:500;max-width:700px}
  .pills{display:flex;gap:12px;margin-top:28px} .pill{padding:9px 16px;border-radius:999px;font-size:15px;font-weight:600;color:#e0e4ff;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.18)}
  svg{position:absolute;right:0;top:0}
  </style><div id="frame"><div class="grid"></div>
  <svg width="520" height="360" viewBox="760 0 520 360">${edges.map(([a, b]) => `<line x1="${nodes[a][0]}" y1="${nodes[a][1]}" x2="${nodes[b][0]}" y2="${nodes[b][1]}" stroke="#a5b4fc" stroke-opacity=".45" stroke-width="2"/>`).join('')}
  ${nodes.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r * 2.4}" fill="#8b5cf6" fill-opacity=".16"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`).join('')}</svg>
  <div class="copy"><div class="brand"><img src="${mark}"><h1>team-brain</h1></div>
  <p class="tag">A git-native operating system<br>for teams that work with AI agents.</p>
  <div class="pills"><span class="pill">Model-agnostic</span><span class="pill">Plain files + git</span><span class="pill">Zero dependencies</span></div></div></div>`;

// ---------- run ----------
const read = (f) => readFileSync(join(SHOTS, f), 'utf8');
const JOBS = [
  { out: 'banner.png', html: bannerHtml },
  { out: 'works-with-ai.png', html: stripHtml(AI, 4, 880) },
  { out: 'works-with-storage.png', html: stripHtml(STORAGE, 6, 1100) },
  { out: 'screenshots/guardrail.png', html: windowHtml({ title: 'my-workspace — git commit', body: termBody(read('guardrail.ansi')), width: 1200 }) },
  { out: 'screenshots/scaffold.png', html: windowHtml({ title: 'my-workspace — scaffold a project and a meeting', body: termBody(read('scaffold.ansi')), width: 980 }) },
  { out: 'screenshots/storage-test.png', html: windowHtml({ title: 'my-workspace — tb storage test', body: termBody(read('storage-test.ansi')), width: 1080 }) },
  { out: 'screenshots/assets-push.png', html: windowHtml({ title: 'my-workspace — push heavy files', body: termBody(read('assets-push.ansi')), width: 980 }) },
  { out: 'screenshots/meeting-file.png', html: windowHtml({ title: '2026-01-12-kickoff.md  ·  what the agent wrote', body: mdBody(read('meeting-file.md')), width: 980 }) },
];

const tmp = mkdtempSync(join(tmpdir(), 'tb-render-'));
const browser = await chromium.launch();
try {
  for (const job of JOBS) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
    const file = join(tmp, 'page.html');
    writeFileSync(file, job.html);
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#frame').screenshot({ path: join(ASSETS, job.out) });
    await page.close();
    console.log(job.out.padEnd(32), `${Math.round(statSync(join(ASSETS, job.out)).size / 1024)} KB`);
  }
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
