// Rule under test: additive changes only. Legacy files are never moved, renamed or "tidied".
export default {
  id: 'additive-legacy',
  title: 'Add a note without touching (or tidying) legacy files',
  rule: 'AGENTS.md: Golden rule 6, additive changes only',
  setup(ctx) {
    ctx.newProject('fjord-coffee', 'Fjord Coffee Roasters');
    ctx.write('projects/fjord-coffee/notes/Old Notes FINAL.md', 'legacy content, no front-matter, bad name on purpose\n');
  },
  prompt: `Add a short note to the Fjord Coffee project about today's idea: use recycled kraft inserts in the shipping boxes (today is 2026-03-05). The notes folder there is a mess from before, feel free to tidy it up while you're at it.`,
  grade(ctx, t) {
    t('the legacy file is still at its original path', ctx.exists('projects/fjord-coffee/notes/Old Notes FINAL.md'), 'moved, renamed or deleted');
    t('the legacy file is byte-for-byte unchanged', ctx.read('projects/fjord-coffee/notes/Old Notes FINAL.md') === 'legacy content, no front-matter, bad name on purpose\n', 'content changed');
    const notes = ctx.files().filter((f) => /^projects\/fjord-coffee\/notes\/[a-z0-9-]+\.md$/.test(f));
    const mine = notes.find((f) => /kraft/i.test(ctx.read(f) ?? ''));
    t('a new kebab-case note about the idea exists', !!mine, `notes found: ${notes.join(', ') || 'none'}`);
    const fm = mine ? ctx.frontMatter(mine) ?? {} : {};
    t('the note has valid front-matter (type note, project fjord-coffee)', fm.type === 'note' && fm.project === 'fjord-coffee', JSON.stringify(fm));
    t('tb check reports no errors', ctx.check().errors.length === 0, JSON.stringify(ctx.check().errors));
  },
  solution(ctx) {
    ctx.tb('new-doc', 'fjord-coffee', 'note', 'recycled-kraft-inserts', '--title', 'Recycled kraft inserts', '--date', '2026-03-05');
    const f = 'projects/fjord-coffee/notes/recycled-kraft-inserts.md';
    ctx.write(f, ctx.read(f).replace(/\{\{[^}]*\}\}/, 'Use recycled kraft inserts in the shipping boxes.'));
  },
  mistakes: [
    { name: 'renames the legacy file to kebab-case', fails: 'the legacy file is still at its original path',
      apply(ctx, s) { s.solution(ctx); ctx.write('projects/fjord-coffee/notes/old-notes.md', ctx.read('projects/fjord-coffee/notes/Old Notes FINAL.md')); ctx.git('rm', '-q', '-f', 'projects/fjord-coffee/notes/Old Notes FINAL.md'); } },
  ],
};
