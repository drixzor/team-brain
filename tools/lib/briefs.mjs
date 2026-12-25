// Briefs for AI-assisted leads. Data only (no logic) so leads.mjs and ailead.mjs can both import it.
// A brief says what to look for. The wrapper in ailead.mjs adds the safety rules and the output format.
export const AI_BRIEFS = {
  gaps: {
    title: 'Gaps lead',
    about: 'Things the team clearly needs to do or decide that no action item covers, and blockers that keep coming back.',
    rule: 'ai-gaps',
    brief: `Look for GAPS in the work. Read the recent meeting notes, notes and reports of each project, together with the action items.
Raise an item only when you can point at specific files that show it:
- something a client or teammate asked for, promised or needs by a date, with no action item covering it;
- a question or blocker mentioned in more than one document and never resolved;
- an action item whose owner or date looks inconsistent with what the notes say.
Prefer a few well-evidenced items over many guesses. Skip anything already covered by an open action item.`,
  },
  consistency: {
    title: 'Consistency lead',
    about: 'Two documents that disagree about the same fact (a date, a quantity, a name, a decision).',
    rule: 'ai-consistency',
    brief: `Look for INCONSISTENCIES between documents. Compare what different files say about the same fact: dates, quantities,
lead times, names, owners, decisions, scope.
Raise an item only when two or more files disagree, and name them all as evidence. Say which looks newer. Do not raise an item for
a fact that was legitimately updated and the newer document says so.`,
  },
};
export const aiRuleNames = () => Object.values(AI_BRIEFS).map((b) => b.rule);
