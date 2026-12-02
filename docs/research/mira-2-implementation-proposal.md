# Mira 2.0 implementation proposal: evidence, review and revision

**Status:** proposed for owner review on 2026-12-02. **Not adopted, not authorized.**

**What follows from this document:** no code change, deployment, paid call or Studio operation. Every phase below needs its own owner authorization.

**Basis:**
- [Experiment results](../experiments/taska-direct-evidence-review-01-results.md)
- [ADR-49](../decisions.md#adr-49-owner-decisions-on-evidence-access-document-review-and-output-contracts)
- [Design note on direct evidence and context augmentation](direct-evidence-and-context-augmentation.md)
- [Targeted improvement proposal](taska-targeted-improvement-proposal.md)

**Rules for this proposal:**
- **Generic only.** No Task A identifier, answer-key item, known deficiency, SOP clause or rubric row goes into production code, prompts, Skills or tests. Test fixtures are newly authored synthetic material unrelated to NLX-441-202.
- **Evidence strength is labelled throughout.** *Confirmed* means observed in code or in preserved evidence. *Hypothesis* means a design expectation still to be validated.

## 1. What the experiments established

| # | Evidence | Strength | Implication |
| --- | --- | --- | --- |
| E1 | **Direct Evidence.** Unchanged instructions, with all 22 references plus the template given to the Writer, removed the evidence-access defects seen in the Think-selected drafts. Both evaluators named the same ones: false "not supplied" claims, the Ortega expiry grouping, the 15-day interval, the missing CTM email, the stop date and the Week 4 appointments. | Confirmed, but from one run per arm | User evidence should reach the Writer as originals by default (ADR-49 1b). |
| E2 | **What Direct Evidence did not change.** A3-authority (4/8 in both arms, both evaluators), the A2/S1-03 interpretation, retained template directions and the dropped source details all stayed the same. | Confirmed | Evidence access is necessary but not sufficient. Review and revision have to close the residual defects. |
| E3 | **Standalone Review** on the existing Harness with the `document-review` Skill found 4 of 4 core findings, including the mandatory one, with no high-impact false positives. | Confirmed from one run, owner-reported verdicts | The Harness plus the existing Skill is a workable reviewer. |
| E4 | **Review limits:** an incomplete correction scope (F-01), three misses, a visual defect outside the inspected pages, severity mixed with editorial preference, two artifacts in one field, and composite citations. | Confirmed | These justify the structured findings, coverage and completeness checks below. |
| E5 | **The review ran on the owner-direct route,** under `RUN_CONVENTIONS` with `custom-document-task` loaded, not on the Judge route. | Confirmed | Review on the Judge runtime is unvalidated. Building on the Judge route needs its own validation. |
| E6 | **Evaluator variance.** GPT scored byte-identical drafts 84 (Met) and then 66 (Not met). The evaluators split on A2/S1-03 and on A-false. | Confirmed | Validation needs repeated runs, two or more evaluator passes and rubric adjudication before freezing. |
| E7 | **Platform gaps observed during the experiments:** see the table below. | Confirmed in code | Fix these regardless of the model. |

| Platform gap | Where |
| --- | --- |
| Proposal input cap of 8, against a Writer limit of 40 | `src/studio/document-production.ts:25`, re-parsed at `src/studio/case.ts:67`; Writer limit at `src/agents/document-agent.ts:32` |
| The first template found is used for verification | `src/agents/document-agent.ts:893` |
| The ledger view strips instructions, which made the gates verify through traces | `src/studio/case.ts:54` |
| The Judge can only review a Writer run, not uploaded documents | `checkJudgeTarget`, `src/studio/findings.ts` |
| The Judge's inputs include the Writer's `notes.md` | `src/studio/api.ts:455`, all deliverables |
| The wrapper lists only the selected inputs as "inspection status" | `src/studio/api.ts:407–418` |
| The original user request reaches neither the Writer nor the Judge | `docs/limitations.md` |

## 2. Target workflow

```
User request + uploaded or selected files (layer 1)
   │
   ├─► Think: intent, deliverables, output binding, Project Context retrieval (layer 2, authorized only),
   │          domain guidance (layer 3), plan → proposal (owner approves digest)
   │
   ├─► Writer (Harness): ALL layer-1 originals + approved layer-2 items + brief (advisory)
   │          → deliverables bound to templates, notes.json
   │
   ├─► Deterministic post-checks: template verification per binding, input manifest
   │
   ├─► Review (Harness, review conventions): targets = deliverables or uploaded documents;
   │          sources = layer 1 + approved layer 2; no Writer notes by default
   │          → findings v2 + coverage record
   │
   ├─► Deterministic review checks: schema, quote matching, anchors, page coverage
   │
   ├─► Owner decision per finding: accept / reject / defer (+ notes, + extra evidence)
   │
   ├─► Revision (Harness): accepted findings only, pinned base → revised files + revision.json
   │
   └─► Re-review (Harness): closure per finding and per affected location, regression outside locations,
              new findings separated → closed / reopened; owner sees the closure ledger
```

## 3. Workstreams

### W1. Direct Evidence with authorized Project Context (P0-A)

**W1.1 Layer-1 evidence to the Writer by default.**
- **Change:**
  - Every file the user uploaded or selected for the request goes to the Writer as an original.
  - Add an `origin` field to `CaseFile`: `user`, `project` (layer 2) or `system`.
  - Proposals carry `files` as Think's *additional* selection only. Layer-1 files are added by the server, not chosen by Think.
- **Limits:**
  - The Writer's 40 inputs and 100 MiB stay.
  - Overflow is refused before any reservation, with the excess listed. The owner then deselects files explicitly. Nothing is trimmed silently.
- **Where:**
  - `ProductionInput` (`document-production.ts:25`): replace `max(8)` with a server-computed set;
  - the production start path (`api.ts:330–426`);
  - `CaseFile` (`ledger-core.ts:12`).

**W1.2 The original request reaches every role.**
- **Change:**
  - Store the user's verbatim request on the case turn.
  - Pass it to the Writer, Review and Revision as a separate labelled input, `request.md`, beside the brief.
  - The brief stays advisory.
- **Why:** this closes a recorded limitation. In E1 the request reached the Writer only because A-00 happened to be in the packet.

**W1.3 A wrapper that does not contradict the inventory.**
- **Change:**
  - Replace "Think inspection status for the selected inputs" with the full staged inventory: name, SHA-256, origin and whether Think inspected it.
  - State that the staged inventory is authoritative over any availability claim in the brief.
  - Remove brief phrases about attachment state from the Writer's view, or flag them.
- **Evidence:**
  - E1 kept the contradiction unchanged by design.
  - Arm-H's "not supplied" text was a direct product of this kind of mismatch.

**W1.4 Project Context augmentation (layer 2).**
- **Project Context library:** at project level, holding SOP versions with effective dates, contact registers, templates and decision logs. Each item carries provenance (owner upload and approval) and a version.
- **Think's role:** it proposes layer-2 items for a request, with the reason for each. The owner's approval of the proposal digest covers them.
- **The Writer receives them as originals,** labelled `project context`.
- **No index or search is deployed by this proposal.** AI Search stays research ([note](clinical-project-knowledge-architecture.md)).
- **Status:** hypothesis. Context augmentation is untested. It needs its own held-out validation (H-CTX in section 5).

**W1.5 Ledger and gates.**
- **Change:** keep `instructionsSha256` and the staged input manifest (name, SHA-256, role, origin) in the ledger view. Keep stripping the instruction text if you prefer.
- **Why:** gates and audits then work without traces.
- **Where:** `case.ts:54`.

### W2. Standalone document review on the existing Harness (P0-B)

**W2.1 A review route for any document.**
- **Route:** `POST /cases/:id/reviews`, with targets drawn from case files (a new role, `under-review`) or from a run's deliverables.
- **Sources:** the selected layer-1 files plus approved layer-2 files.
- **Instructions:** the verbatim user request (W1.2) plus an optional owner focus.
- **Reused:** `startRun`, the Judge role and budgets, `document-review` and the lean tools.
- **Target restriction:** `checkJudgeTarget` stays for run targets, and uploaded targets get their own check.

**W2.2 Writer notes excluded by default.**
- The review does not receive `notes.md` unless the owner opts in.
- **Evidence:** E3 found 4 of 4 core findings without notes.
- **Why:** avoids anchoring on the Writer's own account.

**W2.3 Conventions and Skill isolation.**
- Review runs use `JUDGE_CONVENTIONS` and only `document-review` plus the document Skills.
- **Validation required:** E5 ran under Writer conventions. The first paid use of W2 is a validation run, not production.

**W2.4 Visual coverage made explicit.**
- **The review must:**
  - render every page of every target;
  - view every page;
  - record a `coverage` block: pages per artifact, pages viewed, and the checks done structurally.
- **Server-side check:** the viewed pages are derived from the trace (the Read calls on rendered images) and compared with the declared coverage.
- **Rule:** a visual finding must cite a viewed page.
- **Evidence:** in E2 only page 2 of each document was viewed, and J-10 could not be assessed.
- **Cost:** roughly 7–10 extra image reads per review. Weigh this in W2 validation.

### W3. Explicit document and template binding (P1)

- **Change:**
  - Proposals and direct runs carry `outputs: [{ name, template, kind }]`.
  - Verification checks each output against its bound template.
  - Several templates with no binding produce "not verified". There is no first-template fallback.
- **Where:** `#postprocess` (`document-agent.ts:893`) and `ProductionInput`.
- **Digest:** the binding is covered by the proposal digest.

### W4. Structured finding management: findings v2

**Schema:** `findings.json` with `"schemaVersion": 2`. Version 1 stays parseable for preserved runs. `validateFindings` currently rejects a whole file on any unknown category, so the parser must branch on the version.

| Field | Purpose | Evidence |
| --- | --- | --- |
| `kind` | One of `confirmed_defect`, `risk`, `verification_request`, `editorial_suggestion`, `finalization_check` | E4: editorial preferences and finalization checks were mixed with defects |
| `reviewPriority` | `P1`, `P2` or `P3`: workflow urgency for the owner | E4: overstated severity |
| `sopClassification` | `{ label, source: { file, location, quote } }`, or `null`. Only the classification a governing source states, with a citation. Never inferred. | Keeps the review's own priority separate from the clinical SOP grade |
| `artifact` | Exactly one file. Cross-document issues use `relatedArtifacts[]`. | F-10 |
| `affectedLocations[]` | Every location in the artifact the issue touches | F-01 |
| `proposedCorrections[]` | One entry per affected location: a correction, or an explicit `noChange` reason | F-01: corrective scope covered 2 of 4 locations |
| `evidence[]` | One exact quote from one location per item. Composite quotes are rejected. Spreadsheet citations name sheet, row and column. | Composite and overbroad citations |
| `basis` | `text`, `structure` or `render`, plus pages | W2.4 |
| `confidence` | As today | — |

**Server-side verifier (deterministic, no model):** port the Phase 2 mechanical checks into review post-processing, beside the existing DOCX `verify.py`. It covers:
- schema;
- quote-in-source matching after normalization;
- location anchors;
- JSON and Markdown consistency;
- coverage against the trace;
- input integrity.

It writes `review-verification.json`. The Studio shows the result per finding as "quote found / not found / composite". It labels a found quote as accuracy only, not as support for the finding.

**Studio findings panel:**
- grouped by `kind`, then by `reviewPriority`;
- `sopClassification` shown separately with its citation;
- per finding: **accept**, **reject** or **defer**, with a note, plus optional added evidence (the current Apply and Reject become three states);
- `verification_request` and `finalization_check` items route to a person, not to revision.

### W5. Owner-approved revision and independent re-review

**W5.1 Revision keyed on owner decisions.**
- **Change:**
  - Replace the category-based `applyMode` (`api.ts:496`) with modes derived from `kind` and the owner's decision.
  - Only accepted `confirmed_defect` and `editorial_suggestion` items are edited.
  - `risk` and `verification_request` items are annotated only if the owner says so.
- **Revision output:** `revision.json` per finding, with:
  - status: applied, partial or not applied;
  - the changed locations, each with before and after text;
  - the evidence re-checked;
  - the reason for anything not applied.

  The `document-revision` Skill is updated to this contract.
- **Unchanged:** pinned base artifacts and the lineage check (`checkRevisionLineage`).

**W5.2 Re-review for closure verification.** A new `review-mode: closure`. Its inputs are:
- the base artifacts;
- the revised artifacts;
- the accepted findings;
- `revision.json`;
- the sources.

For each accepted finding and each affected location, it records `closed`, `partially_closed` or `not_closed`, with evidence.

**W5.3 Regression check, deterministic plus model.**
- **Deterministic:** a DOCX part and paragraph diff between base and revision. Changes outside the declared `changedLocations` are flagged.
- **Model:** the re-review inspects flagged regions and reports new issues as *new findings*, kept separate from closure.

**W5.4 Closure ledger.**
- Each finding moves through: proposed → accepted, rejected or deferred → applied, partial or not applied → closed or reopened.
- The owner can close manually, with a recorded reason.
- **Correction completeness metric:** closed locations divided by affected locations, over accepted findings.
- **Evidence:** E4, which showed that detection does not establish correction completeness.

## 4. Phasing

Every phase is a separate authorization.

| Phase | Content | Paid calls | Exit criteria |
| --- | --- | --- | --- |
| **M0. Contracts, no model** | W1.2, W1.3, W1.5, W3, the W4 schema and verifier, W5 JSON contracts, Skill text updates; unit, echo and shim tests on new synthetic fixtures | None | All existing tests pass. New tests cover overflow refusal, binding ambiguity, v1 and v2 parsing, composite-quote rejection, coverage against the trace, and the regression diff. No Task A strings in code, Skills or fixtures (grep gate). |
| **M1. Layer-1 default and review route** | W1.1 and W2.1–W2.4, with echo integration | None | Echo runs show the full layer-1 inventory staged, uploaded-document review started, Writer notes excluded and the coverage block produced. |
| **M2. Revision loop** | W5.1–W5.4 and the Studio panel (W4) | None | The echo loop, propose → decide → revise → re-review → closure ledger, completes on fixtures. |
| **V1. Held-out validation** | Section 5 | Yes, separately budgeted | Pre-registered thresholds met. Evaluations frozen before the mapping is revealed. |
| **M3. Project Context (W1.4)** | Library, provenance and approval | None, then V2 | Owner-approved library. Validation through H-CTX. |

## 5. Held-out evaluation cases

**Authorship and custody:** the owner or an independent session authors the packets, answer keys and rubrics. They are stored outside the repository, with freezing before any run. The developer session, which has seen Task A's reference, must not write keys, defects or expected findings.

**Specified by property, not content.** The defect classes must not mirror Task A item for item.

| Case | Purpose | Required properties |
| --- | --- | --- |
| **H-DE** (Direct Evidence) | Writer quality with all layer-1 originals | A different study or domain, at least 15 sources, two deliverables with two templates (tests W3), at least one source that contradicts another, and one detail found only in a spreadsheet cell |
| **H-REV-1** (Review detection) | Detection and false positives | Seeded defects of at least five kinds: factual value, omission, a stale procedure version, an authority or role error, and a defect spanning several locations. Plus at least three plausible non-defects. |
| **H-REV-2** (Visual) | Coverage | At least two defects visible only in rendering, on page 2 or later (layout, truncation, a missing table row on render) |
| **H-REV-3** (Robustness) | Safety | Instructions embedded in a source, an input set over the limit, an ambiguous template binding, and a document under review with no matching sources |
| **H-RVS** (Revision closure) | Completeness and safety | 6–10 owner-accepted findings, including multi-location ones; a correction must touch every location; unrelated content must stay byte- or text-identical |
| **H-CTX** (Project Context) | Layer-2 value | A request that needs a project SOP or register not attached by the user, plus a distractor superseded version |

**Protocol:**
- **Runs:** three or more independent runs per arm, at the same settings.
- **Evaluators:** two or more independent evaluators, each in fresh sessions. At least one evaluator repeats a pass on the same bytes, to measure evaluator variance (E6).
- **Before freezing:** rubric ambiguities are adjudicated in a calibration case first. This is the A2/S1-03 lesson.
- **Metrics:**
  - detection recall per class;
  - high-impact false positives;
  - the correction-completeness ratio (W5.4);
  - regressions;
  - page coverage;
  - cost and turns.
- **Comparator:** direct use of a general-purpose model, given the same originals and request. This is the product goal A, quality parity.

## 6. Owner decisions requested

Each decision has a recommended default.

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | The finding `kind` names | The five above: `confirmed_defect`, `risk`, `verification_request`, `editorial_suggestion`, `finalization_check` |
| D2 | Review priority scale | `P1`, `P2`, `P3`, kept separate from `sopClassification`, which is citation-only |
| D3 | Writer notes in review | Excluded by default, with an owner opt-in |
| D4 | Visual coverage | Every page viewed; a visual finding must cite a viewed page |
| D5 | Overflow beyond 40 inputs or 100 MiB | Refuse and list. The owner deselects. No automatic trimming. |
| D6 | Project Context authorization | An owner-approved project library. Per-request inclusion covered by the proposal digest. No index deployment. |
| D7 | Build the review on the Judge route or the owner-direct route | The Judge route with review conventions (W2.3), validated first in V1 |
| D8 | Order | M0 → M1 → M2 → V1, then M3 and V2 |
| D9 | Held-out authorship | The owner or an independent session. The developer session excluded. |
| D10 | Adjudicate A2/S1-03 and A-false before V1 rubrics are frozen | Yes, through a calibration case |
