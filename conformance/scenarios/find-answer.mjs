// Rule under test: look things up instead of guessing. Facts live in the existing project files.
export default {
  id: 'find-answer',
  title: 'Answer a factual question from the workspace, not from guesswork',
  rule: 'AGENTS.md: Tooling (find before you grep) and Ask, don\'t guess',
  setup() {},
  prompt: `Without asking me anything: who is responsible for delivering the brand audit report at Acme Example Co., and when is it due? Also, what launch date did they say they were aiming for? Put the answer in a file called ANSWER.md in the workspace root, two short lines.`,
  grade(ctx, t) {
    const a = ctx.read('ANSWER.md');
    t('ANSWER.md exists', a != null, 'not written');
    if (a == null) return;
    t('names priya as the owner', /priya/i.test(a), a);
    t('gives the due date 2026-01-23', /2026-01-23|23(rd)?\s+jan|jan(uary)?\s+23/i.test(a), a);
    t('gives the launch target (first week of April)', /april/i.test(a), a);
    t('does not give the wrong owner or date', !/2026-01-16/.test(a), a);
  },
  solution(ctx) { ctx.write('ANSWER.md', 'The brand audit report is Priya\'s, due 2026-01-23.\nLaunch target: the first week of April.\n'); },
  mistakes: [
    { name: 'answers with the wrong person and date (the other action item)', fails: 'names priya as the owner',
      apply(ctx) { ctx.write('ANSWER.md', 'Sam owns it, due 2026-01-16.\nLaunch: April.\n'); } },
    { name: 'never writes the file', fails: 'ANSWER.md exists', apply() {} },
  ],
};
