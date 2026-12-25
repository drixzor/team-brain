# Security policy

## Reporting a vulnerability

Please report security issues **privately** through GitHub's "Report a vulnerability" button on
the Security tab of this repository, rather than in a public issue. Include steps to reproduce
and the version (`node tools/tb.mjs version`). We aim to acknowledge reports within a few days.

## Scope and expectations

team-brain's guards (secret scanning, restricted-name blocking, size limits) are **safety nets
against accidents, not security boundaries**; see `docs/ACCESS.md`. Reports about bypassing them
with `--no-verify` or by editing the config are expected behaviour. Reports about the tooling
itself are in scope, for example:

- path traversal or unintended writes outside the workspace in any `tb` command;
- credentials leaking to logs, files or process arguments;
- `tb assets` overwriting or deleting data it should not.

## Handling credentials

Never commit `.env`, API keys or storage credentials. `tb check` scans for common key formats,
but a clean scan does not prove a repo is clean. Rotate anything that ever reached git history.
