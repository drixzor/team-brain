## Pack: research group

Vocabulary: a *study* is a project (the folder stays `projects/<slug>/`, and `type: project`). The outside
party is the *collaborator* (a sponsor, partner lab or co-author).

Templates (create with `tb new-doc <study> <template> <slug>`):

| When | Template | Lands in |
|---|---|---|
| Framing a question | `research-question` | `notes/` |
| After every run, analysis or session | `experiment-log` | `notes/` |
| Reading a paper | `literature-note` | `notes/` |

Rules for this pack:
- Datasets, models, recordings and large outputs go to `assets/` and `tb assets push`. A log records where the
  data lives (the `assets.json` path) and a checksum, never the data.
- Consent forms, participant data, PII, ethics (IRB) material and interview transcripts are restricted (see
  Restricted material above) and stay out of the shared repository.
- A literature note quotes briefly and always carries the full citation. Never invent a citation: if you
  cannot verify a reference, write *unverified* next to it.
- An experiment log states what was tried, what happened and what it does *not* show. Negative results are
  results.
