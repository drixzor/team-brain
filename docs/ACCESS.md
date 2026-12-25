---
title: "Restricted material and access"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [access, security, restricted]
---

# Restricted material and access

Some content should not live where the whole team (and every AI agent they run) can read it:
pricing, contracts, invoices, payroll, legal or medical files. team-brain gives you a
**safety net against accidentally committing such material to the shared repo**. It is not an
access-control system, and this page is honest about the difference.

## What it does

Enable it with `"restricted": { "enabled": true }` in `team-brain.config.json`. Then `tb check`
(and the pre-commit hook) refuses:

- files whose **name** contains a restricted word (`proposal`, `quotation`, `quote`, `offer`,
  `pricing`, `invoice`, `agreement`, `contract`, `budget`, `payroll`, `salary`, `receipt`,
  `retainer`, `revenue`, `nda` by default; edit `restricted.nameWords` to your vocabulary);
- markdown files marked `access: restricted` in front-matter, whatever their name;

and `tb assets push` holds back assets with restricted names instead of uploading them to the
shared location. A file you have reviewed and decided is safe can be listed in `restricted.allow`.

`AGENTS.md` also tells agents never to copy prices or commercial terms into team-visible files
(READMEs, notes, meeting records, task titles, commit messages): write "see the proposal".

## What it does not do

- **It is not a security boundary.** Anyone with write access to the repo can edit the config,
  rename a file, or run `git commit --no-verify`. The guard prevents *accidents*, which are the
  common failure, not *malice*.
- **Git has no per-file permissions.** Anyone who can clone the repo can read everything in it.
- **Filename matching is blunt.** It will occasionally flag innocent files (a `quote-wall.md`
  for a design project) and miss files with unhelpful names. Front-matter `access: restricted`
  is the precise tool; names are the safety net.

## Where restricted files should live instead

Choose by how strict you need to be:

| Option | Good for |
|---|---|
| A **second, private repo** only the owners can access, tracked in place | Small teams where owners want the same git workflow. Keep it as a sibling folder, or gitignore the paths in the shared repo and track them in the private one |
| A **password manager / vault** | Credentials, account details |
| A **restricted drive folder** with its own permissions | Contracts and invoices that other tools already manage |
| A purpose-built system (CRM, accounting, HR tool) | The system of record for money and people |

Whatever you choose, record the *decision* in `AGENTS.md` (the setup skill does this) so agents
know where such material belongs and tell people to ask the owner.

## If you work with people who must not see restricted material

Say so in `AGENTS.md`, for example "Only Dana and Lee may see pricing; anyone else asking should
be pointed to them." Agents will follow it, but treat it as guidance for honest collaborators,
not enforcement.

## Roadmap

A planned later release adds role-aware tooling (a read-only "team view" that masks restricted
material, and a push guard that checks the remote's history). See `docs/ROADMAP.md`.
