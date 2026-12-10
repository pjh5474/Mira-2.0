# Knowledge retrieval evaluation (synthetic, offline preparation)

This folder prepares the comparison in the [knowledge retrieval investigation](../../docs/research/knowledge-retrieval-and-markdown-conversion.md) (§8). Everything here is fictional and synthetic: the Halden / Kestrel / Marlow names, studies, people and rules do not exist.

The evaluation compares three arms:

- **Arm A:** today's metadata discovery plus the original Reader.
- **Arm B:** native Cloudflare AI Search with document-level indexing, search only.
- **Arm C:** AI Search plus the original Reader: hits are pointers, verified by the Reader before any citation.

A and C are compared with the same model, evidence scope and Reader allowance per question; only the search tool differs. Stage order, budgets and how they are enforced are in the [investigation §8](../../docs/research/knowledge-retrieval-and-markdown-conversion.md#8-recommended-minimal-increments). Nothing has run against Cloudflare yet.

## Layout

| Path | Given to the system under evaluation? | Content |
| --- | --- | --- |
| `corpus/manifest.json` | yes (registry metadata) | 18 documents: id, path, digest, registry document and version, title, kind, effective date, status, applicability, change note, scope |
| `corpus/*.docx` | yes | Two new distractors from `scripts/knowledge-retrieval-corpus.mjs`: the superseded predecessor of the monitoring SOP (different deadlines) and another study's project plan (a stricter Sponsor clock) |
| `../company-knowledge/sim-kestrel/` | yes (reused in place, not copied) | 16 synthetic files: PDF SOPs (Korean), project plan, IRB policy, protocol excerpt, register, DOCX/XLSX templates in two versions, site records |
| `questions.json` | yes (questions only) | 14 questions, Korean and English |
| `evaluator/key.json` | **never** | 34 landmarks (exact literal, document, location), per-question required documents, passages, conditions, distractors, applicable version and answer |

Never index, upload or show `evaluator/` to a system under evaluation. A bounded Cloudflare run uploads only the corpus files listed in the manifest.

## Retrieval challenges covered

| Challenge | Example in the corpus | Questions |
| --- | --- | --- |
| Requirements in tables | SOP §4.4 deadline table; protocol schedule of assessments | Q04, Q06 |
| Similar but different deadlines | Deviation log 5 business days (SOP), Sponsor notice 5 working days (PMP), issue log 2 business days (PMG), IRB 10 hospital working days, internal SOP deviation 24 h / 15 days | Q01, Q02, Q08, Q12 |
| Calendar vs business days | Protocol windows in calendar days; company working days exclude the PMP's non-working days; hospital working days at the IRB | Q01, Q03, Q05, Q09 |
| Conditional applicability | MD-only SOP with shorter deadlines; PMP takes precedence where approved | Q06, Q04 |
| Multiple versions and historical applicability | SOP V2.0 (superseded) vs V2.1; MVR template V2.0 vs V2.1; protocol v3.0 implemented at the site 2037-01-20, after its IRB approval | Q01, Q05, Q11 |
| Conflicting documents | The SOP cites PMG §4.3.5 (pre-renumbering); the PMP cites §3.3.5; Sponsor classification vs PI's IRB severity judgment | Q07, Q10 |
| Korean and English terminology | 업무일 / working days / 근무일; 중대한 이탈 / important deviation | Q01, Q03, Q10, Q13 |
| Spread across documents | Deviation chain across SOP, PMP, protocol, IRB policy and register | Q01, Q10, Q14 |
| Highly similar distractors | MD SOP, superseded SOP, the KST-118 plan | Q02, Q04, Q06 |
| Absence | The SOP sets no IRB deadline; it is in the site policy | Q14 |

## Scorer

```
node --import ./scripts/shim/register.mjs scripts/knowledge-retrieval-score.mjs verify     # landmark literals occur in the corpus (34/34)
node scripts/knowledge-retrieval-score.mjs self-test                                         # scorer behaviour on synthetic runs
node scripts/knowledge-retrieval-score.mjs metadata [--history]                              # arm A, offline
node scripts/knowledge-retrieval-score.mjs score runs/<arm>.json                             # arms B and C, once run
```

**Metrics** (per question and mean):

- **Document discovery:** required-document recall@1, @3 and @5; all required in the top 5; distractors ranked above a required document.
- **Version:** whether the applicable version is ranked above the inapplicable one.
- **Passages:** passage recall and condition recall (landmark literal found in a returned passage of the right document, ignoring whitespace).
- **Locations:** source-location accuracy (page or section).
- **Distractors:** distractor passages returned.
- **Citations:** precision (the quote contains a required landmark of that document at the right location) and the share of required passages cited.
- **Efficiency:** Reader reads, queries, latency and cost per question.
- **Coverage:** documents not indexed are listed per run. Absence from retrieval is not evidence that a requirement is absent.

**Metadata-discovery component of arm A**, offline, using the question's first 8 words as the query. In a live turn Think chooses the query and then reads with the Reader, so the full arm A can do much better.

| Metric | Value |
| --- | --- |
| Required-document recall@1 | 0.43 |
| Required-document recall@3 | 0.61 |
| Required-document recall@5 | 0.68 |
| All required documents in top 5 | 0.57 |
| Applicable version | 0.75 |
| Passage recall | 0 (metadata returns no passages) |
| Cost | $0 |

These numbers measure document discovery by metadata only. A passage recall of 0 is by construction and is **not** evidence that retrieval improves the system; only the agentic A-versus-C comparison can show that. They say nothing about clinical correctness.

## Paired Sol comparison

The [paired evaluation procedure](paired-sol.md) reuses the synthetic corpus and model-facing questions, with an offline registry digest and index coverage check before a separately authorized company-test run.
