# Mira 2.0 implementation proposal: evidence, review and revision

**Status:** proposed for owner review on 2026-12-02. **Not adopted, not authorized.** Revised the same day under [ADR-50](../decisions.md#adr-50-native-capability-first-and-capability-based-architecture), Native Capability First. Every feature now has a capability assessment that separates what existing functionality delivers from the remaining gaps.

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

- **Requirement:** files the user uploads or selects go to the Writer as originals. Think adds context and never replaces the originals.
- **Responsible component:** a deterministic control (server input assembly), with Think augmenting.
- **What exists:**
  - The owner-direct route already does this: E1 used it with no code change.
  - The Think proposal path caps the set at 8 and lists only those 8 in the wrapper.
- **Evidence:** E1 shows the improvement. The 8-file cap and the contradictory wrapper are confirmed in code.
- **Deliverable now with no code:** owner-direct runs with all files ticked. The user writes the instructions, or pastes Think's brief.
- **Gap:** the Think-coordinated path, the normal user flow, still narrows the evidence.
- **Minimum implementation:**
  1. In the proposal start path, the server adds every case file the user designated for the request, with Think's `files` as *additional* items. The `max(8)` is removed in favour of the Writer's existing 40-input and 100 MiB limits. Overflow is refused with a list and never trimmed.
  2. The wrapper states the full staged inventory as authoritative.
  3. The verbatim user request is passed as `request.md`.
- **Where:** `document-production.ts:25`, `case.ts:67`, `api.ts:390–418`.
- **Lower-code alternative:** keep the cap and raise it to 40. This still leaves the selection with Think, against the owner's direction.
- **Acceptance criteria:**
  - a Think-coordinated draft's input manifest contains every user-designated file;
  - no Writer output claims that a staged file was unavailable;
  - overflow produces a listed refusal before any reservation.

### F2. Independent review of any uploaded document (Judge)

- **Requirement:** review documents from any author against authorized originals, templates, SOPs and project context.
- **Responsible component:** Judge, a role on the Harness.
- **What exists:**
  - The `document-review` Skill on the Harness. E2 found 4 of 4 core findings on the owner-direct route.
  - The Judge route accepts only run targets and passes `notes.md`.
- **Evidence:** E2 shows capability (one run). The target restriction is confirmed in code. E5 means the Judge runtime itself is unvalidated.
- **Deliverable now with no code:** an owner-direct run with the documents as references and review instructions, exactly as in E2. Limits: Writer conventions apply, and findings are not parsed into the Studio panel.
- **Gap:** no first-class route that applies `JUDGE_CONVENTIONS` and parses findings for the panel and for revision.
- **Minimum implementation:**
  - Extend the existing Judge route to accept uploaded case files as targets, through a new file role `under-review`.
  - Pass the case's selected sources.
  - Exclude `notes.md` unless the owner opts in.
  - **No new runtime or Skill.** `startRun`, `JUDGE_CONVENTIONS`, `readFindings` and the panel are reused.
- **Lower-code alternative:** run E2's direct-route pattern as the documented workflow, then import the findings. This needs findings parsing on non-Judge runs, which is about the same code.
- **Acceptance criteria:**
  - the owner uploads a document, starts a review and sees parsed findings in the panel;
  - the trace shows only review and document Skills;
  - validation on a held-out case (H-REV-1).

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
  - **Validator:** pass the new fields through, with a `schemaVersion: 2` branch so v1 runs still parse.
  - **Panel:** group by `kind` and show priority and SOP classification separately.
- **Deferred:** a server-side deterministic quote verifier. E2's quotes were 24 of 26 exact and 0 not found. The citation problem was composite and overbroad citations, which the Skill rule addresses. Reconsider only if held-out cases show unfound quotes.
- **Acceptance criteria:**
  - on H-REV-1, each finding has exactly one artifact and a kind;
  - multi-location defects list every location;
  - the panel shows the groups;
  - v1 findings from preserved runs still render.

### F4. Visual coverage

- **Requirement:** visual defects are found on every page, and visual claims rest on pages actually viewed.
- **Responsible component:** Judge on the Harness.
- **What exists:** the Skill already says to render pages and look at them. The Harness can read images.
- **Evidence:** in E2 all 7 pages were rasterized, but only 2 were viewed, and J-10 could not be assessed.
- **Gap:** this is behaviour, not capability.
- **Minimum implementation:**
  - Skill text: view every page and record a `coverage` block (pages, pages viewed, structural-only checks).
  - A visual finding must cite a viewed page.
- **Deferred:** a deterministic check of declared coverage against the trace's Read calls. Add it only if held-out runs show declared coverage diverging from the trace.
- **Acceptance criteria:** on H-REV-2, the render-only defects beyond page 1 are detected, and coverage equals the page count.

### F5. Owner-approved revision through the Harness

- **Requirement:** the user approves each proposal, and the Harness revises. Judge never edits.
- **Responsible component:** deterministic approval enforcement, with the Harness executing.
- **What exists:**
  - the revise route with Apply and Reject per finding, owner notes, extra evidence and lineage checks;
  - the `document-revision` Skill.

  These were paid verified once.
- **Evidence:** the route works. `applyMode` is derived from the category (`api.ts:489`), not from the owner's decision. There is no "defer".
- **Deliverable now with no code:** the whole loop, for Judge-route reviews.
- **Minimum implementation:**
  - derive `applyMode` from the owner's decision plus `kind`;
  - add a "defer" state, which is kept but not sent to the revision;
  - have the Skill also write `revision.json` (per finding: status and changed locations) beside `revision-notes.md`.
- **Acceptance criteria:**
  - on H-RVS, only the accepted findings are changed;
  - every affected location of each accepted finding is addressed or explicitly declined;
  - unrelated text is unchanged.

### F6. Independent re-review and closure verification

- **Requirement:** a revised document is re-reviewed, and the correction's completeness and each finding's closure are verified.
- **Responsible component:** Judge, with deterministic lineage.
- **What exists:**
  - the Judge can already target a revision run and receives the earlier draft;
  - `checkRevisionLineage` pins the base.
- **Gap:** the re-review does not receive the accepted findings, so it cannot report closure per finding. No closure state exists.
- **Minimum implementation:**
  - When the target is a revision run, the Judge route also passes the parent review's accepted findings and the revision's `revision.json`.
  - The `document-review` Skill gains a closure section: per finding and location, report `closed`, `partially_closed` or `not_closed`, and report new issues separately.
  - The panel shows finding status from proposed to closed or reopened.
- **Deferred:** a deterministic DOCX diff outside the changed locations. The existing `verify-docx.py` already compares structure against the template. Add a text diff only if H-RVS shows unreported edits.
- **Acceptance criteria:**
  - on H-RVS, the closure status matches the owner's adjudication;
  - unreported changes are surfaced.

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

### F9. Project Context augmentation (layer 2)

- **Requirement:** Think adds relevant project documents the user did not attach, such as SOP versions, registers and earlier decisions, as originals with provenance.
- **Responsible component:** Think.
- **What exists:**
  - Think already discovers and reads every file in the booked case (`listCaseFiles`, `readDocument`, `grep`);
  - protected Skills and approved case Skills;
  - company procedures uploaded as case files (ADR-37).
- **Evidence:** no cross-case project library exists. The case's file set is the current project scope.
- **Deliverable now with no code:** within a case, Think can already find and cite any uploaded SOP or register. Under F1, Think's additional `files` reach the Writer as originals.
- **Gap:** context shared across cases in one project.
- **Minimum implementation:** deferred until H-CTX shows a need. When needed, the first step is a project-scoped file set reused by cases, not a retrieval pipeline. AI Search stays research.
- **Acceptance criteria:** on H-CTX, the required SOP version is supplied and the superseded distractor is not used.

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
| **Available now, no code** | Direct Evidence through the owner-direct route (F1); standalone review through the owner-direct route with `document-review` instructions (F2); within-case context discovery by Think (F9); the revise route and a Judge re-review of a revision run (F5, partial F6) |
| **Small changes (M0–M1)** | F1 server-side designated inputs, wrapper and request; F2 uploaded-document targets on the Judge route and notes excluded; F7 binding; F8 audit fields; F3 and F4 Skill text and validator pass-through; F5 decision-based `applyMode`, defer and `revision.json`; F6 findings passed to re-review and the closure section |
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
- **Runs:** at least 3 per arm.
- **Evaluators:** at least 2 independent evaluators, one of whom repeats a pass on the same bytes (E6).
- **Rubrics:** adjudicated on a calibration case before freezing.
- **Comparator:** a general-purpose model used directly on the same originals and request.
- **Metrics:**
  - detection recall per class;
  - high-impact false positives;
  - correction completeness (closed locations divided by affected locations);
  - regressions;
  - page coverage;
  - cost and turns.

## 6. Owner decisions requested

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
