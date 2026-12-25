## Pack: consulting firm

Vocabulary: an *engagement* is a project (the folder stays `projects/<slug>/`, and `type: project`). The outside
party is the *client*.

Templates (create with `tb new-doc <engagement> <template> <slug>`):

| When | Template | Lands in |
|---|---|---|
| Kicking off | `engagement-charter` | `notes/` |
| Every week | `weekly-status` | `reports/` |
| A decision is made | `decision-log` | `notes/` |

Rules for this pack:
- The charter states scope **and what is out of scope**. When scope changes, add a dated line to the charter
  and record the decision in the decision log; never silently rewrite it.
- Weekly status is honest: use green, amber or red against the plan, and say what you need from the client.
- A decision has an owner, a date, the options considered and the reason. Link the action items it creates.
- SOWs, MSAs, margins and timesheets are restricted (see Restricted material above). Write "see the SOW".
