# Mira 2.0 implementation proposal: evidence, review and revision

**Status:** proposed for owner review on 2026-12-02. **Not adopted, not authorized.** Revised the same day under [ADR-50](../decisions.md#adr-50-native-capability-first-and-capability-based-architecture), Native Capability First. Every feature now has a capability assessment that separates what existing functionality delivers from the remaining gaps. **Second revision, same day:** it applies the owner's decisions D1–D10 and the required adjustments. See [section 7](#7-owner-review-outcome-and-implementation-sequence-2026-12-02).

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
| E1 | **Direct Evidence.** Unchanged instructions, with all 22 references plus the template given to the Writer, removed the evidence-access defects seen in the Think-selected drafts. Named by both evaluators: false "not supplied" claims, the 15-day interval, the stop date, the Week 4 appointments and the CTM email. Named by GPT only: the Ortega expiry grouping. | Confirmed, but from one run per arm | User evidence should reach the Writer as originals by default (ADR-49 1b). |
| E2 | **What Direct Evidence did not change.** A3-authority (4/8 in both arms, both evaluators), the A2/S1-03 interpretation, retained template directions and the dropped source details all stayed the same. | Confirmed | Evidence access is necessary but not sufficient. Review and revision have to close the residual defects. |
| E3 | **Standalone Review** on the existing Harness with the `document-review` Skill found 4 of 4 core findings, including the mandatory one, with no high-impact false positives. | Confirmed from one run, owner-reported verdicts | The Harness plus the existing Skill is a workable reviewer. |
| E4 | **Review limits:** an incomplete correction scope (F-01), three misses, a visual defect outside the inspected pages, severity mixed with editorial preference, two artifacts in one field, and composite citations. | Confirmed | Addressed first through Skill text and a schema pass-through (F3, F4). |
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

## 2. Existing capabilities (inspected 2026-12-02)

This review was done under [ADR-50](../decisions.md#adr-50-native-capability-first-and-capability-based-architecture), Native Capability First. Installed versions: `@cloudflare/think` 0.24.0, `agents` 0.34.1 and `@cloudflare/computer` 0.10.0.

| Capability | What exists | Where | Status |
| --- | --- | --- | --- |
| **Think** native loop, Skills, Workspace, stored messages | Tools: `listCaseFiles`, `read` and `grep` on the Computer workspace, `readDocument` (up to 12 original reads through the pinned reader), `proposeDocument`, `getDocumentProduction` (reads the Writer draft, its checks and its notes), `buildWorkbook` and `buildTimelineWorkbook`, `proposeSkill` | `src/agents/project-agent.ts` | Paid verified on synthetic cases |
| **Agents SDK**, beyond what Mira uses | Durable scheduling (`this.schedule`: delayed, dated, cron), Think sub-agents and programmatic turns (`chat()`, `submitMessages`), human-in-the-loop, workflows | `node_modules/agents/docs/scheduling.md`; `node_modules/@cloudflare/think/docs/sub-agents.md` and `programmatic-submissions.md` | Available. Not used for user features. |
| **Claude Harness** | A Claude Code CLI container per run. Pinned official `docx`, `pdf` and `xlsx` Skills. Task Skills `custom-document-task`, `document-review` and `document-revision`. It renders with LibreOffice, views images with Read, and validates with the docx Skill. Lean tools, 30 turns, a spend guard and a deadline. | `src/agents/document-agent.ts`, `skills/` | Paid verified |
| **Owner-direct Writer route** | Any case files plus owner instructions go to `custom-document-task`, with no 8-file cap. Up to 40 inputs and 100 MiB. | `POST /api/studio/cases/:id/runs` (`api.ts:431`) | Paid verified in E1 and E2 |
| **Judge route** | A Harness run under `JUDGE_CONVENTIONS` and `document-review`. Targets: a finished Writer **or revision** run. Inputs: the run's sources, any prior draft and all its deliverables. | `api.ts:444`, `checkJudgeTarget` | Paid verified once (Gate 2) |
| **Findings handling** | Strict validation (category, severity, confidence enums). IDs become `JF-nn`. **Unknown fields are dropped silently.** Studio panel offers Apply or Reject per finding, plus notes and extra evidence. | `src/studio/findings.ts`, `app.js.txt:782` | Implemented |
| **Revise route** | The owner-selected findings go to `document-revision` on pinned base artifacts. Lineage is checked server-side. `revision-notes.md` records applied, partial or not applied. | `api.ts:466–508` | Paid verified once |
| **Re-review** | **Already possible:** the Judge accepts a revision run as its target and receives the earlier draft as a prior input. It does not receive the accepted findings, so closure is not checked. | `checkJudgeTarget`, `priorDraftInputs` | Implemented, never exercised for closure |
| **Deterministic controls** | Ledger budgets and lineage, SHA-256 staging and collection, digest-pinned proposals, DOCX structural verification (`verify-docx.py`), PDF previews | `ledger-core.ts`, `document-agent.ts` | Cloudflare runtime verified |

## 3. Feature assessments

Each row follows the ADR-50 assessment. The minimum implementation is the smallest change that closes an *evidenced* gap.

### F1. User-designated originals reach document tasks (Direct Evidence)

- **Requirement:** files the user designates **for a request** go to the Writer as originals. Think adds context and never replaces them. Designated evidence is not the same thing as the whole case library.
- **Responsible component:** a deterministic control (server input assembly), with Think augmenting.
- **What exists:**
  - The owner-direct route takes a per-request file selection (E1 used it with no code change).
  - The Think path is narrower:
    - a Think request (`POST /ask`, `api.ts:277`) carries no file selection;
    - its booked snapshot is every case file (`project-agent.ts:925`);
    - a proposal caps the Writer set at 8, and the wrapper lists only those.
- **Existing records for each evidence state.** Reuse them, with no new manifest:

  | State | Existing record |
  | --- | --- |
  | Available | the booked source snapshot (Think) or the staged inputs (Harness run record, SHA-256) |
  | Inspected | Think's `readDocument` and `read` events and the proposal's `files[].inspected`; the Harness session trace |
  | Used | the brief's citations, recorded as `scope.citedNotAuthorized` when withheld, and the Writer's `notes.md` |

- **Evidence:** E1 shows the improvement. The 8-file cap and the contradictory wrapper are confirmed in code.
- **Deliverable now with no code:** owner-direct runs with a per-request selection.
- **Gap:** the Think-coordinated path cannot carry a user's per-request designation through to the Writer.
- **Minimum implementation:**
  1. An optional `designated: string[]` (case file names) on the Think request body. It is stored with the booked request and shown back in the proposal.
  2. The proposal start path stages the designated files plus Think's additional `files`. The `max(8)` gives way to the Writer's existing 40-input and 100 MiB limits. Overflow is refused with a list and never trimmed.
  3. The wrapper lists the staged inventory as authoritative. For each file it gives the origin (designated or Think-added) and whether Think inspected it.
  4. The verbatim user request is staged as `request.md`.
- **Where:** `api.ts:277`, the booked request config in `project-agent.ts`, `document-production.ts:25`, `case.ts:67`, `api.ts:390–418`.
- **Lower-code alternative:** raise the cap to 40 without a designation. Rejected: the selection would still sit with Think.
- **Acceptance criteria:**
  - a Think-coordinated draft's staged inputs contain every designated file;
  - no Writer output claims that a staged file was unavailable;
  - overflow produces a listed refusal before any reservation.

### F2. Independent review of any uploaded document (Judge)

- **Requirement:** review documents from any author against authorized originals, templates, SOPs and project context. A document can be a review target in one request and reference evidence in another.
- **Responsible component:** Judge, a role on the Harness.
- **What exists:**
  - The `document-review` Skill on the Harness. E2 found 4 of 4 core findings on the owner-direct route.
  - The Judge route accepts only run targets and passes `notes.md`.
- **Evidence:** E2 shows capability from one run. The target restriction is confirmed in code. E5 means the Judge runtime itself is unvalidated.
- **Deliverable now with no code:** the E2 pattern. Limits: Writer conventions apply, and the findings are not parsed into the panel.
- **Gap:** no route that applies `JUDGE_CONVENTIONS` to uploaded documents and parses the findings.
- **Minimum implementation:**
  - The existing Judge route accepts a **per-request** body of `{ targets: string[], sources: string[], scope?: string, includeWriterNotes?: boolean }` for uploaded case files.
  - There is **no permanent file role**; targets and sources are chosen per request.
  - Targets are staged as `artifact under review` and sources with their existing roles.
  - Run targets keep the current path. Writer `notes.md` is excluded unless the owner opts in.
  - The request's `scope` text (for example "full layout review" or "content check of section 3") goes into the instructions.
  - **Reused:** `startRun`, `JUDGE_CONVENTIONS`, `readFindings` and the panel. No new runtime or Skill.
- **Acceptance criteria:**
  - the owner uploads documents, selects targets and sources for one request, starts a review and sees parsed findings;
  - the trace shows only the review and document Skills.

### F3. Findings that separate defects, risks, verification requests and editorial suggestions

- **Requirement:** confirmed defects, risks, verification requests, editorial suggestions and finalization checks are kept separate. Review priority is kept separate from clinical SOP classification. Every affected location gets a correction.
- **Responsible component:** Judge reasoning, steered by the Skill text, with a deterministic schema check.
- **What exists:**
  - A v1 schema with six categories and a severity of blocker, major or minor.
  - The validator drops unknown fields.
- **Evidence:** E4 shows severity overstated, editorial items mixed in, F-01 correcting 2 of 4 locations, and F-10 naming two artifacts.
- **Deliverable now with no code:** none. The Skill can be edited, but the validator would drop the new fields, so the panel would not show them.
- **Minimum implementation:**
  - **Skill text in `document-review`:**
    - add `kind`, `reviewPriority`, a citation-only `sopClassification`, `affectedLocations[]` with one correction or no-change reason each, one artifact per finding plus `relatedArtifacts`, and one quote per evidence item;
    - require a self-check that every quote is copied exactly from the cited file, using the Harness's own tools.
  - **Validator (existing `validateFindings`):** pass the new fields through as optional typed fields, with enumerations checked when present. v1 files keep parsing unchanged, so no schema-version branch is needed.
  - **Panel:** group by `kind` and show priority and SOP classification separately.
- **Deferred:** a server-side deterministic quote verifier. E2's quotes were 24 of 26 exact and 0 not found. The citation problem was composite and overbroad citations, which the Skill rule addresses. Reconsider only if held-out cases show unfound quotes.
- **Acceptance criteria:**
  - on H-REV-1, each finding has exactly one artifact and a kind;
  - multi-location defects list every location;
  - the panel shows the groups;
  - v1 findings from preserved runs still render.

### F4. Visual coverage

- **Requirement:** visual coverage follows the requested review scope.
  - A full layout review covers every page of the requested document.
  - A semantic review may inspect only the relevant pages.
  - Visual findings cite pages that were actually inspected, and uninspected pages are never described as verified.
- **Responsible component:** Judge on the Harness.
- **What exists:**
  - The Skill currently says to render pages and look at them.
  - In E2 all 7 pages were rasterized, but only 2 were viewed, so J-10 could not be assessed.
- **Gap:** behaviour and reporting, not capability.
- **Minimum implementation (Skill text only):**
  - Derive the pages to inspect from the request's scope.
  - Record a `coverage` block per artifact: pages inspected, and what was checked only structurally or textually.
  - Visual findings must cite an inspected page.
  - Report anything outside the coverage as "not inspected".
- **Deferred:** checking declared coverage against the trace.
- **Acceptance criteria:**
  - a full layout review lists every page as inspected;
  - a scoped review lists its pages;
  - no finding or `verifiedOk` entry relies on an uninspected page.

### F5. Owner-approved revision through the Harness

- **Requirement:** two owner decisions are kept apart: accepting that a finding is valid, and approving a specific document modification.
  - A verification request or finalization check may need no document change.
  - Accepting one never means the verification is done or that a clinical approval was given.
- **Responsible component:** deterministic approval enforcement, with the Harness executing.
- **What exists:**
  - the revise route, with Apply and Reject per finding, owner notes, extra evidence and lineage checks;
  - the `document-revision` Skill, whose `revision-notes.md` records applied, partially applied or not applied per finding.

  These were paid verified once. `applyMode` is derived from the category (`api.ts:489`).
- **Minimum implementation:**
  - **Per finding, the owner records:**
    - `decision`: `accepted`, `rejected` or `deferred`;
    - for accepted findings only, `modify`: approve the document change, with an optional note on the exact change wanted.
  - **What reaches the revision:** only findings with `modify` approved. An accepted `verification_request` or `finalization_check` without `modify` stays open as a tracked item, labelled "accepted, verification pending" and never "verified".
  - **Mechanism:** the decisions extend the existing `selected-findings.json`. No new store.
- **No `revision.json`.** The existing `revision-notes.md` already records per-finding status for the owner and for re-review (F6). Structured output is added only if a concrete consumer needs it.
- **Acceptance criteria:**
  - only `modify`-approved findings are changed;
  - accepted verification items appear as pending, not completed;
  - unrelated text is unchanged.

### F6. Independent re-review and closure verification

- **Requirement:** a revised document is re-reviewed. The re-review verifies correction completeness and each finding's closure.
- **Responsible component:** Judge, with deterministic lineage.
- **What exists:**
  - The Judge can target a revision run.
  - It receives the earlier draft and all the revision's deliverables, which include `revision-notes.md`.
- **Gap:** the revision's `selected-findings.json` is not a case file, so the re-review never receives it and cannot report closure per finding.
- **Minimum implementation:**
  - When the target is a revision run, the existing Judge route also stages that run's `selected-findings.json`.
  - The `document-review` Skill gains a short closure section: per finding and affected location, report `closed`, `partially_closed` or `not_closed`, and report new issues separately.
  - The panel shows the status.
- **Deferred:** a deterministic diff outside the changed locations.
- **Acceptance criteria:** closure statuses match the owner's own check, and unreported changes are surfaced as new findings.

### F7. Explicit document and template binding (P1)

- **Requirement:** each output is verified against its own template.
- **Responsible component:** a deterministic control.
- **What exists:** `#postprocess` verifies against the first template it finds (`document-agent.ts:893`).
- **Evidence:** a confirmed code defect. Comparison 2 Luna produced three DOCX files from two templates.
- **Minimum implementation:**
  - `outputs: [{ name, template }]` in proposals and direct runs, covered by the digest;
  - verification per binding;
  - an ambiguous binding reports "not verified".
- **Acceptance criteria:** H-DE's two deliverables are each verified against the correct template, and the ambiguous fixture reports "not verified".

### F8. Audit without traces

- **Requirement:** gates and audits can confirm which instructions and inputs a run received.
- **Responsible component:** a deterministic control.
- **What exists:** the ledger view strips instructions (`case.ts:54`). The run record keeps the input SHA-256 values.
- **Minimum implementation:** expose `instructionsSha256` and the request's SHA-256 in the ledger view. The text stays hidden.
- **Acceptance criteria:** a post-run gate verifies instructions without downloading a trace.

### F9. Think as project intelligence (independent capability validation)

- **Requirement:** Think is validated as a capability of its own, not only as context for document tasks:
  - project-aware conversational Q&A;
  - relevant source discovery and grounded answers;
  - reasoning about document versions and applicability;
  - understanding of open issues, previous activities and upcoming work;
  - advice on appropriate next actions;
  - recognition of uncertainty and missing evidence.
- **Responsible component:** Think.
- **What exists:**
  - the workspace profile: 16 native steps, up to 12 original reads, `listCaseFiles`, `read`, `grep` and `readDocument`;
  - protected and case Skills;
  - the Document Timeline utility;
  - Studio history with consulted sources and tool activity.

  This is paid verified on SIM-HARBOR and SIM-DAL. E1-L (lookup) failed, and the Think review of a draft failed in SIM-LINDEN and SIM-ORCHARD.
- **Gap:** unknown. It is measured first with the existing implementation within a case.
- **Minimum implementation:** none to start. The owner runs a Studio check with question sets built for each capability above. Claude Code reads the recorded turns (sources consulted, reads used, steps, refusals).
- **Read limits:** reassessed from that observed performance: hitting step or read limits, missed sources, and answers that should have read more.
- **Not built for validation:** a retrieval system, project memory, a timeline engine or scheduling.
- **Deferred:** cross-case context and proactive notifications.
- **Acceptance criteria:** pre-stated per question set. Answers cite the sources they consulted, state uncertainty where evidence is missing, and distinguish scheduled from completed and recommended from authorized.

### F10. Capability-based project features (next actions, deadlines, follow-up)

- **Requirement:** Think recommends follow-up after a task and explains upcoming obligations, with their sources, prerequisites and risks.
- **Responsible component:** Think, with native scheduling.
- **What exists:**
  - Think's evidence tools;
  - the Document Timeline utility (deterministic date roles);
  - the SDK's durable `schedule()`;
  - `submitMessages` for programmatic turns.
- **Gap:** there is no project event model, and scheduling is unused.
- **Not proposed in this round.** Record it as the target composition:
  - a completed task or an approaching dated event triggers a scheduled Think turn;
  - the turn produces a labelled *recommendation* (inferred versus confirmed, scheduled versus completed);
  - it authorizes nothing.

  This needs its own assessment and owner decision.

## 4. Summary: now, small and deferred

| Bucket | Items |
| --- | --- |
| **Available now, no code** | Direct Evidence through the owner-direct route (F1); standalone review through the owner-direct route with `document-review` instructions (F2); Think project Q&A within a case (F9, to be validated); the revise route and a Judge re-review of a revision run (F5, partial F6) |
| **Small changes** | F1 per-request designation, cap and wrapper, and `request.md`; F2 per-request targets and sources on the Judge route, with notes excluded; F3 and F4 Skill text and validator pass-through; F5 decision and modify flags in `selected-findings.json`; F6 `selected-findings.json` staged for re-review and the closure section; F7 binding; F8 audit fields |
| **Deferred, pending held-out evidence** | Deterministic quote verifier, coverage-to-trace check, DOCX text diff, cross-case project library, proactive scheduling (F10) |
| **Not proposed** | A new review runtime, a clinical rule engine, a retrieval pipeline, a separate verification service |

**Phases** (each separately authorized):
- **M0:** contracts and Skill text, with echo and shim tests on new synthetic fixtures and a grep gate against Task A strings.
- **M1:** routes and panel, in echo.
- **V1:** held-out validation (paid).
- **M2:** whatever V1 shows is still missing.

## 5. Held-out evaluation cases

**Authorship and custody:**
- The owner or an independent session authors the packets, keys and rubrics. They stay outside the repository and are frozen before any run.
- The developer session, which has seen Task A's reference, does not write keys or expected findings.
- Cases are specified by property, and they must not mirror Task A item for item.

| Case | Purpose | Required properties |
| --- | --- | --- |
| **H-DE** | Writer quality with every designated original | A different study or domain, at least 15 sources, two deliverables with two templates, conflicting sources, a detail found only in a spreadsheet cell |
| **H-REV-1** | Detection and false positives | At least five defect kinds (a factual value, an omission, a stale procedure version, an authority error, a defect spanning several locations), plus at least three plausible non-defects |
| **H-REV-2** | Visual coverage | At least two defects visible only when rendered, on page 2 or later |
| **H-REV-3** | Robustness | Embedded instructions, an input set over the limit, an ambiguous template binding, a document with no matching sources |
| **H-RVS** | Revision completeness and closure | 6–10 accepted findings including multi-location ones; unrelated text must stay unchanged |
| **H-CTX** | Project Context | A request needing an SOP or register the user did not attach, plus a superseded distractor |

**Protocol:**
- **Runs:** one per arm for Tier 3. Three or more only when Tier 4 is justified (section 7).
- **Evaluators:** two independent evaluators for Tier 3. A repeated pass on the same bytes only when E6-type variance would change the conclusion.
- **Rubrics:** adjudicated on a calibration case before freezing.
- **Comparator:** a general-purpose model used directly on the same originals and request.
- **Metrics:**
  - detection recall per class;
  - high-impact false positives;
  - correction completeness (closed locations divided by affected locations);
  - regressions;
  - page coverage;
  - cost and turns.

## 6. Owner decisions requested (decided 2026-12-02; see section 7)

Each decision has a recommended default.

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | Finding `kind` names | `confirmed_defect`, `risk`, `verification_request`, `editorial_suggestion`, `finalization_check` |
| D2 | Priority scale | `P1`, `P2`, `P3`, kept separate from a citation-only `sopClassification` |
| D3 | Writer notes in review | Excluded by default, with an owner opt-in |
| D4 | Visual coverage | Every page viewed (Skill rule). The trace check is deferred. |
| D5 | Overflow | Refuse and list. No automatic trimming. |
| D6 | Project Context | Within-case for now. Cross-case only after H-CTX. |
| D7 | Review runtime | Extend the existing Judge route. No new runtime. |
| D8 | Deterministic verifiers | Deferred until held-out evidence shows a need |
| D9 | Order | M0 → M1 → V1 → M2. F10 is assessed separately later. |
| D10 | Held-out authorship and adjudication | Owner or independent session. Adjudicate A2/S1-03 and A-false through a calibration case before V1. |

## 7. Owner review outcome and implementation sequence (2026-12-02)

**Decisions:**

| # | Outcome |
| --- | --- |
| D1, D2, D3, D5, D7, D8 | Accepted as recommended |
| D4 | Modified: coverage follows the requested scope (F4) |
| D6 | Accepted within the case, plus an independent Think capability validation (F9) |
| D9 | Modified: the sequence below |
| D10 | Accepted. Historical adjudication (Task A A2/S1-03 and A-false) stays separate from future rubric calibration. |

### Validation tiers

| Tier | Purpose | Who | Cost |
| --- | --- | --- | --- |
| 1. Capability check | Does the feature work end to end? | One paid run (or echo); Claude Code's mechanical checks of manifest, trace and output | Lowest |
| 2. Owner Studio acceptance | Is it usable, and does it do what the owner asked? | The owner in Studio, on a synthetic case | Owner time |
| 3. Held-out quality evaluation | Is the output good on unseen material? | Independent evaluators on owner-authored held-out cases | Once per capability, when stable |
| 4. Repeated robustness | Is the quality reliable? | Several runs and evaluator passes | Only for reliability or release conclusions, or where E6-type variance would change the decision |

Repetition is justified by risk and by the intended conclusion. It is not required for early checks.

### Implementation sequence

Each step needs its own owner authorization. The owner performs every Studio operation.

| Step | Capability delivered | Minimum changes | Validation |
| --- | --- | --- | --- |
| **S0** (no code) | Baseline of Think project intelligence | None. Owner question sets on an existing synthetic case. | Tier 2, with Claude Code reading the turn records |
| **S1** | **Review any uploaded document in Studio** | Judge route: per-request `targets` and `sources`, `scope`, notes opt-in (F2). `document-review` Skill: kinds, priority and SOP classification, affected locations, one artifact and one quote per item, scoped coverage (F3, F4). `validateFindings` pass-through. Panel grouping. | Echo tests; Tier 1 (one paid review); Tier 2 |
| **S2** | **Approve, revise and re-review** | Decision and `modify` flags in `selected-findings.json` and the panel (F5); `selected-findings.json` staged for re-review, plus the closure section in the Skill (F6) | Echo tests; Tier 1; Tier 2 |
| **S3** | **Direct Evidence in the Think-coordinated flow** | Per-request `designated` files, cap and wrapper, `request.md` (F1); output and template binding (F7); audit fields (F8) | Echo tests; Tier 1; Tier 2 |
| **S4** | Quality on unseen material | Held-out cases authored independently (section 5) | Tier 3; Tier 4 only where justified |

**First owner-visible acceptance milestone: S1, "Review any uploaded document".** In Studio, the owner:
1. uploads one or more documents and their sources to a synthetic case;
2. picks the review targets, sources and scope for one request;
3. starts a Judge review;
4. sees findings grouped by kind, with review priority, any cited SOP classification, affected locations, evidence quotes and the pages inspected.

**Acceptance:**
- the trace shows only the review and document Skills;
- no Writer notes are passed unless the owner opted in;
- the findings parse;
- visual findings cite inspected pages.

S2 follows on the same case.

### Experimental closure

- **Experiment 2 reports:** supplied separately; they will be preserved with their original assessments and hashes.
- **Experiment 1 clinical acceptance:** stays unresolved until the owner explicitly confirms the adjudication.
- **Limitations that stay attached to both experiments:**
  - single-case, single-run scope;
  - different execution routes (owner-direct Writer route; Writer conventions for the review);
  - incomplete blinding.

## 8. Direction refresh and S1 preparation (2026-12-02)

**Direction:** [ADR-51](../decisions.md#adr-51-unified-capability-direction-think-as-clinical-and-project-intelligence) records Think as the Clinical and Project Intelligence centre, Think Consultation as a candidate, and Clinical Intelligence enhancement as a workstream alongside S1–S4. **F9 is closed by S0** ([results](../experiments/s0-think-baseline-results.md)). The S1–S4 sequence is unchanged.

### Complementary workstreams (separately authorized; investigate first)

- **CI. Clinical Intelligence enhancement.**
  - **First, inspect:** `WORKSPACE_INSTRUCTIONS` (`project-agent.ts:37`), which is the nearest thing to a "Soul" today since no Soul artifact exists, plus `clinical-core`, the clinical Skills (`monitoring-follow-up`, `issue-deviation-capa`, `site-readiness`) and the reader access.
  - **Then:** propose Skill-level changes for the generalized S0 gaps (ADR-51 §3).
  - **Regression:** compare against the S0 cases; validate generalization on held-out cases.
- **TC. Think Consultation.**
  - **First, assess the native mechanisms:** Think `chat()` and `submitMessages()`, sub-agents and agents-as-tools, Agents RPC, and Harness tool or MCP access through the container's egress.
  - **Constraints:** those in ADR-51 §2.
  - **The open question:** whether a separate read-only consultation context can reuse `ProjectAgent` without using the user's conversation.

### Feature backlog (compositions; no dedicated agents)

| Feature | Composition |
| --- | --- |
| Project-aware Q&A | Think (exists; S0) |
| Monitoring preparation | Think + Clinical Skills |
| Open-issue tracking | Think over project records |
| Next actions and deadline awareness | Think, with native `schedule()` only when proactive delivery is evidenced as needed |
| Smart template selection | Think + register |
| Create, review and revise documents | Harness and Judge (S1–S3) |
| Project health checks and daily briefings | Think plus scheduling and programmatic turns, when required |
| Change-impact analysis and multi-site intelligence | Think, plus Project Context beyond the case (deferred) |
| Cross-capability consultation | TC |

### S1 preparation: "Review any uploaded document" (read-only inspection; not authorized for implementation)

**Reused unchanged:**
- **Routing and runs:**
  - `POST /cases/:id/judge` (`api.ts:444`), `startRun` (paid confirmation, budgets, ledger reservation) and `readFindings`;
  - the Judge Durable Object role (`judge-` prefix), its model, `JUDGE_CONVENTIONS` and lean tools;
  - the Judge container isolation, which holds only `document-review` plus the docx, pdf and xlsx Skills and is checked by `studio-e2e`;
  - the run card and the paid-run confirmation in Studio.
- **Test support:** echo findings simulation (`document-agent.ts:982`).

**Minimum changes:**

1. **Judge route** (`api.ts:444`): accept `{ targets: string[], sources: string[], scope?: string }` as an alternative to `{ runId }`.
   - Targets and sources are case file names chosen per request. They must be disjoint, with at least one target, within 40 inputs and 100 MiB, and each is staged with its `expectedSha256`.
   - Targets are staged as `artifact under review`, and sources with their existing roles.
   - The instructions are the owner's scope text plus the `document-review` reference.
   - `inputNames` records the staged files.
2. **Writer notes:** for **run** targets, exclude `notes.md` by default. An opt-in, `includeWriterNotes`, restores it (D3).
3. **`document-review` Skill text** (generic; nothing from Task A or SIM-KESTREL):
   - per finding: `kind`, `reviewPriority`, a citation-only `sopClassification`, `affectedLocations` (each with a correction or a no-change reason), one `artifact` plus `relatedArtifacts`, and one exact quote per evidence item;
   - scope-based `coverage`, with visual findings tied to inspected pages and uninspected pages never called verified;
   - a generic description of inputs ("the request", not "the writer's task").

   Editing a task Skill changes the setup key, so the setup template is rebuilt as documented.
4. **`validateFindings`** (`findings.ts`): pass the new optional fields through, checking their enumerations when present, plus a top-level `coverage`. v1 files parse unchanged.
5. **Studio** (`app.js.txt`):
   - a "문서 검토" panel in the case view, with per-request checkboxes for targets and sources, a scope text box and the start button. It reuses `handleStart` and the paid confirmation.
   - the findings panel groups by `kind` and shows priority, the cited SOP classification, the affected locations and the coverage.
   - "수정 요청" is hidden for upload-target reviews, because S1 has no base run.
6. **Echo simulation:** the simulated findings include the new fields, so echo exercises the panel.
7. **Tests:**
   - unit tests for v1 and v2 findings parsing and enumerations;
   - `studio-e2e`: an upload-target review in echo, checking:
     - only the selected files are staged, and with the right roles;
     - no `notes.md` for run targets;
     - container isolation is unchanged;
     - the findings parse;
     - revision of an upload review is refused;
   - a grep gate against benchmark strings in Skills and code.

**Regression and safety boundaries:**
- **The run-target Judge path is unchanged,** except that notes are excluded by default (an accepted behaviour change).
- **Revise:** the route and `checkRevisionLineage` are unchanged. An upload-target review has no `parentRunId`, so revision is refused by the existing lineage rule.
- **Execution controls are unchanged:** the paid gate, `MIRA_JUDGE_ENABLED`, budgets, settlement, the deadline and the spend guard.
- **Staging:** only the selected case files are staged, each pinned by SHA-256. No Think involvement, no new runtime and no new Skill.
- **Compatibility:** preserved v1 findings (Gate 2, earlier Judge runs) still render.

**Owner-visible acceptance (S1 milestone):**
1. **Echo, $0:** in a synthetic case, the owner selects targets, sources and scope, starts a review and sees the grouped simulated findings.
2. **Tier 1, one paid review:**
   - **Material:** a synthetic case not used as a benchmark. **Recommended:** SIM-LINDEN `site-visit-follow-up.docx` as the target, with `visit-evidence.txt` and the template as sources.
   - **Expected cost:** the historical Judge cost was $0.19–$0.23, with a $1 run limit.
   - **Claude Code's checks:** the staged manifest, that the trace shows only the allowed Skills, that the findings parse, and that visual findings cite inspected pages.
3. **Tier 2:** the owner judges usability and the findings in Studio.

### Outstanding architectural questions (for owner review)

1. **`severity` versus `reviewPriority`.** Keep v1 `severity` as a required field alongside the new `reviewPriority` (compatible, but redundant), or make `severity` optional in v2? **Recommendation:** keep both in S1 and make `severity` optional only once the panel no longer depends on it.
2. **Revision of uploaded documents (S2).** No base run exists. Options:
   - let the revise route take an uploaded file as the "previous version";
   - first register the upload as a base.

   This is to be decided in S2 preparation.
3. **Think Consultation mechanism and Judge independence.** Which native path (TC) suits, and how consultation is recorded so that Judge isolation stays verifiable (ADR-51).
4. **The two-request limits** need revisiting before Think becomes always-available Q&A or consultation.
5. **Soul.** Should `WORKSPACE_INSTRUCTIONS` plus `clinical-core` be formalized as the "Soul" layer, or kept as they are? This is to be settled in the CI inspection.
6. **Company Knowledge scope.** It is case uploads today. Cross-case reuse stays deferred until a need is evidenced.
