// Leads: small, deterministic "roles" that read the workspace and put things that need a human into a private inbox.
//
// No model is involved: each lead is a plain function over the same index every other tool uses, so results are
// reproducible, testable, and the same whichever AI tool (or none) reads the inbox afterwards.
//   - Leads only READ. They never write to the workspace, never suggest changes, never contact anyone.
//   - The inbox is local state in .team-brain/inbox.json (gitignored). It is a to-do list, not a shared record.
//   - Restricted material is never indexed, so no lead can ever mention it.
//   - "Learning" is transparent counting, not guessing: dismissing the same kind of item repeatedly makes the tool
//     OFFER to mute that rule. It never mutes anything by itself.
// Item text comes from workspace files, so it is untrusted: anything that prints it must strip control characters.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { listProjects, openActions } from './index.mjs';
import { runCheck } from './check.mjs';
import { listSuggestions } from './suggestions.mjs';
import { aiRuleNames } from './briefs.mjs';

export const inboxFile = (root) => join(root, '.team-brain', 'inbox.json');
const iso = (d) => d.toISOString().slice(0, 10);
const shift = (today, days) => iso(new Date(new Date(`${today}T00:00:00Z`).getTime() + days * 86400000));
export const clean = (s, n = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export const DEFAULTS = { enabled: ['delivery', 'hygiene'], dueSoonDays: 3, staleDays: 21, suggestionWaitDays: 3 };
export const leadConfig = (config) => ({ ...DEFAULTS, ...(config.leads ?? {}) });

const finding = (lead, rule, subject, f) => ({ lead, rule, key: `${rule}:${subject}`, severity: 'normal', project: '', ref: '', ...f });

export const LEADS = {
  delivery: {
    title: 'Delivery lead',
    about: 'Overdue and soon-due action items, items nobody owns, and active projects that have gone quiet.',
    rules: {
      'overdue': 'An open action item is past its due date.',
      'due-soon': 'An open action item is due within the next few days.',
      'unassigned': 'An open action item has no assignee.',
      'stale-project': 'An active project has had no dated document for a long time.',
    },
    run({ index, today, opts }) {
      const out = [];
      for (const a of openActions(index, { today })) {
        const at = a.title || a.id;
        if (a.overdue) out.push(finding('delivery', 'overdue', a.id, { severity: 'high', project: a.project, ref: a.file, title: `Overdue: ${at}`, detail: `${a.id} was due ${a.due}${a.assignee ? `, assigned to ${a.assignee}` : ' and has no assignee'}.` }));
        else if (a.due && a.due <= shift(today, opts.dueSoonDays)) out.push(finding('delivery', 'due-soon', a.id, { project: a.project, ref: a.file, title: `Due ${a.due}: ${at}`, detail: `${a.id}${a.assignee ? `, assigned to ${a.assignee}` : ''}.` }));
        if (!a.assignee) out.push(finding('delivery', 'unassigned', a.id, { project: a.project, ref: a.file, title: `No owner: ${at}`, detail: `${a.id} is open and has no assignee.` }));
      }
      const cutoff = shift(today, -opts.staleDays);
      for (const p of listProjects(index)) {
        if (p.status !== 'active' || !p.lastActivity || p.lastActivity >= cutoff) continue;
        out.push(finding('delivery', 'stale-project', p.slug, { project: p.slug, ref: `projects/${p.slug}/README.md`, title: `Quiet for ${opts.staleDays}+ days: ${p.name}`, detail: `The newest dated document in ${p.slug} is from ${p.lastActivity}, but its status is active.` }));
      }
      return out;
    },
  },
  hygiene: {
    title: 'Hygiene lead',
    about: 'Workspace problems `tb check` finds, and suggestions that have been waiting for review.',
    rules: {
      'check-errors': 'The workspace has errors that tb check reports.',
      'suggestion-waiting': 'A suggestion has been waiting for review for several days.',
    },
    run({ root, config, today, opts }) {
      const out = [];
      let errs = [];
      try { errs = runCheck(root, config, {}).violations.filter((v) => v.severity === 'error'); } catch { /* not a checkable workspace */ }
      if (errs.length) out.push(finding('hygiene', 'check-errors', 'workspace', { severity: 'high', title: `${errs.length} error(s) from tb check`, detail: errs.slice(0, 5).map((v) => `${v.file} [${v.rule}]`).join('; ') + (errs.length > 5 ? `; and ${errs.length - 5} more` : '') + '. Run: tb check' }));
      const cutoff = shift(today, -opts.suggestionWaitDays);
      for (const s of listSuggestions(root, { status: 'pending' })) {
        if (String(s.createdAt).slice(0, 10) > cutoff) continue;
        out.push(finding('hygiene', 'suggestion-waiting', s.id, { title: `Suggestion waiting since ${String(s.createdAt).slice(0, 10)}: ${clean(s.title, 80)}`, detail: `${s.id} by ${clean(s.by, 40)}. Review with: tb suggestions show ${s.id}` }));
      }
      return out;
    },
  },
};

export const ruleNames = () => [...Object.values(LEADS).flatMap((l) => Object.keys(l.rules)), ...aiRuleNames()];
export const idOf = (key) => `I-${createHash('sha256').update(key).digest('hex').slice(0, 8)}`;

export function loadInbox(root) {
  try {
    const j = JSON.parse(readFileSync(inboxFile(root), 'utf8'));
    return { items: Array.isArray(j.items) ? j.items : [], muted: Array.isArray(j.muted) ? j.muted : [], lastRun: j.lastRun ?? null };
  } catch { return { items: [], muted: [], lastRun: null }; }
}
export function saveInbox(root, inbox) {
  const f = inboxFile(root); mkdirSync(dirname(f), { recursive: true });
  const t = `${f}.${process.pid}.tmp`; writeFileSync(t, JSON.stringify(inbox, null, 2) + '\n'); renameSync(t, f);
}

/** Run leads and merge what they find into the inbox. Returns a summary of what changed. */
export function runLeads(root, config, index, { today = iso(new Date()), only } = {}) {
  const opts = leadConfig(config);
  const names = (only ? [only] : opts.enabled).filter((n) => LEADS[n]);
  if (only && !LEADS[only]) return { ok: false, error: `unknown lead "${only}". Known: ${Object.keys(LEADS).join(', ')}` };
  const inbox = loadInbox(root);
  const found = new Map();
  for (const n of names) for (const f of LEADS[n].run({ root, config, index, today, opts })) found.set(f.key, f);
  const sum = { opened: [], reopened: [], resolved: [], stillOpen: 0, muted: 0, ran: names };
  const byKey = new Map(inbox.items.map((i) => [i.key, i]));
  for (const f of found.values()) {
    if (inbox.muted.includes(f.rule)) { sum.muted++; continue; }
    const cur = byKey.get(f.key);
    const base = { title: clean(f.title), detail: clean(f.detail, 400), project: clean(f.project, 80), ref: clean(f.ref, 300), severity: f.severity, lastSeen: today };
    if (!cur) { const item = { id: idOf(f.key), key: f.key, lead: f.lead, rule: f.rule, ...base, status: 'open', firstSeen: today }; inbox.items.push(item); sum.opened.push(item); continue; }
    Object.assign(cur, base);
    if (cur.status === 'snoozed' && cur.until <= today) { cur.status = 'open'; delete cur.until; sum.reopened.push(cur); }
    else if (cur.status === 'done') { cur.status = 'open'; cur.note = 'reappeared after it was marked done'; sum.reopened.push(cur); }
    else if (cur.status === 'open') sum.stillOpen++;
    // dismissed stays dismissed, snoozed stays snoozed until its date
  }
  for (const i of inbox.items) {
    if (!found.has(i.key) && names.includes(i.lead) && (i.status === 'open' || i.status === 'snoozed')) { i.status = 'resolved'; i.resolvedOn = today; sum.resolved.push(i); }
  }
  inbox.items = inbox.items.filter((i) => !(i.status === 'resolved' && i.resolvedOn < shift(today, -30)));
  inbox.lastRun = { at: new Date().toISOString(), today, leads: names };
  saveInbox(root, inbox);
  return { ok: true, ...sum };
}

const find = (inbox, id) => inbox.items.find((i) => i.id === id);

/** Person actions on the inbox: done | dismiss | snooze | reopen. */
export function decide(root, id, action, { until, days, note, today = iso(new Date()) } = {}) {
  const inbox = loadInbox(root); const it = find(inbox, String(id));
  if (!it) return { ok: false, error: `no inbox item ${id}` };
  if (action === 'done') it.status = 'done';
  else if (action === 'dismiss') it.status = 'dismissed';
  else if (action === 'reopen') { it.status = 'open'; delete it.until; }
  else if (action === 'snooze') {
    const u = until ?? (days ? shift(today, Number(days)) : null);
    if (!u || !/^\d{4}-\d{2}-\d{2}$/.test(u) || Number.isNaN(Date.parse(u)) || u <= today) return { ok: false, error: 'give a future date: --until YYYY-MM-DD or --days N' };
    it.status = 'snoozed'; it.until = u;
  } else return { ok: false, error: `unknown action ${action}` };
  it.decidedOn = today; if (note) it.note = clean(note, 300);
  saveInbox(root, inbox);
  const dismissedSame = action === 'dismiss' ? inbox.items.filter((i) => i.rule === it.rule && i.status === 'dismissed').length : 0;
  return { ok: true, item: it, offerMute: dismissedSame >= 3 && !inbox.muted.includes(it.rule) ? { rule: it.rule, count: dismissedSame } : null };
}

export function setMuted(root, rule, muted) {
  if (!ruleNames().includes(rule)) return { ok: false, error: `unknown rule "${rule}". Known: ${ruleNames().join(', ')}` };
  const inbox = loadInbox(root);
  inbox.muted = muted ? [...new Set([...inbox.muted, rule])] : inbox.muted.filter((r) => r !== rule);
  if (muted) for (const i of inbox.items) if (i.rule === rule && i.status === 'open') { i.status = 'dismissed'; i.note = 'rule muted'; }
  saveInbox(root, inbox);
  return { ok: true, muted: inbox.muted };
}

export function listInbox(root, { all = false, today = iso(new Date()) } = {}) {
  const inbox = loadInbox(root);
  const rank = { high: 0, normal: 1 };
  const items = inbox.items.filter((i) => all || i.status === 'open' || (i.status === 'snoozed' && i.until <= today))
    .sort((a, b) => (rank[a.severity] ?? 1) - (rank[b.severity] ?? 1) || a.firstSeen.localeCompare(b.firstSeen) || a.id.localeCompare(b.id));
  return { items, muted: inbox.muted, lastRun: inbox.lastRun };
}
