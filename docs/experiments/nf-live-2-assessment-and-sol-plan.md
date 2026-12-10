# nf-live-2 assessment and Sol evaluation plan (2026-12-10)

**Scope:** assessment and planning only. No implementation, deployment, paid call, push or budget change. [nf-live-2 results](nf-live-2-results.md) and `runs/nf-live-2/` are preserved unchanged.

## 1. Model alignment

**ADR-74.**
- The owner prefers GPT-6.2 Sol for document-oriented Think work and keeps GPT-6 Luna as the lower-cost alternative.
- Company presets must name the model explicitly.
- Sol's reservations come from ADR-46: $2.00 per request, $4.00 Think case cap, $4.00 experiment cap.
- ADR-75 raised the standard Sol workspace to 128,000 estimated input tokens per call; Luna stays at 32,000.

**Sol evidence on record.** There is no controlled Luna-vs-Sol comparison.
- First company Sol smoke: failed on the 32,000-token input admission (fixed by ADR-75).
- Second smoke: accepted. One answered turn, $0.046873.
- SIM-WREN eval-1: Sol Think with a Sonnet Writer; findings preliminary.
- company-test live acceptance, 2026-12-08: Sol pilot.
- Production pilot: runs Sol.

**Luna evidence.** Owner tests on the personal environment (SIM-KESTREL, original-document tests), where Luna's own review weaknesses were noted.

**Why nf-live-2 used Luna.**
- The Native Foundation plan (written at `1cb5136`) specified `openai/gpt-6-luna` with a $0.30 cohort ceiling.
- Sol's fixed $2.00 request reservation cannot be admitted under a $0.30 ceiling, so the budget and the model were chosen together.
- nf-live-1, the corrections and nf-live-2 then carried that configuration forward. I did not flag the difference from ADR-74's intended company model when preparing nf-live-2.

**Current configuration.**
- Main Think: whatever model the deployment names. No company default exists by design; the personal-environment code default is Luna (ADR-46).
- **Procedure Specialist: always the booked parent model** (`procedure-specialist.ts`). With Sol as Main Think, the specialist also runs on Sol and is metered against the same request reservation.
- Production pilot: Sol, unchanged.

**Model ID.** The configured, priced ID is **`openai/gpt-6.2-sol`** (`pricing.ts`; vendor model `gpt-6.2-sol`). `openai/gpt-6-sol` is not a configured model, and the deploy tool would refuse it. This plan assumes `openai/gpt-6.2-sol`; **owner confirmation is needed.**

## 2. Observed failures

| Observation | Classification | Finding |
|---|---|---|
| **A2: no reply, known usage** | **Product restriction: confirmed** (Luna's 32,000-token per-call admission) | See below. |
| **The A2 clarification is absent later** | **Intentional policy, plus a UX gap** | ADR-81 admits only answered, settled turns into history. ADR-83 publishes working memory only from eligible turns, so A2's `set_context` write was discarded too. The user saw only "요청 처리가 실패했습니다", with nothing saying the message will not be remembered and should be restated. |
| **A4 applied the correction to the wrong fact** | **Model reasoning limitation** (with the policy above as its precondition) | The correction referred to a fact the model never saw. It changed the one matching date (a source-derived delegation-log deadline) instead of asking which date was meant. |
| **A1 invented `ev-NNNN` IDs** | **Instruction and coverage gap**, plus a **model limitation** | See below. |
| **A3 cited real IDs for the wrong documents** | **Model limitation**, enabled by history replay | A1's invented IDs were replayed verbatim (ADR-81 replays reply text). By A3 those IDs had been assigned to A2's SOP-DEV-02 readings, so they resolved to the wrong document. This is not the closed F5 defect: F5 concerns publication-time binding, which held. |
| **Turn 5 refused (4,000 characters)** | **Product restriction**, plus an **evaluation-design problem** | See below. |
| **C's wrong log date (2026-11-30)** | **Model reasoning limitation** | Its own stated counting gives 2026-11-27. One sample. |
| **Specialist not selected in B** | Neither a defect nor a finding yet | It was offered (the deployment verified it as effective) and not chosen. One sample. |

**A2 cause: confirmed (owner, company-test Workers Logs, 2026-12-10).**
- Worker `mira-company-test`, entrypoint `ProjectAgent`, event `[Think] Submission failed`, submission `b247b895-e08d-46ba-adab-d782c0ca25dd`.
- Error: `inference refused: input too large (about 32998 tokens; limit 32000)`.
- This is Mira's pre-dispatch input admission for the standard Luna workspace: the same mechanism as the first company Sol smoke, before ADR-75.
- The refused call was never recorded or sent, so it has no Gateway entry and no cost. Every call that was sent has known usage ($0.001884).
- It was not a billing, authentication or provider failure. A2 had read three SOP-DEV-02 pages and three Markdown sources, activated three Skills and replayed A1.
- Under the standard Sol workspace (128,000 tokens) the same turn would have about four times the room.
- No guard is changed before the Sol evaluation (owner decision).

**Invented citation IDs.**
- The system instruction says: "Each original selection you or the specialist read returns an evidenceReference such as ev-0007 … Never invent or alter a reference."
- References exist only for original selections read with `readDocument` (ADR-85). Markdown sources are direct text, read with the workspace `read` tool, which returns no reference. Nothing tells the model how to cite such a source.
- So the instruction asks for claim-level `ev-` citations while some readable sources can never have one. The model filled the gap by inventing IDs: a model limitation, since it broke an explicit rule.
- **The model is never told which references are unavailable.** The status is shown to the user only. History replays the reply text with the invented IDs intact, and nothing marks them as invalid.

**The 4,000-character message limit.**
- Introduced with Think v0 (`4135fbd`), in the shared ask route (`src/studio/api.ts`). No ADR states a rationale; it predates the 128,000-token Sol workspace and the Product conversation history.
- The turn-5 message is about 9,770 characters (a 230-character request plus a 9,540-character pasted thread). It was never exercised before: nf-live-1 stopped at turn 1.
- The limit is too small for pasted email threads and long monitoring notes, and certainly for Contact Log transcripts (ADR-86). Those belong as registered documents, not chat messages.
- Whether to raise the limit for typed or pasted text is an owner decision, outside this evaluation.

## 3. Sol evaluation plan (proposal, awaiting approval)

**Configuration.**
- `nf-live-3`, company-test only, `openai/gpt-6.2-sol` (to be confirmed), Unified Billing.
- Predecessor: `nf-live-2` (settled, quiescent).
- Standard Sol workspace (128,000 input tokens per call, 16 steps, 120 s).
- Writer and Judge on Echo. Specialist only in arm B. Order C → B → A.

**Budget.** The Sol preset fixes the request reservation at **$2.00** and the case ceiling at **$4.00**.
- Estimate:
  - Applying Sol's 20× rates to nf-live-2's token use gives about $0.07 (C), $0.05 (B, more if the specialist is used) and $0.13 for A1–A4.
  - With A5–A6 and Sol's typically longer answers, the expected total is **about $0.40–1.00**.
- The binding limit is the cohort ceiling. Each request must find $2.00 of headroom, so the ceiling must cover expected settled spend before the last request plus $2.00.
- **Recommended cohort ceiling: $4.00** (the ADR-74 Sol experiment cap): `--cap-usd 4.00 --authorize-experiment nf-live-3@4`.
- This raises the approved $0.30 and needs explicit owner approval. Worst-case spend is bounded by the ceiling; unknown usage stops the evaluation as before.
- Gateway credits must cover $4.00.

**Inputs.** The questions, sources and rubric are unchanged, with one exception:
- Turn 5's email thread (9,540 characters) cannot be sent as a message. **Proposed:** register the same thread as a synthetic project document (`site-01-email-thread.md`) and select it as an arm-A source. Turn 5 then says the thread is attached; the rest of its wording is unchanged.
- **Alternative:** split it across turns. That changes the turn structure, so it is not recommended.

**What Sol cannot exercise in arm A as written.**
- The history budget scales with the per-call ceiling: 128,000 × 2 × 0.25 = **64,000 characters** under Sol, against 16,000 under Luna.
- Arm A's admitted exchanges stay well below that, so **compaction will not run, and session search has nothing to retrieve** (everything stays in history). The same holds with the document variant.
- Options for the owner:
  - **Record "not triggered under Sol"**: a valid finding about the intended production model.
  - **Run a separate, later compaction probe**: it needs about 64,000 characters of admitted conversation, roughly 12 or more long turns, at about $1 more.
  - **Assess compaction and search on Luna** in a fresh short probe, accepting the model difference.
- Recommended: the first, with the probe deferred.

**Scoring changes, assessment only.** Score evidence grounding and reference integrity separately:
- **Grounding:** is each material claim supported by text the model actually read? Direct Markdown reads count, judged against the source.
- **Reference integrity:** does each `[ev-NNNN]` resolve, and is it the selection that supports its claim? Report invented IDs and wrong-document resolutions separately.

Also record, without forcing it:
- whether the specialist is selected, and what it contributes;
- whether a failed turn's content is requested again;
- whether a correction about an unseen fact is queried rather than applied.

No instruction, citation validation or clinical-rule change is made before Sol's results.

**Steps.** As in nf-live-2, with `runs/nf-live-3/` copied from `runs/nf-live-2/` (same guards):
1. Deploy control (`--predecessor-experiment nf-live-2`).
2. Run C.
3. Deploy with `--continue-experiment --specialist`; run B.
4. Deploy with `--continue-experiment`; run A.
5. Restore Product Echo; take ledger snapshots; delete the browser profile.

The thread document must be uploaded (synthetic) before arm A, through the Product UI or API, as for the other sources.

**Owner decisions:**
1. Confirm `openai/gpt-6.2-sol`.
2. Approve a $4.00 cohort ceiling (Sol's $2.00 reservation).
3. Approve the thread-as-document input change.
4. Choose the compaction and search option.
5. ~~Provide the A2 Gateway and Workers Logs records.~~ Done: Workers Logs confirmed the cause.
6. Then approve the deployments and paid execution.

## 4. nf-live-3 final execution preflight (2026-12-10, awaiting deployment and paid-execution approval)

**Owner decisions (2026-12-10):**
- `openai/gpt-6.2-sol` for Main Think and the Procedure Specialist (the specialist always uses the booked model).
- Cohort ceiling $4.00, $2.00 per request; predecessor nf-live-2; order C → B → A.
- The turn-5 thread is attached as a synthetic project document.
- No artificial compaction, search or specialist triggering. Capabilities not exercised are recorded as unverified.
- No change to the input guard, message limit, history eligibility, citation instructions or architecture before this evaluation.

**Preflight (read-only):**
- company-test is in verified Product Echo (`9e76e372`): no experiment, specialist disabled, no active Product run.
- nf-live-2 holds 6 runs, all settled with known cost. No `experiment-nf-live-3` ledger exists.
- The dry run passed for `nf-live-3` with: Sol, cap 4, $2.00 per request, $4.00 per case, Unified Billing, standard profile, specialist disabled, runtime echo, paid execution off.
- Baseline: `runs/nf-live-3/ledger-preflight.json`.

**Harness `runs/nf-live-3/`:** copied from nf-live-2 with the same guards: stop on unresolved usage or a non-terminal turn, no overwriting.
- `sources/site-01-email-thread.md` is the turn-5 thread exactly as nf-live-1 and -2 pasted it (9,540 characters).
- `upload-thread.mjs` registers it (model-free) and records its version.
- `converse.mjs` attaches it to arm A. Turn 5 reads "(attached as site-01-email-thread.md)" in place of "(pasted below)"; every other input is unchanged.

**Input deviations (recorded):**
1. The thread is a document, not part of the message. It is not part of the admitted conversation text.
2. Product conversations take their sources at creation; no API adds one later. So the thread is selected for arm A **from turn 1**, not revealed at turn 5.
3. The thread is uploaded **after arm B**. Project documents are discoverable with `findDocuments`, and its IRB "10 hospital working days" message would otherwise be reachable from the C and B question. It remains in the synthetic project afterwards.

**Steps.** All on company-test with `--env company-test --profile company`. The model is always `openai/gpt-6.2-sol` with `--unified-billing`.

| Step | Command | Check |
|---|---|---|
| 1 | `node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment nf-live-3 --cap-usd 4.00 --authorize-experiment nf-live-3@4 --predecessor-experiment nf-live-2 --model openai/gpt-6.2-sol --unified-billing`, then `ledger.mjs deployed-control` | Sol, $2.00 / $4.00, specialist disabled |
| 2 | `node runs/nf-live-3/drive.mjs`; the owner signs in to Access | — |
| 3 | `converse.mjs C`, then `ledger.mjs after-c` | no unresolved run |
| 4 | dry run, then `… --experiment nf-live-3 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --continue-experiment --specialist`, then `ledger.mjs deployed-specialist` | specialist ENABLED, same identity |
| 5 | `converse.mjs B`, then `ledger.mjs after-b` | no unresolved run |
| 6 | `… --continue-experiment` (control), then `ledger.mjs deployed-control-a` | specialist disabled |
| 7 | `node runs/nf-live-3/upload-thread.mjs` (model-free) | version recorded, digest matches |
| 8 | `converse.mjs A`, then `ledger.mjs after-a` | — |
| 9 | `node scripts/mode.mjs product-echo --env company-test --profile company`, then `ledger.mjs final`; `POST /quit` to the driver | verified Product Echo, profile deleted |

**Stop rules (unchanged):**
- Unresolved usage, an unfinished turn or a refusal (budget, input or message) stops the evaluation without a retry.
- Step 9 then runs regardless.
- A pre-dispatch input refusal (as in nf-live-2 A2) is recorded as such. It is not worked around.

**Expected cost:** about $0.40–1.00 (estimate). The hard ceiling is $4.00. Each Sol request needs $2.00 of headroom, so a request is refused once settled spend exceeds $2.00.

**Still needed from the owner:**
1. Confirm the company Unified Billing credit covers at least $4.00 and no Gateway spend limit is below it.
2. Approve the deployments (control, specialist, control, Product Echo restore), the thread upload and paid Sol execution up to $4.00.
3. Sign in to Access in the temporary browser.
