---
title: "Leads and the inbox"
type: doc
project: internal
date: 2026-12-25
status: active
tags: [leads, inbox, scheduling]
---

# Leads and the inbox

A **lead** is a small role that reads your workspace and puts things that need a human into a private **inbox**.
There is no model inside: each lead is a plain, tested function over the same index everything else uses, so the
same workspace always gives the same items, and any AI tool (or none) can read the result.

```bash
tb lead list                 # the leads and the rules each one applies
tb lead run                  # read the workspace, update the inbox
tb inbox                     # what needs you
tb inbox done I-1a2b3c4d     # handled
tb inbox dismiss I-1a2b3c4d  # not a problem; never shown again
tb inbox snooze I-1a2b3c4d --days 7
tb inbox mute stale-project  # stop one kind of item
```

## The built-in leads

| Lead | Rule | Raises an item when |
|---|---|---|
| delivery | `overdue` | an open action item is past its due date |
| delivery | `due-soon` | an open action item is due within `dueSoonDays` (3) |
| delivery | `unassigned` | an open action item has no assignee |
| delivery | `stale-project` | an `active` project has no dated document for `staleDays` (21) |
| hygiene | `check-errors` | `tb check` reports errors |
| hygiene | `suggestion-waiting` | a suggestion has waited `suggestionWaitDays` (3) for review |

Settings live under `leads` in `team-brain.config.json`: `enabled` (which leads run), `dueSoonDays`, `staleDays`,
`suggestionWaitDays`.

## How items behave

- Each finding has a stable key, so running again never duplicates an item.
- **Fixed** in the files, the item resolves by itself. **Dismissed** stays dismissed. **Snoozed** returns on its date.
  **Done** comes back if the same problem is still there on the next run.
- **"Learning" is counting, not guessing.** After you dismiss three items of one rule, the tool *offers* to mute that
  rule. It never mutes anything by itself.

## Running it on a schedule

There is no daemon. Anything that can run a command on a schedule works:

```cron
# every weekday at 08:10, refresh the inbox for this workspace
10 8 * * 1-5  cd /path/to/workspace && tb lead run --json > /dev/null
```

Then `tb inbox` shows the result whenever you look. Use Task Scheduler on Windows, or a launchd job on macOS.
The inbox is local to the machine that ran the leads, because it is your to-do list, not a team record.

## AI-assisted leads (optional)

Rules cannot see that a client asked for something nobody tracked, or that two documents disagree. For that you can
let an AI agent read the workspace and raise items:

```bash
tb lead ai --agent "claude -p --allowedTools 'Read,Glob,Grep' --no-session-persistence"   # the gaps brief
tb lead ai --brief consistency --agent "<any command that reads a prompt on stdin and prints an answer>"
export TB_LEAD_AGENT="<command>"; tb lead ai                                              # or set it once
```

It works with any tool: the command gets the prompt on stdin, in `$TB_PROMPT` and in `{prompt_file}`, and must print
one JSON object. Two briefs ship: `gaps` (things nobody tracks, blockers that keep coming back) and `consistency`
(documents that disagree). Items are marked **AI-suggested** in `tb inbox` and the UI, with the files that back them.

**What keeps it safe**
- The agent never runs in your real workspace. It runs in a temporary **copy** that holds only the documents the index
  exposes: no restricted files, no `.git`, no `.env`, no inbox, no suggestions, no assets. Whatever it writes there is
  thrown away. Up to 400 files / 2 MB, newest first.
- The command comes from the person running `tb` (`--agent` or `TB_LEAD_AGENT`), **never from a file in the repository**,
  so a cloned repo cannot make `tb lead run` execute anything.
- The answer is data. It must be a JSON object under 256 KB; every field is length-limited and stripped of control
  characters; an item is **kept only if it cites at least one real document from the copy**; at most 8 items.
  Invented evidence, restricted paths and paths outside the copy are dropped, and `tb` tells you what was dropped.
- It can only add **open** inbox items. It cannot dismiss, resolve, mute, suggest, edit or push. The rule-based leads
  never resolve an AI item either, because a model's answer is not repeatable; you close them.
- It is killed after the timeout (default 300 s, `--timeout`). Items already raised are listed in the next prompt so
  they are not raised again; dismissing one keeps it dismissed.

**What it does not do**
- It does **not sandbox the agent**. A copy keeps your files from it, but the agent still runs as you, with your
  network and environment variables. Use a tool whose own permission model you trust (for Claude Code,
  `--allowedTools "Read,Glob,Grep"` as above).
- It costs whatever the agent costs. A run over a few dozen documents took 1–2 minutes with Claude Code.
- It can be wrong or miss things. Treat items as leads to check, not facts: that is why evidence is required and shown.
- Do not paste anything into a document that you would not want an AI vendor to receive: the copy is sent to the tool
  you chose, like any other use of it. Restricted material is never in the copy.
- A document can try to manipulate the agent. The prompt tells it to treat files as data and the output is validated,
  but the worst a successful manipulation can do is add a misleading inbox item.

## Safety

- The rule-based leads **only read**. They never write to the workspace, suggest changes, push, or contact anyone.
- **Restricted material is never indexed**, so no lead can mention it ([`ACCESS.md`](ACCESS.md)).
- The inbox is `.team-brain/inbox.json`, which is gitignored and never shared.
- Item text comes from your files, so it is treated as untrusted: control characters are stripped when it is stored
  and again when it is printed.
- Agents should report the inbox but never dismiss, snooze, complete or mute items for a person (see `AGENTS.md`).

## Limits

- The leads are rules, not judgement: they know a date is past, not whether the work matters.
- Adding your own lead means adding a function in `tools/lib/leads.mjs` with tests. There is no plugin loader yet.
- The inbox has no notifications. `tb ui` has a read-only Inbox page (it shows the list and the commands to run;
  deciding happens in the terminal).

<p align="center"><img src="assets/screenshots/ui-inbox.png" alt="The Inbox page with fictional demo data" width="640"></p>
