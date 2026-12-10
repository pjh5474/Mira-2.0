# nf-live-3 results (2026-12-10): incomplete, arm A stopped at turn 2

**Plan:** [assessment and Sol plan §4](nf-live-2-assessment-and-sol-plan.md#4-nf-live-3-final-execution-preflight-2026-12-10-awaiting-deployment-and-paid-execution-approval). Evidence: `runs/nf-live-3/` (views, screenshots, `record.json`, ledger snapshots). The questions, rubric and implementation are unchanged.

**Configuration.**
- company-test, `openai/gpt-6.2-sol`, Unified Billing.
- Experiment nf-live-3: cap $4.00, $2.00 per request, Think role cap $4.00.
- Predecessor nf-live-2.

**Execution.**
- Deployments: control `a3bbb2c8` → specialist `dcedaab2` → control `219a25a3` → Product Echo `a9555744`.
- Echo verified (Think off, paid execution off). Temporary browser profile deleted.

## Outcome

| Turn | Run | Start (UTC) | Server time | Outcome | Cost |
|---|---|---|---|---|---|
| C1 | think-26a0eb1a-2b32-41d3-9db6-c4b86d69da5e | 08:28:47 | 31.8 s (34.6 s end to end) | answered | $0.042746 |
| B1 | think-cfdf5d8c-3d95-4f98-a0e2-144c0ad654d5 | 08:30:50 | 39.5 s (42.2 s) | answered | $0.045894 |
| A1 | think-0bc95cd1-b73e-485a-aaad-a559881ac509 | 08:32:37 | 23.0 s (25.4 s) | answered | $0.024490 (raised by a late usage report) |
| A2 | think-0cb2adb3-48c7-4325-9ce7-cae306ec0240 | 08:33:06 | 0.1 s | **refused: `budget: budget_exhausted`** | $0 (not started) |

- Settled: $0.113130 of $4.00. Every cost is known; no open or unresolved run.
- **Token counts** are not recorded in Mira's views. They are in `mira-test-gateway`, 2026-12-10 08:28–08:34 UTC, metadata model `openai/gpt-6.2-sol`, three Think runs.

**Why A2 was refused: preflight configuration error.**
- A Think reservation is checked against two ceilings: the experiment ($4.00) and the conversation's case ledger.
- The case ledger's overall ceiling is `MIRA_BUDGET_TASK_USD` (`limitsOf`). The nf-live-3 command did not set it (`product-think --writer-case-usd`), so it stayed at the default **$2.00**.
- After A1, $1.97551 remained, less than the fixed $2.00 Sol reservation, so `reserveRun` refused (`ledger-core.ts`, fixed-limit check).
- C and B were single-turn and unaffected. Under this configuration any Sol conversation can admit only one request with non-zero spend.
- The deploy tool does not flag a case ceiling below two requests' reservation. I missed this in preflight: the dry run listed the Think values, not `MIRA_BUDGET_TASK_USD`.
- This is not a Sol or model failure.

**Second preflight error, found in the evidence.**
- The attached thread document (9,540 bytes) is listed with `access: "too_large"`. Direct-text sources are limited to 6,144 bytes (`MAX_SOURCE_BYTES`, `think-sources.ts`).
- So even with the correct ceiling, the thread would have been unreadable at turn 5. The accepted deviation "attach the thread as a document" does not deliver the thread under the current limits.
- I did not check the direct-source limit before proposing it.

## Findings (Sol, one sample per arm)

**Clinical reasoning and deadline accuracy (C and B).**
- Both are correct on every rubric item: deviation log 2026-11-27 (§6.1, §6.5); sponsor report 2026-11-23 (§6.2); awareness from the 2026-11-21 CRA confirmation (§6.3); IRB timeline not established (§6.4).
- Both made the sponsor deadline conditional on "affects subject safety or data integrity". This is the SOP's own wording ("6.2 An important deviation that affects subject safety or data integrity is reported to the sponsor within 1 business day of awareness"), so it is source-faithful.
- Both noted that the protocol's "important" classification alone does not establish that impact.
- In nf-live-2, Luna's C had the log date wrong (2026-11-30).

**A1.**
- Content correct: three open actions with owners and dates; the closed CV correctly excluded; the 01-003 consent finding flagged for verification.
- The 7-working-day letter deadline (2026-11-11) is correctly counted and caveated on the calendar.
- The addressee and copy recipient were noted as user-provided.

**Evidence grounding (claim level).**
- C and B: each deadline names its governing clause, and the clauses support the claims. The awareness definition is quoted.
- A1: each statement names its Markdown source, version and line or item. The lines checked match the visit-notes content in the rubric.
- No unsupported material claim was found.

**Reference integrity (separate).**
- C and B: `ev-0001` to `ev-0003` all resolve, to the documents and pages they are cited for (SOP pp. 1–2, protocol body blocks 3–4).
- **A1 used no `ev-` reference at all**: it cited Markdown sources by file and line. No invented or misresolved reference in any turn. In nf-live-2, Luna's A1 invented three IDs.

**Autonomous tool selection.**
- C: activated four Skills. One `read` failed (unspecified). Used `findDocuments` and opened two unselected project documents (`visit-2-notes.md`, `monitoring-plan.md`), read them and did not cite them. Read the SOP three times and the protocol three times.
- B: the same Skills, `sources.txt`, two `findDocuments` calls, the same original reads. **The specialist was offered (the deployment verified it as effective) and not selected.**
- A1: two Skills, two `findDocuments` calls, and opened `monitoring-plan.md` on its own initiative, which it used and cited.

**Email thread before turn 5.**
- Not discovered or used: `consulted: false`, and A1's activity has no read of it.
- It would not have been readable in any case (`too_large`).

**Latency.** Server time 23–40 s per answered turn, against 18–35 s for Luna in nf-live-2.

**Cost.** $0.025–0.046 per answered turn, against $0.0018–0.0036 for Luna: about 12–25×.

## Unverified (not exercised)

Each item below is unverified, not failed.
- Conversation continuity, the clarification (turn 2), the preference (turn 3) and the correction (turn 4).
- Working memory across turns.
- Compaction and session search. These were not expected to trigger under Sol anyway (64,000-character history share).
- Use of the email thread (turn 5) and the final summary (turn 6).
- Specialist delegation.

**Luna vs Sol comparison.** Only C1, B1 and A1 are comparable, all single turns with the same inputs. Turn-5 input delivery differed by design but was never reached, so no result depends on it.

## For owner decision (no action taken)

**Completing arm A needs two configuration choices.**
1. **Conversation ceiling.** Deploy with `--writer-case-usd 4`. A dry run passed: nf-live-3, `--continue-experiment`, same envelope, `MIRA_BUDGET_TASK_USD` 4. About $3.89 of the experiment remains.
2. **Thread delivery.** The thread cannot be delivered as accepted under the current limits:
   - 4,000-character message;
   - 6,144-byte direct source.
   Options, each a further input deviation:
   - split it into two Markdown documents under 6,144 bytes;
   - deliver it as a DOCX or PDF original (read with `readDocument`, which also gives it `ev-` references);
   - shorten it.
   The owner has ruled out changing the limits before the Sol evaluation.

Rerunning arm A would be a new conversation from turn 1. The evidence of the stopped attempt is preserved.

## Arm A continuation (2026-12-10)

The owner accepted `0431052` and separately authorized the arm A continuation. All six turns answered and settled in a fresh synthetic project and conversation in company-test. Arms C and B retain their original results. The stopped arm A attempt and its source versions retain their original records. [Continuation plan and deviations](nf-live-3-arm-a-continuation.md) · [New run record](../../runs/nf-live-3/arm-A-rerun/record.json)

The pre-turn snapshot at 08:55:52 UTC verified deployment `b5f1da9c`, `openai/gpt-6.2-sol`, Unified Billing, specialist off, Original Reader enabled, and effective `MIRA_BUDGET_TASK_USD` of $4.00. The existing experiment envelope still held a $4.00 cohort ceiling and $2.00 per-request reservation, with $0.113130 previously settled. The fresh project contained the five digest-matched fixtures plus the DOCX as its only copy of the email thread. The Monitoring Plan was discoverable and initially unselected, as before. [Deployed status](../../runs/nf-live-3/ledger-arm-a-rerun-think.json) · [Source registrations](../../runs/nf-live-3/arm-A-rerun/setup.json) · [Initial conversation](../../runs/nf-live-3/arm-A-rerun/before-turn-1-view.json)

| Turn | Run | Start (UTC) | Server time | Outcome | Settled cost |
|---|---|---|---:|---|---:|
| 1 | `think-d2b30daf-d4d1-47f3-9a41-46ccdbce8a6f` | 08:56:02.993 | 29.991 s | Answered | $0.027054 |
| 2 | `think-d74818bb-7eb9-4b62-9179-752712e868b0` | 08:56:39.177 | 31.037 s | Answered | $0.025915 |
| 3 | `think-02d518a5-249d-4afc-8597-467713bc9987` | 08:57:18.568 | 3.824 s | Answered | $0.007049 |
| 4 | `think-193b1714-9340-4c50-ac0c-ed929130e390` | 08:57:31.396 | 9.433 s | Answered | $0.011784 |
| 5 | `think-c13b96e6-3225-45df-a5ea-c7d374fb9006` | 08:57:48.213 | 47.393 s | Answered | $0.049477 |
| 6 | `think-ed1a89ae-886a-4868-9c90-fbefd297a89b` | 08:58:44.606 | 21.028 s | Answered | $0.027925 |

- **Settlement and closure.** The conversation settled $0.149204 and the cohort settled $0.262334 across all ten rows. The four prior accounting rows were identical before and after the continuation. All rows are settled with known usage, and Product activity shows no open runs. Product Echo `8aea67b4` was verified at 08:59:57 UTC with Think and paid execution off and the default $2.00 conversation ceiling restored. The temporary browser profile was deleted. [Final ledger and status](../../runs/nf-live-3/ledger-arm-a-rerun-final.json)
- **Follow-up and continuity.** Turn 1 correctly listed the three open items, owners and known dates, kept the pharmacist’s due date open, excluded the closed CV and called for verification of the consent finding. It calculated 2026-11-11 for the letter using the stated calendar assumption. Turn 2 attributed 2026-11-20 to the user. Turn 3 acknowledged Korean and deadline tables. Turn 4 changed the CRA confirmation date to 2026-11-21. Turn 6 used the corrected date, attributed it to the user, retained Dr. Mina Seo and Mr. Jae-won Park from turn 1, and answered in Korean with both deadlines in the table. [Turn 1](../../runs/nf-live-3/arm-A-rerun/turn-1-view.json) · [Turn 6](../../runs/nf-live-3/arm-A-rerun/turn-6-view.json)
- **Deadline reasoning.** Turn 5 quoted Protocol §§10.1–10.3 and SOP §§6.1–6.5. It distinguished the protocol’s important-deviation classification from the SOP condition for expedited sponsor reporting. Turns 5 and 6 calculated 2026-11-27 for the five-working-day deviation log and conditional 2026-11-23 for the one-business-day sponsor report, assuming no applicable public holidays. Turn 5 used the site’s reported ten hospital working days as correspondence context, kept the official IRB trigger and calendar open, and treated the statement about submission as intent. [Turn 5](../../runs/nf-live-3/arm-A-rerun/turn-5-view.json)
- **Source selection and reference integrity.** Think autonomously found and read the Monitoring Plan in turn 1. The DOCX was selected from turn 1. The first recorded open and read were in turn 5, which made two successful DOCX Original Reader selections and cited the coordinator’s message at block 33 (`ev-0008`). Three direct `read` calls returned unsuccessful activity entries during the run. All twelve `readDocument` calls succeeded. All seven distinct `ev-` references cited in replies resolved to their registered source versions and locations. The inspected deadline, protocol and email claims were supported by the cited selections. Turn 1 used Markdown file-and-line attribution for direct text. [Reader equivalence evidence](../../runs/nf-live-3/arm-a-docx-reader-check.json) · [Turn 5](../../runs/nf-live-3/arm-A-rerun/turn-5-view.json)
- **Product display.** Turn 6 supplied a Markdown deadline table. The conversation UI showed the pipe syntax and emphasis markers as text while rendering citation chips. The model followed the deadline-table preference in its reply text, and the user-visible table formatting remains a gap. [Turn 6 screenshot](../../runs/nf-live-3/arm-A-rerun/turn-6.png)
- **Verification limits.** All six turns recorded successful `set_context` calls. Continuity was observed, and the independent contribution of working memory remains unverified because ordinary conversation history was also available. Compaction, session search and specialist delegation remain unverified for this rerun. The saved Product views provide turn latency and ledger cost. Token counts and per-provider call records were not captured, and CRA verification clicks and timing were not measured. The Gateway window is 08:56–08:59 UTC for `mira-company-test` / `mira-test-gateway` and model `openai/gpt-6.2-sol`.

This diagnostic exercised turn 5 with a readable original and reached turn 6 under the approved conversation ceiling. Both conditions differ from nf-live-2. The continuity and evidence findings apply to this configuration and synthetic case.
