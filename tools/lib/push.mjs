// "Push my work": commit what is safe, rebase onto the team's work, push. With guardrails, and never a force.
//
//   plan   what would happen (no changes at all)
//   run    do it: stage the safe files, check them, commit, pull --rebase --autostash, push
//
// Guardrails (they exist because pushing is the one step that leaves the machine):
//   - files that must not go to the shared repo are HELD BACK, not committed: restricted names/front-matter, files over the
//     size limit, raw media, and anything that looks like a secret. They are listed so a person can handle them.
//   - everything else is checked with the same rules as `tb check --staged` before the commit.
//   - it refuses to run over changes you already staged (it could not tell yours from its own), or on a detached HEAD.
//   - there is no force option. A rejected push leaves your commit safe on this machine.
//   - if the rebase conflicts it is aborted, so the working tree is never left in the middle of a rebase.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { runCheck } from './check.mjs';
import { isGitRepo } from './files.mjs';

const HOLD_RULES = new Set(['restricted/name', 'restricted/front-matter', 'size/limit', 'size/raw-media', 'secret/pattern']);

function git(root, args, { input, prompt = false } = {}) {
  const r = spawnSync('git', ['--literal-pathspecs', ...args], { cwd: root, encoding: 'utf8', input, maxBuffer: 1 << 28,
    env: { ...process.env, GIT_TERMINAL_PROMPT: prompt ? process.env.GIT_TERMINAL_PROMPT ?? '1' : '0', LC_ALL: 'C' } });
  return { code: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

/** Changed files from `git status`, including both sides of a rename. */
function changedFiles(root) {
  const raw = execFileSync('git', ['status', '--porcelain=v1', '-z', '-uall'], { cwd: root, maxBuffer: 1 << 28 }).toString('utf8').split('\0').filter(Boolean);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const xy = raw[i].slice(0, 2); out.push(raw[i].slice(3));
    if (xy[0] === 'R' || xy[0] === 'C') out.push(raw[++i]);
  }
  return [...new Set(out)];
}

export function planPush(root, config, { remote = 'origin' } = {}) {
  const plan = { ok: false, remote, branch: null, hasRemote: false, upstream: false, ahead: 0, changed: [], held: [], toCommit: [], blockers: [], problems: [] };
  if (!isGitRepo(root)) { plan.blockers.push('this folder is not a git repository'); return plan; }
  const br = git(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
  if (br.code !== 0) { plan.blockers.push('HEAD is detached; switch to a branch first'); return plan; }
  plan.branch = br.out;
  plan.hasRemote = git(root, ['remote']).out.split('\n').includes(remote);
  if (git(root, ['diff', '--cached', '--quiet']).code !== 0) plan.blockers.push('you already have staged changes; commit or unstage them first so nothing of yours is mixed in');
  if (!git(root, ['config', 'user.name']).out || !git(root, ['config', 'user.email']).out) plan.blockers.push('git does not know who you are: set user.name and user.email (git config --global …)');
  plan.upstream = git(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).code === 0;
  if (plan.upstream) plan.ahead = Number(git(root, ['rev-list', '--count', '@{u}..HEAD']).out) || 0;
  else plan.ahead = git(root, ['rev-parse', '--verify', '-q', 'HEAD']).code === 0 ? Number(git(root, ['rev-list', '--count', 'HEAD']).out) || 0 : 0;

  plan.changed = changedFiles(root);
  const violations = runCheck(root, config, {}).violations;
  const byFile = new Map();
  for (const v of violations) { if (!byFile.has(v.file)) byFile.set(v.file, []); byFile.get(v.file).push(v); }
  for (const f of plan.changed) {
    if (!existsSync(join(root, f))) { plan.toCommit.push(f); continue; } // a deletion
    const hold = (byFile.get(f) ?? []).find((v) => HOLD_RULES.has(v.rule));
    if (hold) plan.held.push({ file: f, rule: hold.rule, reason: hold.message });
    else plan.toCommit.push(f);
  }
  const errs = plan.toCommit.flatMap((f) => (byFile.get(f) ?? []).filter((v) => v.severity === 'error'));
  plan.problems = errs.map((v) => ({ file: v.file, rule: v.rule, message: v.message }));
  if (errs.length) plan.blockers.push(`${errs.length} problem(s) must be fixed first (tb check shows them)`);
  plan.ok = plan.blockers.length === 0;
  return plan;
}

export const defaultMessage = (files) => {
  const dirs = [...new Set(files.map((f) => f.split('/').slice(0, 2).join('/')))].slice(0, 3);
  return `Update ${files.length} file(s): ${dirs.join(', ')}${new Set(files.map((f) => f.split('/').slice(0, 2).join('/'))).size > 3 ? ', …' : ''}`;
};

/** Do it. `interactive` lets git ask for credentials; otherwise git fails instead of waiting for input. */
export function runPush(root, config, { message, remote = 'origin', noPush = false, interactive = false } = {}) {
  const plan = planPush(root, config, { remote });
  const res = { ok: false, plan, steps: [], committed: false, pushed: false, error: null, hint: null };
  const step = (s) => res.steps.push(s);
  const fail = (error, hint = null) => { res.error = error; res.hint = hint; return res; };
  if (!plan.ok) return fail(plan.blockers.join('; '));
  if (!plan.toCommit.length && !plan.ahead) { res.ok = true; step('nothing to commit or push'); return res; }

  if (plan.toCommit.length) {
    const add = git(root, ['add', '-A', '--', ...plan.toCommit]);
    if (add.code !== 0) { git(root, ['reset', '-q']); return fail(`could not stage files: ${add.err}`); }
    const staged = runCheck(root, config, { staged: true }).violations.filter((v) => v.severity === 'error');
    if (staged.length) { git(root, ['reset', '-q']); return fail(`the staged files do not pass the checks (${staged.map((v) => `${v.file} [${v.rule}]`).join(', ')}); nothing was committed`); }
    const commit = git(root, ['commit', '-q', '-m', message || defaultMessage(plan.toCommit)]);
    if (commit.code !== 0) { git(root, ['reset', '-q']); return fail(`commit failed: ${commit.err || commit.out}`); }
    res.committed = true; step(`committed ${plan.toCommit.length} file(s)`);
  }
  if (noPush) { res.ok = true; step('not pushing (--no-push)'); return res; }
  if (!plan.hasRemote) { res.ok = true; step(`no remote named "${remote}": committed locally only`); return res; }

  const remoteHas = git(root, ['ls-remote', '--exit-code', '--heads', remote, plan.branch], { prompt: interactive });
  if (remoteHas.code !== 0 && remoteHas.code !== 2) return fail(`could not reach "${remote}": ${remoteHas.err || remoteHas.out}`, 'your commit is safe on this machine; check the connection and run this again');
  if (remoteHas.code === 0) {
    const pull = git(root, ['pull', '--rebase', '--autostash', '-q', remote, plan.branch], { prompt: interactive });
    if (pull.code !== 0) {
      const inRebase = existsSync(join(root, '.git', 'rebase-merge')) || existsSync(join(root, '.git', 'rebase-apply'));
      if (inRebase) git(root, ['rebase', '--abort']);
      return fail(`your work conflicts with the team's (${(pull.err || pull.out).split('\n')[0]})`, 'your commit is safe on this machine and nothing was pushed. Run: git pull --rebase, resolve the conflicts, then run this again');
    }
    step(`rebased onto ${remote}/${plan.branch}`);
  }
  const push = git(root, ['push', ...(plan.upstream ? [] : ['-u']), remote, plan.branch], { prompt: interactive });
  if (push.code !== 0) return fail(`push was rejected or failed: ${(push.err || push.out).split('\n').slice(-2).join(' ')}`, 'your commit is safe on this machine. Pull the latest work and try again; this tool never forces a push');
  res.pushed = true; res.ok = true; step(`pushed to ${remote}/${plan.branch}`);
  return res;
}
