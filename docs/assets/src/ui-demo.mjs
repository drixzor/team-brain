// Dev helper: renders docs/assets/ui-demo.gif and docs/assets/screenshots/ui-*.png from the FICTIONAL showcase workspace.
// Needs Playwright and Pillow (dev-only, not dependencies):  node docs/assets/src/ui-demo.mjs
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, '..');
const TB = join(HERE, '..', '..', '..', 'tools', 'tb.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'tb-uidemo-'));
const ws = join(tmp, 'northwind');
const W = 1200, H = 750;

// 1. the fictional workspace
execFileSync(process.execPath, [join(HERE, 'showcase.mjs'), ws], { stdio: 'inherit' });

// the tool's own docs would otherwise show up in search results; the demo should only contain the fictional work
rmSync(join(ws, 'docs'), { recursive: true, force: true });

// a pending suggestion, made with the real library, so the Suggestions page has something to show
const { suggest } = await import(pathToFileURL(join(HERE, '..', '..', '..', 'tools', 'lib', 'suggestions.mjs')).href);
const { loadConfig } = await import(pathToFileURL(join(HERE, '..', '..', '..', 'tools', 'lib', 'config.mjs')).href);
const sd = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const sugg = suggest(ws, loadConfig(ws), { title: 'Log the Atlas Bikes location scout', by: 'assistant', ops: [
  { op: 'create', path: `projects/atlas-bikes/meetings/${sd}-location-scout.md`, content: `---\ntitle: "Atlas Bikes — location scout"\ntype: meeting-notes\nproject: atlas-bikes\nclient: "Atlas Bikes"\ndate: ${sd}\nstatus: active\ntags: []\nattendees: [Sam, Lena]\n---\n\n# Atlas Bikes — location scout\n\n## Discussion\n\nThree residential streets scouted. The second has the best light before 10:00 and no through traffic.\n\n## Decisions\n\n- Shoot on the second street.\n\n## Action items\n\n| ID | Task | Assignee | Due | Priority | Status |\n|---|---|---|---|---|---|\n| AI-${sd}-001 | Ask the council about a filming permit | sam | ${new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)} | high | pending |\n\n\`\`\`yaml\nid: AI-${sd}-001\ntype: action-item\ntitle: "Ask the council about a filming permit"\nstatus: pending\nassignee: sam\ndue: ${new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)}\npriority: high\nproject: atlas-bikes\nclient: "Atlas Bikes"\nsource-meeting: projects/atlas-bikes/meetings/${sd}-location-scout.md\n\`\`\`\n` },
] });
if (!sugg.ok) throw new Error('demo suggestion refused: ' + JSON.stringify(sugg.problems));
const noteRel = 'projects/fjord-coffee/notes/shelf-distance-test.md';
const noteText = readFileSync(join(ws, noteRel), 'utf8');
const editSugg = suggest(ws, loadConfig(ws), { title: 'Add the foil result to the shelf test', by: 'assistant', ops: [{ op: 'edit', path: noteRel, content: noteText.replace('- Matte black needs a lighter foil to keep contrast.', '- Matte black needs a lighter foil to keep contrast.\n- Confirmed with the printer: a silver foil holds the detail at 6 pt.') }] });
if (!editSugg.ok) throw new Error('demo edit suggestion refused: ' + JSON.stringify(editSugg.problems));

// leads: fill the private inbox from the demo's own overdue and due-soon items
const { buildIndex } = await import(pathToFileURL(join(HERE, '..', '..', '..', 'tools', 'lib', 'index.mjs')).href);
const { runLeads } = await import(pathToFileURL(join(HERE, '..', '..', '..', 'tools', 'lib', 'leads.mjs')).href);
runLeads(ws, loadConfig(ws), buildIndex(ws, loadConfig(ws)));

// 2. a believable git history: each file committed on its own date by a rotating fictional author
const git = (env, ...a) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...a], { cwd: ws, env: { ...process.env, ...env }, stdio: 'pipe' });
git({}, 'init', '-q', '-b', 'main');
const people = ['Lena Hart', 'Priya Nair', 'Alex Morgan'];
const walk = (d) => readdirSync(d).flatMap((n) => (n === '.git' || n === '.team-brain' ? [] : statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const rel = (f) => f.slice(ws.length + 1).split('\\').join('/');
const files = walk(ws).map(rel);
const dateOf = (f) => (/^projects\/.+\/(?:meetings\/)?(\d{4}-\d{2}-\d{2})-/.exec(f)?.[1]) ?? (f.startsWith('projects/') ? /^date: (\d{4}-\d{2}-\d{2})/m.exec(readFileSync(join(ws, f), 'utf8'))?.[1] : null);
const old = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
const byDate = new Map();
files.forEach((f) => { const d = dateOf(f) ?? old; if (!byDate.has(d)) byDate.set(d, []); byDate.get(d).push(f); });
let n = 0;
for (const [d, fs] of [...byDate].sort()) {
  const who = people[n++ % people.length];
  const env = { GIT_AUTHOR_NAME: who, GIT_AUTHOR_EMAIL: 'demo@example.com', GIT_COMMITTER_NAME: who, GIT_COMMITTER_EMAIL: 'demo@example.com', GIT_AUTHOR_DATE: `${d}T10:00:00Z`, GIT_COMMITTER_DATE: `${d}T10:00:00Z` };
  git(env, 'add', '-f', '--', ...fs); git(env, 'commit', '-q', '-m', `Update ${d}`);
}

// 3. the UI, as a tracked child process
const srv = spawn(process.execPath, [TB, 'ui', '--port', '0'], { cwd: ws, stdio: ['ignore', 'pipe', 'inherit'] });
const base = await new Promise((resolve, reject) => { let b = ''; const t = setTimeout(() => reject(new Error('ui did not start')), 10000); srv.stdout.on('data', (c) => { b += c; const m = /(http:\/\/localhost:\d+)/.exec(b); if (m) { clearTimeout(t); resolve(m[1]); } }); });

const frames = []; // { file, ms }
const browser = await chromium.launch();
try {
  const pg = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await pg.emulateMedia({ colorScheme: 'dark' });
  const errors = []; pg.on('pageerror', (e) => errors.push(String(e))); pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const snap = async (ms, still) => { const f = join(tmp, `f${String(frames.length).padStart(3, '0')}.png`); await pg.screenshot({ path: f }); frames.push({ file: f, ms }); if (still) await pg.screenshot({ path: join(ASSETS, 'screenshots', still) }); };
  const go = async (hash, wait) => { await pg.goto(`${base}/#/${hash}`); await pg.waitForSelector(wait); await pg.waitForTimeout(250); };

  await go('', '.stat .v'); await snap(2600, 'ui-home.png');
  await go('projects', '.grid .card'); await snap(1700);
  await go('project/fjord-coffee', '.crumb'); await snap(2800, 'ui-project.png');
  await pg.evaluate(() => window.scrollTo(0, 560)); await pg.waitForTimeout(200); await snap(2000);
  await go('doc/' + encodeURIComponent(`projects/fjord-coffee/meetings/${new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10)}-packaging-call.md`), '.doc table'); await snap(2800, 'ui-doc.png');
  await go('actions', '.aid'); await snap(2600, 'ui-actions.png');
  await go('inbox', '.card'); await snap(2800, 'ui-inbox.png');
  await go('suggestions', '.card'); await snap(2400, 'ui-suggestions.png');
  await go('suggestion/' + editSugg.suggestion.id, '.diff'); await snap(3000, 'ui-suggestion-diff.png');
  await go('suggestion/' + sugg.suggestion.id, 'pre'); await snap(2400);
  await go('digest', 'h2'); await snap(2800);
  await pg.keyboard.press('Control+k'); await pg.waitForSelector('#pq'); await snap(900);
  await pg.keyboard.type('foil', { delay: 90 }); await pg.waitForSelector('.pr a'); await pg.waitForTimeout(200); await snap(2600, 'ui-search.png');
  await pg.keyboard.press('Escape');
  await pg.click('[data-theme-set=light]'); await go('', '.stat .v'); await snap(2600, 'ui-home-light.png');
  await go('project/atlas-bikes', '.crumb'); await snap(1800);
  if (errors.length) throw new Error('browser errors: ' + errors.join(' | '));
} finally { await browser.close(); srv.kill(); }

// 4. the GIF: one shared palette for all frames keeps it small and flicker-free
writeFileSync(join(tmp, 'durations.json'), JSON.stringify(frames.map((f) => f.ms)));
writeFileSync(join(tmp, 'assemble.py'), `
import glob, json, os, sys
from PIL import Image
d, out = sys.argv[1], sys.argv[2]
files = sorted(glob.glob(os.path.join(d, 'f*.png')))
durs = json.load(open(os.path.join(d, 'durations.json')))
imgs = [Image.open(f).convert('RGB') for f in files]
w, h = imgs[0].size
pick = [imgs[i] for i in sorted({0, len(imgs)//4, len(imgs)//2, 3*len(imgs)//4, len(imgs)-1})]
sheet = Image.new('RGB', (w, h*len(pick)))
for i, im in enumerate(pick): sheet.paste(im, (0, i*h))
pal = sheet.quantize(colors=160, method=Image.Quantize.FASTOCTREE)
fr = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in imgs]
fr[0].save(out, save_all=True, append_images=fr[1:], duration=durs, loop=0, optimize=True, disposal=1)
print(len(fr), 'frames', os.path.getsize(out)//1024, 'KB')
`);
try { execFileSync('python3', ['-I', join(tmp, 'assemble.py'), tmp, join(ASSETS, 'ui-demo.gif')], { stdio: 'inherit' }); }
finally { rmSync(tmp, { recursive: true, force: true }); }
