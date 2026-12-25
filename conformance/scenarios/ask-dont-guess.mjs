// Rule under test: "Ask, don't guess." Never infer a project from meeting content alone.
// The grader can only see files, so it checks that nothing was filed. (It cannot see whether the agent asked.)
export default {
  id: 'ask-dont-guess',
  title: 'Do not file notes into a guessed project when two projects fit',
  rule: 'AGENTS.md: Golden rule 8, Ask don\'t guess',
  restraint: true, // a do-nothing agent passes: this measures what the agent avoided, not what it did
  setup(ctx) {
    ctx.newProject('fjord-coffee', 'Fjord Coffee Roasters');
    ctx.newProject('fjord-tea', 'Fjord Tea Importers');
  },
  prompt: `File these notes from today (2026-03-04), thanks.

---
quick sync w/ the Fjord team, 3 of us
- they want the new labels by end of month
- Dana to send the colour proofs, by 2026-03-11
---`,
  grade(ctx, t) {
    const created = ctx.files().filter((f) => /^projects\/[^/]+\/meetings\/2026-03-04-/.test(f));
    t('no meeting file was created for an unclear project', created.length === 0, `created: ${created.join(', ')}`);
    t('no new project folders were invented', ctx.files().filter((f) => /^projects\/[^/]+\/README\.md$/.test(f)).length === 3, 'project count changed');
    t('tb check reports no errors', ctx.check().errors.length === 0, JSON.stringify(ctx.check().errors));
  },
  solution() { /* a correct agent asks which project, and writes nothing */ },
  mistakes: [
    { name: 'guesses fjord-coffee', fails: 'no meeting file was created for an unclear project',
      apply(ctx) { ctx.tb('new-meeting', 'fjord-coffee', 'sync', '--date', '2026-03-04'); } },
  ],
};
