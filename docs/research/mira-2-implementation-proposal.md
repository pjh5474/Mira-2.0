# Mira 2.0 implementation proposal: evidence, review and revision

**Status (2026-12-03):** S1 is in qualified closure. [Section 9](#9-evidence-based-roadmap-refresh-2026-12-03) refreshes the roadmap, and sections [10](#10-s2-proposal-approve-revise-and-re-review-2026-12-03) and [11](#11-s2-acceptance-criteria-and-evaluation-plan-proposed) propose S2. Both are for owner review and **not authorized**.

**Original status:** proposed for owner review on 2026-12-02. **Not adopted, not authorized.** Revised the same day under [ADR-50](../decisions.md#adr-50-native-capability-first-and-capability-based-architecture), Native Capability First. Every feature now has a capability assessment that separates what existing functionality delivers from the remaining gaps. **Second revision, same day:** it applies the owner's decisions D1–D10 and the required adjustments. See [section 7](#7-owner-review-outcome-and-implementation-sequence-2026-12-02).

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

## 9. Evidence-based roadmap refresh (2026-12-03)

**Status:** proposed for owner review. **Not adopted, not authorized.** Read-only investigation of the repository, records and code at `53c42dc`.

**Inputs to the refresh:**
- Experiments 1 and 2 ([results](../experiments/taska-direct-evidence-review-01-results.md));
- S0 ([results](../experiments/s0-think-baseline-results.md));
- S1 qualified closure ([record](../experiments/s1-standalone-review-acceptance.md#s1-closure-qualified-closure-owner-decision-2026-12-03));
- ADR-50 and ADR-51 with its amendment;
- the owner's direction of 2026-12-03, **capability sufficiency over premature perfection**.

**Applying that direction:**
- **When to move on:** a limitation that future Clinical Intelligence, Company Knowledge, Project Context or Think Consultation can plausibly address is documented with a reassessment point, and work moves on.
- **What is not moved on:** integrity, authorization, safety and user-control problems.
- **What a plausible future improvement is not:** evidence that a deficiency is resolved.

### 9.1 Where capabilities stand

| Class | Items (evidence) |
| --- | --- |
| **Demonstrated** (bounded synthetic cases; not held-out) | <ul><li>**Writer:**<ul><li>Harness document production with template preservation and editable DOCX (SIM-LINDEN, Task A comparison 2);</li><li>Direct Evidence on the owner-direct route (Experiment 1, E1): the evidence-access defects were removed; clinical acceptance is unresolved pending adjudication.</li></ul></li><li>**Judge:**<ul><li>standalone review of uploaded documents with per-request targets, sources and scope;</li><li>typed findings;</li><li>source comparison with exact quotations;</li><li>actual multi-page visual inspection;</li><li>detection of planted visual and factual defects (S1, qualified).</li></ul></li><li>**Execution controls:** paired accounting, digest pinning, echo/live mode control and restoration (every paid envelope).</li><li>**Think:** project Q&A within a case, with no evidence-access failure (S0, qualified).</li><li>**Skills:** owner-approved agent-authored Skills (live PASS).</li></ul> |
| **Partially demonstrated** | <ul><li>Owner-directed revision of a Writer run: one formatting revision (SIM-LINDEN).</li><li>The revise route with selected findings: paid verified once (Gate 2).</li><li>Re-review of a revision run: implemented but never exercised for closure.</li><li>Think version and applicability reasoning (S0 A2/C2 gaps).</li><li>Think deadline and obligation synthesis (S0 C1 gaps).</li></ul> |
| **Confirmed deficiencies** | <ul><li>Uploaded-document reviews cannot be revised.</li><li>Approval cannot express accept-without-modify or deferral, and cannot approve part of a finding.</li><li>Re-review does not receive the owner's decisions, so it cannot report closure.</li><li>The Think-coordinated path cannot carry user-designated evidence (8-file cap; F1).</li><li>Verification uses the first template (F7).</li><li>The Judge's evidence-status classification: unsupported claims are labelled `confirmed_defect` (SIM-ALDER criterion 8, A-Q1, A-Q2).</li><li>Finding granularity: issues are bundled (A-Q3).</li><li>Think synthesis: merged deviations, event conflation, missed duties (S0).</li><li>Think review of drafts (SIM-LINDEN Think review, SIM-ORCHARD: FAIL).</li></ul> |
| **Architectural hypotheses** (ADR-51 candidates) | <ul><li>Think Consultation from Writer, Judge and Revision.</li><li>A Soul layer formalizing `WORKSPACE_INSTRUCTIONS` and `clinical-core`.</li><li>Company Knowledge as a controlled SOP and Working File layer.</li><li>Conversation-scoped Think identity, with private memory kept separate from shared project and site context.</li><li>Composition through sub-agents, scheduling and workflows.</li></ul> |
| **Deferred product features** | <ul><li>Proactive next actions and scheduling (F10).</li><li>Living Status Report, project health checks, multi-site intelligence.</li><li>NAS and external sources; K2 Streams and Basin.</li><li>Communication Intelligence; IRB Watch integration.</li><li>Cross-case project library.</li><li>Deterministic quote, coverage and diff verifiers (D8).</li></ul> |
| **Operational and product-readiness requirements** (before multi-user use) | <ul><li>Authentication and authorization per user and role.</li><li>Context and data isolation (tenant, project, site, conversation).</li><li>Concurrency and load: think-rt load sensitivity; the two-request experimental limits.</li><li>Role-specific paid controls: the shared paid switch.</li><li>Failure handling: I2 detection at the 20-minute stage deadline; attributed container compute unknown.</li><li>Cost controls beyond per-case estimates.</li><li>Clinical-data governance: synthetic data only today.</li><li>A user-facing UI: Studio stays a development and validation environment.</li></ul> |

**Preserved, not resolved here:**
- **Experiment 1:** the evaluator disagreements on A2, S1-03 and A-false remain open, so clinical acceptance stays unresolved until the owner adjudicates.
- **Experiment 2:** the two complete reports have still not been supplied for preservation.

### 9.2 Classifying the open observations

| Class | Observations | Disposition |
| --- | --- | --- |
| **1. Fundamental capability gaps** (the intended workflow cannot be done) | <ul><li>No revision of uploaded documents.</li><li>No closure reporting on re-review.</li><li>The Think path cannot honour designated evidence.</li></ul> | <ul><li>The first two go in **S2**.</li><li>The third goes in **S3**.</li></ul> |
| **2. Integrity, authorization, safety or user control** (correct now or within the milestone that touches it) | <ul><li>The approval mechanism cannot express exact owner intent: modify is implied by Apply; `applyMode` is derived from the legacy `category`, not from an owner decision; partial approval of bundled findings is impossible (F-05).</li><li>In re-review, `revision-notes.md` is staged as an "artifact under review" (role confusion, and potential anchoring).</li><li>Verification against the wrong template (F7).</li><li>Before multi-user use: the shared paid switch, concurrency, I2 detection delay.</li></ul> | <ul><li>Approval, re-review roles and inputs: **S2**.</li><li>F7: **S3** (or S2 if its cases need two templates; decision O-6).</li><li>Operational items: the **readiness milestone**.</li></ul> |
| **3. General reasoning deficiencies** (likely to remain after integration) | <ul><li>Evidence status: supported, contradicted or not established (A-Q1, A-Q2).</li><li>Finding decomposition (A-Q3).</li><li>Think synthesis: merged issues, event types (S0).</li></ul> | <ul><li>**S2 touches the review Skill anyway** (closure section), and closure reporting needs the same three-way vocabulary. So one generic definition of the evidence status and one decomposition rule are proposed there (O-3).</li><li>Think synthesis goes to the CI workstream.</li><li>All of these are reassessed in the integrated system.</li></ul> |
| **4. Knowledge and context limitations** (reassess after CI, CK and TC are available) | <ul><li>Procedural claims made without a procedure (Q1, Q2).</li><li>Priority and severity not grounded in procedure (F-01 "major").</li><li>Limitations not separating record consistency from the underlying records (Q3, A-Q5).</li><li>S0 missed duties and deadlines from procedures.</li><li>Experiment 1 A3-authority.</li><li>SIM-KESTREL company-knowledge use.</li></ul> | **Documented, not tuned.** Reassessment point: the integrated evaluation (9.4, I-E). |
| **5. Minor quality observations** (do not delay progress) | <ul><li>A-Q4: location precision.</li><li>Q4: the unnecessary "unnumbered" caveat.</li><li>Q6: `findings.md` fidelity, improved in SIM-ALDER.</li><li>F-03's extra correction.</li><li>Docx Skill not invoked, and its validation script not run (Q5, A-Q6). **Not mitigated for reviews:** a Judge run's deliverables are only `findings.json` and `findings.md`, so the deterministic `verify-docx.py` (which runs the docx Skill's `validate.py`) never applies to the reviewed target. Neither Judge run has a `verification` block, so target validation was not performed in 2 of 2 runs. The deterministic check does apply to S2 **revision** outputs, because they are DOCX deliverables, when a template is staged.</li><li>Render-check script portability.</li></ul> | Recorded; reassessed opportunistically |

### 9.3 Priorities and dependencies

| Item | Depends on | Unblocks | Assessment |
| --- | --- | --- | --- |
| **S2**: approve, revise, re-review | S1 (done); existing revise route | The ADR-49 core Document Review loop; S4 review/revision cases | **Highest.** Closes class 1 and 2 gaps in a workflow that already half-exists. Mostly reuse. |
| **S3**: Direct Evidence in the Think flow, plus F7 and F8 | The CI/TC investigation, for Think's role in evidence selection (ADR-48, under investigation) | Think-coordinated document production | Implementing it before Think's role is settled risks rework. Direct Evidence already works on the owner-direct route, so this is not blocking. |
| **CI**: Clinical Intelligence (Soul, Clinical Skills) | Inspection only, to start | Class 4 reassessment; TC usefulness | Most class 4 items depend on it. Starts with **read-only investigation in parallel with S2**. |
| **CK**: Company Knowledge | CI layering; identity and scope (data isolation) | Procedure-grounded review and Think advice | Investigate the design with CI. Build only a minimal controlled layer over existing case uploads and registers. AI Search stays research only. |
| **TC**: Think Consultation | CI and CK content to consult; identity and context scope; Judge-independence design | Writer, Judge and Revision access to procedural guidance | Native mechanisms (`chat()`, `submitMessages`, sub-agents, RPC, MCP) are assessed in parallel with S2. Without CI and CK content, consultation has little to offer. |
| **Identity**: agent identity, context scope, memory | — | TC (whose context answers); multi-user isolation | **The design must precede TC and multi-user use.** Investigate with TC. |
| **S4**: held-out validation | An integrated system worth measuring; independent authorship | Quality claims; the internal demo | Measuring isolated components now and again after integration doubles the cost, so S4 is run on the integrated system. |
| **Readiness**: productization and internal demo | S4; operational requirements (9.1) | CRA testing | Last. The UI is planned after capability and operational readiness. |

**Options considered:**
- **(A) The current order, S2 → S3 → S4, with CI and TC "alongside".** Rejected as written: S4 would measure a pre-integration system, and S3 would fix Think's evidence role before the CI/TC design.
- **(B) CI, CK and TC first, then S2 and S3.** Rejected: it delays the user-control and workflow gaps (class 1 and 2) that S2 closes with mostly existing code, and the core review loop would stay half-built.
- **(C, recommended) S2 implementation, with the CI/CK/TC/identity investigation in parallel (read-only), then a decision gate, then integration, then S3 aligned to it, then integrated evaluation and S4.**
  - **Why:** it completes the core loop now, and it settles the architecture before the components that depend on it.
  - **Trade-off:** S3 slips behind the architecture decision. That is acceptable, because the owner-direct route already delivers Direct Evidence.

### 9.4 Recommended sequence and exit criteria

Each step is separately authorized.

| Step | Content | Exit criteria (sufficiency, not perfection) |
| --- | --- | --- |
| **S2** | Section 10 | <ul><li>**Deterministic checks pass:** approval semantics, lineage, input roles, integrity.</li><li>**One Tier-1 paid loop** (review → decisions → revision → re-review) per S2 case.</li><li>No unapproved document change.</li><li>Approved changes are made, or reported as not made.</li><li>Closure reporting matches the owner's decisions.</li><li>**Not blocking:** reasoning-quality observations, which are recorded and reassessed in I-E.</li></ul> |
| **R-CI** (parallel with S2; read-only) | The investigation: CI layering (Soul, Clinical Skills), the CK model, TC native mechanisms, identity, context scope and memory | <ul><li>A written design note with a feature assessment (ADR-50) for each candidate.</li><li>An owner decision on what to build.</li></ul> |
| **I1**: minimal integration | Whatever R-CI justifies, for example generic Soul guidance, a controlled CK layer, one consultation path with verifiable Judge independence | <ul><li>**Technical:** isolation, pinning, lineage, bounded cost.</li><li>**Comparison:** with and without consultation on fresh cases (ADR-51 §5).</li></ul> |
| **S3** | Direct Evidence in the Think flow (F1), aligned to the I1 roles; F7; F8 | As in section 4, plus the evidence roles the I1 design requires |
| **I-E**: integrated reassessment | Re-measure the preserved class 3 and 4 observations on **fresh** cases (never SIM-ALDER or SIM-LINDEN tuning) | Per observation: resolved, improved or remaining. Only the remaining ones become improvement targets. |
| **S4** | Held-out validation of the integrated system (section 5, independent authorship) | Tier 3; Tier 4 only where justified |
| **Readiness** | The operational requirements in 9.1, then the product UI and the internal demo | Verified before any multi-user use |

**Explicitly deferred:** F10 proactive features, Living Status Report, NAS, K2 Streams, Basin, cross-case library, the deterministic verifiers (D8), and Studio UX work.

### 9.5 Clinical Intelligence and Company Knowledge, revisited with SIM-LINDEN and SIM-ALDER

**Four layers, kept distinct:**

| Layer | What it is | Observations it bears on |
| --- | --- | --- |
| General clinical and CRA workflow knowledge | Soul and Clinical Skills | <ul><li>Severity and priority grounding (F-01 "major").</li><li>S0 synthesis guidance.</li></ul> |
| Controlled company SOP and Working File knowledge | Company Knowledge | <ul><li>Q1 and Q2: procedural claims made without a procedure.</li><li>Approval and signature requirements.</li><li>Training-documentation requirements.</li></ul> |
| Study- and site-specific context | Project Context | F-04: who is responsible for follow-up, and how (SOP plus study context) |
| Evidence of actual events | Case records, visit records, registers | A-Q5: consistency with the supplied record is not verification of the underlying records |

**The principle:** knowing a procedural requirement does not establish that the corresponding event occurred.
- Think may supply procedural guidance, for example "the procedure requires training records to be reviewed before stating completion".
- That guidance can justify a documentation finding that cites the requirement.
- It can never establish whether staff were trained.
- Consultation output is advisory and enters a run as a labelled input, never as evidence.
- The Judge still decides from the documents (ADR-51 §2).
- Writer, Judge and Revision keep their responsibilities. Think supplies knowledge and context, and does not review or revise.

**Would a limited CK or TC investigation materially improve the next evaluation?**
- **Yes, for class 4:**
  - Q1 and Q2;
  - the grounding of severity and priority;
  - the F-04 responsibility question;
  - possibly A-Q5, through a limitation template from the procedure.
- **No, for class 3:**
  - A-Q1 and A-Q2 (supported, contradicted or not established);
  - A-Q3 (decomposition).

  These are reasoning issues that knowledge does not fix. That is also why O-3 puts one generic evidence-status definition into S2, instead of waiting for integration.
- **Hence:** R-CI is investigated in parallel with S2, and integration comes before S3 and before the integrated reassessment.

### 9.x Cross-cutting capability: Interactive Task Resolution (planned)

**Planned cross-cutting capability: Interactive Task Resolution (recorded 2026-12-04; not implemented, not a separate milestone).** Inspired by the interview-me skill. Mira asks the user instead of guessing, and keeps working without holding a container while it waits:
- clarifies ambiguous intent proactively; identifies missing information and necessary documents;
- asks when evidence conflicts or an authorized decision is required, before, during and after document execution;
- Think is the primary user-facing communication layer; Writer and Judge raise structured information requests that Think relays;
- persistent task state with safe resume after the user responds, with no idle execution container retained;
- keeps user-provided assertions, source-supported facts and authorized decisions distinct (ADR-53 epistemic states);
- asks nothing the available evidence already resolves, and may produce a partial draft with explicit unresolved items.
Placement: initial clarification capabilities during Clinical Intelligence Integration; evaluation during S4; persistent interaction workflows during Product Foundation. It composes existing capabilities (Think, Studio case state, the approval and findings records, run lifecycle) under ADR-50; no change to authorization, budget or accounting boundaries. Detail and open questions belong in the owner's later design review, not here.

### 9.y Cross-cutting capability: Document Intelligence Infrastructure & Enterprise Connectivity (planned)

**Planned cross-cutting capability: Document Intelligence Infrastructure & Enterprise Connectivity (recorded 2026-12-04; planning only, not implemented, not a separate milestone).** Direction for how Mira holds and uses a company's documents. It extends ADR-53 (Document and Version, Project Record and Site entities; epistemic states stay distinct) and ADR-50; it selects no database, vector-search technology or connector implementation.
- **Canonical Document Registry** independent of customer folder structures; a document is identified by registry identity and version, not by path.
- **Record systems:** existing company repositories remain the authoritative record systems initially; Mira does not replace them.
- **Hybrid ingestion:** manual uploads and repository connectors. Inbound synchronization is automatic; outbound filing to a repository happens only when explicitly authorized.
- **Immutable versions and provenance:** every document version is immutable; execution inputs are pinned to versions (digests) and keep source provenance.
- **Applicability:** per-Study and per-Site document applicability with effective dates (for example a superseded manual versus a governing amendment).
- **Pre-task freshness checks** against the source repository, resolved through Interactive Task Resolution when a newer or conflicting version appears.
- **Retrieval:** metadata-first (study, site, document type, version, effective date); RAG is a complementary discovery mechanism, never the authority for applicability.
- **Governance:** tenant isolation, access revocation that propagates to synchronized copies, synchronization conflict handling, and retention policies.
- **Initial integration:** a read-only NAS connector for the internal pilot. **IRB Watch** supplies institutional regulation and template updates into the same registry.
Placement follows the existing roadmap: no change to S3 or S4 acceptance; registry design and the read-only NAS connector are considered with Clinical Intelligence Integration and Product Foundation, after the owner's design review. Real clinical data still requires the ADR-53 prerequisites (network isolation, identity and access controls, conversation lifecycle controls).

### 9.z Cross-cutting capability: Evidence Intelligence & Source Traceability (planned)

**Planned cross-cutting capability: Evidence Intelligence & Source Traceability (recorded 2026-12-04; planning only, not implemented, not a separate milestone or agent).** Users should be able to understand and independently verify the evidence behind Think responses, task proposals, Writer outputs and Judge findings. It composes existing capabilities under ADR-50 and ADR-53 and the planned Canonical Document Registry, Enterprise Connectivity and Interactive Task Resolution; it adds no agent.
- **Claim-level citations,** not document-level reference lists alone.
- **Source identity:** document identity, version, digest and original location for every cited source.
- **Precise locations by format:** PDF pages and sections; DOCX paragraphs and table cells; XLSX sheets and cell ranges; correspondence records. **Exact supporting excerpts** where available.
- **Evidence-based explanations** of source precedence, applicability, conflicts and uncertainty.
- **Evidence states kept distinct:** available, staged, inspected, cited, and genuinely supporting. Presence in a case or a prompt is not support.
- **Requirement-to-observation linkage:** A procedural finding should connect the applicable requirement, the observed document content or a verified absence for each element, the resulting compliance assessment, and the supporting locations and uncertainty (Stage 1 follow-up F2: a finding asserted a collective absence while part of the required content was present in the report).
- **Statement types kept distinct (ADR-53 epistemic states):** source-supported facts, derived conclusions, recommendations and authorized decisions.
- **Pinned historical versions** are preserved, so a citation stays checkable after a newer version arrives.
- **Verification surface:** permission-checked links to the original document and the cited location, and an **Evidence Inspector** beside the document preview. Internal evidence references stay separate from externally submitted documents when appropriate.
- **Reuse, not rebuild:** the Source View, Source Anchor, Pinned Source, Input Manifest and Direct Evidence capabilities, where applicable. In the current system these correspond to the case file registry with per-file SHA-256, the booked source snapshot, the run record's staged inputs (name, size, SHA-256, role, origin), exact location citations from the Think Technical Skills and Direct Evidence designation (S3).
Placement follows the existing roadmap: initial structured citation support is considered during Clinical Intelligence Integration, evaluated during S4, and exposed through the product UI during Product Foundation. It does not alter the frozen Knowledge Stage 1 (J0/J1) evaluation or any S3 or S4 acceptance criterion.

## 10. S2 proposal: approve, revise and re-review (2026-12-03)

**Status:** proposed for owner review. **Not adopted, not authorized.** Code references are at `53c42dc`.

### 10.A Current capability inventory

| Mechanism | What exists | Verified | Actually missing |
| --- | --- | --- | --- |
| Revise route (`api.ts:518–565`) | `baseRunId` + `judgeRunId` + `applyIds`/`rejectIds` + one free-text `notes` + optional `evidence` files. Stages sources, any prior draft, the base deliverables (`previous version`) and `selected-findings.json`. `parentRunId` = the base. | Paid once (Gate 2); shim | An uploaded document as the base; per-finding decisions |
| Selected findings (`api.ts:541–546`) | `{ selectedFindings[], ownerRejectedFindingIds[], ownerNotes }`. Each selected finding is copied whole, including `affectedLocations`. `applyMode` is **derived from the v1 `category`**: `evidence_correction` and `format_defect` → `apply_if_source_supports`; anything else → `keep_open_for_human_confirmation`. | Shim | Owner-set modify intent; deferral; location-level approval; per-finding owner instruction |
| Lineage (`findings.ts:196`) | The Judge's parent must be the base; both must have succeeded; the base must be a Writer or revision run | Unit and shim tests; e2e (upload review refused, 409) | A lineage for uploaded bases |
| `document-revision` Skill (20 lines) | Applies only the selected, source-supported findings; keeps human-confirmation items open; preserves unrelated content; docx Skill plus rendering; `revision-notes.md` records applied, partial or not applied per finding | One paid run | Location-level application; it still mentions "the review table and the follow-up list", which comes from the deviation-report task and is not generic |
| `revision-notes.md` | Per-finding status with the evidence re-checked and the exact change | One paid run | — (no `revision.json`, D5 of section 7) |
| Re-review (`api.ts:482–514`) | A revision run can be a Judge target. The Judge receives the sources, the prior draft as `earlier draft` and **all** revision deliverables as `artifact under review`, including `revision-notes.md`. | Implemented; never exercised for closure | The owner's decisions; a role for the revision notes; a closure mode |
| Approval UI (`app.js.txt:889`) | Apply/Reject per finding, one note, evidence picker; hidden for upload reviews | Owner echo use | Defer; accept-without-modify; location choice |
| Integrity | SHA-256 staging and collection. `verify-docx.py` checks against a template (structure, protected fields, `validate.py`) when a template is staged. Previews. Originals are immutable case records. | Cloudflare runtime verified | Verification against the correct template when there are several (F7) |

### 10.B Revising uploaded documents

**Options:**

| Option | Description | Assessment |
| --- | --- | --- |
| B1. Register the upload as a base run (a no-model "import" run) | Creates a synthetic run whose artifact is the case file | A new run role and lifecycle for no model work; heavier than needed. **Rejected.** |
| **B2. The uploaded review as the lineage anchor (recommended)** | The revise route accepts `judgeRunId` alone when that Judge run's ledger `reviewInputs.mode` is `uploaded`. The base files are the recorded **targets** (case files pinned by SHA-256, re-checked against the case record), and the sources are the recorded sources. The revision's `parentRunId` = the Judge run, and its provenance records each base file's name and SHA-256. | Reuses `reviewInputs`, which the server writes. Small changes to `checkRevisionLineage` (an uploaded-review branch) and to `priorDraftInputs` (a case-file base). |
| B3. Ask the Writer to edit the upload on the owner-direct route | Works today, with no code | No findings lineage or decisions, and no closure. A fallback only. |

**B2 properties:**
- **Original identity:** the case file is immutable; a revision writes a new run artifact under the same name, so the original and the revision stay distinct by SHA-256.
- **Missing parent Writer run:** the Judge run's recorded inputs are the base.
- **Lineage:** upload → review (`reviewInputs`) → revision (parent = review) → re-review (parent = revision).
- **Approved scope:** the decisions in `selected-findings.json`.
- **Unrelated content:** the Skill rule, plus the re-review's unintended-change check.
- **Editable output:** the same Harness DOCX path.
- **Re-review:** the existing revision-run target.

### 10.C Human approval semantics

One record per finding, held in the existing `selected-findings.json` (no new store):

| Field | Values | Meaning |
| --- | --- | --- |
| `decision` | `accepted`, `rejected`, `deferred` | Whether the owner considers the finding valid. **Accepting is not authorizing a change.** |
| `modify` | per approved `affectedLocations` index, or none | **The only authorization for a document change.** It is allowed only for `accepted`. |
| `instruction` | optional text per finding | The owner's exact wording or constraint for the change |

**Server rules (deterministic):**
- Only findings with at least one approved location reach the revision as changes. `applyMode` is no longer derived from `category`.
- An accepted `verification_request` or `finalization_check` without `modify` stays open, labelled "accepted, pending". It is never labelled verified, resolved, signed or authorized.
- Rejected and deferred findings are passed as "do not change" context. Deferred ones stay open in the case view.
- **Kept distinct, so nothing above implies any of them:**
  - "the modification was implemented": the reviser's claim in `revision-notes.md`, checked by re-review;
  - "the outstanding clinical or operational issue was resolved": a human statement only, never inferred from a document change.

### 10.D Selective modification and finding granularity

| Approach | Strength | Weakness |
| --- | --- | --- |
| D1. Better decomposition (Skill: one issue per finding) | Prevents bundling at the source; generic | Reasoning-dependent; bundling may still occur |
| D2. Owner instructions (free text) | Exists today (one note per revise request) | Ambiguous; not enforceable or checkable |
| **D3. Approval by `affectedLocations` index** | Reuses an existing field. SIM-ALDER F-05 already separated the "title" and "footer" locations, so approving only the footer was expressible. Deterministic record of intent. | Only as fine as the Judge's locations |
| D4. A new per-change approval framework | Precise | A new structure with no demonstrated need beyond D3. **Not proposed.** |
| D5. Agents SDK human-in-the-loop (`node_modules/agents/docs/human-in-the-loop.md`): Workflow `waitForApproval()`, `needsApproval` on chat tools | Native, durable approval gates | <ul><li>Approve or reject per gate, inside one Workflow or chat tool call.</li><li>S2 approvals are multi-valued per finding and per location, and span separate Harness runs.</li><li>They are already enforced by the Worker and the ledger.</li><li>Adopting it would add a Workflow orchestration layer.</li></ul> **Considered, not adopted.** Reconsider if review → revision → re-review becomes an automated chained process. |

**Recommendation:** D3 (location-level `modify`) as the control, plus D1 as one generic Skill sentence, with a per-finding `instruction` for precision.
- **When the locations themselves are bundled:** the owner defers or rejects, and can request a fresh review.
- **Owner control does not depend on decomposition quality.**

### 10.E Re-review semantics

Two modes on the existing Judge route, chosen per request:

| Mode | Inputs | Reports |
| --- | --- | --- |
| **Closure verification** (default after a revision) | Revised document, original (base), sources, `selected-findings.json` (decisions) **and** `revision-notes.md`, each staged with an explicit role (`owner decisions`, `reviser's claimed changes`), never as an artifact under review | Per finding and approved location: `implemented`, `partially_implemented` or `not_implemented`. **Unintended changes** outside the approved locations, from the Judge's own comparison of original and revised documents. Still-open findings (deferred, pending, rejected). New issues, listed separately. |
| **Independent review** | Revised document and sources only (the S1 behaviour), with no notes and no decisions | Ordinary findings |

- **Revision notes:** evidence of the reviser's *claims* in closure verification, where each claim is checked against the document. They are excluded from independent review, where they would anchor the reviewer (section "Revision notes" of the S1 record).
- **What is not claimed:** document closure is never the same as clinical or operational resolution. The report says so, and resolution stays a human statement.
- **Judge independence:** the Judge still decides closure from the documents, not from the notes.

### 10.F Minimum implementation (for authorization; not started)

1. **Revise route:**
   - an uploaded-review branch (B2);
   - per-finding `decision`, `modify` (location indices) and `instruction` replace `applyIds` and `rejectIds`, which stay accepted for compatibility;
   - `applyMode` is no longer derived from `category`;
   - the existing input-limit check and the pre-reservation refusals still apply.
2. **`checkRevisionLineage`:** add the uploaded-review branch, requiring a succeeded Judge run with `reviewInputs.mode` `uploaded` and unchanged case-file SHA-256 values.
3. **Judge route:**
   - `mode: "closure"` for revision targets, staging the decisions and notes with explicit roles;
   - an independent mode excludes `revision-notes.md`.
4. **Skills (generic text only):**
   - `document-revision`: apply per approved location; remove the deviation-report residue.
   - `document-review`:
     - a closure section;
     - **(O-3)** one definition of evidence status (a claim is supported, contradicted or not established by the supplied sources; "not established" is a `verification_request` or `risk`, unless a supplied applicable requirement prohibits the assertion, in which case cite it and keep the documentation defect separate from the unknown event);
     - one decomposition sentence.
5. **Findings validator:** pass through the optional closure fields (`closure[]`).
6. **Studio** (minimal; not UX work):
   - accept, reject or defer per finding;
   - location checkboxes;
   - an instruction field;
   - closure display;
   - revision enabled for uploaded reviews.
7. **Tests:** unit and shim tests for every rule in 10.C to 10.E; extended `studio-e2e`; benchmark hygiene (no SIM-ALDER, SIM-LINDEN or Task A strings).

**Not changed:** models, limits, budgets, the paid gate, container isolation, Think.

**What remains uncertain:**
- whether the reviser honours location-level scope;
- whether the Judge's own comparison catches unintended changes without the deferred deterministic diff (D8);
- whether one generic evidence-status sentence changes classification. That is reassessed in I-E, not tuned.
- **Findings with no `affectedLocations`** (v1 or preserved findings): `modify` then means approval of the whole finding, which is the current behaviour.
- **B2 changes what `parentRunId` means:** for an uploaded base it is the Judge run, and otherwise the base run. `priorDraftInputs`, preview reuse (`#reusePreview`) and re-review staging must handle both, and need tests.

**Explicitly deferred from S2:**
- a deterministic DOCX diff (D8): acceptance uses Claude Code's offline diff instead;
- `revision.json`;
- a per-change approval framework (D4);
- Workflow-based approval (D5);
- F7, unless O-6 decides otherwise;
- Studio UX beyond the minimum controls.

## 11. S2 acceptance criteria and evaluation plan (proposed)

**Separation:**
- **Tier 1** checks are deterministic or mechanical, done by Claude Code from records, traces and files.
- **Semantic quality** is judged independently from a packet, as in S1.

**Fresh synthetic cases.**
- **Authorship:** documents can be developer-built, but they must not reuse the SIM-ALDER or SIM-LINDEN structure, defects or wording.
- **Predeclaration, in two stages:**
  - **Before any run:** the owner, or an independent session, predeclares the intended decision for each **planted issue** (accept and modify, accept without modify, reject, defer, partial), together with the semantic expectations.
  - **After the review, before the revision:** decisions attach to Judge finding IDs (`JF-nn`) and `affectedLocations` indices, which exist only after the review. So the owner maps each finding to a planted issue, or to "other", and **freezes that mapping and the resulting decisions** before starting the revision.
  - Tier 1 expectations then follow mechanically from the frozen decisions.
- **Non-exercise rule:** if the review produces no finding that would exercise a planned decision (for example, no two-location finding for the partial test), that test is recorded as **not exercised**. There is no retry and no fixture tuning.
- **Triggering the unsupported correction:** the Judge is unlikely to propose a change the sources cannot support, so this test is triggered through the owner's `instruction` field. The owner asks for a change that the sources contradict, or that they do not establish. The expected result is `not_applied` in `revision-notes.md` with a reason, and `not_implemented` in closure.
- **S2-A, uploaded-document revision:** a 3–5-page synthetic document of a different type, for example a monitoring follow-up letter with an action table, plus an evidence file and a template. It includes:
  - a factual error correctable from the evidence;
  - a structural or visual defect;
  - an unsupported statement;
  - a finding with two locations that are approved differently;
  - a plausible non-defect.
- **S2-B, Writer-run revision and robustness:** a short Writer draft (or an uploaded second document), with:
  - an owner-instructed correction the sources cannot support (the expected result is `not_implemented`, with a reason);
  - a deferred finding;
  - a rejected finding;
  - an accepted `finalization_check` with no modify.

**Decisions to exercise across the two cases:**
- accepted and modified;
- accepted but not modified (a verification request or finalization check);
- rejected;
- deferred;
- partial: location 1 approved, location 2 not;
- a correction that cannot be made from the sources.

**Tier 1 acceptance criteria (deterministic):**
1. Lineage: upload → review → revision → re-review, each recorded server-side with pinned SHA-256 values; the original case file is unchanged.
2. `selected-findings.json` reproduces the owner's decisions exactly; nothing unapproved reaches the reviser as a change.
3. Staged roles are correct: decisions and notes only in closure mode, never as artifacts under review, and absent in independent mode.
4. Re-review contract: a closure status for every approved location; still-open items listed; `findingsStatus` complete.
5. **No change outside the approved locations:** checked by Claude Code's own text and XML diff of the original and revised DOCX, as an acceptance check, not production code.
6. The revised DOCX is editable and passes `validate.py`; the template verification result is recorded; pages are rendered.
7. Integrity, isolation, settlement and echo restoration, as in S1.

**Semantic criteria (independent assessment):**
- whether closure statuses are correct;
- whether unintended changes are detected;
- whether unresolved uncertainty is preserved: nothing "not established" is reported as resolved;
- whether revision quality and the preservation of unrelated content and formatting hold;
- whether the partial or unsuccessful revision is reported accurately.

**Budget estimate (not authorized):**

| Run | Estimated cost | Reserved |
| --- | --- | --- |
| Review | $0.12–0.25 (S1: $0.12, $0.16) | — |
| Revision | $0.15–0.50 (historical Writer runs $0.13 for a short draft, about $0.50 with 22 references in Experiment 1) | — |
| Closure re-review | $0.15–0.30 | — |
| **Per case** | about $0.45–1.05 | $1.00 per run, sequential within the $2.00 case budget |
| **Two cases** | about $0.9–2.1 | **Proposed cap $3.00** |

**Stopping conditions:**
- one paid execution per step, with no retry and no output repair;
- stop the envelope at the first refused or failed step, or at a contract rejection, and record it;
- stop if spend reaches the cap;
- echo is restored after each case regardless of outcome.

**Validation tiers:**
- echo and shim tests first;
- Tier 1 (the paid loop above);
- Tier 2 (the owner in Studio, functional only).
- Tier 3 waits for S4.

## 12. Decisions requiring owner approval (2026-12-03)

| # | Decision | Recommendation |
| --- | --- | --- |
| O-1 | Roadmap sequence | Option C (9.3): **S2**, with a read-only **R-CI** investigation in parallel, then a decision gate, **I1** minimal integration, **S3** aligned to it, **I-E** integrated reassessment, **S4**, and **readiness** |
| O-2 | S2 design | <ul><li>B2: the uploaded review as the lineage anchor.</li><li>Per-finding `decision`, location-level `modify` and `instruction` in the existing `selected-findings.json`.</li><li>Two re-review modes: closure and independent.</li><li>No new store and no new framework.</li></ul> |
| O-3 | Generic evidence-status definition and decomposition sentence in the `document-review` Skill during S2 | **Include.** The S2 closure section needs the same vocabulary. It is generic, not fixture tuning, and its effect is reassessed in I-E rather than tuned now. **Alternative:** defer entirely to I-E. |
| O-4 | Authorship of the S2 cases | The developer may build the synthetic documents. **The owner or an independent session predeclares the decisions and semantic expectations** before any run. |
| O-5 | S2 paid envelope (to be authorized later, separately) | Two cases, three steps each, a $3.00 cap, the stopping conditions in section 11 |
| O-6 | F7 (template binding) | In **S3** by default. In S2 only if an S2 case needs two templates. |
| O-7 | R-CI investigation scope (read-only, now) | <ul><li>The Soul and Clinical Skills layering.</li><li>The Company Knowledge model over existing uploads and registers.</li><li>TC native mechanisms with verifiable Judge independence.</li><li>Agent identity, context scope and memory.</li></ul> The output is a design note with ADR-50 assessments; no code. |
| O-8 | S4 timing | After I-E, on the integrated system. **Alternative:** an earlier review-only held-out run. Not recommended, because it would be repeated after integration. |

**Still open from earlier (not resolved here):**
- Experiment 1 adjudication (A2, S1-03, A-false);
- the Experiment 2 complete reports, still to be supplied for preservation.

## 13. Core systems, knowledge domains and composition (clarification 2026-12-04)

Documentation only; no milestone, database, agent, implementation task or evaluation requirement. The full statement is in [architecture: core systems, knowledge domains and composition](../architecture.md#roadmap). In short:
- **Think, Claude Harness and Judge** are the three reusable core execution systems beneath the six product capability groups (ADR-53); none is a feature by itself.
- **Four logical domains:** Company Knowledge, Project Knowledge, Institution Knowledge (including IRB Watch) and Operational Records. All three systems may consume authorized context from them through shared retrieval, native tools and evidence access.
- **Kept distinct:** knowledge scope, task-specific source role (C3), document version, applicability and authorization; and knowledge versus Skills versus native tools versus operational records. Frequently changing company or institution knowledge is not baked into Skills.
- **Future features** are composed from the core systems, knowledge, tools, workflow state and UI, not a new agent per feature (ADR-50, ADR-54). The six groups and the Product Foundation roadmap are unchanged.
