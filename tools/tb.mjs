#!/usr/bin/env node
// tb — the team-brain command line. Zero dependencies, Node >= 20.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findRoot, loadConfig } from './lib/config.mjs';
import { listFiles } from './lib/files.mjs';
import { usedNumbers, nextIds, isRealDate } from './lib/ids.mjs';
import { runCheck } from './lib/check.mjs';
import { parseFrontMatter } from './lib/frontmatter.mjs';
import { pushAssets, pullAssets, assetStatus } from './lib/assets.mjs';
import { testStorage } from './lib/storage.mjs';
import { initWorkspace } from './lib/init.mjs';
import { listPacks, applyPack } from './lib/packs.mjs';
import { buildIndex, search, openActions, recent } from './lib/index.mjs';
import { toCsv, toMarkdown, toIcs, toGithubIssues } from './lib/export.mjs';
import { buildDigest, digestMarkdown } from './lib/digest.mjs';
import { runAiLead } from './lib/ailead.mjs';
import { AI_BRIEFS } from './lib/briefs.mjs';
import { LEADS, runLeads, listInbox, decide, setMuted, clean as safe } from './lib/leads.mjs';
import { planPush, runPush } from './lib/push.mjs';
import { suggest, listSuggestions, getSuggestion, approve, reject, undo, undoPlan, describeChanges, shortDigest } from './lib/suggestions.mjs';
import { bold, dim, red, green, yellow, cyan, OK, FAIL } from './lib/term.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8')).version;
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const HELP = `tb ${VERSION} — team-brain

  tb check [--staged] [--strict] [--json] [--update-baseline]
        Lint the workspace: front-matter, naming, ids, file size, secrets.
  tb new-project <slug> [--name "Display Name"] [--client "Client Name"]
        Create (or top up) projects/<slug>/ from the standard skeleton. Never overwrites.
  tb new-meeting <project-slug> <topic-slug> [--date YYYY-MM-DD]
        Create projects/<project>/meetings/<date>-<topic>.md with a freshly allocated action-item id.
  tb next-id [--date YYYY-MM-DD] [--count N]
        Print the next free action-item id(s) for a date.
  tb assets push <project-slug> [--dry-run]   Upload projects/<slug>/assets/ to remote storage, verify, record in assets.json.
  tb assets pull <project-slug>               Download the project's remote assets (never overwrites local files).
  tb assets status <project-slug>             What is recorded vs. still waiting to be pushed.
  tb storage test [--write]                   Check the storage connection before your first push.
                                              --write also uploads, reads back and removes one tiny probe file.
  tb init [dir] [--name "Workspace Name"] [--pack <name>] [--example] [--no-git] [--dry-run]
        Copy the team-brain scaffold into dir (default: here). Never overwrites; existing files are skipped.
  tb find <words…> [--project <slug>] [--type <type>] [--limit N] [--json]
        Search the workspace (all words must match).
  tb actions [--project <slug>] [--assignee <name>] [--status <s>|all] [--overdue] [--json]
        Open action items (pending, in-progress) by default.
  tb recent [--days N] [--project <slug>] [--json]
        Documents dated in the last N days (default 14).
  tb ui [--port 4321]                         Open a read-only local web view (projects, search, actions, digest).
  tb mcp [--root <dir>]                       Start the read-only MCP server on stdio (see docs/MCP.md).
  tb new-doc <project> <template> <slug> [--title "…"] [--date YYYY-MM-DD]
        Create a document from any template in _templates/ (it names its own target path).
  tb pack list | tb pack apply <name> [--dry-run]
        Vertical presets: vocabulary, restricted words, templates and an AGENTS.md section (see docs/PACKS.md).
  tb export actions --format json|csv|md|ics|github-issues [--project <slug>] [--status <s>|all] [--out <file>]
        Offline export for calendars, spreadsheets, trackers. Never contacts a service (docs/INTEGRATIONS.md).
  tb digest [--days N] [--project <slug>] [--format md|json] [--out <file>]
        What changed and what needs attention, from git history and open action items.
  tb suggest add <path> --from <file|-> [--title "…"] [--by name]     Suggest a NEW markdown file.
  tb suggest edit <path> --from <file|-> [--title "…"]                 Suggest new full content for an EXISTING file.
  tb suggest --spec <file|->                  Several files at once: { title, files: [{ path, content, op? }] }.
        Nothing is written. Checked with the same rules as tb check; see docs/APPROVALS.md.
  tb suggestions [list] | show <id> | approve <id> | reject <id> [--reason "…"] | undo <id>
        Review suggestions (edits are shown as a diff). approve and undo need a person at a terminal.
  tb push [--message "…"] [--dry-run] [--no-push]   Commit the safe changes, rebase onto the team's work, push. Holds back restricted/heavy/secret files; never forces.
  tb lead list | run [--lead <name>] [--today YYYY-MM-DD] [--json]     Run the leads: they read the workspace and fill your private inbox.
  tb lead ai [--brief gaps|consistency] --agent "<command>" (or TB_LEAD_AGENT)   Let an AI agent look for gaps and inconsistencies. It reads a scratch copy and can only add inbox items.
  tb inbox [--all] [--json] | done|dismiss|reopen <id> | snooze <id> --until YYYY-MM-DD|--days N | mute|unmute <rule>
        Your private to-do list (.team-brain/inbox.json, never in git). See docs/LEADS.md.
  tb hooks install                            Enable the pre-commit guard (git config core.hooksPath .githooks).
`;

function parseArgs(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split('=');
      if (inline !== undefined) flags[k] = inline;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') && ['name', 'client', 'date', 'count', 'title', 'port', 'pack', 'format', 'out', 'today', 'project', 'type', 'limit', 'from', 'by', 'reason', 'spec', 'digest', 'message', 'until', 'lead', 'note', 'agent', 'brief', 'timeout', 'assignee', 'status', 'days', 'root'].includes(k)) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}
const die = (msg, code = 1) => { console.error(`error: ${msg}`); process.exit(code); };
const today = () => new Date().toISOString().slice(0, 10);
const titleCase = (slug) => slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const { pos, flags } = parseArgs(process.argv.slice(2));
const [cmd, sub, arg] = pos;
if (!cmd || cmd === 'help' || flags.help) { console.log(HELP); process.exit(0); }
if (cmd === 'version' || flags.version) { console.log(VERSION); process.exit(0); }

if (cmd === 'init') {
  const r = initWorkspace(sub, { name: typeof flags.name === 'string' ? flags.name : undefined, example: !!flags.example, git: !flags['no-git'], dryRun: !!flags['dry-run'] });
  const rel = (p) => p;
  console.log(`${r.dryRun ? 'Would create' : 'Created'} ${r.created.length} file(s) in ${r.target}${r.skipped.length ? `; skipped ${r.skipped.length} that already exist (never overwritten)` : ''}.`);
  if (flags.pack && !r.dryRun) {
    try { const pr = applyPack({ packsDir: join(r.target, 'packs'), root: r.target, name: String(flags.pack) }); console.log(`pack ${bold(pr.name)}: ${pr.templates.created.length} template(s) added, AGENTS.md ${pr.agents ?? 'untouched'}${pr.config.length ? `, config: ${pr.config.join('; ')}` : ''}`); }
    catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
  }
  if (r.skipped.length && r.skipped.length <= 8) for (const f of r.skipped) console.log(`  ${dim('kept')} ${rel(f)}`);
  if (r.git) console.log(`git: ${r.git}`);
  if (!r.dryRun) {
    const here = resolve(r.target) === process.cwd();
    console.log(`\nNext:\n${here ? '' : `  cd ${sub}\n`}  node tools/tb.mjs check --update-baseline   ${dim('# only if the folder already had content')}\n  Open this folder in your AI tool and say: "set up this workspace"  ${dim('(runs the setup skill)')}`);
  }
  process.exit(0);
}

if (cmd === 'ui') {
  const { createUiServer } = await import('./lib/uiserver.mjs');
  const r0 = findRoot();
  const srv = createUiServer({ root: r0, config: loadConfig(r0) });
  const port = flags.port === undefined ? 4321 : Number(flags.port);
  srv.on('error', (e) => die(e.code === 'EADDRINUSE' ? `port ${port} is in use. Try: tb ui --port ${port + 1}` : e.message));
  srv.listen(port, '127.0.0.1', () => console.log(`team-brain UI (read-only, this computer only): http://localhost:${srv.address().port}\nCtrl+C to stop.`));
  await new Promise(() => {});
}
if (cmd === 'mcp') { await import('./mcp.mjs'); await new Promise(() => {}); }

const root = findRoot();
let config;
try { config = loadConfig(root); } catch (e) { die(e.message); }
const prefix = config.conventions.idPrefix;
const mdFiles = () => listFiles(root).filter((f) => /\.md$/i.test(f));

function template(name) {
  const f = join(root, '_templates', name);
  if (!existsSync(f)) die(`template _templates/${name} not found.`);
  return readFileSync(f, 'utf8');
}
// Replace placeholders, and drop the template's "COPY, don't edit in place" authoring note from the generated file.
function fill(text, map) { return Object.entries(map).reduce((t, [k, v]) => t.split(k).join(v), text).replace(/<!--\s*COPY[\s\S]*?-->\n?/, ''); }

const readInput = (src) => { try { return readFileSync(src === '-' ? 0 : resolve(src), 'utf8'); } catch (e) { die(`cannot read ${src === '-' ? 'stdin' : src}: ${e.message}`); } };
const who = () => (typeof flags.by === 'string' && flags.by) || process.env.USER || process.env.USERNAME || 'unknown';
function printDiff(text) { for (const l of text.split('\n')) console.log(l.startsWith('+++') || l.startsWith('---') ? dim(l) : l.startsWith('@@') ? cyan(l) : l.startsWith('+') ? green(l) : l.startsWith('-') ? red(l) : l); }
function printSuggestion(p) {
  console.log(`${bold(p.id)}  ${p.title}\n${dim(`by ${p.by} · ${p.createdAt} · ${p.status} · digest ${shortDigest(p.digest)}`)}`);
  for (const c of describeChanges(root, config, p)) {
    console.log(`\n${cyan(`${c.op === 'edit' ? 'EDIT' : 'NEW '} ${c.path}`)}${c.stale ? ' ' + red('(the file changed since this was suggested: approving will be refused)') : ''}${c.note ? ' ' + yellow(`(${c.note})`) : ''}`);
    if (c.diff) printDiff(c.diff);
  }
  for (const w of p.warnings ?? []) console.log(`${yellow('warning')} ${w.path}: ${w.message} ${dim(`[${w.rule}]`)}`);
}
const printProblems = (ps) => { for (const x of ps) console.error(`${x.severity === 'error' ? red('error') : yellow('warning')} ${x.path || '(suggestion)'}: ${x.message} ${dim(`[${x.rule}]`)}`); };

switch (cmd) {
  case 'suggest': {
    let spec;
    if (sub === 'add' || sub === 'edit') {
      if (!arg || typeof flags.from !== 'string') die(`usage: tb suggest ${sub} <path> --from <file|-> [--title "…"]`, 2);
      spec = { title: flags.title, ops: [{ op: sub === 'edit' ? 'edit' : 'create', path: arg, content: readInput(flags.from) }] };
    } else if (typeof flags.spec === 'string') {
      try { spec = JSON.parse(readInput(flags.spec)); } catch (e) { die(`--spec is not valid JSON: ${e.message}`); }
      spec.ops = (spec.ops ?? spec.files ?? []).map((o) => ({ op: o.op ?? 'create', path: o.path, content: o.content }));
    } else die('usage: tb suggest add|edit <path> --from <file|->   or   tb suggest --spec <file|->', 2);
    const r = suggest(root, config, { title: spec.title ?? flags.title, by: spec.by ?? who(), ops: spec.ops });
    if (flags.json) { console.log(JSON.stringify(r.ok ? { ok: true, id: r.suggestion.id, digest: r.suggestion.digest, warnings: r.problems } : { ok: false, problems: r.problems }, null, 2)); process.exit(r.ok ? 0 : 1); }
    if (!r.ok) { printProblems(r.problems); console.error('\nNothing was saved. Fix the problems and suggest again.'); process.exit(1); }
    printProblems(r.problems);
    console.log(`${green('Suggested')} ${bold(r.suggestion.id)} (${r.suggestion.ops.filter((o) => o.op === 'create').length} new, ${r.suggestion.ops.filter((o) => o.op === 'edit').length} edited, digest ${shortDigest(r.suggestion.digest)}). Nothing has been written yet.`);
    console.log(`A person reviews it with: tb suggestions show ${r.suggestion.id}   and approves it in a terminal with: tb suggestions approve ${r.suggestion.id}`);
    break;
  }

  case 'suggestions': {
    const action = sub ?? 'list';
    if (action === 'list') {
      const all = listSuggestions(root).filter((p) => flags.all || p.status === 'pending');
      if (flags.json) { console.log(JSON.stringify(all.map(({ ops, ...rest }) => ({ ...rest, files: ops.map((o) => o.path) })), null, 2)); break; }
      if (!all.length) { console.log(flags.all ? 'No suggestions.' : 'No pending suggestions.'); break; }
      for (const p of all) console.log(`${bold(p.id)}  ${p.status.padEnd(8)} ${p.title}  ${dim(`${p.ops.length} file(s) · by ${p.by} · ${p.createdAt.slice(0, 10)}`)}`);
      break;
    }
    if (!['show', 'approve', 'reject', 'undo'].includes(action)) die(`unknown suggestions command "${action}". Try: tb suggestions list|show|approve|reject|undo`, 2);
    if (!arg) die(`usage: tb suggestions ${action} <id>`, 2);
    const p = getSuggestion(root, arg);
    if (!p) die(`no suggestion ${arg}`);
    if (action === 'show') { if (flags.json) console.log(JSON.stringify({ ...p, changes: describeChanges(root, config, p) }, null, 2)); else printSuggestion(p); break; }
    if (action === 'undo') {
      const interactiveU = process.stdin.isTTY && process.stdout.isTTY;
      if (config.approvals.requireTty && !interactiveU) die('undoing needs a person at a terminal. Run this command yourself in a terminal.', 3);
      const plan = undoPlan(root, config, arg);
      if (!plan.ok) die(plan.error);
      let dg = typeof flags.digest === 'string' ? flags.digest : undefined;
      if (interactiveU) {
        console.log(`${bold(`Undo ${arg}`)}: this will put things back as they were before it was applied.`);
        for (const e of plan.entries) { console.log(`\n${cyan(`${e.op === 'edit' ? 'RESTORE' : 'REMOVE'} ${e.path}`)}`); printDiff(e.diff); }
        const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stdout });
        const typed = (await rl.question(`\nType the digest (${shortDigest(plan.digest)}) to confirm, anything else cancels: `)).trim();
        rl.close();
        if (typed !== shortDigest(plan.digest)) { console.log('Cancelled. Nothing was changed.'); process.exit(1); }
        dg = plan.digest;
      }
      const r = undo(root, config, arg, { digest: dg, by: who() });
      if (!r.ok) die(r.error);
      console.log(`${green('Undone')} ${arg}: ${r.restored.join(', ')}`);
      break;
    }
    if (action === 'reject') {
      const r = reject(root, arg, { reason: flags.reason, by: who() });
      if (!r.ok) die(r.error);
      console.log(`${green('Rejected')} ${arg}. Nothing was written.`);
      break;
    }
    // approve: a person, at a terminal, who has just seen what will be written
    const interactive = process.stdin.isTTY && process.stdout.isTTY;
    if (config.approvals.requireTty && !interactive) die('approving needs a person at a terminal. Run this command yourself in a terminal (agents must not approve their own suggestions). Teams that deliberately accept the risk can set approvals.requireTty to false in team-brain.config.json.', 3);
    let digest = typeof flags.digest === 'string' ? flags.digest : undefined;
    if (interactive) {
      printSuggestion(p);
      const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stdout });
      const typed = (await rl.question(`\nWrite ${p.ops.filter((o) => o.op === 'create').length} new and change ${p.ops.filter((o) => o.op === 'edit').length} existing file(s)? Type the digest (${shortDigest(p.digest)}) to confirm, anything else cancels: `)).trim();
      rl.close();
      if (typed !== shortDigest(p.digest)) { console.log('Cancelled. Nothing was written.'); process.exit(1); }
      digest = p.digest;
    }
    const r = approve(root, config, arg, { digest, by: who() });
    if (!r.ok) { if (r.problems) printProblems(r.problems); die(r.error); }
    console.log(`${green('Applied')} ${arg}: ${r.applied.join(', ')}\nReview with git, then commit when you are happy. To take it back: tb suggestions undo ${arg}`);
    break;
  }

  case 'push': {
    if (flags['dry-run']) {
      const pl = planPush(root, config);
      if (flags.json) { console.log(JSON.stringify(pl, null, 2)); break; }
      console.log(`${bold('Push plan')} ${dim(`(branch ${pl.branch ?? '?'}, remote ${pl.hasRemote ? pl.remote : 'none'}, ${pl.ahead} commit(s) not pushed yet)`)}`);
      console.log(`  would commit: ${pl.toCommit.length} file(s)`); for (const f of pl.toCommit.slice(0, 30)) console.log(`    ${f}`);
      for (const h of pl.held) console.log(`  ${yellow('held back')} ${h.file} ${dim(`[${h.rule}] ${h.reason}`)}`);
      for (const b of pl.blockers) console.log(`  ${red('blocked')} ${b}`);
      for (const q of pl.problems.slice(0, 20)) console.log(`    ${q.file}: ${q.message} ${dim(`[${q.rule}]`)}`);
      if (pl.blockers.length) process.exit(1);
      break;
    }
    const r = runPush(root, config, { message: typeof flags.message === 'string' ? flags.message : undefined, noPush: !!flags['no-push'], interactive: !!process.stdin.isTTY });
    if (flags.json) { console.log(JSON.stringify(r, null, 2)); if (!r.ok) process.exit(1); break; }
    for (const h of r.plan.held) console.log(`${yellow('held back')} ${h.file} ${dim(`[${h.rule}] ${h.reason}`)}`);
    for (const x of r.steps) console.log(`${green('✓')} ${x}`);
    if (!r.ok) { console.error(`${red('Not pushed:')} ${r.error}${r.hint ? `\n${r.hint}` : ''}`); process.exit(1); }
    if (r.plan.held.length) console.log(dim(`${r.plan.held.length} file(s) were not committed. Handle them separately (docs/ACCESS.md, docs/STORAGE.md).`));
    break;
  }
  case 'lead': {
    const action = sub ?? 'list';
    if (action === 'list') { for (const [n, b] of Object.entries(AI_BRIEFS)) console.log(`${bold(`ai:${n}`)}  ${b.about} ${dim('(needs an agent: tb lead ai)')}`);
      for (const [n, l] of Object.entries(LEADS)) { console.log(`${bold(n)}  ${l.about}`); for (const [r, d] of Object.entries(l.rules)) console.log(`  ${cyan(r)}  ${dim(d)}`); } break; }
    if (action === 'ai') {
      const cmd = typeof flags.agent === 'string' ? flags.agent : process.env.TB_LEAD_AGENT;
      const r = runAiLead(root, config, buildIndex(root, config), { brief: typeof flags.brief === 'string' ? flags.brief : 'gaps', command: cmd, timeoutSec: Number(flags.timeout) || undefined });
      if (flags.json) { console.log(JSON.stringify(r, null, 2)); if (!r.ok) process.exit(1); break; }
      if (!r.ok) die(r.error, 1);
      console.log(`${green('Ran')} the ${r.brief} lead over ${r.documents} document(s) in ${r.seconds}s: ${r.opened.length} new item(s), ${r.repeated} already known, ${r.dropped.length} dropped.`);
      for (const i of r.opened) console.log(`  ${cyan(i.id)} ${i.severity === 'high' ? red('!') : ' '} ${safe(i.title)}  ${dim('AI-suggested')}`);
      for (const d of r.dropped) console.log(dim(`  dropped: ${safe(d.title, 80)} (${d.reason})`));
      if (r.opened.length) console.log(dim('Check the evidence before acting: tb inbox'));
      break;
    }
    if (action !== 'run') die('usage: tb lead list | tb lead run [--lead <name>] | tb lead ai --agent "<command>"', 2);
    const r = runLeads(root, config, buildIndex(root, config), { today: typeof flags.today === 'string' ? flags.today : undefined, only: typeof flags.lead === 'string' ? flags.lead : undefined });
    if (!r.ok) die(r.error, 2);
    if (flags.json) { console.log(JSON.stringify(r, null, 2)); break; }
    console.log(`${green('Ran')} ${r.ran.join(', ')}: ${r.opened.length} new, ${r.reopened.length} back, ${r.resolved.length} resolved, ${r.stillOpen} still open${r.muted ? `, ${r.muted} muted` : ''}.`);
    for (const i of [...r.opened, ...r.reopened]) console.log(`  ${cyan(i.id)} ${i.severity === 'high' ? red('!') : ' '} ${safe(i.title)}`);
    if (r.opened.length + r.reopened.length) console.log(dim('See them all with: tb inbox'));
    break;
  }
  case 'inbox': {
    const act = sub;
    if (['done', 'dismiss', 'reopen', 'snooze'].includes(act)) {
      const r = decide(root, arg, act, { until: typeof flags.until === 'string' ? flags.until : undefined, days: flags.days, note: typeof flags.note === 'string' ? flags.note : undefined });
      if (!r.ok) die(r.error, 2);
      console.log(`${green('OK')} ${r.item.id} is now ${r.item.status}${r.item.until ? ` until ${r.item.until}` : ''}.`);
      if (r.offerMute) console.log(dim(`You have dismissed ${r.offerMute.count} "${r.offerMute.rule}" items. To stop seeing that kind: tb inbox mute ${r.offerMute.rule}`));
      break;
    }
    if (act === 'mute' || act === 'unmute') { const r = setMuted(root, arg, act === 'mute'); if (!r.ok) die(r.error, 2); console.log(`${green('OK')} muted rules: ${r.muted.join(', ') || 'none'}`); break; }
    if (act !== undefined) die('usage: tb inbox [--all] | done|dismiss|reopen <id> | snooze <id> --until … | mute|unmute <rule>', 2);
    const v = listInbox(root, { all: !!flags.all });
    if (flags.json) { console.log(JSON.stringify(v, null, 2)); break; }
    if (!v.lastRun) { console.log('The inbox is empty and the leads have not run yet. Try: tb lead run'); break; }
    if (!v.items.length) console.log(`Nothing needs you. ${dim(`(leads last ran ${v.lastRun.today})`)}`);
    for (const i of v.items) {
      console.log(`${cyan(i.id)} ${i.severity === 'high' ? red('!') : ' '} ${safe(i.title)}  ${dim(`${i.status}${i.until ? ` until ${i.until}` : ''} · ${i.ai ? 'AI · ' : ''}${i.lead}/${i.rule}${i.project ? ` · ${safe(i.project, 60)}` : ''}`)}`);
      if (Array.isArray(i.evidence) && i.evidence.length) console.log(`      ${dim('evidence:')} ${i.evidence.slice(0, 4).map((e) => safe(e, 120)).join(', ')}`);
      console.log(`      ${safe(i.detail, 300)}${i.note ? dim(`  [${safe(i.note, 100)}]`) : ''}`);
    }
    if (v.muted.length) console.log(dim(`muted rules: ${v.muted.join(', ')}`));
    break;
  }
  case 'check': {
    const res = runCheck(root, config, { staged: !!flags.staged, updateBaseline: !!flags['update-baseline'] });
    if (res.wroteBaseline) { console.log(`Wrote .tb-baseline.json with ${res.baselined} grandfathered violation(s). New problems will still fail.`); break; }
    if (flags.json) { console.log(JSON.stringify(res, null, 2)); }
    else {
      for (const v of res.violations) console.log(`${v.severity === 'error' ? red(bold('ERROR')) : yellow('warn ')}  ${v.file}  ${dim(`[${v.rule}]`)}\n        ${v.message}`);
      const errors = res.violations.filter((v) => v.severity === 'error').length;
      const warns = res.violations.length - errors;
      const tail = `${res.filesChecked} files scanned, ${res.mdChecked} markdown docs checked: ${errors} error(s), ${warns} warning(s)${res.baselined ? `, ${res.baselined} baselined` : ''}.`;
      console.log('');
      console.log(errors ? red(tail) : green(tail));
    }
    const errors = res.violations.filter((v) => v.severity === 'error').length;
    const warns = res.violations.length - errors;
    process.exit(errors || (flags.strict && warns) ? 1 : 0);
    break;
  }

  case 'next-id': {
    const date = flags.date ?? today();
    if (!isRealDate(date)) die(`--date must be a real YYYY-MM-DD date (got "${date}").`);
    const count = Number(flags.count ?? 1);
    console.log(nextIds(usedNumbers(root, mdFiles(), prefix), prefix, date, count).join('\n'));
    break;
  }

  case 'new-project': {
    const slug = sub;
    if (!slug) die('usage: tb new-project <slug> [--name "Display Name"] [--client "Client Name"]', 2);
    if (!KEBAB.test(slug)) die(`"${slug}" is not kebab-case (lowercase letters, digits and hyphens).`);
    const dir = join(root, 'projects', slug);
    const name = typeof flags.name === 'string' ? flags.name : titleCase(slug);
    const client = typeof flags.client === 'string' ? flags.client : name;
    const created = [], kept = [];
    for (const d of ['meetings', 'notes', 'reports', 'deliverables', 'assets/thumbs']) {
      const p = join(dir, d);
      if (existsSync(p)) { kept.push(`${d}/`); continue; }
      mkdirSync(p, { recursive: true });
      writeFileSync(join(p, '.gitkeep'), '');
      created.push(`${d}/`);
    }
    const manifest = join(dir, 'assets', 'assets.json');
    if (existsSync(manifest)) kept.push('assets/assets.json'); else { writeFileSync(manifest, fill(template('assets.json'), { '{{project-slug}}': slug })); created.push('assets/assets.json'); }
    const readme = join(dir, 'README.md');
    if (existsSync(readme)) kept.push('README.md');
    else {
      writeFileSync(readme, fill(template('project-README.md'), { '{{project-slug}}': slug, '{{Project Name}}': name, '{{Client Name}}': client, '{{YYYY-MM-DD}}': today() }));
      created.push('README.md');
    }
    console.log(`projects/${slug}/`);
    created.forEach((c) => console.log(green(`  + ${c}`)));
    kept.forEach((k) => console.log(dim(`  = ${k} (already there)`)));
    break;
  }

  case 'new-meeting': {
    const [project, topic] = [sub, arg];
    if (!project || !topic) die('usage: tb new-meeting <project-slug> <topic-slug> [--date YYYY-MM-DD]', 2);
    if (!KEBAB.test(topic)) die(`topic "${topic}" must be kebab-case.`);
    const date = flags.date ?? today();
    if (!isRealDate(date)) die(`--date must be a real YYYY-MM-DD date (got "${date}").`);
    const dir = join(root, 'projects', project);
    if (!existsSync(dir)) die(`projects/${project}/ does not exist. Create it with: tb new-project ${project}`);
    const target = join(dir, 'meetings', `${date}-${topic}.md`);
    if (existsSync(target)) die(`projects/${project}/meetings/${date}-${topic}.md already exists; refusing to overwrite.`);
    const [id] = nextIds(usedNumbers(root, mdFiles(), prefix), prefix, date, 1);
    let client = titleCase(project);
    const readme = join(dir, 'README.md');
    if (existsSync(readme)) { const { data } = parseFrontMatter(readFileSync(readme, 'utf8')); if (data?.client) client = data.client; }
    mkdirSync(dirname(target), { recursive: true });
    const body = template('meeting-notes.md').split(`AI-{{YYYY-MM-DD}}-001`).join(id);
    writeFileSync(target, fill(body, { '{{project-slug}}': project, '{{YYYY-MM-DD}}': date, '{{slug}}': topic, '{{Client Name}}': client }));
    console.log(`${green('Created')} projects/${project}/meetings/${date}-${topic}.md`);
    console.log(`First action-item id: ${cyan(id)} ${dim(`(more: tb next-id --date ${date} --count N)`)}`);
    break;
  }

  case 'assets': {
    const slug = arg;
    if (!['push', 'pull', 'status'].includes(sub) || !slug) die('usage: tb assets <push|pull|status> <project-slug> [--dry-run]', 2);
    try {
      if (sub === 'status') {
        const s = assetStatus({ root, slug });
        console.log(`${s.recorded} recorded in assets.json ${JSON.stringify(s.byState)}`);
        console.log(s.notYetPushed.length ? `Waiting to be pushed:\n${s.notYetPushed.map((f) => `  - assets/${f}`).join('\n')}` : 'Nothing waiting to be pushed.');
      } else if (sub === 'pull') {
        pullAssets({ root, config, slug });
      } else {
        const r = await pushAssets({ root, config, slug, dryRun: !!flags['dry-run'] });
        console.log(`\nDestination: ${cyan(r.dest)}`);
        console.log(`Uploaded ${r.uploaded?.length ?? 0}${r.reconciled?.length ? `, already there ${r.reconciled.length}` : ''}, skipped ${r.skipped.length} (already verified), conflicts ${r.conflicts.length}, held back ${r.held.length}, failed ${r.failed.length}${r.dryRun ? '  [dry run: nothing uploaded]' : ''}`);
        for (const x of r.uploaded ?? []) console.log(`  ${OK} uploaded ${x.file}  ${dim(`(${x.state})`)}`);
        for (const x of r.reconciled ?? []) console.log(`  ${OK} found    ${x.file}  ${dim('(identical copy already on the remote, recorded)')}`);
        for (const x of r.held) console.log(yellow(`  held     ${x.file}  (${x.reason})`));
        for (const x of r.conflicts) console.log(yellow(`  conflict ${x.file}  (${x.reason})`));
        for (const x of r.failed) console.log(red(`  FAILED   ${x.file}  (${x.reason})`));
        if (!r.dryRun && r.uploaded?.length) console.log('\nNext: commit projects/' + slug + '/assets/assets.json');
        if (r.failed.length) process.exit(1);
      }
    } catch (e) { die(e.message); }
    break;
  }

  case 'storage': {
    if (sub !== 'test') die('usage: tb storage test [--write]', 2);
    const steps = testStorage({ root, config, write: !!flags.write });
    console.log(bold(`Storage: ${config.storage.remote}:${config.storage.basePath}`));
    for (const st of steps) {
      console.log(`  ${st.skipped ? dim('–') : st.ok ? OK : FAIL} ${st.name}${st.detail ? dim(`  (${st.detail})`) : ''}`);
      if (!st.ok && st.hint) console.log(`      ${yellow('→')} ${st.hint}`);
    }
    const failed = steps.some((st) => !st.ok);
    console.log('');
    console.log(failed ? red('Not ready. Fix the step above, then run `tb storage test` again.') : green('Storage is ready. Next: tb assets push <project>'));
    process.exit(failed ? 1 : 0);
    break;
  }

  case 'find': {
    const query = pos.slice(1).join(' ');
    if (!query) die('usage: tb find <words…> [--project <slug>] [--type <type>] [--limit N] [--json]', 2);
    const hits = search(buildIndex(root, config), query, { project: flags.project, type: flags.type, limit: Number(flags.limit) || 10 });
    if (flags.json) { console.log(JSON.stringify(hits, null, 2)); break; }
    if (!hits.length) { console.log(`No documents match "${query}".`); break; }
    for (const h of hits) {
      console.log(`${bold(h.title)}  ${dim(`${h.type || 'untyped'}${h.date ? ` · ${h.date}` : ''}`)}`);
      console.log(`  ${cyan(h.path)}`);
      if (h.snippet) console.log(`  ${dim(h.snippet)}`);
    }
    break;
  }

  case 'actions': {
    const items = openActions(buildIndex(root, config), { project: flags.project, assignee: flags.assignee, status: flags.status, overdue: !!flags.overdue });
    if (flags.json) { console.log(JSON.stringify(items, null, 2)); break; }
    if (!items.length) { console.log('No matching action items.'); break; }
    for (const a of items) {
      const due = a.due ? (a.overdue ? red(`due ${a.due} (overdue)`) : `due ${a.due}`) : dim('no due date');
      console.log(`${cyan(a.id)}  ${a.title}`);
      console.log(`  ${dim(a.status)} · ${a.assignee || dim('unassigned')} · ${due} · ${dim(a.project)}`);
    }
    break;
  }

  case 'recent': {
    const docs = recent(buildIndex(root, config), { days: Number(flags.days) || 14, project: flags.project });
    if (flags.json) { console.log(JSON.stringify(docs, null, 2)); break; }
    if (!docs.length) { console.log('Nothing dated in that window.'); break; }
    for (const d of docs) console.log(`${d.date}  ${bold(d.title)}  ${dim(d.type || 'untyped')}\n  ${cyan(d.path)}`);
    break;
  }

  case 'new-doc': {
    const [, project, tname, slug] = pos;
    if (!project || !tname || !slug) die('usage: tb new-doc <project> <template> <slug> [--title "…"] [--date YYYY-MM-DD]', 2);
    if (!KEBAB.test(slug)) die(`"${slug}" is not kebab-case.`);
    if (['meeting-notes', 'action-item', 'project-README', 'assets'].includes(tname)) die(`"${tname}" has its own command: new-meeting / new-project / assets.`);
    const date = flags.date ?? today();
    if (!isRealDate(date)) die(`--date must be a real YYYY-MM-DD date (got "${date}").`);
    const readme = join(root, 'projects', project, 'README.md');
    if (!existsSync(readme)) die(`projects/${project}/ does not exist. Create it first: tb new-project ${project}`);
    const tpl = template(`${tname}.md`);
    const targetRel = /Target:\s*(\S+\.md)/.exec(tpl)?.[1];
    if (!targetRel) die(`_templates/${tname}.md has no "Target: projects/…/{{slug}}.md" line, so tb cannot tell where it belongs.`);
    const fm = parseFrontMatter(readFileSync(readme, 'utf8')).data ?? {};
    const title = typeof flags.title === 'string' ? flags.title : titleCase(slug);
    const map = { '{{project-slug}}': project, '{{slug}}': slug, '{{YYYY-MM-DD}}': date, '{{Project Name}}': String(fm.title ?? titleCase(project)), '{{Client Name}}': String(fm.client ?? '') };
    let text = Object.entries(map).reduce((t, [k, v]) => t.split(k).join(v), tpl);
    text = text.replace(/\{\{[^}]*Title\}\}/g, title);
    text = fill(text, {});
    const rel = targetRel.split('{{project-slug}}').join(project).split('{{slug}}').join(slug).split('{{YYYY-MM-DD}}').join(date);
    if (!rel.startsWith(`projects/${project}/`) || rel.includes('..')) die(`the template's target "${rel}" is outside projects/${project}/.`);
    const dest = join(root, rel);
    if (existsSync(dest)) die(`${rel} already exists. Never overwritten: pick another slug or edit that file.`);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, text);
    const left = [...new Set(text.match(/\{\{[^}]+\}\}/g) ?? [])];
    console.log(`Created ${rel}`);
    if (left.length) console.log(dim(`Still to fill in: ${left.join(' ')}`));
    break;
  }

  case 'pack': {
    const packsDir = join(root, 'packs');
    if (sub === 'list' || !sub) {
      const packs = listPacks(packsDir);
      if (!packs.length) { console.log('No packs in packs/.'); break; }
      for (const p of packs) console.log(`${bold(p.name.padEnd(12))} ${p.meta.title ?? ''}  ${dim(`(${p.templates.length} templates)`)}\n             ${dim(p.meta.description ?? '')}`);
      console.log(`\nApply one:  tb pack apply <name> [--dry-run]`);
      break;
    }
    if (sub === 'apply') {
      if (!arg) die('usage: tb pack apply <name> [--dry-run]', 2);
      let r;
      try { r = applyPack({ packsDir, root, name: arg, dryRun: !!flags['dry-run'] }); } catch (e) { die(e.message); }
      console.log(`${r.dryRun ? 'Would apply' : 'Applied'} pack ${bold(r.name)} (${r.title})`);
      for (const c of r.config) console.log(`  config   ${c}`);
      for (const t of r.templates.created) console.log(`  ${OK} template _templates/${t}`);
      for (const t of r.templates.kept) console.log(`  ${dim(`kept     _templates/${t} (already there)`)}`);
      if (r.agents) console.log(`  AGENTS.md section ${r.agents}`);
      if (!r.dryRun) console.log(`\nTry:  tb new-doc <project> ${r.templates.created[0]?.replace(/\.md$/, '') ?? '<template>'} <slug>`);
      break;
    }
    die('usage: tb pack list | tb pack apply <name> [--dry-run]', 2);
    break;
  }

  case 'export': {
    if (sub !== 'actions') die('usage: tb export actions --format json|csv|md|ics|github-issues [--project <slug>] [--status <s>|all] [--out <file>]', 2);
    const format = String(flags.format ?? 'json');
    if (!['json', 'csv', 'md', 'ics', 'github-issues'].includes(format)) die(`unknown --format "${format}". Choose json, csv, md, ics or github-issues.`, 2);
    const items = openActions(buildIndex(root, config), { project: flags.project, status: flags.status, today: flags.today });
    const text = { json: () => JSON.stringify(items, null, 2) + '\n', csv: () => toCsv(items), md: () => toMarkdown(items, { title: flags.status === 'all' ? 'Action items' : 'Open action items' }),
      ics: () => toIcs(items), 'github-issues': () => JSON.stringify(toGithubIssues(items), null, 2) + '\n' }[format]();
    if (typeof flags.out === 'string') {
      const dest = join(root, flags.out);
      if (existsSync(dest)) die(`${flags.out} already exists. Never overwritten: choose another --out or delete it first.`);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, text);
      console.log(`Wrote ${items.length} item(s) to ${flags.out}`);
    } else process.stdout.write(text);
    break;
  }

  case 'digest': {
    const today = typeof flags.today === 'string' ? flags.today : undefined;
    const d = buildDigest(buildIndex(root, config), { days: Number(flags.days) || 7, project: flags.project, workspaceName: config.workspace.name, today });
    const text = flags.format === 'json' ? JSON.stringify(d, null, 2) + '\n' : digestMarkdown(d);
    if (typeof flags.out === 'string') {
      const dest = join(root, flags.out);
      if (existsSync(dest)) die(`${flags.out} already exists. Never overwritten: choose another --out or delete it first.`);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, text);
      console.log(`Wrote the digest to ${flags.out}`);
    } else process.stdout.write(text);
    break;
  }

  case 'hooks': {
    if (sub !== 'install') die('usage: tb hooks install', 2);
    try { execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root }); } catch { die('not a git repository (run git init first).'); }
    console.log('Pre-commit guard enabled (core.hooksPath = .githooks). Bypass once with: git commit --no-verify');
    break;
  }

  default:
    die(`unknown command "${cmd}". Run: tb help`, 2);
}
