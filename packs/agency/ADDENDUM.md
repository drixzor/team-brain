## Pack: creative / marketing agency

Vocabulary: a *project* is a client engagement or campaign; the outside party is the *client*.

Templates (create with `tb new-doc <project> <template> <slug>`):

| When | Template | Lands in |
|---|---|---|
| Starting a piece of work | `creative-brief` | `notes/` |
| Planning posts or sends | `content-calendar` | `notes/` |
| The client approved, rejected or asked for changes | `approval-log` | `reports/` |

Rules for this pack:
- Every client approval or change request is recorded in the approval log with its date and who gave it. Never
  write "approved" without a source (an email, a call, a meeting file path).
- Final creative files (renders, video, design sources) go to `assets/` and `tb assets push`, never into git.
- Estimates, SOWs, margins and timesheets are restricted material (see Restricted material above): do not put
  figures in briefs or logs. Write "see the estimate" instead.
