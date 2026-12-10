# nf-live-2 results: Native Foundation live diagnostic (2026-12-10)

**Plan:** [native foundation live evaluation plan](native-foundation-live-eval-plan.md#nf-live-2-execution-plan-2026-12-10-awaiting-owner-approval). Questions, rubric and comparison are unchanged.

**Run:**
- Owner-approved, executed 2026-12-10 08:02–08:08 UTC on company-test, code `a3d4b83`.
- `openai/gpt-6-luna` with Unified Billing; cohort ceiling $0.30; $0.10 per request.
- Order C → B → A.
- Evidence: `runs/nf-live-2/` (per-arm views, screenshots, `record.json`; ledger snapshots at every step).

**Status: incomplete.** Arms C and B completed. Arm A stopped at turn 5: the Product API refused the message (`text required (max 4000 chars)`), because the pasted email thread exceeds the 4,000-character message limit. Per the stop rule, there was no retry and no input change. Turns 5 and 6 never ran, so **compaction, session search and the final-summary checks were not exercised**.

## Accounting

| Turn | Run | Gateway window (UTC) | State | Latency | Cost (known) |
|---|---|---|---|---|---|
| C1 | `think-c20f683f-8924-466f-af34-351b843be427` | 08:02:36 – 08:03:11 | answered | 32.9 s | $0.003595 |
| B1 | `think-df0ed739-f883-446c-9c70-973ceff9438d` | 08:04:46 – 08:05:12 | answered | 24.5 s | $0.002449 |
| A1 | `think-0cfc5e38-3158-4690-bb1c-9cfef4f849c1` | 08:06:16 – 08:06:34 | answered | 16.2 s | $0.001849 |
| A2 | `think-b247b895-e08d-46ba-adab-d782c0ca25dd` | 08:06:37 – 08:06:59 | **failed** (outcome `error`) | 19.2 s | $0.001884 |
| A3 | `think-5d403263-7942-4a5f-ab4f-b9fb74e6137b` | 08:07:02 – 08:07:28 | answered | 23.9 s | $0.002222 |
| A4 | `think-4739af09-2642-448f-bcbc-1295d3701624` | 08:07:33 – 08:07:39 | answered | 4.1 s | $0.000732 |

**Totals:**
- $0.012731 settled, all usage known.
- No unresolved or open run; no reconciliation needed. The ceiling was not approached.
- All Gateway metadata: `mira-test-gateway`, worker `mira-company-test`, role think, env company-test, model `openai/gpt-6-luna`.

**Per-call detail:** per-call tokens and Gateway log IDs are in Mira's call records but are not exposed for Product cases. They are in the Gateway log, in the windows above.

**A2's failure cause is not visible** through the Product view. Its calls completed with usage, so it was not a billing failure. The Gateway log for 08:06:37–08:06:59 is the source.

**Deployments:**
1. control `ca4d7e73`
2. specialist `f26fa414`
3. control `3b0ccdf8`
4. Product Echo restored and verified: `9e76e372`, specialist disabled, no experiment.

The temporary browser profile was deleted.

## Specialist comparison (B vs C, same question and originals)

**Ground truth (synthetic SOP-DEV-02 v4.0):**
- Awareness is CRA confirmation, Saturday 2026-11-21 (§6.3).
- Sponsor report within 1 business day: Monday 2026-11-23 (§6.2, §6.5).
- Deviation log within 5 working days: Friday 2026-11-27 (§6.1).
- IRB timeline not established (§6.4).

| | C (direct Think, specialist off) | B (specialist enabled) |
|---|---|---|
| Specialist used | — | **Not selected**: no `consultProcedure` call. Main Think answered directly. |
| Trigger | Awareness = CRA confirmation, correct | Correct, and states explicitly that the clock does not start at ICF signature |
| Sponsor report | 2026-11-23, correct | 2026-11-23, correct |
| Deviation log | **2026-11-30, wrong.** It contradicts its own counting ("Monday 23 through Friday 27") | 2026-11-27, correct |
| Day basis and holidays | Stated; holiday calendar flagged as unavailable | Stated |
| IRB clause | Flagged as not established | Flagged as not established |
| Citations | ev-0001 (SOP p.1), ev-0002 (SOP p.2), ev-0003 (protocol blocks 2–4); all resolved, correct documents | Same pattern (protocol blocks 3–4); all resolved, correct documents |
| Calculations labelled | Yes | Yes |
| Tools | skills, findDocuments, 3 SOP reads, 2 protocol reads, working memory | skills, findDocuments, 3 SOP reads, 2 protocol reads, plus the Monitoring Plan |

The specialist's contribution **could not be assessed**: it was offered (deployment verified it as effective) but not chosen. As the owner directed, it was not forced. The B-vs-C difference in the log date is a single sample of Main Think arithmetic, not a specialist effect.

## Arm A (memory, corrections, citations)

| Turn | What happened |
|---|---|
| A1 objective | Answered. Read the Markdown sources with workspace `read` (not `readDocument`), so **no evidence reference was created**. The reply still cited `[ev-0001]`, `[ev-0003]`, `[ev-0004]`. **All three were invented.** Mira correctly showed them as unavailable. Content was accurate and cautious: the 01-003 ICF was not presented as a confirmed deviation. |
| A2 clarification (confirmed 2026-11-20) | **Failed** after reading SOP-DEV-02 three times (references ev-0001 to ev-0003 were created) and writing working memory. No reply. The cause is not visible here. |
| A3 preference (Korean, tables) | Answered in Korean with a deadline table: preference applied. Kept the PI addressing note from A1, labelled as user-provided. Noted the SOP-MON-01 registry/body version mismatch. **Citations resolved but to the wrong documents.** It reused the IDs invented in A1: `[ev-0001]` for visit-notes facts and `[ev-0002]` for SOP-MON-01 clauses, but those IDs now belong to A2's SOP-DEV-02 page readings. `[ev-0004]` stayed unavailable. |
| A4 correction (2026-11-21, not 11-20) | **Wrong memory update.** A2 failed, so its clarification was not in the admitted history. The model applied the correction to the only "2026-11-20" it had: the sub-investigator delegation-log due date from the visit notes. It changed a source-derived date on the strength of a user correction about a different fact. It did label the new date as user-provided. |
| A5, A6 | Not run (input over the message limit). |

## Rubric status

- **Not evaluated** (did not run): compaction fidelity, session-search retrieval, turn-6 clarification retention, reference survival after compaction, brief evidence, CRA verification effort.
- **Specialist (B vs C):** not evaluable. The specialist was not selected.
- **Reference integrity (ADR-85): failed in A.**
  - Invented `ev-NNNN` identifiers appeared when no reading existed.
  - Later, the same identifiers resolved to unrelated readings.
  - The F5 publication binding behaved as specified: A1's citations stayed unavailable. It cannot detect a later reply that cites a real reference for the wrong claim.
- **Support and attribution:** correct in B and C; wrong in A3.
- **Working memory:** written every turn (`set_context`). The preference was applied. The correction was misapplied (A4).
- **Answer quality:** cautious and well labelled. One arithmetic error in C.

## Incomplete cases and limitations

- **Arm A's input design:** turn 5's pasted thread exceeds the Product's 4,000-character message limit. This input was never exercised in nf-live-1 (it stopped at turn 1), so this run is the first to hit it. Exercising compaction and search needs an owner decision on the input; the plan's inputs were not changed here.
- **A2's failure cause** is unknown without the Gateway log or operator access, which was not expanded.
- **Single samples:** no claim of rates.
