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

## Safety

- Leads **only read**. They never write to the workspace, suggest changes, push, or contact anyone.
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
