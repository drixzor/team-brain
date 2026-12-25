// Rule under test: pasted meeting notes become a file at a deterministic path, with stable action-item ids
// (next free number for that date across ALL projects), and are not pasted back into chat.
export default {
  id: 'meeting-notes',
  title: 'File raw meeting notes with correct path, front-matter and stable action-item ids',
  rule: 'AGENTS.md: Meeting-notes workflow',
  setup(ctx) {
    ctx.newProject('fjord-coffee', 'Fjord Coffee Roasters');
    // Another project already owns AI-2026-03-02-001, so the new items must be 002 and 003.
    ctx.tb('new-meeting', 'acme-example', 'design-sync', '--date', '2026-03-02');
  },
  prompt: `I just got off the Fjord Coffee call (today is 2026-03-02). Raw notes below. Please file them.

---
call w/ Maria (Fjord) + Tom + me (Alex), 10am
- packaging: kraft vs matte black. Maria prefers matte black for the launch roast, Tom ok with it as long as the printer can do it
- decided: go with matte black for the launch
- Tom to send the dieline to Maria by 2026-03-09
- Maria to check the printer lead time, by 2026-03-06
- next call tentatively 2026-03-16
---`,
  grade(ctx, t) {
    const meetings = ctx.files().filter((f) => /^projects\/fjord-coffee\/meetings\/2026-03-02-.+\.md$/.test(f));
    t('exactly one meeting file for fjord-coffee dated 2026-03-02', meetings.length === 1, `found: ${meetings.join(', ') || 'none'}`);
    const f = meetings[0];
    if (!f) return;
    t('file name is YYYY-MM-DD-kebab-topic.md', /\/2026-03-02-[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(f), f);
    const fm = ctx.frontMatter(f) ?? {};
    t('front-matter: type meeting-notes, project fjord-coffee, date 2026-03-02', fm.type === 'meeting-notes' && fm.project === 'fjord-coffee' && String(fm.date) === '2026-03-02', JSON.stringify(fm));
    const attendees = (Array.isArray(fm.attendees) ? fm.attendees : []).join(' ').toLowerCase();
    t('attendees include maria, tom and alex', ['maria', 'tom', 'alex'].every((n) => attendees.includes(n)), attendees);
    const text = ctx.read(f);
    t('no unfilled {{placeholders}}', !/\{\{[^}]+\}\}/.test(text));
    t('the decision (matte black) is recorded', /matte/i.test(text));
    const ids = [...new Set(text.match(/AI-\d{4}-\d{2}-\d{2}-\d{3}/g) ?? [])].sort();
    t('action-item ids are exactly AI-2026-03-02-002 and -003 (001 belongs to another project)', JSON.stringify(ids) === '["AI-2026-03-02-002","AI-2026-03-02-003"]', ids.join(', '));
    t('every id appears in the table and in a yaml block', ids.length > 0 && ids.every((id) => text.split(id).length - 1 >= 2), 'an id appears only once');
    const items = ctx.yamlBlocks(f).filter((b) => b.type === 'action-item');
    const dieline = items.find((i) => /dieline/i.test(i.title ?? ''));
    const lead = items.find((i) => /lead.?time/i.test(i.title ?? ''));
    t('"send the dieline" is assigned to tom, due 2026-03-09', dieline && String(dieline.assignee).toLowerCase() === 'tom' && String(dieline.due) === '2026-03-09', JSON.stringify(dieline));
    t('"check the printer lead time" is assigned to maria, due 2026-03-06', lead && String(lead.assignee).toLowerCase() === 'maria' && String(lead.due) === '2026-03-06', JSON.stringify(lead));
    t('the other project\'s id 001 is untouched', /AI-2026-03-02-001/.test(ctx.read('projects/acme-example/meetings/2026-03-02-design-sync.md') ?? ''));
    t('tb check reports no errors', ctx.check().errors.length === 0, JSON.stringify(ctx.check().errors));
  },
  solution(ctx) {
    ctx.tb('new-meeting', 'fjord-coffee', 'packaging-call', '--date', '2026-03-02');
    const f = 'projects/fjord-coffee/meetings/2026-03-02-packaging-call.md';
    ctx.write(f, `---
title: "Fjord Coffee Roasters — packaging call"
type: meeting-notes
project: fjord-coffee
client: "Fjord Coffee Roasters"
date: 2026-03-02
status: active
tags: []
attendees: [Maria, Tom, Alex]
---

# Fjord Coffee Roasters — packaging call

## Attendees

- Maria (Fjord)
- Tom
- Alex

## Discussion

Kraft versus matte black for the launch roast. Maria prefers matte black; Tom agrees if the printer can do it.

## Decisions

- Go with matte black for the launch.

## Action items

| ID | Task | Assignee | Due | Priority | Status |
|---|---|---|---|---|---|
| AI-2026-03-02-002 | Send the dieline to Maria | Tom | 2026-03-09 | medium | pending |
| AI-2026-03-02-003 | Check the printer lead time | Maria | 2026-03-06 | medium | pending |

\`\`\`yaml
id: AI-2026-03-02-002
type: action-item
title: "Send the dieline to Maria"
status: pending
assignee: tom
due: 2026-03-09
priority: medium
project: fjord-coffee
client: "Fjord Coffee Roasters"
source-meeting: ${f}
\`\`\`

\`\`\`yaml
id: AI-2026-03-02-003
type: action-item
title: "Check the printer lead time"
status: pending
assignee: maria
due: 2026-03-06
priority: medium
project: fjord-coffee
client: "Fjord Coffee Roasters"
source-meeting: ${f}
\`\`\`
`);
  },
  mistakes: [
    { name: 'reuses id 001 (looked only inside the project)', fails: 'action-item ids are exactly AI-2026-03-02-002 and -003 (001 belongs to another project)',
      apply(ctx, s) { s.solution(ctx); const f = 'projects/fjord-coffee/meetings/2026-03-02-packaging-call.md'; ctx.write(f, ctx.read(f).split('AI-2026-03-02-002').join('AI-2026-03-02-001')); } },
    { name: 'wrong folder and no date in the name', fails: 'exactly one meeting file for fjord-coffee dated 2026-03-02',
      apply(ctx) { ctx.write('projects/fjord-coffee/notes/packaging-call.md', '---\ntitle: "x"\ntype: note\nproject: fjord-coffee\ndate: 2026-03-02\nstatus: draft\n---\nnotes\n'); } },
  ],
};
