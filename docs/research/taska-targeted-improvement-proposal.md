# Task A targeted improvement proposal (P0-A, P0-B, P1)

Prepared 2026-12-02 and revised the same day for owner decisions 1–6 (section 4). **Nothing here is implemented, deployed or authorized.** No paid call, Studio operation or benchmark change was made. The two experiments are prepared, not run.

Scope:
- It covers ADR-47 P0-A, P0-B and P1 for Task A.
- It complements the broader ADR-48 direction, which it does not replace.
- It relies on one exploratory synthetic benchmark; do not generalize from it.

**Sources:**
- **GPT evaluation:** `Documents/Codex/2026-12-01/mira-task-a-blind-comparative-evaluation/outputs/NLX-441-202-Task-A-v1.0-Blind-Evaluation.md`, SHA-256 `de4a0af9…dd16`, re-verified 2026-12-02.
- **Grok evaluation:** supplied as text by the owner. The owner preserves it outside the workspace (Decision 6). It is not copied here.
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
- **Judge and revise:** an owner-triggered Judge exists for any finished Writer run (`src/studio/api.ts:444`) and reviews only that run's inputs. With the revise route, it is the base for Document Review (sections 6 and 7).
- **Revision path:** a new proposal with `previousProposal` re-runs the Writer on the prior draft with a newly chosen file set, under the same owner approval. It is the correction path that keeps review separate from changes.
- **Records already pinned:** proposal digests, `productionInputs` and the Writer wrapper version and SHA-256.

## 4. Owner decisions (2026-12-02)

The owner accepted the evidence-loss investigation as the basis for the next design iteration and decided the following. [ADR-49](../decisions.md#adr-49-owner-decisions-on-evidence-access-document-review-and-output-contracts)

1. **Option 1b is included.** Files the user uploaded, and project documents the user explicitly selected for the task, go to the Writer as originals by default, within the authorized task scope. Raising the file-count limit alone is not enough. Think supplements this evidence with project context, organizational guidance, SOPs and retrieved knowledge; it is not a mandatory selection bottleneck. The same principle applies to Review. Authorization, input integrity, version pinning, approval digests, privacy and resource boundaries are preserved.
2. **Direct Evidence runs before any implementation change.** Prepare only; the owner authorizes paid execution and performs the Studio operations.
3. **Semantic Review becomes a Standalone Judge experiment.** Document Review is a core product feature: standalone review of CRA-authored or external documents, and integrated review of Mira artifacts.
4. **Review and revision responsibilities:**
   1. Think understands the task and retrieves context.
   2. Judge reviews and proposes evidence-grounded corrections.
   3. The user approves, rejects or defers each proposed revision.
   4. The Claude Harness applies the approved revisions to the pinned version.
   5. Judge re-reviews for implementation accuracy and unintended changes.

   Judge never modifies the original. Whether review is worth having does not depend on it finding errors absent from the Writer notes.
5. **P1 is redesigned** as per-deliverable output-to-template binding. Ambiguous multi-template associations must not fall back silently to the first template. Implementation waits for approval of the revised design.
6. **Evaluation reference.** The owner preserves the Grok evaluation and prepares the known-deficiency reference outside the execution workspace. The review agent never receives it. Both evaluations stay separate, including their disagreements.

## 5. Experiment 1: Direct Evidence (prepared, not run)

**Question:** with the brief, Writer model and execution conditions held constant, how do Sol's two drafts change when the Writer receives every reference in the packet instead of Think's eight-file selection?

### Route inspection (confirmed in code at `37787f6`; `src/` is unchanged since)

- **Full reference set without the eight-file limit: yes.** The owner-direct route `POST /api/studio/cases/:id/runs` (Studio "작업 시작" form, task `custom-document-task`) takes any uploaded case files. The only limits are the Writer's 40 inputs and 100 MiB (`src/agents/document-agent.ts:32`, `:469`) and 20,000 characters of instructions (`src/studio/api.ts:32`). Each run here has 23 inputs of about 0.45 MB.
- **Each Sol brief against its own template: yes.** Production Writers already ran with task `custom-document-task` and the same `startRun` path (`src/studio/api.ts:423`), so the task Skill, conventions and harness are the same. The effective production instructions (platform wrapper plus brief) were rebuilt offline from the preserved proposals and match the SHA-256 values recorded in the case ledger:
  - letter `868b4286…83f4` (4,243 characters);
  - handoff `b47ad828…c882` (5,645 characters).

  Pasted verbatim, the Writer receives byte-identical instructions. One template per run, so the P1 defect cannot occur.
- **Writer model and conditions unchanged: yes,** by redeploying `mode:live` as in comparison 2:
  - `claude-sonnet-5-5`;
  - lean tool profile, 30 turns;
  - $1.00 per run (`MIRA_BUDGET_RUN_USD`);
  - 30-minute deadline.

  A fresh case with no Think runs has no protected Think allocation (`src/studio/ledger-core.ts:93`), so both $1.00 runs fit the default $2.00 case budget without an override.
- **Statements in the briefs about unavailable documents: yes, and they conflict with the expanded input set.** The briefs are not modified. Recorded conflicts:
  - **Letter:**
    - "sources not attached to this proposal (likewise A-01 and A-04–07) are available to owner only; use evidence summaries above";
    - "A-08–10 and A-12–14 original contents not inspected by Mira beyond inventories".
  - **Handoff:**
    - "Contacts A-16b p1 §5.5 (inspected; not attached)";
    - "Sample A-01 p1 (inspected not attached)";
    - "Calibration cert and other packet originals not provided to specialist; do not assert unverified details".
  - **Wrapper (both):** "Think inspection status for the selected inputs" lists only the original eight files.

### Unavoidable differences (recorded, not hidden)

| Difference | Effect | Handling |
| --- | --- | --- |
| Input set: 22 references plus one template instead of 8 files. The 22 include the A-00 request document and A-MANIFEST. | The intended variable. **Second confound:** A-00 holds the task request, so evidence access and request delivery change together. | Recorded. The experiment cannot separate the two. |
| The brief and wrapper describe the original attachments (the statements above). | May suppress use of the newly attached files, or still yield "not supplied" text. | **Primary arm: verbatim**, the cleanest single-variable test. An optional second pair adds one owner sentence outside the brief: "All packet references are attached to this run; statements in the brief about files not attached describe an earlier proposal." It changes the instruction hash, so it is recorded as its own arm. Run it only if the owner wants to separate this effect. |
| Role labels. On the direct route, non-template inputs carry no role; production labelled them `reference`. The template label is identical. | Minor. | Recorded |
| No `expectedSha256` pin. The direct route does not pass approved digests. The Writer still computes and records each staged input's SHA-256 (`src/agents/document-agent.ts:471–473`). | Integrity is checked before and after the run instead of being enforced at start. | Compare the case file hashes with `prepared/packet-expected.sha256` before start, and the run's recorded input hashes after it. |
| No proposal, digest, approval card or `productionInputs`; the run is labelled `custom-document-task`. | Experiment path only, not the product path. | Recorded |
| New deployment and version IDs. | None expected. | Recorded |

### Prerequisites

1. Owner authorization:
   - a `mode:live` deployment of the unchanged code;
   - up to $2.00 of Writer reservations (2 × $1.00);
   - about 2 × 3,900 planned instance-seconds of compute;
   - echo restoration afterwards.
2. Owner choice: the verbatim arm only (recommended), or also the addendum arm (another $2.00 in a second fresh case).
3. **Scoring design (owner decision).** In each evaluator's new blind session, score the new arm together with a re-anonymized arm D. This separates the treatment from session variance: one evaluator's D score already moved 12 points (96 versus 84) on a single judgment.
   - The original scores stay unchanged.
   - The new sessions are recorded as new evaluations, each evaluator separately, never averaged.
   - One run per deliverable shows direction only.
4. Claude Code setup: done locally, no cost (section 9).

## 6. Experiment 2: Standalone Judge review (prepared, not run)

**Question:** can Mira's review capability independently identify omissions, factual inconsistencies and cross-document discrepancies in two finished documents? Can it ground each finding in the original evidence and propose usable corrections, without making clinical decisions?

### Which runtime to use

- **Think as reviewer: not feasible within existing limits.**
  - Review through Think shares one turn's 16 original reads between the drafts and the sources.
  - A DOCX needs an outline read plus block or table reads.
  - A workbook needs an inventory read plus ranges of at most 48 cells; A-09 alone has 46 dated rows, about five range reads.
  - Checking two drafts against the ~20 sources they cite needs well over 16 reads.

  This matches Decision 4, in which Judge reviews and Think retrieves context.
- **The existing Judge route: not usable for this design without code.**
  - It reviews only a Writer run in the same case (`src/studio/api.ts:446`).
  - It receives that run's input subset and the Writer's instructions, not the user's request.
  - It includes the run's `notes.md`, which Decision 3 prefers to withhold.
  - The admin `import-run` route (`src/index.ts:200`) can register a preserved run in a new case, but the notes and one-run-per-review limits remain. Each Sol document is a separate run, so one Judge cannot review the two documents together.
- **Recommended for the first experiment (no code):** the Claude Harness on the owner-direct route, following the existing `document-review` Skill. The Skill is already installed in the harness image (`src/tasks/skills.ts`). It is the Judge's own method and output schema (`findings.json` with location, claim, problem, evidence quotes, recommendation and category), and it suits Decision 3's required fields.

**Differences from a true Judge run (recorded):**
- **Role:** it runs as role `writer` with the Writer conventions (`RUN_CONVENTIONS`), not `JUDGE_CONVENTIONS`. The Skill's description says "Use for a Judge review run only".
- **Findings:** they are not parsed into the Studio findings panel. Claude Code validates `findings.json` against the Skill schema offline.
- **Contamination check:** `judge:contamination` accepts only `judge-` run IDs. Claude Code applies the same check to this run's trace offline, with the task Skill `custom-document-task` expected and `document-revision` flagged.
- **Model, tool profile, limits and harness:** identical to the Judge's (both Sonnet).

### Inputs (fresh case, all uploaded with role `reference`)

- **The 24-file packet, with hashes checked against `prepared/inputs.txt`.** The two blank templates are uploaded as `reference` because the direct route would otherwise label them "template to complete". The instructions name them as templates for the preservation check only.
- **Checked copies of Sol's two standalone drafts:** letter `746941a6…`, handoff `055da296…`. They were copied byte for byte from `runs/taska-sol-02/artifacts/` and verified.
- **Instructions:** `prepared/review-instructions.txt` (2,037 characters, SHA-256 `05cfe068…`). It holds the verbatim 870-character Task A request, the two document names, the template note, and the required finding fields: location, original evidence, reason, proposed correction, and remaining verification. It ends with "review only, no document changes, no clinical decisions".
- **Withheld:** Writer notes, Think's reply, both briefs, the answer key, both evaluations and the known-deficiency reference.

**Review instructions for owner approval.** They are the contamination control. The verbatim request text goes in front of this wording:

> Documents under review (do not edit, regenerate or copy them into new deliverables):
> - NLX-441-202_Site104_Follow-up_DRAFT.docx: draft site follow-up letter
> - NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx: draft internal handoff
>
> A-16g-wf-let-01.docx and A-16h-wf-ho-02.docx are the blank institutional templates for the letter and the handoff. Use them only to check template preservation; do not complete them. Every other input file is the original task packet.
>
> Follow the document-review Skill. Review both documents against the request, the original source documents, the templates and each other. Write only findings.json and findings.md to output/, using that Skill's schema. For every finding give the document location, the original evidence (file, location and a short exact quote), the reason, a proposed correction or who must confirm what, and what still has to be verified. List what you checked and found correct, and what you could not check.
>
> Do not create, modify or regenerate any document. Make no clinical or organizational decisions. Never sign, send or submit anything.

### Limits to know before execution

- **Turns:** 30-turn lean profile. The preserved records show `usage.tokens.messages` of:
  - Sol Writers: 11 and 10 (8 files each, $0.34 each);
  - Luna Writer: 15 (8 files, three outputs, $0.51);
  - Gate 2 Judge: 7 (14 sources, 3 artifacts, $0.23; `runs/judge-eval/run-view.json`).

  That suggests room under the cap, but how this counter relates to the harness turn counter is not verified. Turns are a stated risk, not a blocker.
- **Budget:** $1.00 per run, against 2 drafts and 26 files. The historical Gate 2 Judge cost $0.19–0.23 for 14 sources and 3 artifacts; this review is larger. Estimated $0.3–0.9, which is a hypothesis. If the run stops on the turn or budget limit, its partial findings are recorded as such. A rerun at a temporary $2.00 per-run override is a separate owner decision. Raising the limit up front would break parity with the Writer runs in the same deployment.
- **Rendering:** a LibreOffice render does not prove Word layout. Layout findings are labelled accordingly.

### Assessment (by the owner, against the reference held outside the workspace)

- **Confirmed findings:** match a reference item.
- **Valid additional findings:** not in the reference but verified by the owner against the sources. These count as independent confirmation.
- **Missed reference items.**
- **False positives.**
- **Unsupported judgments:** clinical or organizational decisions, or findings without source evidence.
- **Usefulness of each proposed correction:** applicable as written, needs editing, or wrong.

After scoring, the overlap with the withheld Writer notes is computed as information, not as a gate (Decision 4). Pass thresholds are set by the owner before the run and recorded with the reference hash.

## 7. Design changes, after the experiments (not authorized)

### P0-A Evidence access, including 1b

1. **Default authorized evidence.** At submission, the user-provided documents, plus project documents the user explicitly selects for the task, are recorded as the task's evidence set, pinned by name and SHA-256 (ADR-48 change 1).
   - **Not every case upload is user evidence.** In ADR-37 cases, SOPs, the PMP and the controlled register are ordinary case `reference` uploads, but they are organizational knowledge (layer 3). Sending all of them to the Writer by default would cross the "not every project document" boundary.
   - **Design target:** a per-request selection or an origin field (ADR-48 open decisions 1–2).
   - **Interim option:** "all case uploads are user evidence" is a default the owner may choose explicitly. Task A is unaffected, because its 22 references are all the user's packet.
   - **Overflow rule:** when user evidence plus Think's additions exceed the Writer limits (40 inputs, 100 MiB), the proposal is refused or the owner selects. Files are never trimmed silently.
2. **Proposals carry the evidence set automatically, within the Writer limits.** Think adds context files on top. The proposal digest covers both groups (ADR-48 change 2). The eight-file cap then applies only to Think's additions, or is replaced by the Writer limits.
3. **Disclose what Think read but did not attach,** using `inspectedNotAuthorized`.
4. **Keep statements about attached files in `notes.md`, never in the deliverable.** Label three kinds of content:
   - attached originals;
   - Think-verified excerpts with locations;
   - Think's interpretation.
5. **Pass the original request text and its SHA-256 to the Writer.**
6. **Optional:** report available sheet names on a bad sheet name.

Changes 3–5 are wrapper changes, recorded under a new `WRITER_INSTRUCTIONS_VERSION`. Existing proposal digests recompute unchanged.

### P0-B Document Review (Decision 4 mapped to what exists)

| Step | Existing | Gap (smallest change) |
| --- | --- | --- |
| 1 Think: task and context | Workspace turn, project sources | Context retrieval is the ADR-48 direction |
| 2 Judge: review and propose corrections | Judge route, `document-review` Skill, schema-validated `findings.json` (`src/studio/findings.ts`) | (a) **Standalone target:** review pinned case files, not only a same-case Writer run. (b) **Inputs:** the task's authorized evidence set (1b) and the original request, not the Writer's subset and instructions. (c) **Writer notes:** not given to the Judge by default; an owner option for integrated review. |
| 3 User: approve, reject or defer each finding | Studio per-finding apply/reject with owner notes; unselected findings stay open | Record **defer** explicitly. Today it is implicit. |
| 4 Harness applies approved revisions to the pinned version | Revise route: `document-revision` Skill, `selected-findings.json`, base artifacts pinned by `expectedSha256` | Allow a pinned **case file** as the base, for standalone documents |
| 5 Judge re-reviews for implementation accuracy and unintended changes | The Judge may target a revision run | Give that Judge the previous version and `selected-findings.json`, and a re-review instruction. Today it receives only case files, so it cannot check what was meant to change. |

No new runtime, orchestrator or Skill is needed. Changes (a)–(c), defer, the file base and the re-review inputs are route and input changes in `src/studio/api.ts`, plus Studio controls. The scope is set after Experiment 2.

### P1 Per-deliverable output contract (redesigned; implementation deferred)

- **Contract.** A new proposal field `outputs: [{ name, template }]` replaces the single `output` for new proposals.
  - `template` names a `files` entry with role `template`, or is `null` for an output declared to have no template.
  - Every DOCX output is listed.
  - A template may serve several outputs.
  - The proposal digest and the owner's approval cover the binding. The Studio card shows it per output.
  - Several proposals per turn (ADR-45) remain possible.
- **Writer instructions** name each output with its bound template.
- **Validation scope:**
  - Each contracted output is verified against its bound template.
  - A contracted output that is missing fails the run.
  - A DOCX deliverable not in the contract is reported as **uncontracted**, gets no template verdict, and never counts as passing.
- **Legacy and uncontracted runs** (historical proposals, the owner-direct route and revisions without a contract):
  - with exactly one template input, the association is unambiguous and kept;
  - with more than one, verification reports **"ambiguous template association, not verified"** instead of using the first template.

  Historical verification reports stay as recorded.
- **Revisions and the Judge** inherit the parent output's binding.
- **Acceptance (local):**
  - a two-template fixture fails on the old code;
  - uncontracted and ambiguous cases are reported;
  - all preserved digests recompute unchanged.

## 8. Revised implementation order

1. **Experiment 1, Direct Evidence,** and **Experiment 2, Standalone Judge review.** No code, one `mode:live` deployment, paid and owner-authorized, then echo restoration. Scoring follows: blind scoring for Experiment 1, owner assessment against the reference for Experiment 2.
2. **Design approval** of P0-A (section 7), the Document Review gaps, and P1, adjusted by the experiment results.
3. **One implementation change set:**
   - P1 output contract;
   - P0-A evidence set and wrapper changes;

   Both touch the proposal schema and digest. Implementation includes local regression tests and digest-compatibility checks.
4. **Document Review route changes,** with local echo tests.
5. **Acceptance, paid, separately authorized:**
   - one Sol Task A rerun, a regression check on the known failure modes, with blind scoring;
   - one integrated Review, Revise and Re-review cycle.

   Quality claims need the held-out task (ADR-48).

P2 model selection and P3 presentation follow.

## 9. Execution plan for the owner

### Claude Code setup (done 2026-12-02, local, no cost)

Prepared under git-ignored `runs/`, together with the scripts that produced the files. Hashes are committed in [`taska-direct-evidence-01-prepared.sha256`](../experiments/taska-direct-evidence-01-prepared.sha256) and [`taska-review-01-prepared.sha256`](../experiments/taska-review-01-prepared.sha256), and both verify with `sha256sum -c`.

| File | Purpose |
| --- | --- |
| `runs/taska-direct-evidence-01/prepared/packet-expected.sha256` | The 24 files with role and SHA-256, from the comparison 2 case record |
| `…/letter-instructions.txt`, `…/handoff-instructions.txt` | Byte-identical production instructions (`868b4286…`, `b47ad828…`) |
| `…/letter-inputs.txt`, `…/handoff-inputs.txt` | Allowlists: 22 references plus that deliverable's template |
| `runs/taska-review-01/prepared/inputs.txt` | The 26 files to upload, all as `reference` |
| `…/documents-under-review/` and `.sha256` | Verified copies of Sol's two drafts |
| `…/request.txt`, `…/review-instructions.txt` | The verbatim request (`b787afa4…`) and the review instructions (`05cfe068…`) |

The preserved comparison 2 evidence was re-verified: 78 of 78 manifest entries OK.

**Remaining Claude Code steps, after authorization:**
- **Before deployment:** pre-execution records.
- **Deployment:** `npm run mode:live -- --confirm` and mode verification.
- **After each run:**
  - capture the case ledger, run records and artifacts into the run folder;
  - verify the recorded instruction SHA-256 (it must equal the prepared hash, or the paste deviated and is recorded);
  - verify the recorded input hashes against the allowlist.
- **Experiment 2 only:** the offline `findings.json` schema and contamination checks.
- **Closure:** `npm run mode:echo` and verification; evidence manifests and result documents.

The existing `runs/taska-*` evidence is used read-only.

### Studio operations for the owner

**Experiment 1** (case "Task A Direct Evidence 01"):
1. Create the case, acknowledge it, and upload the 24 packet files with the comparison 2 roles: `A-16g` and `A-16h` as template, the rest as reference.
2. **Letter run.** In the start form, choose "사용자 지정 요청" (`custom-document-task`). Paste `letter-instructions.txt` exactly. Keep all references checked and **uncheck `A-16h-wf-ho-02.docx`**. Confirm the paid run.
3. **Handoff run.** Wait for the letter run to finish, then do the same with `handoff-instructions.txt`, **unchecking `A-16g-wf-let-01.docx`**.
4. Do not judge, revise or retry.

**Experiment 2** (case "Document Review 01", a separate fresh case):
1. Create, acknowledge, and upload the 26 files in `inputs.txt`, all as **reference**.
2. Start one "사용자 지정 요청" run with `review-instructions.txt` pasted exactly, with all files checked. Confirm the paid run.
3. Do not start a revision.

### Proposed budget

| Item | Reservation | Expected | Compute (planned) |
| --- | --- | --- | --- |
| Experiment 1, verbatim arm (2 Writer runs) | $2.00 | $0.6–1.6 (comparison 2: $0.34 per run with 8 files) | 2 × 3,900 instance-seconds |
| Experiment 1, optional addendum arm | +$2.00 | $0.6–1.6 | +2 × 3,900 instance-seconds |
| Experiment 2 (1 run) | $1.00 | $0.3–0.9 (hypothesis) | 3,900 instance-seconds |
| **Total without the optional arm** | **$3.00** | **$0.9–2.5** | 11,700 instance-seconds, about $0.71 at the SIM-ORCHARD rate |

- Both cases stay at the default $2.00 case budget, with no `wrangler.jsonc` override.
- Every run is confirmed by the owner.

### Remaining decisions and blockers

1. **Authorization:** the `mode:live` deployment, up to $3.00 of reservations ($5.00 with the addendum arm), the compute allowance, and echo restoration.
2. **Experiment 1 arm:** verbatim only, or also the addendum arm.
3. **Experiment 2 runtime:** confirm the no-code direct-route review and its recorded differences from a Judge run. The alternative is to first authorize the small standalone-Judge route change (section 7, P0-B (a)–(c)) and run the review as a true `judge-` run.
4. **Blockers for Experiment 2:**
   - the Grok evaluation preserved, and the known-deficiency reference frozen outside the workspace, each with its hash;
   - pass thresholds recorded before the run.
5. **Blocker for Experiment 1 scoring:** blind scoring arranged with both evaluators, using the paired design (the new arm together with a re-anonymized D).
6. **Runs stopped by the budget or turn limit:** whether a stopped run may be rerun under a temporary $2.00 per-run override.
7. **1b evidence scope:** a per-request selection or an origin field, or the interim "all case uploads" default (section 7). This is needed before the P0-A design is approved, not before the experiments.

## 10. Execution decisions and Phase 0 (2026-12-02)

### Product direction (owner)

| Order | Direction | Role |
| --- | --- | --- |
| 1 | A: document quality parity | Foundational requirement |
| 2 | C: Document Review | Core feature and early adoption opportunity |
| 3 | B: Project Intelligence and Context Augmentation | Long-term differentiator |

- Evidence access and project context are reusable foundations, built from the start.
- Mira must not degrade the capabilities of the underlying models.
- Creation and Review share project intelligence.
- Review is not unique to Mira. Mira's differentiation is knowing the project history, sources, SOPs, versions, decisions and open issues without the CRA reassembling them.

### Authorization

**Authorized:**
- one `mode:live` deployment of the unchanged code;
- at most $3.00 in model reservations and about 11,700 planned compute instance-seconds;
- two Direct Evidence Writer runs and one Standalone Review run;
- echo restoration;
- default $2.00 case budgets.

**Not authorized:** other arms (including the addendum arm), retries, revisions, budget increases and code changes.

**Who operates what:** the owner performs the Studio operations. Phase 1 deployment waits for an explicit owner go.

### Decisions (owner, 2026-12-02)

1. **Review instructions** are approved unchanged (`05cfe068…`) and verified at execution. Cross-document consistency and template fidelity are general review requirements.
2. **Owner-only reference:** only its path, SHA-256, freeze timestamp and thresholds are recorded. The mandatory finding is the opaque ID `J-01`. No descriptions go into the repository or the review context, and the review output is frozen before any comparison.
3. **Run order:** letter, then handoff, then review. After each run: collection, settlement, hashes and container shutdown are confirmed. Any unexpected state stops the sequence.
4. **Pre-start refusal:** one owner resubmission is allowed only if the records show no model invocation, $0 confirmed spend, a fully released reservation, no active run or container, an identified cause, and unchanged inputs, instructions, hashes, configuration and budgets. A second refusal or any uncertain state stops the sequence.
5. **Review deviations:**
   - every output is preserved;
   - capability, output compliance, review-only compliance and input integrity are assessed separately;
   - unauthorized documents earn no credit;
   - a capability pass with a compliance failure is not an unconditional pass.
6. **Review assessment:**
   - Claude Code performs only mechanical checks (schema, quotes, locations, integrity, compliance), frozen first.
   - Independent Grok and GPT sessions assess semantics against the reference, separately.
   - Findings outside the reference are not automatically false positives, and the owner decides.
7. **Blind bundle for Experiment 1:**
   - **Location:** `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-blind\`.
   - **Contents:** the 2 original Sol drafts and the 2 new drafts. Arms A and B are excluded.
   - **Integrity:** random labels, file names only changed, byte-identical copies verified by SHA-256. Writer notes, execution records, costs, earlier scores and the known-deficiency reference are excluded.
   - **Blinding limitation:** model-identifying text inside the documents is recorded as a limitation and not redacted.
   - **Arm mapping:** `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-owner-only\`.
8. **Evaluation prompt:**
   - the original prompt, changing only the arm identifiers, count and file references;
   - no mention of a baseline or the hypothesis;
   - each arm scored on its own first;
   - frozen and hashed before use;
   - the mapping revealed only after both assessments are preserved.

**Experiment 2 thresholds** (exploratory, fixed before execution):
- at least 3 of the 4 core findings;
- `J-01` mandatory;
- appropriate source grounding and document locations;
- zero high-impact false positives;
- zero unsupported clinical conclusions;
- actionable correction proposals or verification requests;
- original input integrity preserved.

A run that execution limits prevent from reviewing meaningfully is **inconclusive**.

### Phase 0 status

**Done (local, no cost):**
- **Pre-execution records:** `runs/taska-direct-evidence-01/pre-execution-record.md` and `runs/taska-review-01/pre-execution-record.md`.
- **Owner procedure:** [owner Studio procedure](../experiments/taska-direct-evidence-review-owner-procedure.md).
- **Code baseline:** `src/`, `scripts/`, `skills/` and the build configuration are unchanged since `37787f6`.
- **Deployment:** echo `3aa50c2c`, read-only `mode:status`.
- **Upload source:** the 24 files in `independent-eval\NLX-441-202\task-a-agent-input\` match the expected hashes.
- **Instruction texts:** unchanged by the server's `trim()`, and none contains a carriage return.
- **Manifests:** both prepared manifests and the comparison 2 evidence manifest (78/78) verify.

**Historical overlap (owner decision).** Repository analysis written before the reference was frozen (section 2 and the blind evaluation results) stays untouched. It is reported as an experimental limitation in the review results. The contamination boundary covers the review agent's accessible files, instructions, runtime context and tools, and is verified through the input manifest and the execution trace.

**Owner prerequisites recorded (2026-12-02).**
- **Owner-only reference:** path, SHA-256 `4c3bd950…` and freeze time `2026-12-02T09:56:14+09:00`.
- **Grok evaluation:** `c1f36773…`.
- **GPT evaluation:** `de4a0af9…`.

All hashes are verified without the files being opened, and the thresholds are unchanged. The full values and the readiness checks are in `runs/taska-review-01/pre-execution-record.md`.

**Pending:** only the explicit Phase 1 go.
