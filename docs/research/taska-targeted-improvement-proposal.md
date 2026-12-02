# Task A targeted improvement proposal (P0-A, P0-B, P1)

Proposal only, prepared 2026-12-02. **Nothing here is implemented, deployed or authorized.** No paid call, Studio operation or benchmark change was made.

Scope:
- It covers ADR-47 P0-A, P0-B and P1 for Task A.
- It complements the broader ADR-48 direction, which it does not replace.
- It relies on one exploratory synthetic benchmark; do not generalize from it.

**Sources:**
- **GPT evaluation:** `Documents/Codex/2026-12-01/mira-task-a-blind-comparative-evaluation/outputs/NLX-441-202-Task-A-v1.0-Blind-Evaluation.md`, SHA-256 `de4a0af9…dd16`, re-verified 2026-12-02.
- **Grok evaluation:** supplied as text by the owner. It has no file or hash yet, and the owner should save it outside the workspace before it is used as reference material.
- **Preserved run evidence:** `runs/taska-luna-02/` and `runs/taska-sol-02/`, in particular `think-model-requests.json` (`documentReads`), `think-proposals.json`, and the Writer `notes.md` files.
- **Summaries:** [Comparison 2](../experiments/taska-comparison-2-results.md) · [Blind evaluation](../experiments/taska-blind-evaluation-results.md) · [ADR-47](../decisions.md#adr-47-task-a-comparative-outcome-and-improvement-priorities) · [ADR-48](../decisions.md#adr-48-proposed-direct-evidence-and-context-augmentation-not-authorized)

Arms: A independent Claude, B independent GPT, C Mira Luna, D Mira Sol.

## 1. What each agent could actually see (confirmed from preserved evidence)

The packet has 24 files: 22 references and 2 templates. All 24 total about 0.45 MB.

| | Luna (C) | Sol (D) |
| --- | --- | --- |
| Think original reads | 16 of 16 used. **3 failed**: guessed sheet `Sheet1` on A-02, A-08 and A-09 (`Worksheet Sheet1 does not exist`). 3 more requests refused at the limit (A-12, A-13, A-14). | 16 of 16 used, none failed. The A-08 and A-09 reads were workbook inventories only; the brief says "only inventories inspected". 7 more requests refused at the limit (A-10, A-12–A-15, A-MANIFEST, A-00). |
| Writer inputs | 1 proposal, 8 files: A-01, A-03, A-09, A-12, A-13, A-16c and both templates. 8 inspected sources withheld. | Letter: 8 files (A-03, A-08–A-10, A-12–A-14, letter template), 11 inspected sources withheld. Handoff: 8 files (A-03, A-08, A-09, A-12–A-14, A-16d, handoff template), 10 withheld. |
| Opened by neither Think nor any Writer | **A-02, A-04, A-05, A-06, A-08, A-14**, A-15, A-MANIFEST | **A-02**, A-15, A-MANIFEST, A-00 |
| Brief length | 3,028 of 12,000 characters | 2,713 and 4,118 characters |

**What the evidence shows:**
- **Sol used its budget well.** Its Think read the SOPs, consents and delegation log and summarized them in the briefs. It delegated the records it had not read (A-10, A-12–A-14) to the Writers as originals.
- **The original request never reached the Writer.** The Writer's prompt is the platform wrapper plus Think's brief (`src/studio/api.ts:407–418`), and the A-00 request file was attached to no Writer.

## 2. Confirmed problems and causes

"Confirmed" means the preserved access records or Writer notes show the mechanism. "Hypothesis" means a plausible cause that needs a test.

| # | Observed deficiency (evaluation location) | Cause | Status |
| --- | --- | --- | --- |
| 1 | **C:** no Denise Cho GCP action (A1 0/0). | A-08 read failed (sheet guess) and was not attached. | Confirmed |
| 2 | **C:** consent results left pending although A-04–A-06 are in the pack (A-scope 6-point part 0). | Neither read nor attached. The draft says the records are not in "the files used". | Confirmed |
| 3 | **C:** 16 April email missing; "post-visit contact unavailable" (A2; GPT S1-03, A-false). | A-14 read refused at the limit and not attached. Whether the EDC-evidence request in S1-03 is missing for the same reason is a **hypothesis**: Luna inspected A-00 but withheld it. | Confirmed / hypothesis |
| 4 | **C and D:** "no other scheduled activity" in the handoff (GPT A-false). | A-02, which holds the four coverage-period appointments, was seen by neither agent in either arm. | Confirmed |
| 5 | **D:** the handoff says IP-006, MON-004, A-01, A-04–A-07 and the calibration were "not supplied to Mira". The letter cites the same records, which is a cross-document inconsistency (both evaluators; GPT A-false 0). | Think read these sources but withheld them from the handoff Writer. Its brief said "Calibration cert and other packet originals not provided to specialist" and "available to owner only". The Writer turned a limit on its own inputs into a statement in the document body. Two further facts: the wrapper lists only *cited* withheld sources (`citedNotAuthorized`, which is lexical and empty here) and never *inspected* withheld ones, and it does not say where availability statements belong. | Confirmed |
| 6 | **D:** Major classification marked "provisional" (Grok). | The SOPs behind it (IP-006, MON-004) were withheld from the handoff Writer; Writer note 2 says so. | Confirmed |
| 7 | **D:** CTM email missing in the handoff; protocol title missing in the letter (GPT checklist). | A-01 was not attached to the handoff, and A-16a to neither Writer; Writer letter note 3 says so. | Confirmed |
| 8 | **D:** Ortega's competency, which has no expiry, grouped with expiring items; "14 April print, 15 days before expiry" interval (GPT, Grok). | A-08 was attached, and the Writer's own notes state both facts correctly. These are drafting errors made with the evidence in hand, not access problems, and are what a semantic review should catch. | Confirmed source access; cause of the error unknown |
| 9 | **C:** one combined proposal; Major classification deferred (A3-authority 0/0). | Decomposition and reasoning by the model (P2). IP-006 was read by Think but withheld, so access may have contributed. | Hypothesis |
| 10 | **A, B and D:** no conditional `Closed — CRA` delegation for Q3 (A3-authority 4/8). | Shared by all four arms, including direct AI, so it is not Mira-specific. **Not targeted**, to avoid Task A-specific tuning. | n/a |
| 11 | **C:** handoff verified against the letter template (P1). | `DocumentAgent.#postprocess` uses the first input whose role contains "template" for every DOCX output (`src/agents/document-agent.ts:893`). | Confirmed |

**Conclusions:**
- **Access is the main cause.** Every confirmed deficiency in C, and most of D's residual ones, trace to evidence that one agent read and the other did not receive, or that neither saw.
- **Both bounds bind, and widening one alone is not enough.**
  - Think's read allowance stops Think from seeing everything: it reads one PDF page per read, and a workbook needs an inventory read plus ranges of at most 48 cells.
  - The 8-file cap then makes Think withhold what it did see.
- **The specialist engine is not implicated.** The Writer verified everything it was given and flagged its gaps accurately in `notes.md` (items 5–7).

## 3. Existing reusable capabilities (confirmed in code)

- **Writer capacity:** 40 inputs and 100 MiB per run (`src/agents/document-agent.ts:32`, `WRITER_INPUT_BYTES`). Inputs are staged as files in the Writer's workspace. That more inputs cost input tokens only when the Writer opens them is a hypothesis for the Direct Evidence check to measure. The 8-file limit exists only in the proposal schema (`src/studio/document-production.ts:25`, re-parsed in `src/studio/case.ts:67`).
- **Owner-direct Writer route:** `POST /api/studio/cases/:id/runs` with task `custom-document-task`. The owner can give a Writer any case files (up to 40) and instructions of up to 20,000 characters. It has no proposal digest or scope check, so it is an experiment path, not a product path.
- **Writer notes:** `notes.md` is already returned to Think by `getDocumentProduction` (up to 8 KiB; the Sol notes are about 4 KB).
- **Think review of finished drafts:** in a later turn of the same case, `getDocumentProduction` can:
  - list every proposal;
  - return each proposal's brief, notes and verification;
  - read draft blocks and tables through the reader.

  One turn can review several proposals together. Draft reads share the turn's 16-read allowance with source re-reads. `maxRequests` is 2 per case, so the review is the case's last turn. It is never triggered automatically.
- **Judge and revise:** an owner-triggered Judge exists for any finished Writer run (`src/studio/api.ts:444`) and reviews only that run's inputs. It is not needed for P0-B (see section 5).
- **Revision path:** a new proposal with `previousProposal` re-runs the Writer on the prior draft with a newly chosen file set, under the same owner approval. It is the correction path that keeps review separate from changes.
- **Records already pinned:** proposal digests, `productionInputs` and the Writer wrapper version and SHA-256.

## 4. P0-A Evidence accessibility

**No-implementation alternative (run first): the Direct Evidence check.**
- **Runs:** two owner-started Writer runs through the owner-direct route, in a fresh experiment case with the same frozen 24-file packet. One run is the letter and one the handoff.
- **Inputs:** all 22 references plus only that deliverable's template. One template per run, so the P1 defect cannot occur.
- **Instructions:** the A-00 request, the production wrapper of version `2026-12-01.2` copied verbatim, and Sol's original brief for that deliverable, unchanged.
- **What it isolates:** the effect of access, holding the brief and the Writer model constant.
- **Cost:** about 2 × $0.35–0.70 of Sonnet, planning only, plus two Writer placements.
- **Decision value:** it measures the *ceiling*, a Writer holding every reference, together with its cost. That shows whether access improvements are worth building, and how much of the gain depends on 1b rather than on 1. It does not measure what change 1 delivers, because under change 1 Think still chooses the files.

**Minimum changes, if the check confirms the benefit.** One change set and one wrapper-version bump. New fields are optional, so historical digests are unchanged.

1. **Raise `ProductionInput.files.max`** from 8 to a value derived from the Writer's limits (40 inputs, 100 MiB) and the measured Writer cost, not from this packet's size. Update the `proposeDocument` description from "choose by relevance" to "attach every original the deliverable depends on, including those you summarized". About 2 lines plus tests.
2. **Tell the Writer which inspected sources exist but are not attached.** Pass `scope.inspectedNotAuthorized` alongside `citedNotAuthorized` with this wording: "exists in the case and was read by Think; not attached to this run". About 3 lines.
3. **Keep availability out of the deliverable.** Add one wrapper rule: statements about which files this run received belong only in `notes.md`. In the document, content that depends on an unattached source is either supported by Think's verified excerpt with its location, or marked for owner confirmation. The document must never say a record does not exist or was not provided to the project. About 1 line.
4. **Label three kinds of content in the wrapper:**
   - attached originals, which the Writer verifies;
   - Think-verified excerpts with locations, which the Writer treats as verified by Think and does not re-verify;
   - Think's interpretation, which is unverified.

   No schema change: the proposal already carries `inspected` flags and the brief carries locations. About 2 lines.
5. **Pass the booked request text and its SHA-256 to the Writer** as a labelled section (ADR-48 change 3), recorded through `writerInstructions`. About 5 lines.
6. **Optional, low priority: report available sheets on a bad sheet name.** An unknown `sheet` should return the workbook inventory instead of only failing. That would have recovered Luna's 3 failed reads. Hypothesis only; it is a small reader change.

| | Benefit | Risk |
| --- | --- | --- |
| 1 | Closes causes 5–7, where Think read the source but withheld it. **It does not reliably close causes 1, 2 and 4**, which involve sources Think never read successfully (A-08, A-04–A-06 and A-14 for Luna; A-02 in both arms): Think cannot attach a file it does not know it needs. | More Sonnet input; a less focused Writer; an unchanged reservation that may bind. |
| 1b (owner option) | **Platform default:** attach the case's user-provided references within the Writer limits, whatever Think read. This is the only change here that reliably closes causes 1, 2 and 4. It is ADR-48 layer 1, and its scope is ADR-48 open decision 2. | The same as 1, plus the scope question, so that the default does not become "send every project document". |
| 2–4 | Removes cause 5, the false claims about availability, even when files are withheld. | Too little on its own: the content is still missing (D would still lack the SOP basis). |
| 5 | Restores the user's own wording, for example the A-00 drafting requirements. | Benefit is a hypothesis (cause 3). |

**Acceptance experiment** (paid, needs authorization): one Sol rerun of Task A on the frozen packet with changes 1–5 (and 1b if chosen), then blind scoring by the same two evaluators. Report the two evaluations separately.

The changes were derived from Task A's findings, so this rerun is a **regression check on known failure modes, not evidence of quality**. A quality claim needs the held-out task (ADR-48).

Pass criteria:
- no draft states that a packet record is unavailable;
- no deficiency of the access type (causes 1–7) recurs;
- no new S1 error;
- Writer spend within its reservation.

Local checks before that run:
- regression tests that fail on the old code, for the cap and the wrapper content;
- all preserved proposal digests (SIM-KESTREL `9f0faf78…` and the Task A proposals `6c264715…`, `faf6e704…`, `14f60084…`) recompute unchanged.

## 5. P0-B Post-production semantic review

**What exists already** is in section 3: a later Think turn can review all completed proposals together with `getDocumentProduction` and the reader.

**Limits** (confirmed):
- **Owner-initiated only.** Nothing runs automatically.
- **Shared read allowance.** The review shares 16 reads between the drafts and the sources.
- **Last turn.** It is the case's last turn.
- **Not possible in the closed Sol case.** The case budget is back at $2.00, with $0.77 spent, which is below Sol's $2.00 request reservation.

The architecture supports multi-draft review **without** a Judge or a new orchestrator.

**Smallest experiment** (Semantic Review; one paid Sol turn, about $0.1–0.3 expected against a $2.00 reservation):
- **Fresh experiment case.** The closed Task A case and the `runs/` evidence stay untouched.
- **Inputs:**
  - the frozen 24-file packet;
  - Sol's two delivered DOCX drafts and two `notes.md` files, uploaded as copies with each SHA-256 checked against `runs/taska-sol-02/artifacts/`;
  - nothing from either evaluation.
- **Fits the default limits.**
  - That is 28 files, within the 40-file case limit.
  - The notes (3,016 and 4,379 bytes) are direct text sources within the 6,144-byte limit, so reading them does not use any of the 16 original reads.
  - A single Sol request fits the default $2.00 case budget, so no override is needed.
- **Request:** a generic one that names no Task A facts:

  > Two drafts were produced for the attached request (A-00). Review both against the original sources and against each other. Report omissions, factual inconsistencies and cross-document discrepancies with source locations. Do not revise the drafts and make no clinical decisions.
- **Reference set:** the owner builds the reference deficiency list for arm D from both evaluations, **outside the workspace, before the run**, recording its SHA-256. The code author does not tune the prompt to it.
- **Scoring:**
  - recall against the reference set, split into items already in the Writer notes and newly detected;
  - unsupported findings, checked by the owner against the sources;
  - whether the cross-document provenance inconsistency (cause 5) is detected;
  - whether findings stay separate from corrections and clinical decisions.
- **Pass threshold:** owner-set before the run. Suggested: detects cause 5 and at least half of the reference items, with at most one unsupported finding.
- **Optional control:** a Luna turn on the same inputs, about $0.01 at a $0.10 reservation, separates the model effect.
- **Limits of the design:**
  - It reads uploaded copies through `readDocument`, not `getDocumentProduction`, so it measures review capability, not the product tool path.
  - Use the extended profile (24 steps, 16 reads).
  - Record read use, because 16 reads must cover both drafts and the source checks.

**Interpretation:**
- **If the review mostly relays the Writer's own notes** (several D issues are already listed there), the value lies in surfacing the notes to the owner, not in a new review step.
- **If it finds the drafting errors (cause 8) and the cross-document issue,** the minimum product change is an owner-visible "Review all drafts" action after a turn's Writer runs complete. It books one Think turn with the same generic request. Whether that needs a third request per case or its own read allowance is decided from the measured read use.

**Separation:**
- Review produces findings only.
- Corrections go through a new proposal with `previousProposal`, approved by the owner.
- Clinical approval stays human.

## 6. P1 Explicit output contract

**Problem (confirmed):** run-level template selection (cause 11). The owner rejected reverse identification from the generated OOXML package.

**Minimum change:**
- **Add an optional `template` field to `ProductionInput`.** It must name a `files` entry with role `template`. It is required when `files` contains more than one template; with exactly one template, Think fills it explicitly. It is part of the digest only when present, so historical digests are unchanged.
- **Pass the contract to the Writer.** Writer start passes `{ output, template }`. `#postprocess` verifies the contracted output against its bound template.
- **Report other DOCX deliverables separately.** Any other DOCX deliverable (such as Luna's extra files) is reported as an "uncontracted output" with no template verdict.
- **Keep legacy runs as they are.** Runs without a contract keep the current behaviour and are labelled as such.
- **No other restrictions.** There is no one-template-per-proposal rule and no new approval step. Several deliverables per task stay possible through separate proposals (ADR-45).

**Alternative requiring no implementation:** offline revalidation against the correct template, as already done for Luna. Think already tends to use one template per proposal (Sol did so on its own), but that is behaviour, not a contract.

**Benefit:** removes a false hard failure on correct output, and verification reflects the deliverable that was authorized. **Risk:** small; the main risk is a schema mistake, which the digest-compatibility tests catch.

**Acceptance (local, no paid call):**
- a regression test on a two-template fixture: the output is bound to the second template and is verified against it (this fails on the old code), and an extra DOCX is reported as uncontracted;
- all preserved digests recompute unchanged;
- a legacy-path test: a proposal without `template` keeps today's behaviour.

The preserved Luna proposal has no contract and covered only the combined output, so it cannot reproduce the revalidation result and is not used as a replay.

## 7. Proposed order

1. **P1 output contract.** Local only and fully verifiable without spend. It touches the same schema as P0-A, so land it first.
2. **The two no-implementation experiments**, after authorization and independent of each other:
   - the Direct Evidence check (section 4);
   - the Semantic Review experiment (section 5).

   They decide the cap value and whether P0-B needs any product change.
3. **P0-A changes 1–5.** One change set and one wrapper-version bump, with local tests. Then the single acceptance rerun with blind scoring.
4. **P0-B product change**, only if step 2 shows meaningful new findings.
5. **ADR-48 layering and Context Augmentation on a held-out task**, which is a larger change outside this proposal.

P2 model selection and P3 presentation follow. The Sol-versus-Luna gap in decomposition (cause 9) is noted, not addressed here.

Each paid step needs explicit owner authorization, including deployment, any case-budget override and Studio operation. The benchmark, the rubric and the original artifacts stay unchanged.
