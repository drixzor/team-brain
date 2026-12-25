## Pack: law practice

> This pack is a **filing structure**. It is not legal advice, it does not make any document privileged,
> and it does not by itself satisfy confidentiality, retention or ethics obligations. Those stay with the
> lawyers and the firm. Never put this workspace in a public repository.

Vocabulary: a *matter* is a project (the folder stays `projects/<slug>/`, and `type: project`). The outside
party is the *client*.

Templates (create with `tb new-doc <matter> <template> <slug>`):

| When | Template | Lands in |
|---|---|---|
| Opening a matter | `matter-intake` | `notes/` |
| Building the facts | `chronology` | `notes/` |
| Researching a question | `research-memo` | `notes/` |

Rules for this pack:
- Cite the source for every fact in a chronology (document path, date, page). No source, no row.
- Quote sparingly and mark quotes; never present a summary as the text of a document.
- When asked a legal question, give an answer in the memo format with its sources and the confidence you have.
  The lawyer decides; say so.
- Privileged, settlement, billing and witness material is restricted (see Restricted material above) and
  stays out of the shared repository. If a file legitimately belongs, ask the person who runs the workspace to
  add it to `restricted.allow`.
- Heavy documents (scans, exhibits, productions) go to `assets/` and `tb assets push`, never into git.
