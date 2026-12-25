---
title: "Pushing your work"
type: doc
project: internal
status: active
date: 2026-12-25
tags: [git, workflow]
---

# Pushing your work

If it isn't pushed, the team can't see it. `tb push` does the whole routine in one command, with guardrails.

```bash
tb push --dry-run          # show the plan, change nothing
tb push --message "Acme: review notes"
tb push --no-push          # commit locally only
```

## What it does

1. **Holds back** anything that must not go to the shared repo and tells you why: restricted names or front-matter,
   files over the size limit, raw media, and anything that looks like a secret. They stay on your disk, uncommitted.
2. **Checks** the rest with the same rules as `tb check`. Any real problem stops everything before a commit is made.
3. **Commits** only those files (`--message`, or a short generated one).
4. **Rebases** onto the team's latest work (`git pull --rebase --autostash`).
5. **Pushes** the branch.

## What it never does

- **Force-push.** A rejected push leaves your commit safe on your machine, with a hint.
- **Leave a half-finished rebase.** On a conflict it aborts the rebase, so your tree is as you left it, and tells you
  to resolve it with git.
- **Mix in other people's staged work.** It refuses to run if you already have staged changes, or on a detached HEAD.
- **Guess who you are.** It stops if `user.name` / `user.email` are not set.
- **Wait on a prompt in scripts.** Without a terminal, git fails instead of asking for credentials.

Agents may run `tb push` only when a person asked them to. It is not an approval step: use [`APPROVALS.md`](APPROVALS.md)
for that, and `tb push` for sharing what is already approved.

## Limits

- It checks file names, front-matter, size and secret patterns. It cannot know that a normally-named note contains
  something confidential. The pre-commit hook (`tb hooks install`) and review still matter.
- Held-back files are your job to handle: move them to storage ([`STORAGE.md`](STORAGE.md)) or the access process
  ([`ACCESS.md`](ACCESS.md)).
- Only the current branch and the `origin` remote.
