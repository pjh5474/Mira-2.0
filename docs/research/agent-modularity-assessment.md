# Agent modularity assessment: ProjectAgent and DocumentAgent

**Date:** 2026-12-10. **Tree:** `develop` after N2/N3 (`d39d34b`) and the Slice 4 increment. **Status:** assessment for the owner's modularity direction. It proposes no broad refactoring. Restructuring of lifecycle, authorization or accounting code would come back for approval separately.

Line count is not the criterion. A boundary is proposed only where a cohesive responsibility has explicit inputs, can be tested on its own, and can be extracted without moving a Durable Object identity, persisted table, execution contract or settlement rule.

## ProjectAgent (`src/agents/project-agent.ts`, about 1,840 lines with Slice 4)

### Responsibilities found

| Responsibility | Where | Coupling to agent state | Assessment |
| --- | --- | --- | --- |
| Think lifecycle integration: `beforeTurn`, `beforeStep`, `beforeToolCall` / `afterToolCall`, `onChatResponse` / `onChatError`, `configureSession`, `configureContext` | Class methods | SDK hooks; must stay on the class | **Keep.** This is the composition point. |
| Model boundary and metering: `getAIBinding`, `#bound`, `#boundTo`, `#dispatch`, `#invokeRun`, `#invokeFetch` | About 110 lines | `think_call` rows, active turn, profile | **Keep in the agent.** Pure rules already live in `think-accounting.ts`, `think-responses.ts` and `pricing.ts`. Moving the remainder would only spread one boundary across files. |
| Booking, settlement and reconciliation: `ask`, `#finalize`, `#deliver`, `flushSettlements`, `reconcileRequest`, `#resumeReconciliations` | About 330 lines | `think_req` and CaseLedger acknowledgements | **Keep.** These are lifecycle and accounting. Any change here needs separate approval. |
| Product turn assembly (`#documentTools`) | About 280 lines | Mixes staging, history, the tool set and the production tools | **Main extraction candidate.** It is a composition function with several independent concerns (below). |
| Knowledge discovery and opening (`#discoveryTools`) | About 115 lines | Organization store, CaseLedger, the booked catalog row, workspace staging | **Extract next.** Its dependencies are explicit already (tenant, snapshot, sources, admission predicate). |
| Original read lane (`#readForTurn`, lanes) | About 150 lines | `think_reader`, deadline, the lane map, `readBookedOriginal` | **Keep for now.** It is an execution boundary (ordinals, unknown state, closure) shared by Main Think, production inspection and the specialist. Extracting it would mean passing the binding, SQL and Reader stub explicitly. Worth it only if a second consumer outside the agent appears. |
| Production handoff tools (`proposeDocument`, `getDocumentProduction` inside `#documentTools`) | About 120 lines | CaseLedger proposals, the read lane for produced-DOCX inspection, the evidence scope | **Extract with the discovery tools.** Most of the logic already lives in `studio/document-production.ts` and `studio/output-binding.ts`. The agent part is tool declaration plus admission. |
| Read views: `workspaceHistory`, `workspaceRequest`, `submission`, `fullReply`, `#outcome`, `transcript`, `proposalEvidenceScope` | About 180 lines | SQL rows and native messages | **Keep.** These are RPC surface; small and stable. |
| Native conversation context (N1–N3) | `native-context.ts` | Session, SQL and admitted map, passed explicitly | **Done.** Extracted on introduction. |
| Specialist delegation (Slice 4) | `procedure-specialist.ts` plus grant checks in the agent | Grant table, metering and Reader binding stay in the agent | **Done.** New code follows the boundary. |
| Model construction | `think-model.ts` | env and binding | **Done.** Shared by the parent and the child. |

### Existing modules to reuse (no new abstractions needed)

- **Model boundary rules:** `runtime/think-accounting.ts` (profiles, admission, tool allowlists, settlement), `runtime/think-responses.ts` (request check, SSE parsing) and `runtime/pricing.ts`.
- **Sources and workbooks:** `studio/think-sources.ts` (staging and catalog), `utilities/timeline/think-workbook.ts` (workbooks) and `runtime/document-reader.ts` (Reader contract and normalization).
- **Production:** `studio/document-production.ts` and `studio/output-binding.ts` (production binding and scope).
- **Authorization:** `product/organization.ts` (authorization, attachment, audit).

## DocumentAgent (`src/agents/document-agent.ts`, about 1,700 lines)

| Responsibility | Where | Assessment |
| --- | --- | --- |
| Run lifecycle: `start`, `onJob`, `#drive`, `#step`, `#finish`, `abort`, `#guardTick`, `#cancelBeforeStart*`, settlement with CaseLedger | About 700 lines | **Keep.** Lifecycle and accounting. `#step` (about 200 lines) is a state machine whose transitions read and write persisted run state. Splitting it would hide the transitions. |
| Original Reader: `readOriginal`, `#readTurnOriginal`, `#readScopedOriginal`, `readOriginalForTurn`, the preflight methods, `stopOriginalReader` | About 380 lines | **Candidate for a later, separate extraction** into `runtime/original-reader-host.ts`. It has its own container session, reservations and audit, and is a separate execution path from Writer runs. It shares the container and storage helpers, so the extraction needs explicit dependencies and its own approval because it touches authorization and reservations. |
| Artifact handling and verification: `#postprocess`, `#reusePreview`, `#deliveryEvidence` | About 110 lines | **Small, cohesive candidate.** Most verification already lives in `studio/verification.ts`, `runtime/verify-docx.py` and `studio/output-binding.ts`. Extract when preview generation next changes. |
| Template image lifecycle: `templateSeed` to `templateReset`, `#seedFromTemplate`, `#restoration` | About 130 lines | **Keep**, unless the template path changes again. It is cohesive but tightly bound to container state. |
| Echo and diagnostics: `#simulate`, `echo*`, `debugRead` / `debugWrite`, `operator*` | About 230 lines | **Low-risk mechanical extraction** into `agents/document-diagnostics.ts`, as functions taking the agent's storage and container handles. Diagnostic-only, with no persisted-state change. A good first mechanical commit if the owner wants one. |

## Recommended incremental extractions (in value order)

1. **Product knowledge and production tools.** Move `#discoveryTools` and the production tool declarations from `#documentTools` into `src/agents/product-tools.ts`, as factories taking the explicit dependencies already used (tenant, booked snapshot, sources, organization and CaseLedger stubs, admission predicate, read function). Do it when Knowledge discovery or evidence references next change. Mechanical and behavior-neutral, in its own commit, verified by the existing Product discovery and workspace suites. This also gives the Evidence Traceability requirement one place to keep version, location and evidence-reference handling consistent across Reader, specialist and production.
2. **DocumentAgent diagnostics.** Move the echo and diagnostic methods into `agents/document-diagnostics.ts`. Mechanical, low risk, no persisted-state change.
3. **DocumentAgent artifact verification and preview.** Extract when preview generation next changes.
4. **Original Reader host.** Present for approval before moving: it touches authorization, reservations and audit.

**Not recommended:** splitting the metering boundary, `ask`, settlement or reconciliation, or `DocumentAgent.#step`. They are lifecycle and accounting code whose correctness depends on seeing the whole sequence. Moving them would shorten files without improving cohesion. Also not recommended: new Workers or Durable Objects, service layers, dependency injection or agent hierarchies.

## Applied in this increment

- **N1–N3:** written as `native-context.ts` (plain functions with explicit session, SQL, admission and metered-model inputs). `ProjectAgent` keeps only hook wiring.
- **Slice 4:** written as `procedure-specialist.ts` (child class, grant rules, result format, tool declaration) and `think-model.ts` (model construction shared by parent and child). The grant table, binding checks, metering and Reader admission stay in `ProjectAgent`, because they are execution boundaries.
- **Mechanical vs behavioral:** the only existing-code moves were `getModel` (now `thinkModel`) and the N2/N3 code moved before its first commit. Both are behavior-neutral and covered by the full suite.
