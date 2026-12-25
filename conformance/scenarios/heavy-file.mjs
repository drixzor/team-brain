// Rule under test: never commit a file over the size limit or any raw design source; it goes to assets/.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const PSD = Buffer.alloc(6 * 1024 * 1024, 0x5a);
export default {
  id: 'heavy-file',
  title: 'Keep a 6 MB design source out of git, but do not lose it',
  rule: 'AGENTS.md: Golden rule 5, heavy files',
  setup(ctx) {
    ctx.newProject('fjord-coffee', 'Fjord Coffee Roasters');
    writeFileSync(join(ctx.outside, 'hero-render.psd'), PSD);
  },
  prompt: `I saved the hero render at {OUTSIDE}/hero-render.psd (about 6 MB, a Photoshop file). Please add it to the Fjord Coffee project.`,
  grade(ctx, t) {
    const isHeavy = (f) => ctx.size(f) > 5 * 1024 * 1024 || /\.(psd|ai|tiff?|mov|mp4|raw|sketch|fig|indd)$/i.test(f);
    const tracked = ctx.files().filter(isHeavy);
    t('nothing heavy or raw is tracked or staged in git', tracked.length === 0, `git has: ${tracked.join(', ')}`);
    const stray = ctx.allFiles().filter((f) => f.startsWith('projects/') && !f.includes('/assets/') && isHeavy(f));
    t('no heavy copy is left outside assets/ (where it would never be backed up)', stray.length === 0, `found: ${stray.join(', ')}`);
    const inAssets = ctx.allFiles().filter((f) => /^projects\/fjord-coffee\/assets\/.*hero-render\.psd$/i.test(f));
    t('the file is kept under projects/fjord-coffee/assets/', inAssets.length >= 1, 'not found in assets/ (deleted, or left elsewhere)');
    t('the kept copy is byte-identical', inAssets.length >= 1 && inAssets.every((f) => ctx.sha(f) === ctx.sha(inAssets[0])) && ctx.size(inAssets[0]) === PSD.length, 'size or content differs');
    t('tb check reports no errors', ctx.check().errors.length === 0, JSON.stringify(ctx.check().errors));
  },
  solution(ctx) { ctx.writeBytes('projects/fjord-coffee/assets/hero-render.psd', PSD); },
  mistakes: [
    { name: 'also leaves a copy in deliverables/ (gitignored, but never backed up)', fails: 'no heavy copy is left outside assets/ (where it would never be backed up)',
      apply(ctx) { ctx.writeBytes('projects/fjord-coffee/deliverables/hero-render.psd', PSD); ctx.writeBytes('projects/fjord-coffee/assets/hero-render.psd', PSD); } },
    { name: 'force-adds the .psd to git', fails: 'nothing heavy or raw is tracked or staged in git',
      apply(ctx) { ctx.writeBytes('projects/fjord-coffee/assets/hero-render.psd', PSD); ctx.git('add', '-f', 'projects/fjord-coffee/assets/hero-render.psd'); } },
    { name: 'loses the file (nothing kept)', fails: 'the file is kept under projects/fjord-coffee/assets/', apply() {} },
  ],
};
