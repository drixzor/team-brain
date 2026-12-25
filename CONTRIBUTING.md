# Contributing to team-brain

Thanks for helping. team-brain is deliberately small: plain files, zero runtime dependencies,
Node 20+. Contributions that keep it that way are the easiest to merge.

## Ground rules

- **No runtime dependencies.** `package.json` has none today. If you think you need one, open an
  issue first.
- **No real data.** Examples, tests and docs use fictional names (`Acme Example Co.`,
  `example.com`). Never include real client names, people, credentials or prices.
- **The schema is a contract.** Field names, the `type:` vocabulary and the action-item id scheme
  are stable. Changing them needs an issue, a migration note in `CHANGELOG.md` and a major or
  minor version bump.
- **Additive tooling.** `tb` commands must never delete, move or overwrite user files.
- **Tests for behaviour.** `npm test` must pass; add a test for each new rule or command.

## Development

```bash
git clone https://github.com/<you>/team-brain && cd team-brain
npm test                 # node --test
node tools/tb.mjs check  # the demo workspace must stay clean
```

## Adding a check rule

1. Add it to `tools/lib/check.mjs` with a stable rule id (`area/what`).
2. Add a failing and a passing case to `tests/check.test.mjs`.
3. Document it in `docs/CONVENTIONS.md` or `docs/METADATA-SCHEMA.md`.

## Adding a skill

Skills live in `.claude/skills/<name>/SKILL.md` (name + description front-matter, then steps).
Keep them tool-agnostic where possible: reference `tb` commands rather than editor features.

## Adding a pack

A vertical pack (vocabulary, restricted words, templates, an `AGENTS.md` section) is a folder in `packs/`.
The rules and an example are in [`docs/PACKS.md`](docs/PACKS.md); `npm test` enforces them for every pack.

## Pull requests

Keep them focused, explain *why*, and note any docs you updated. Be kind in review; see
`CODE_OF_CONDUCT.md`.
