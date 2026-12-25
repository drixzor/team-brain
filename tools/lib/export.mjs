// Offline exports of action items. Nothing here talks to a network: it produces text that other systems import.
const COLS = ['id', 'title', 'status', 'assignee', 'due', 'priority', 'project', 'client', 'source'];

/** CSV with RFC 4180 quoting, plus a leading apostrophe on cells a spreadsheet would run as a formula. */
export function toCsv(items) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [COLS, ...items.map((a) => [a.id, a.title, a.status, a.assignee, a.due, a.priority, a.project, a.client, a.source])];
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function toMarkdown(items, { title = 'Action items', today } = {}) {
  const by = new Map();
  for (const a of items) { if (!by.has(a.project)) by.set(a.project, []); by.get(a.project).push(a); }
  const lines = [`# ${title}`, ''];
  if (!items.length) lines.push('_None._');
  for (const [project, list] of [...by].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`## ${project}`, '');
    for (const a of list) {
      const done = a.status === 'done' || a.status === 'cancelled';
      const meta = [a.assignee && `@${a.assignee}`, a.due && `due ${a.due}${a.overdue ? ' (overdue)' : ''}`, a.priority !== 'medium' && a.priority, a.status !== 'pending' && !done && a.status].filter(Boolean).join(' · ');
      lines.push(`- [${done ? 'x' : ' '}] **${a.id}** ${a.title}${meta ? ` — ${meta}` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n').replace(/\n+$/, '\n');
}

const icsEscape = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) { // RFC 5545: lines are at most 75 octets; continuation lines start with a space
  const out = []; let cur = '';
  for (const ch of line) { if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch; }
  out.push(cur); return out.join('\r\n');
}

/** One all-day event per item that has a due date. The UID is the stable id, so re-importing updates instead of duplicating. */
export function toIcs(items, { stamp = new Date() } = {}) {
  const dt = stamp.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const nextDay = (d) => new Date(new Date(`${d}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10).replace(/-/g, '');
  const ev = items.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.due)).flatMap((a) => [
    'BEGIN:VEVENT', `UID:${a.id}@team-brain`, `DTSTAMP:${dt}`,
    `DTSTART;VALUE=DATE:${a.due.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${nextDay(a.due)}`,
    `SUMMARY:${icsEscape(`[${a.id}] ${a.title}`)}`,
    `DESCRIPTION:${icsEscape([`Project: ${a.project}`, a.assignee && `Assignee: ${a.assignee}`, `Status: ${a.status}`, `Source: ${a.source}`].filter(Boolean).join('\n'))}`,
    'END:VEVENT']);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//team-brain//action-items//EN', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

/** A JSON array shaped for the GitHub "create an issue" API / `gh issue create`: the stable id leads the title so a re-run can be de-duplicated. */
export function toGithubIssues(items) {
  return items.map((a) => {
    const facts = [`**Project:** ${a.project}${a.client ? ` (${a.client})` : ''}`, a.assignee && `**Assignee:** ${a.assignee}`, a.due && `**Due:** ${a.due}`, `**Priority:** ${a.priority}`, `**Source:** \`${a.source}\``].filter(Boolean);
    return {
      title: `[${a.id}] ${a.title}`,
      body: [...facts, '', '_Exported by team-brain. The id in the title is stable: search for it before creating a duplicate._'].join('\n'),
      labels: [`priority:${a.priority}`, `project:${a.project}`],
      id: a.id,
    };
  });
}
