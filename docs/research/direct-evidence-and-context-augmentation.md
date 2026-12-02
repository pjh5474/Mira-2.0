# Direct evidence and context augmentation

Investigation and design only. Recorded 2026-12-01 from an owner direction given at the end-of-day closure. **Nothing here is adopted or authorized.** No code, deployment, paid call or Studio operation follows from this note. It refines ADR-47 P0-A (Evidence Accessibility) and P0-B (Post-production Semantic Review). [ADR-48](../decisions.md#adr-48-proposed-direct-evidence-and-context-augmentation-not-authorized) · [ADR-47](../decisions.md#adr-47-task-a-comparative-outcome-and-improvement-priorities)

## Owner direction

- **User evidence goes to the Writer as original files by default.** This covers files the user uploaded or explicitly selected for the current task, within the authorized scope. Think should not be a mandatory selection bottleneck between that evidence and the Writer.
- **Think's main responsibilities:**
  - understand intent and the requested deliverables;
  - discover relevant project documents the user did not attach;
  - retrieve applicable SOPs, Working Files and institutional guidance;
  - recover earlier project decisions, unresolved issues and workflow context;
  - supplement the user's evidence with source-grounded information;
  - plan and delegate specialist work;
  - review the completed artifacts and the specialists' findings.
- **Three information layers:**
  1. user-provided and explicitly selected evidence;
  2. retrieved project context;
  3. organizational and domain knowledge.
- **What must be preserved:**
  - the original user request;
  - approved source versions;
  - authorization boundaries, input integrity and approval digests.

  Think's interpretation and RAG summaries never replace authoritative sources when the Writer has to verify a fact or apply a procedural rule.
- **What is excluded:**
  - sending every project document;
  - removing resource limits;
  - bypassing approvals.

## Current implementation

Code at `37787f6`:

| Concern | Current behaviour | Where |
| --- | --- | --- |
| Per-request source set | At submission, the booked snapshot is **every case file** (case limit 40). A request cannot carry a user selection. | `src/agents/project-agent.ts:925`, `src/studio/api.ts:31` |
| Information layer | No origin or layer field. `CaseFile.role` is only `template`, `reference` or `evidence`. ADR-37 company procedures and the controlled register are ordinary case uploads with role `reference`. | `src/studio/ledger-core.ts:12` |
| Writer input selection | Think chooses `files` in `proposeDocument`. There are at most **8** per proposal, and the limit is enforced twice. A revision adds its prior draft. | `src/studio/document-production.ts:25`, `src/studio/case.ts:67` |
| Writer capacity | The Writer Durable Object accepts up to **40** inputs and 100 MiB combined. So the 8-file limit is a proposal-schema choice, not a Writer limit. | `src/agents/document-agent.ts:32`, `src/studio/document-production.ts:9` |
| Evidence-scope guard | A template-only proposal is refused when the brief cites, or Think inspected, withheld evidence. Otherwise the Writer is told which cited sources it did not receive. The check is lexical. | `src/studio/document-production.ts:48`, `src/studio/api.ts:358–373` |
| Writer prompt | The platform wrapper followed by Think's brief (`proposal.instructions`, at most 12,000 characters). **The original user request is not passed to the Writer.** | `src/studio/api.ts:407–418` |
| Original request | Stored in full as `requestText` in the booked turn configuration (no truncation at booking). Only follow-up context is cut to 4,000 characters. | `src/agents/project-agent.ts:892`, `:236` |
| Approval binding | The proposal digest covers the output name, files with SHA-256, inspection flags, scope and brief. The Writer run records `productionInputs` and the effective wrapper version and SHA-256. | `src/studio/api.ts:348`, `:421–426` |
| Semantic review | Two existing paths, neither automatic after production. **Think** can call `getDocumentProduction` in a second turn. The **Judge** (ADR-10) is a separate Claude role that the owner starts in Studio on any finished Writer run, and the Judge-and-revise flow follows from it. The Judge receives only that run's `inputNames` (for a production run, Think's ≤8 files) and the Writer's instructions (wrapper plus brief). It therefore inherits the same evidence subset and never sees the user's request. | `src/agents/project-agent.ts:342`, `src/studio/api.ts:444–462`, `src/agents/document-agent.ts:124` |

**Answer to "does the implementation already support this separation":** **No.**
- Layer 1 cannot be represented, because nothing distinguishes a user-selected file from any other case file.
- The Writer's view of user evidence always passes through Think's selection of eight.
- The user's own words reach the Writer only through Think's paraphrase.

Task A shows the consequence:
- the Writers saw 8 of 23 non-request inputs per deliverable;
- 8–11 sources that Think inspected were withheld;
- the drafts reported records as "not supplied".

This is the concrete mechanism behind ADR-47's "task-level context loss". [Comparison 2](../experiments/taska-comparison-2-results.md)

The pieces needed for the change already exist:
- a full booked request text;
- digest-pinned sources;
- a Writer that accepts 40 inputs;
- a per-proposal digest and approval;
- recorded production inputs;
- an owner-triggered Judge-and-revise flow.

## Smallest necessary changes (candidates, not authorized)

1. **Record layer 1 at submission.** Add an explicit per-request selection of case files to the booked `WorkspaceConfig.sources`. Uploads are case-level today (`src/studio/api.ts:226`), and there is no notion of "attached with this request", so the selection needs either a Studio selection or a request-level attach. Pin each file by name and SHA-256. Layers 2 and 3 are the rest of the snapshot. The alternative is an `origin` field on `CaseFile` (`user`, `project`, `organization`). That changes the case data model and every file listing, so it is the larger change. Either way, the existing roles stay as they are.
2. **Split proposal inputs into two groups.**
   - **`userEvidence`:** filled by the platform from the booked layer-1 selection. Think cannot drop a file from it, but it can annotate it.
   - **`contextFiles`:** Think's additions from layers 2 and 3, chosen by relevance as today.

   The digest and the owner's approval cover both groups. The Studio card shows them separately. Think's ability to propose withholding a layer-1 file, with a recorded reason (for example, out of scope for this deliverable), is an owner decision.
3. **Pass the original request to the Writer.** Add a labelled section with the booked request text and its SHA-256, kept separate from Think's brief, and bump `WRITER_INSTRUCTIONS_VERSION`. The wrapper tells the Writer that the request states intent and that originals outrank the brief.
4. **Keep the limits, revisit only the 8-file cap.** Keep 40 Writer inputs, 100 MiB, the case file limit, reservations, the answered-turn requirement and every approval. Size the cap from the Writer's measured capacity, for example layer 1 plus up to 8 context files within 40. More input means more Sonnet input spend inside the unchanged Writer reservation. Measure it in the Direct Evidence experiment before choosing a value.
5. **Keep the scope guard.** The lexical evidence-scope check still applies to `contextFiles`. Layer-1 files are always supplied, so they can never be "cited but withheld".
6. **Semantic review (P0-B).** Add a post-production review over the delivered draft, the layer-1 originals, the context files and the original request. It can be done as a second Think turn with required source re-reads, or through the existing Judge route. The Judge route needs only one input change: the layer-1 files and the original request added to its inputs and instructions. The choice should follow the Semantic Review experiment. SIM-LINDEN and SIM-ORCHARD both failed Think review, which counts against relying only on Think.

Each change needs a regression test that fails on the old code (AGENTS.md). Preserved proposal digests, including SIM-KESTREL `9f0faf78…` and the Task A proposals, must recompute unchanged. The new fields apply only to new proposals.

**If adopted,** these would need revising: the "Agent First" principle in `AGENTS.md`, the product direction in `docs/architecture.md`, and the `proposeDocument` tool description. None is changed now.

## Proposed evaluation experiments

Every paid run needs separate owner authorization. Figures are planning estimates only.

| Experiment | Question | Design | Inputs | Depends on |
| --- | --- | --- | --- | --- |
| **Direct Evidence** | Does supplying the complete authorized user evidence to the Writer improve the drafts? | **Within-task ablation on Task A.** Same frozen inputs, rubric, primary model and Writer model. Only the Writer input set changes: Think's 8-file selection versus all user evidence plus the original request. Two Writer runs per arm. | Task A inputs as used in comparison 2. Task A is no longer unseen, so this measures the mechanism, not generalization. | The ceiling needs no code: the owner-direct Writer route (`POST /api/studio/cases/:id/runs`, `custom-document-task`) can give a Writer every case file. Measuring what changes 1–3 deliver needs those changes. See the [targeted improvement proposal](taska-targeted-improvement-proposal.md#4-p0-a-evidence-accessibility). |
| **Context Augmentation** | Can Mira find relevant project knowledge the user did not attach? | **Held-out task.** The user attaches only part of the evidence. The relevant SOPs, earlier decisions and Working Files sit in project context. Score recall and precision of what was discovered, and whether it was used with a correct source location. | A new task, authored and frozen **outside this workspace**. Its key is never seen by the code author. | Change 1. Without the layer distinction, "not attached" cannot be represented. |
| **Semantic Review** | Can the primary agent detect and communicate deficiencies in a finished artifact on its own? | Fixed drafts: the preserved Task A Luna and Sol drafts, read-only, plus the independent arms if the owner supplies them. Score detected versus reference deficiencies, false findings and how clearly they are communicated. Compare a Think review turn with the Judge role. | Reference deficiencies come from the two independent evaluator reports. They stay outside the workspace and are referenced by path and SHA-256 only. The Grok evaluation was supplied as text, so the owner must first save it outside the workspace and record its hash. | **Never run in the preserved Task A cases.** Their ledgers and manifests stay byte-identical, and their request slot and case budget are spent. **Think review:** runs in a fresh experiment case with copies of the drafts uploaded as inputs, each checked by SHA-256 against the preserved original. **Judge:** the route accepts only a Writer run in the same case (`src/studio/api.ts:446`), so it needs a small route change to review an uploaded artifact (open decision 7). Change 6 would be measured separately. |

Evaluation rules:
- Reuse the Task A baseline only where the task is held constant.
- Report each independent evaluation separately and never average them.
- Measure human correction time where possible; it is outstanding for Task A.

## Open owner decisions

1. **Layer-1 representation.** A per-request selection or a case-level origin field.
2. **Layer-1 defaults.** Whether "user evidence" defaults to every file uploaded with the request, every case upload, or an explicit Studio selection.
3. **Withholding.** Whether Think may propose withholding a layer-1 file, with a recorded reason.
4. **The 8-file cap.** Its new value, after the Direct Evidence measurement.
5. **Review path.** Think review turn or Judge, after the Semantic Review measurement.
6. **Order.** Whether the experiments run before or after the ADR-47 P1 output contract. The output contract also touches the proposal schema, so the two changes may be combined.
7. **Judge on a fixed draft.** For the Semantic Review experiment, choose between a small route change that lets the Judge review an uploaded artifact in a fresh case, and comparing Think review only.
