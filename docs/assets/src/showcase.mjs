// Builds a FICTIONAL showcase workspace (invented clients and people) for README screenshots and the UI demo GIF.
// Everything is created with the real `tb` commands, then checked with `tb check --strict`. Dates are relative to
// today so overdue / due-soon states always look realistic. Usage: node showcase.mjs <target-dir>
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TB = join(HERE, '..', '..', '..', 'tools', 'tb.mjs');
const target = process.argv[2];
if (!target) { console.error('usage: node showcase.mjs <target-dir>'); process.exit(2); }

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const tb = (...a) => execFileSync(process.execPath, [TB, ...a], { cwd: target, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
const put = (rel, text) => { mkdirSync(dirname(join(target, rel)), { recursive: true }); writeFileSync(join(target, rel), text); };

execFileSync(process.execPath, [TB, 'init', target, '--name', 'Northwind Studio', '--no-git'], { encoding: 'utf8' });
const cfgFile = join(target, 'team-brain.config.json');
const cfg = JSON.parse(readFileSync(cfgFile, 'utf8')); cfg.configured = true; writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');

const counters = {};
const nextId = (date) => `AI-${date}-${String((counters[date] = (counters[date] ?? 0) + 1)).padStart(3, '0')}`;

function project(slug, name, client, about, tags) {
  tb('new-project', slug, '--name', name, '--client', client);
  put(`projects/${slug}/README.md`, `---\ntitle: "${name}"\ntype: project\nproject: ${slug}\nclient: "${client}"\nstorage_folder: ${slug.replace(/-/g, '_')}\ndate: ${day(-40)}\nstatus: active\ntags: [${tags.join(', ')}]\nowner: lena\n---\n\n# ${name}\n\n## About\n\n${about}\n\n## Working agreements\n\n- Meetings are filed within a day, with action items.\n- Heavy files live in \`assets/\` and are pushed to storage, never committed.\n- The client contact approves final artwork in writing.\n`);
}

function meeting(slug, client, offset, topic, title, attendees, discussion, decisions, items) {
  const date = day(offset);
  const rel = `projects/${slug}/meetings/${date}-${topic}.md`;
  const rows = items.map((i) => ({ ...i, id: nextId(date) }));
  const table = rows.map((i) => `| ${i.id} | ${i.title} | ${i.assignee || ''} | ${i.due ? day(i.due) : ''} | ${i.priority || 'medium'} | ${i.status || 'pending'} |`).join('\n');
  const blocks = rows.map((i) => `\`\`\`yaml\nid: ${i.id}\ntype: action-item\ntitle: "${i.title}"\nstatus: ${i.status || 'pending'}\nassignee: ${i.assignee || ''}\n${i.due ? `due: ${day(i.due)}\n` : ''}priority: ${i.priority || 'medium'}\nproject: ${slug}\nclient: "${client}"\nsource-meeting: ${rel}\n\`\`\``).join('\n\n');
  put(rel, `---\ntitle: "${client} — ${title}"\ntype: meeting-notes\nproject: ${slug}\nclient: "${client}"\ndate: ${date}\nstatus: active\ntags: []\nattendees: [${attendees.join(', ')}]\n---\n\n# ${client} — ${title}\n\n## Attendees\n\n${attendees.map((a) => `- ${a}`).join('\n')}\n\n## Discussion\n\n${discussion}\n\n## Decisions\n\n${decisions.map((d) => `- ${d}`).join('\n')}\n\n## Action items\n\n| ID | Task | Assignee | Due | Priority | Status |\n|---|---|---|---|---|---|\n${table}\n\n${blocks}\n`);
}

function note(slug, offset, file, title, tags, body) {
  put(`projects/${slug}/notes/${file}.md`, `---\ntitle: "${title}"\ntype: note\nproject: ${slug}\ndate: ${day(offset)}\nstatus: draft\ntags: [${tags.join(', ')}]\nowner: lena\n---\n\n# ${title}\n\n${body}\n`);
}
function report(slug, client, offset, file, title, body) {
  put(`projects/${slug}/reports/${file}.md`, `---\ntitle: "${title}"\ntype: report\nproject: ${slug}\nclient: "${client}"\ndate: ${day(offset)}\nstatus: active\ntags: [report]\nowner: alex\n---\n\n# ${title}\n\n${body}\n`);
}
function assets(slug, list) {
  put(`projects/${slug}/assets/assets.json`, JSON.stringify({ project: slug, assets: list.map(([file, mb, state, tags]) => ({
    slug: file.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), file: `assets/${file}`, remote_path: `Projects/${slug.replace(/-/g, '_')}/assets/${file}`, share_url: '',
    size_bytes: Math.round(mb * 1048576), sha256: '0'.repeat(64), thumb: null, tags, state, origin: 'upload', uploaded_by: 'lena' })) }, null, 2) + '\n');
}

// ---------------- Fjord Coffee Roasters ----------------
project('fjord-coffee', 'Fjord Coffee Roasters: packaging launch', 'Fjord Coffee Roasters', 'Packaging redesign and launch campaign for a small-batch roaster\'s first retail range. Fictional demo project.', ['packaging', 'launch']);
meeting('fjord-coffee', 'Fjord Coffee Roasters', -21, 'kickoff', 'packaging kickoff', ['Maria', 'Tom', 'Lena', 'Alex'],
  'Maria walked through the range: three single-origin roasts for the first retail launch. The current bags look like a wholesale product. We agreed to start with a brand audit before any layouts, and to treat the printer\'s capabilities as a constraint from day one.',
  ['Start with a brand audit, then bag structure, then artwork.', 'Launch target is the second week of next month.'],
  [{ title: 'Deliver the brand audit', assignee: 'lena', due: -9, status: 'done', priority: 'high' }, { title: 'Send printer spec sheet', assignee: 'tom', due: -14, status: 'done' }]);
meeting('fjord-coffee', 'Fjord Coffee Roasters', -9, 'packaging-call', 'packaging call', ['Maria', 'Tom', 'Alex'],
  'Kraft versus matte black for the launch roast. Maria prefers matte black; Tom agrees as long as the printer can hold the foil detail. Lead time on matte stock is the open risk.',
  ['Go with matte black for the launch roast.', 'Keep kraft for the subscription box inserts.'],
  [{ title: 'Send the dieline to Maria', assignee: 'tom', due: -2, priority: 'high' }, { title: 'Check printer lead time on matte stock', assignee: 'maria', due: 3, status: 'in-progress' }, { title: 'Draft launch email sequence', assignee: 'lena', due: 9 }]);
meeting('fjord-coffee', 'Fjord Coffee Roasters', -2, 'artwork-review', 'artwork review', ['Maria', 'Lena', 'Alex'],
  'First artwork round. Maria likes the origin map motif and asked for the roast level to be clearer at shelf distance. Two label copy changes requested.',
  ['Roast level becomes a coloured band on the front.', 'Approve the origin map motif.'],
  [{ title: 'Revise label copy (two changes)', assignee: 'lena', due: 4, priority: 'high' }, { title: 'Confirm foil colour with the printer', assignee: '', due: 6 }]);
note('fjord-coffee', -8, 'shelf-distance-test', 'Shelf-distance legibility test', ['packaging', 'research'], 'Printed three roast-level treatments at 1:1 and checked them from two metres under shop lighting.\n\n- A coloured band reads best.\n- The numeric roast scale is too small below 14 pt.\n- Matte black needs a lighter foil to keep contrast.');
note('fjord-coffee', -15, 'competitor-bags', 'Competitor bag scan', ['research'], 'Photographed 14 competitor bags in two shops. Most use kraft with a sticker; only three use full print. Matte black is rare in the category, which helps us stand out.');
report('fjord-coffee', 'Fjord Coffee Roasters', -9, 'brand-audit', 'Brand audit', '## Summary\n\nThe brand has a strong origin story and a weak shelf presence.\n\n## Findings\n\n1. Typography is inconsistent across the web shop and the bags.\n2. The logo needs a one-colour version for foil.\n3. Photography is warm and good; keep it.\n\n## Recommendation\n\nRebuild the bag system around one typeface and a roast-level colour band.');
assets('fjord-coffee', [['label-front-v3.psd', 48.2, 'verified', ['label', 'source']], ['bag-turntable.mov', 212.5, 'verified', ['render']], ['roastery-hero.tiff', 74.9, 'pushed', ['photo']], ['dieline-draft.ai', 12.4, 'recorded', ['dieline']], ['origin-map.svg.psd', 9.8, 'missing', ['artwork']]]);

// ---------------- Northlight Dental ----------------
project('northlight-dental', 'Northlight Dental: website refresh', 'Northlight Dental', 'New website and appointment flow for a three-chair dental practice. Fictional demo project.', ['website', 'healthcare']);
meeting('northlight-dental', 'Northlight Dental', -18, 'discovery', 'discovery workshop', ['Dr. Okafor', 'Priya', 'Alex'],
  'Patients mostly arrive from a map search on their phones and want to book without calling. The current site hides opening hours three clicks deep and has no mobile booking.',
  ['Mobile-first, booking above the fold.', 'No stock photography of teeth; use real photos of the team.'],
  [{ title: 'Interview the front-desk team', assignee: 'priya', due: -10, status: 'done' }, { title: 'Collect current patient FAQs', assignee: 'alex', due: -11, status: 'done' }]);
meeting('northlight-dental', 'Northlight Dental', -6, 'wireframes', 'wireframe review', ['Dr. Okafor', 'Priya', 'Sam'],
  'Reviewed the booking flow wireframes. Dr. Okafor wants emergency appointments handled differently from routine ones. Accessibility came up: large tap targets and plain language throughout.',
  ['Two booking paths: routine and urgent.', 'Plain-language copy, reading age around 12.'],
  [{ title: 'Design the urgent-appointment path', assignee: 'priya', due: 5, priority: 'high' }, { title: 'Write plain-language service pages', assignee: 'sam', due: 12 }, { title: 'Confirm booking system API access', assignee: 'alex', due: -3, status: 'in-progress', priority: 'high' }]);
note('northlight-dental', -5, 'accessibility-checklist', 'Accessibility checklist', ['accessibility'], '- Tap targets at least 44 px.\n- Contrast 4.5:1 for body text.\n- Every form field has a visible label.\n- Booking works with a keyboard only.');
report('northlight-dental', 'Northlight Dental', -4, 'analytics-baseline', 'Analytics baseline', '## Today\n\n- 71% of visits are on a phone.\n- Median time to find opening hours: 38 seconds.\n- Booking requests by phone: about 60 per week.\n\n## Goal\n\nMove half of bookings online within three months of launch.');
assets('northlight-dental', [['team-photos-raw.zip', 410.0, 'pushed', ['photo']], ['wireframes-v2.fig', 22.6, 'verified', ['design']]]);

// ---------------- Atlas Bikes ----------------
project('atlas-bikes', 'Atlas Bikes: spring campaign', 'Atlas Bikes', 'Spring campaign for a cargo-bike brand: film, stills and a launch event. Fictional demo project.', ['campaign', 'video']);
meeting('atlas-bikes', 'Atlas Bikes', -12, 'creative-brief', 'creative brief', ['Jonas', 'Lena', 'Sam'],
  'The campaign should show cargo bikes replacing the second car on school runs. Tone is warm and a little funny, not eco-lecturing. Two shoot days planned in a quiet residential area.',
  ['One 60-second film, three 15-second cutdowns.', 'Shoot on weekdays to avoid crowds.'],
  [{ title: 'Scout three shoot locations', assignee: 'sam', due: -4, status: 'in-progress' }, { title: 'Book the cast', assignee: 'lena', due: 7 }, { title: 'Get the insurance certificate for the shoot', assignee: '', due: 10, priority: 'low' }]);
note('atlas-bikes', -7, 'shot-list-draft', 'Shot list (draft)', ['video'], '1. Morning chaos in the kitchen, bike parked outside.\n2. Kid climbs into the cargo box.\n3. Rain. Everyone laughs.\n4. The car stays in the garage.');
assets('atlas-bikes', [['hero-film-rough-cut.mov', 640.0, 'recorded', ['film']], ['location-scout.zip', 180.4, 'verified', ['scout']]]);

tb('check', '--strict');
console.log('showcase ready:', target);
