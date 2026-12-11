# Architecture

Mira is a project-aware, Skill-driven CRA Agent Platform built from three composable capabilities ([ADR-50](decisions/adr-050-native-capability-first-and-capability-based-architecture.md)):
- **Think (Clinical and Project Intelligence, [ADR-51](decisions/adr-051-unified-capability-direction-think-as-clinical-and-project.md)).** GPT-6-Luna by default. It discovers and examines original evidence in the booked case, understands SOP and Working File applicability, connects documents and history, advises on issues, deadlines and next actions, and coordinates document tasks. Consultation by document roles is a candidate, not built.
- **Judge (independent review).** It reviews any uploaded document against authorized originals and proposes corrections. It never applies them.
- **Claude Code Harness (execution).** It creates, analyses, reviews and revises documents through the document Skills.

Features are compositions of these with authorized project context, not new runtimes. Use synthetic data only. The [session handoff](handoff.md) records implementation and verification by milestone, and [ADRs](decisions/README.md) preserve the history.

```
Studio (Studio token) -> /api/studio/* -> CaseLedger DO (case, sources, budgets, lineage)
                                      -> ProjectAgent DO per case -> Think + Computer
                                         -> metered Responses binding -> AI Gateway BYOK -> GPT-6-Luna
                                         -> bounded reader RPC -> DocumentAgent -> library commands
                                         -> shared workbook exporter -> staged artifact
                                      -> optional DocumentAgent -> ContainerHarness -> Claude Code
Operator (admin token) -> /api/admin/*, /api/echo/*, /api/tasks (echo)
R2 MIRA_FILES stores immutable originals, authorized artifacts, previews and traces.
```

The opt-in Think Timeline profile lets Luna directly read a scoped Computer workspace and generate a draft XLSX in Studio. The separate routing profile continues to park proposals. [Think Timeline demonstration](experiments/think-timeline-demo.md)

Studio distinguishes turn completion from artifact availability. An identified pre-dispatch capacity refusal after staging can expose the draft as partial completion after case authorization, terminal usage, paired settlement and a fresh integrity check. The ledger retains the error outcome. [Timeline remediation](experiments/think-timeline-first-live-followup.md)

Think workbook links in Studio history and case runs require an eligible settled run and fresh verification of the stored bytes. The authenticated download rechecks both conditions. An answered turn can show a workbook failure separately from the reply. [Originals owner procedure](experiments/original-document-owner-test.md)

The private clinical workspace uses an opt-in Luna profile with two execution slots across the experiment and in its case, and a bounded allowance for verified zero-dispatch releases. Think uses native stored messages, Skills and read-only Computer tools, including grep. Each booked turn fixes its source identities and representation metadata. A follow-up receives the latest eligible completed exchange or a settled partial outcome with a verified draft reference and source references. Prepared PDF, DOCX and XLSX readings link to immutable originals by SHA-256 and carry coverage limits. Studio recovers a booked request by key and shows its recorded outcome, duration, ordered tool activity, consulted sources and authenticated workbook reference. The prepared-representation workflow is Cloudflare runtime verified and paid model verified on SIM-HARBOR. The status, duration and link corrections are part of the locally exercised `200bccc` build. [Owner-test closure](experiments/clinical-workspace-owner-test-results.md) · [Originals owner procedure](experiments/original-document-owner-test.md)

The opt-in original-file reader uses private RPC to the existing DocumentAgent binding. ProjectAgent resolves document IDs from the booked source snapshot. DocumentAgent checks the live case registration and paired reservations, then starts the named digest-pinned reader image with network access disabled. It verifies the image, baked parser and toolchain hashes before staging SHA-256-checked originals in a root-owned directory. A fixed launcher uses `setpriv` and the parser interpreter checks its own UID, GID, capability sets, `NoNewPrivs` and access to the original before reading it. The parser runs bounded Poppler, pdfplumber, python-docx and openpyxl commands. Each turn can reuse its one container until closure or the booked deadline. A processing failure, timeout or output-budget violation closes the reader and requests container destruction. Think selects sections and receives results with original locations, typed values and coverage limits. TXT and MD stay in the read-only Computer workspace. The optional Claude Code Harness continues to manage its own image and setup. The Studio flow is locally exercised with scripted reads. Original-document access and artifact delivery are Cloudflare runtime verified in the SIM-DAL engineering recovery. [Originals owner procedure](experiments/original-document-owner-test.md) · [Recovery result](experiments/sim-dal-recovery-results.md)

Think marks each DOCX body outline as an incomplete navigation view and reports its 100-character paragraph preview limit. This applies to registered originals and authenticated Writer drafts. The DOCX Technical Skill directs Think to read the selected block or table for wording and to use rendered evidence for visual findings. The Worker adds the signal to the existing pinned reader response. [SIM-LINDEN closure](experiments/document-production-sim-linden-results.md)

## Components

The SIM-DAL operator diagnostic admits one recorded image-based compute attempt in echo for an explicitly pinned case and four fixture hashes. It shares the private reader lifecycle and reports parser results, image and staging identity, privilege checks, timings and observed teardown. The admin route is disjoint from Studio, and the diagnostic cannot invoke a model. [Originals preflight procedure](experiments/original-document-owner-test.md#build-deploy-and-run-one-approved-diagnostic)

The standard workspace allows up to 16 native Think steps and 12 original selections. Its per-call input admission ceiling is 128,000 estimated tokens for Sol and 32,000 for Luna. Each call still needs room in the turn reservation after counting measured prior calls. The last step has no tools and stays within the same metered turn. Studio distinguishes step exhaustion and empty model completion from a final reply. A consecutive identical request under a new key in the same experiment requires separate confirmation tied to the previous run. Existing keys still recover the original execution. Excel blank and formula display corrections run in the Worker after the pinned reader returns typed results. [Sol context decision](decisions/adr-075-sol-standard-workspace-context.md) · [Recovery proposal](experiments/sim-dal-recovery-proposal.md)
| Part | What it is | Status |
|---|---|---|
| Worker (`src/index.ts`) | Routing: public static Studio files, `/api/studio/*` (Studio token only), everything else admin token only. `ContainerEgress` injects gateway credentials outside the container. | Cloudflare runtime verified |
| `DocumentAgent` | Hosts the private reader-only path per booked turn and the optional Claude Code specialist per run. The specialist stages inputs, collects and re-hashes artifacts, renders PDF previews, verifies DOCX structure and records guarded execution outcomes. | Specialist Cloudflare runtime verified in echo and paid model verified on synthetic examples. Reader integration locally exercised with a scripted reader. |
| `CaseLedger` | One DO per case: acknowledgements, uploaded file records, run lineage, serialized budget reservations and idempotent settlement, uncertain-spend flags, operator reconciliation with audit, purge protection. Pure logic in `src/studio/ledger-core.ts`. | Cloudflare runtime verified (concurrency stress 26/26) |
| Document Studio | Static Korean UI with a scoped session token, case registration, case conversation and history, artifact delivery, specialist previews, verification and owner-selected revision. Runtime modes and budgets are operator-controlled. | Cloudflare runtime verified for tested echo, specialist and Think owner workflows. |
| Judge / Revision | Judge = separate Claude Code run in a fresh container with only the `document-review` Skill installed (writer Skills never present) and its own conventions. It reviews a finished run (Writer `notes.md` excluded unless the owner opts in) or, since S1, uploaded case files chosen per request as targets and sources (review only, no lineage). Findings are schema-validated, with optional `kind`, `reviewPriority`, cited `sopClassification`, `affectedLocations`, `coverage` and `reviewBasis`; ids `JF-nn`. Revision = new isolated run applying owner-selected findings; lineage checked server-side. | paid verified once each |
| `ProjectAgent` | One pinned Think SDK agent per case. Profiles separately allowlist tools and bound steps, tokens, time and budget. The routing profile parks approval proposals. The Timeline and workspace profiles perform full tasks with Luna. Each call passes through a single metered binding with Workers AI `run` and OpenAI Responses `fetch` methods. Admission, durable dispatch, validated terminal usage and paired settlement are required. | Luna full-task paths Cloudflare runtime verified and paid model verified on the bounded synthetic runs. Independent routing acceptance remains open after E1-L. |
| Skills | Think loads protected clinical and technical Skills through native manifests and approved case Skills through its native Workspace source. The optional specialist uses pinned document Skills and separate task Skills. The Judge has its own isolated review Skill. | implemented and locally exercised for case Skill drafting, approval and discovery with a scripted provider |
| Utilities (`src/utilities/`) | Clinical Utilities as specifications: contracts (`contracts.ts`), Skills (`skills/clinical/core`, `.../utilities/document-timeline`), deterministic Document Timeline core (`timeline/model.ts`: date roles, conflicts, missing, order, applicable-version lookup), extraction validation (`timeline/extract.ts`: a fact needs a quote that occurs in the source text and contains the date; file-name signals are clues only), workbook mapping, and the shared budget-controlled start function (`service.ts`, used by the Studio route and by Think). Utility runs have no container; they are recorded in the case ledger (role `utility`, $0) with their record and workbook under `studio/<case>/utility/<run>/`. Live extraction (E2) is not enabled; echo mode runs a fixed, labelled synthetic extraction. | echo Cloudflare runtime verified (see ADR-17); live extraction not built |
| Spreadsheet export (`src/export/xlsx.ts`) | Shared editable XLSX exporter with typed dates, readable widths, wrapping, frozen headers and Think-selected sheets with exact source references. Text remains text and formulas are explicit. | Earlier workbook delivery Cloudflare runtime verified. The `200bccc` enhancements are locally exercised. |
| Verification | `verify-docx.py` uses template-relative structure, header/footer and DOCX Skill validation. Explicit protection establishes hard checks. Unmarked field roles and row expansion authorization require review. Studio reports failed / limited / structural_ok / not_performed. | Earlier path runtime verified in Echo, applicability exercised offline under [ADR-80](decisions/adr-080-controlled-template-verification-applicability.md) |
| Runtime modes | `MIRA_RUNTIME=echo` + `MIRA_PAID_EXECUTION=false` by default; `npm run mode:live -- --confirm` / `mode:echo` (owner-operated). Paid runs only through the Studio (case budget reservation, $1 per run / $2 per case / $0.25 minimum, 30-minute wall-clock deadline, spend guard every 15 s). Budgets are estimates, not hard caps. | echo + paid verified |
| Project workspace (`src/product/organization.ts`, company-test) | The organization store also holds Operational Records (Contact Logs, issues, actions, decisions, milestones; schema 10–12), recordings (13), Notes and Project Q&A threads (14), monitoring rules, visit links and steps (15), shared holiday calendars and rule history (16). Its alarm runs background work: recording transcription and proposal preparation, and metadata enrichment. All reads go through the project, site and blinding checks. [Operational records](features/operational-records.md) | Product tests; live on company-test (au-live-1/2, cl-live-2, mi-live-1, dv-live-1) |
| Lightweight models (`src/runtime/utility-models.ts`, `src/product/enrich.ts`) | Clef-flash decisions and `mistral-small-3.1` titles, summaries and tags through the AI binding and Gateway, booked as utility runs on the pilot envelope (failed call = its reservation). Ordinary metadata only; never access or clinical judgement. | live cl-live-2 |
| Audio (`src/product/audio.ts`, `src/runtime/transcript.ts`) | Grok STT through the AI binding, one paid transcription per recording, transcripts as derived versions with timestamp citations. [ADR-86](decisions/adr-086-audio-as-a-communication-source.md) | live au-live-1/2 |
| Monitoring (`src/product/monitoring.ts`) | Deterministic visit deadlines from project rules and working-day calendars (country calendars, project and site days, coverage check). | live mi-live-1, dv-live-1 |
| Context compaction (`src/runtime/context-compaction.ts`) | Near Think's per-call input limit, older document readings become stubs that keep their citation identity; findings, user text and the latest results are never compacted. | live mi-live-1 (3/3 long turns after the fix) |
| Optimizations | Lean tool profile (-19.9k fixed-context tokens); setup-snapshot seeding (unofficial harness internals, **off by default**, never a production contract). | measured; seeding experimental |

Four facts are never merged: **execution outcome** (`outcome`), **artifacts available/usable** (only `succeeded` runs feed Judge and Revision; partial artifacts are kept and labelled), **draft quality** and **submission readiness** (human or Judge, never inferred).

Luna preflight (ADR-22) constrains the stateless streaming Responses request to the pinned SDK profile, requires the configured BYOK alias and the request-level no-wholesale guard, and settles from validated terminal usage. The owner-operated mode commands verify two exact-version status reads and distinguish an absent experiment ledger from a failed read.

The three-request Luna smoke verified Korean replies, a parked typed inventory proposal, prompt-cache reuse, paired settlement and echo restoration. Per-call credential source remains unavailable in the observed Gateway record. The standing owner attestation governs when to reopen that question. [Luna smoke](experiments/luna-compat-results.md) · [Gateway attestation](development.md#standing-mira-dev-ai-gateway-attestation)

The evaluation report gates acceptance on a complete freeze-bound sample, paired settlement and independent adjudication. Emergency echo shutdown closes paid intake separately from financial closure and preserves the original experiment ledger (ADR-24).

E1-L closed as FAIL on lookup correctness. GPT-6-Luna remains preferred, with the routing acceptance gate open. The targeted follow-up changes routing guidance and keeps the tool set, step limit and validation contract unchanged (ADR-25).

## Measured baselines (synthetic COMET S01, one case, small samples)
The optional specialist path recorded a first Writer run at $0.38 (Gate 2, frozen baseline `gate2-baseline`) and an optimized regression at $0.30. Judge cost $0.19–$0.23 at about 2.5 minutes and Revision cost $0.16–$0.19 at about 2.2 minutes. Cold harness initialization took 66–172 seconds. These historical measurements cover one synthetic case and do not measure the prebuilt Think reader.

## Agent runtime image
Writer/Revision and Judge containers start from digest-pinned prebuilt images (`src/runtime/agent.Dockerfile`, role Skills baked in, verified per run by `agentImage`). The managed setup remains the fallback when the variable is removed. [ADR-55](decisions/adr-055-prebuilt-writer-and-judge-images-owner-acceptance-2026-12-03.md)


## Skill layers

Technical Skills teach Think how to select document tools, interpret coverage limits and cite exact locations. The Think PDF, DOCX and XLSX adaptations use instructions and notices from the approved Apache-2.0 Anthropic revision `e4bb5d960d87126ff3b3a8af1a104b7db67560ba`. Clinical Skills carry CRA procedures, evidence needs and review boundaries. The owner can turn natural-language feedback into a Markdown Skill proposal through Think. Studio shows its case scope and exact SHA-256 for approval or rejection. The case ledger preserves the draft and its parent identity outside the active root. The native Workspace source exposes only the current approved case revision. Protected Skills retain precedence and existing tool permissions still apply. [Document-tool adoption](experiments/document-tool-adoption-proposal.md) · [Agent-authored Skills procedure](experiments/agent-authored-skills-owner-test.md)

CRA workflow Skills guide evidence discovery and work decisions. Controlled SOPs, regulatory or institutional requirements, and approved project procedures establish applicable rules. Versioned Working Files and templates establish form and preservation requirements. Booked project evidence establishes case facts. Keep those authorities in the authorized workspace and load workflow and technical instructions on demand through native Skills. The owner accepted the monitoring and issue-management Skills for synthetic evaluation. Their local catalog registration uses the existing workspace profile. [CRA knowledge integration](research/cra-knowledge-integration.md)

## Product direction

Native Foundation is accepted for progression after the synthetic company-test `nf-live-3` evaluation. The first Knowledge RAG increment is implemented locally with a default-off, synthetic company-test configuration. `findDocuments` can add native hybrid AI Search candidates after live registry validation. `OrganizationStore` remains authoritative for scope, access, version and applicability metadata. Think selects applicable versions and reads pinned originals through the existing Reader. Successful evidence-bearing selections supply [ADR-85 references](decisions/adr-085-persistent-evidence-references-and-citations.md). [ADR-87](decisions/adr-087-native-foundation-acceptance-and-knowledge-rag-planning.md) · [Implementation and evaluation](research/knowledge-rag-integration-plan.md)

Clinical Intelligence Slice 1 adds Product-specific guidance to Think's existing proposal and the Writer handoff. Think supplies governing source versions, locations, material clocks and audience-specific placement. Writer checks the saved DOCX before recording inclusion. Product approval still binds the exact effective instructions and inputs. Interactive clarification and optional native specialist consultation are accepted directions with separate implementation and activation gates. Studio Judge supplies the independent review baseline. [ADR-78](decisions/adr-078-clinical-intelligence-progressive-integration.md)

Slice 3 reuses the private Product conversation and settled Think exchanges for pre-approval clarification. User turn references and previously consulted version pointers travel through the existing Think prompt and attributed brief. Since [ADR-81](decisions/adr-081-native-product-conversation-history.md), history is no longer limited to a window before the first approvable proposal. Proposal authority and subsequent execution still require the existing digest-bound approval. [ADR-79](decisions/adr-079-pre-approval-clarification-continuity.md)

The stable Case ID owns a persistent native Think session. Product document turns read their history from that session (`historyBatches`, active path), keep only messages of settled, answered booked requests as text, and apply Think's own read-time truncation and conversion inside a share of the per-call input ceiling. `beforeTurn` stays the eligibility boundary. Studio keeps its one-exchange context. When admitted history exceeds its share, one metered call of the booked turn summarizes the older part into a native `session.compact()` overlay with Mira's provenance record; an overlay covering an ineligible turn is bypassed in favour of the originals. A Product case declares a search-only `conversation_search` block over native `session.search` filtered to admitted messages, and a writable 1,500-token `working_memory` block whose writes are published only by eligible turns. The code is `src/agents/native-context.ts`; `ProjectAgent` keeps the lifecycle hooks, binding, admission and metering. [ADR-81](decisions/adr-081-native-product-conversation-history.md) · [ADR-82](decisions/adr-082-native-compaction-and-conversation-search.md) · [ADR-83](decisions/adr-083-conversation-working-memory.md)

A Product turn can consult one joined, read-only procedural specialist when `MIRA_THINK_SPECIALIST_ENABLED` is set (off everywhere). `ProjectAgent` records a durable grant and runs the `ProcedureSpecialist` Think facet with native `runAgentTool`. The child has no binding of its own. Its inference and reads call back to the parent, which checks the grant and applies its own metering, Reader lane and limits to the booked parent request. Main Think receives a bounded finding with the exact versions and locations read. Module boundaries follow the [agent modularity assessment](research/agent-modularity-assessment.md). [ADR-84](decisions/adr-084-joined-procedural-specialist.md) · [Native foundation N1–N3](research/native-foundation-n1-n3.md)

Mira's advantage should come from clinical research workflow knowledge, company SOPs and practical CRA experience, persistent project context, autonomous evidence discovery, reusable document capabilities and improvement through owner-reviewed Skills. IRB Watch and future clinical workflow services extend that context. Mira must demonstrate meaningful quality, convenience or project-context advantages over directly using general-purpose ChatGPT or Claude. Compare retrieved work products, the effort to complete the task and the use of authorized context on new tasks.

Adopt mature libraries, native SDK capabilities and appropriately licensed Skills. Keep task organization and evidence interpretation with Think. Site Readiness and Follow-up Tracker use shared document capabilities and clinical guidance. A dedicated extraction pipeline or clinical validator needs a concrete justification.

For high-fidelity DOCX work, Think authors an evidence-grounded production brief. Studio records the exact brief and source digests in the case. The owner reviews the brief and confirms the existing Writer reservation in the separately authorized Claude mode. Claude Code uses the generic document task and adopted Document Skills to preserve the template, produce editable files, render them and record production findings. In a later Think turn, the same case can retrieve the result, read the produced Word body through the bounded reader when enabled, and propose a revision from the exact earlier draft. Visual verification and clinical content review have independent acceptance criteria. [Document production procedure](experiments/document-production-owner-test.md)

The proposal is durable before Think collects its final answer. Product presents a saved proposal whose Think turn is ineligible as unavailable for execution and keeps the brief readable. The `product-think` preset can set the shared case ceiling explicitly for the simulated Writer. Think retains its separate admission and accounting controls. [Company smoke follow-up](decisions/adr-074-company-unified-billing-and-explicit-think-model.md#company-smoke-follow-up-2026-12-07)

The simulated Writer sets an explicit East Asian face on its generated Korean markers. The live Claude Writer receives font guidance through its Worker-supplied system prompt. Both use the installed image fonts for LibreOffice previews. The DOCX keeps its editable text and template styles. [Korean DOCX font correction](decisions/adr-076-korean-fonts-in-editable-docx.md)

### Product Foundation (approved 2026-12-04; Slice 1 independently verified at `1406664`, not deployed; Slice 2 on branch `slice-2`)

Current feature status, verification and frontend integration: [docs/features](features/README.md) (the authoritative status reference). Slice 1 history: [checkpoint](research/product-foundation-slice-1-checkpoint-2026-12-04.md), [review corrections](research/product-foundation-slice-1-review-corrections-2026-12-04.md) (ADR-62 to ADR-67; all nineteen findings independently closed). Not deployed; the points below describe implemented behaviour unless marked as recorded direction.

The user-facing product (`/app`, `/api/app/*`) sits beside Studio, which stays the developer and evaluation environment with its own tokens. [Plan](research/product-foundation-implementation-plan.md) · [ADR-58](decisions/adr-058-product-foundation-approval-and-slice-1-design-owner.md)

- **Identity:** Cloudflare Access signed tokens, verified per request and bound to Mira's own stable user IDs in a minimal global directory (users, identity bindings, organization discovery, public institutions). Supabase Auth is not used in Mira (ADR-59).
- **System of record:** one SQLite-backed Durable Object per organization (memberships, projects, sites, assignments, document registry, conversations' ownership and lifecycle, audit, usage). Authorization of organization content is decided there, deny by default; it is a logical tenant boundary, one of several layers.
- **Documents:** immutable versions in R2 under `org/<orgId>/d/<docId>/<versionId>/`, reachable only through permission-checked routes; derived drafts carry their source versions and never escape their scope.
- **Conversations:** private per user; each is backed by its own product case whose sources are registry references. The case engine (Think, Writer, ledger) is reused unchanged in behaviour; Studio and operator credentials cannot reach product cases. Lifecycle open → locked (revocation, permanent) → deleted (hidden; storage purge not built).
- **Original reader:** Think's existing bounded reader serves product conversations; the Organization store re-checks the conversation, the user's current access to every source and the exact source version before any container start (locally tested with a fake container).
- **Draft assessment:** the Writer's required-content report and the platform's exact-text check of the delivered DOCX (visible text of body, headers, footers, notes; bounded) are kept apart against a declared contract; anything not checkable is unverified, never passed; human review is always required.
- **Authorization contracts (ADR-62):** ownership is decided from records (fail closed when unknown), not storage prefixes; organization ownership confers no content authority (export included); one agent-boundary check (`agentAccess`) is repeated at admission, dispatch, staging, reading and delivery; drafts leave only through the audited, digest-verified export; execution confirmation binds an execution-contract digest; usage is derived from the case ledgers.
- **Closure corrections (ADR-63):**
  - **Linearization point.** Authorization is a synchronous OrganizationStore decision.
    - Access reductions lock conversations in the same transaction, and the locks are permanent.
    - Responses, including draft issuance through `issue()`, are decided after their last I/O.
    - Running Writers are re-checked on each guard tick (`writer.continue`) and cancelled with a persisted intent.
  - **Ownership and recovery.** Legacy ownership is positive and re-checked inside the agent. Writer reconciliation needs terminal evidence or `withdrawDispatch`.
  - **Think reconciliation** is one persisted, binding, resumable decision across the request and both ledgers.
  - **PM recovery.** Organization-level PM designation is removed.
  - **Deployment.** `scripts/mode.mjs` decides target compatibility before any deploy.
- **Residual contract corrections (ADR-64; local, verification pending).** Cross-cutting invariants for Product and lifecycle code ([report](research/product-foundation-slice-1-residual-corrections-2026-12-04.md), [checklist](development.md#product-contract-invariants-adr-64)):
  - **I-1 Validate before irreversible mutation.** Ownership, identity, role and input are validated against the authoritative record first. Recovery validates the ledger booking before `withdrawDispatch({caseId, runId})`, which is itself bound.
  - **I-2 Re-decide authorization after external I/O.** Checks run before each boundary crossing (input read, transfer, staging, dispatch, delivery). Loss of `execution.approve` is durable through the per-conversation generation `exec_gen` (schema v5).
  - **I-3 Bounded enforcement, fail closed.** Guard RPCs are time-bounded. Spending and deadline protection run before authorization lookups. Authorization unanswered for 4 passes cancels the run.
  - **I-4 Merge lifecycle state.** Guard state is merged in one storage step, and the first cancellation reason and time are kept.
  - **I-5 One canonical value, one atomic claim.** Amounts use ledger precision. A decision is claimed after the last asynchronous read, conditionally and synchronously.
  - **I-6 Audit effects.** Staged or read records use the identities returned by the operation.
  - **I-7 One derivation of effective settings** (`runtime/writer-settings.ts`) for the contract, the admitted settings and the harness. Mismatches are refused.
  - **Simplification (ADR-65; local, verification pending; [report](research/product-foundation-slice-1-simplification-corrections-2026-12-05.md)).** Paths were removed instead of guarded:
    - Product admission and Think snapshots read no registry bytes;
    - no pre-submit RPC (a conditional dispatch claim instead);
    - no response heuristic in deployment.

    Restrictions:
    - user cancellation only while `running`;
    - paid Product runs only on the digest-pinned image bound in the contract;
    - known Think spend immutable.

    The generation is carried to first publication and result delivery.
  - **Final PF-03 (ADR-66; local, verification pending; [report](research/product-foundation-slice-1-final-pf03-corrections-2026-12-05.md)).** Product Think sees Writer production status only. Produced drafts are not Reader-readable and not reused raw as prior drafts in Product cases. Blocked-result text is issued under one final organization decision per response.
  - **Complete PF-03 (ADR-67; local, verification pending; [report](research/product-foundation-slice-1-complete-pf03-2026-12-05.md)).** Product Think's status is classified without loading result content. The conversation view is decided by one final `conversationAccess` (denial alone, or content with stale-generation reports withheld).
  - **I-8 Unknown is not absence.** Safeguard-removing classifications (no Product data, visible DOCX text) need positive evidence bound to the real target; otherwise the result is unknown and fails closed.
- **Run provenance (ADR-61, ADR-62):** runs record the admitting Worker version and configuration (with the configured billing route), the tenant they belong to, and the version that recorded their end (refusals included).
- **Shared foundation (ADR-60):** later knowledge domains and operational records (contact logs, open issues, Institution Knowledge, EDC, email, NAS) extend the same registry identity, authorization, provenance and applicability contracts and are offered to Think through extensible tools and to Harness and Judge as original sources or attributable structured evidence. Documents and structured records stay distinct.
- **Institution data (ADR-59):** IRB Watch becomes the independent Institution Data Service (collection, versions, change detection, Supabase). Mira becomes the user-facing application with My IRB (cross-project) beside Project › Regulatory / IRB (study-specific), reading through a read-only service connector under two independent authorization boundaries. Recorded only; not implemented.
- **Deployment portability (ADR-60):** no account, gateway, domain or Access identifiers in code; a company account gets a fresh deployment ([inventory](development.md#fresh-environment-in-another-cloudflare-account-portability-inventory)).

### Roadmap

**After pilot.4 (owner, 2026-12-11).** First finish the pilot.4 independent review, the focused corrections and the release. Production stays unchanged unless the owner authorizes it. There is no new architecture planning cycle. The order is:
1. **Collaboration and UX validation.** Run synthetic multi-user projects with CRA and PM roles and check the actual user journeys: human-to-human Q&A, sharing Mira answers and evidence for review, document review and approval, My Workspace and incoming requests, project and site authorization, shared and personal notes, moving between Conversations and structured workflows, multicenter use, and mobile note and audio input. Remove unnecessary steps, duplicated input and confusing UI. This is not a new evaluation milestone.
2. **IRB Watch integration (ahead of Microsoft 365).** IRB Watch owns institution IRB information, forms, announcements, schedules and change tracking. Mira owns project context, reasoning, document workflows and operational records. Review both repositories first, then build the smallest integration that covers:
   - site-to-institution mapping;
   - rules and forms, and exact document versions;
   - review schedules and submission deadlines;
   - institution forms in Document Workspace;
   - IRB activities in the timeline and actions.

   IRB Watch's repository is not copied and there is no separate IRB reasoning agent. Provenance, applicability and source authorization are kept. The representative workflow is the institution-specific Protocol Deviation Report. An Issue is not assumed to be a confirmed deviation, the reporting decision stays with a person, and nothing is ever submitted to an IRB automatically.
3. **Data export and reporting (in parallel with 2 where practical).**
   - **XLSX and CSV exports** of timeline and milestones, Contact Logs, Issues, Actions and Decisions, Q&A, the visit tracker, My Actions and Notes (by visibility). An export can cover the selected records, the current filters or the whole authorized scope, never just the visible page.
   - **A multi-sheet Project Workbook** with native dates and numbers, clear statuses and formatting.
   - **Template-based reporting** into company and Sponsor templates, starting from the Project Status Report findings.

   Exports are deterministic: no model call to serialize records. They keep project, site, personal-data and blinding authorization. They separate approved records from proposals, keep record references, and block formula injection. Genuinely large exports reuse the existing asynchronous processing. There are no new containers or export frameworks. Mira never fills in values it does not manage and never overwrites original templates.
4. **Contextual document generation** from operational pages, chat-first but not chat-only. The user selects records, a document type and a recommended or other authorized template, and can add instructions. Project, site, records and sources are carried forward automatically, and Mira asks only for what it cannot establish. Candidate documents:
   - Protocol Deviation Report, PD Log, CAPA and Note to File;
   - MVR, Follow-up Letter and checklist;
   - Contact Log and Meeting Minutes;
   - Q&A Log;
   - Project Status Report;
   - IRB documents.

   This reuses Think, Writer, Judge, revision and Document Workspace, with the visit MVR and FUL link as the reference implementation. Outputs stay in Document Workspace and are linked from their source records. Templates come from the existing registry, recommended by purpose, project, site and version, and the user can override the recommendation. Work starts with a few high-value document types, with no new framework or generation agent.
5. **Deferred.** Microsoft 365 waits for company-level preparation: ADR-89 and the research stand, and nothing is implemented (no tenant, connector authentication, sync, Teams bot or indexing). EDC follows the vendor discussions. Meeting Minutes and Voice Instructions remain future extensions of Audio.

**Earlier sequence (owner, 2026-12-05, after the [independent product and architecture assessment](reviews/2026-12-05-independent-product-architecture-assessment.md)):** keep the architecture; prioritize practical agent intelligence and end-to-end CRA task completion over further workflow machinery.

1. Agent-driven Knowledge Discovery (Think finds and reads accessible Project and Company Knowledge; manual selection optional).
2. Product-specific Think instructions.
3. A practical synthetic Follow-up Letter production and quality comparison with a general-purpose AI (separately authorized paid run).
4. Judge-assisted review.
5. Finding-level decisions, authorized revision and re-review.
6. Release.

Contact Log is built on `develop` (company-test, Slice 3 first increment: [Operational records](features/operational-records.md)). Monitoring Companion, Tasks and Issues, the Project Timeline, IRB Watch and connectors stay planned. Microsoft 365 (SharePoint as a first-class Knowledge Source through the one registry, Teams as a communication source, MCP optional): [ADR-89](decisions/adr-089-microsoft-365-sharepoint-teams-integration-direction.md). Status per feature: [docs/features](features/README.md).

**Earlier (2026-12-04):** Core System readiness is closed (ADR-57) and development has moved to Product Foundation vertical slices: slice 1 document production (implemented, review and acceptance pending), slice 2 document review, revision and Company Knowledge, slice 3 project operations and operational records, then My IRB and Institution Knowledge and Enterprise Connectivity, each extending the shared foundation (ADR-60). [Checkpoint and roadmap](research/product-foundation-slice-1-checkpoint-2026-12-04.md#roadmap). The paragraphs below record the earlier roadmap states.

Agent-authored Skills passed the local and live owner demonstrations. The SIM-LINDEN document-production engineering milestone is closed. The current priority is clinical workflow knowledge and company SOP integration, followed by:

1. Evaluation on unseen clinical tasks.
2. Persistent project intelligence.
3. Workflow and communication intelligence.
4. IRB Watch integration and a controlled CRA pilot.

Future runtime capabilities include resumable agent execution, adaptive execution capacity, batch document reads and improved context management. Prioritize them against observed workflow needs and preserve case scope, authorization and metering. [Next-session handoff](handoff.md#next-session)

**Core systems, knowledge domains and composition (clarification 2026-12-04; documentation only).** ADR-53 already records that the six product capability groups (Project, Document, Communication, Monitoring and Workflow Intelligence, and the Clinical Toolkit) are compositions of one agent system, not six agents. This adds the relationships that were not yet written down. It introduces no milestone, database, agent, implementation task or evaluation requirement.

- **Three reusable core execution systems** (underlying the six groups; none is a product feature by itself):

  | System | Responsibility |
  | --- | --- |
  | Think | Context understanding, information discovery, reasoning, planning and task proposals; the primary user-facing communication layer (Interactive Task Resolution) |
  | Claude Harness | Document analysis, creation, transformation and approved revision |
  | Judge | Independent review, evidence assessment, defect identification and verification |

- **Four logical knowledge and context domains** (logical distinctions, not storage schemas; ADR-53 entities in brackets):

  | Domain | Contents | Typical scope |
  | --- | --- | --- |
  | Company Knowledge | Company SOPs, Working Files, templates, internal procedures | Organization |
  | Project Knowledge | Study protocols, plans, guidelines, authorized project decisions | Project / Study, Site |
  | Institution Knowledge | IRB forms, institutional requirements, newsletters, review schedules, submission procedures and contacts, including IRB Watch updates | Institution (an external body referenced by projects and sites) |
  | Operational Records | Project and site Contact Logs, communication history, monitoring records, issues, actions, milestones, workflow status | Project Record, Event and Decision |

- **Shared access.** All three systems may consume relevant, authorized context from any domain through the shared capabilities: retrieval (metadata-first, Enterprise Connectivity), native tools and evidence access (Evidence Intelligence). Which context a run receives is decided per task and recorded with the run; no system owns a domain.
- **Five properties stay distinct** for every source a task uses:
  1. *knowledge scope* (which domain and owner it belongs to);
  2. *task-specific source role* (C3, ADR-56: requirement, evidence or target for this task only);
  3. *document version* (immutable, pinned by digest);
  4. *applicability* (study, site, effective dates; the registry, not retrieval rank, decides it);
  5. *authorization* (who may use it, for which task).
  One never implies another: a company SOP is not applicable merely because it is current, and a source is not a requirement merely because it is company knowledge.
- **Knowledge, Skills, native tools and operational records are different things.**
  - *Knowledge* is versioned content that governs or informs work (the first three domains).
  - *Skills* are method: how to perform a kind of work (document review, monitoring, technical document handling). They are baked into images or loaded on demand and change through owner-reviewed releases.
  - *Native tools* are deterministic capabilities (document readers, renderers, validators, calculators).
  - *Operational records* are attributable facts and state about the work itself, with provenance and the ADR-53 epistemic states.
  - Frequently changing company or institution knowledge is **not** embedded in baked Skills; it is supplied as authorized, versioned context at task time. The document-review Skill change of ADR-56 is method, not knowledge.
- **Composition rule for future features.** A feature is composed from the core systems, the relevant knowledge, domain-specific tools, workflow state and a user interface. A new agent needs a concrete justification under ADR-50, not a new feature alone.
- **Alignment.** ADR-52 (knowledge contracts C1-C5, including C3 roles) and ADR-56 (task-scoped roles, element-level verification) govern how knowledge reaches a review. ADR-53 supplies entities and epistemic states. ADR-54 governs feature delivery, and the six groups and the Product Foundation roadmap are unchanged. Enterprise Connectivity supplies registry, versions and applicability; Evidence Intelligence supplies traceability; Interactive Task Resolution handles missing, conflicting or unauthorized context.

**Planned cross-cutting capability: Interactive Task Resolution (recorded 2026-12-04; not implemented, not a separate milestone).** Inspired by the interview-me skill. Mira asks the user instead of guessing, and keeps working without holding a container while it waits:
- clarifies ambiguous intent proactively; identifies missing information and necessary documents;
- asks when evidence conflicts or an authorized decision is required, before, during and after document execution;
- Think is the primary user-facing communication layer; Writer and Judge raise structured information requests that Think relays;
- persistent task state with safe resume after the user responds, with no idle execution container retained;
- keeps user-provided assertions, source-supported facts and authorized decisions distinct (ADR-53 epistemic states);
- asks nothing the available evidence already resolves, and may produce a partial draft with explicit unresolved items.
Placement: initial clarification capabilities during Clinical Intelligence Integration; evaluation during S4; persistent interaction workflows during Product Foundation. It composes existing capabilities (Think, Studio case state, the approval and findings records, run lifecycle) under ADR-50; no change to authorization, budget or accounting boundaries. Detail and open questions belong in the owner's later design review, not here.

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

### Slice 2 (in development on branch `slice-2`; not deployed)

- **Company Knowledge** ([ADR-68](decisions/adr-068-slice-2-increment-1-company-knowledge-library-2026-12-05.md)).
  - Organization-scoped registry documents (SOPs, working files, templates): immutable versions with an effective date and an applicability statement.
  - Owners and admins manage them (`knowledge.manage`); every active member reads them.
  - A conversation pins the current version of a company document selected in the picker, so it reaches Think and the Writer through the ordinary conversation-source path, with a label.
- **Formal review** ([ADR-69](decisions/adr-069-slice-2-increment-2-formal-review-requests-and-queues-and.md)).
  - A holder of `draft.share` requests a review of one shared draft version, pinned by id and digest, with an optional scope. No reference list or file roles are needed.
  - Requests appear in My Workspace and in the project's Reviews queue, filtered by what each viewer may read.
  - A Reviewer/QA (`draft.approve`) who is not the requester or the author decides once: approved, which is approval of that exact version and not release, or changes requested, with a reason.
  - OrganizationStore schema v6 holds both: added columns plus the `review_requests` table.
  - After the independent review (ADR-69 decisions 2a and 2b): queues list open requests first and apply their limit after the read check; a version's status notice follows its own formal review decision; an approved version takes no ordinary new request. Independently verified at `73be49c` (PASS; review workflow closed).
- **Knowledge discovery** ([ADR-70](decisions/adr-070-slice-2-agent-driven-knowledge-discovery-and-product-think.md)).
  - A conversation can start empty; a user selection is starting context, never a mandatory Writer input.
  - Think searches a metadata catalog of the project's documents and Company Knowledge (`OrganizationStore.discoverDocuments`; drafts excluded) and opens what it needs (`attachSource`): the version becomes an append-only conversation source (schema v7: origin, time), so the existing `agentAccess`, revocation lock and Writer admission apply unchanged.
  - Product turns stage nothing up front; opening stages one source under an audited authorization. Writer inputs are the task's subset, pinned at the proposal; a draft derives from every source connected when its brief was saved (the proposal's `context`, ADR-70 P1), so it keeps their site and blinding restrictions.
  - Product turns use their own instructions; Studio is unchanged.
- **Feature documentation:** the as-built behaviour, frontend integration and status of every feature are in [docs/features](features/README.md).
- **Product frontend (React, `/app-next`, [ADR-71](decisions/adr-071-product-frontend-stack-stage-a-acceptance-and-brand.md), [ADR-72](decisions/adr-072-stage-d-corrections-faithful-document-preview-and.md)).** A React SPA served by the same Worker at `/app-next` (Static Assets binding, only in `env.dev`), beside the unchanged `/app`.
  - It uses the existing `/api/app/*` API and server permissions. Its one addition is the read-only rendered-draft route `versions/<id>/preview`, which serves the Writer run's LibreOffice PDF under the review view's authorization.
  - Since 2026-12-07 it is on `slice-2`, the single active branch, not on `main`.
  - Every Product screen is migrated (Increments 1–7). The Stage D review was NO-GO; its corrections are developer verified and await independent closure.
  - Not deployed; `/app` remains the deployed Product interface.
  - [Product frontend](features/product-frontend.md).
- **Direction (owner, 2026-12-05).**
  - Manual document selection and explicit task-role assignment are interim mechanisms (selection is optional since ADR-70).
  - The intended workflow is conversational: Think discovers the accessible Company, Project and Institution Knowledge and Operational Records, inspects them with the existing registry, Reader and retrieval capabilities, and decides each document's role for the task at hand.
  - Roles are contextual, not stored on files. Manual selection remains an optional way to direct the agent.
- **Local preview:** `npm run product:preview` runs the real Worker under the Node shim with synthetic seed data (127.0.0.1, in-memory).

**Roadmap refresh (2026-12-03, proposed; not adopted).** S1 is in qualified closure. [Proposal section 9](research/mira-2-implementation-proposal.md#9-evidence-based-roadmap-refresh-2026-12-03) classifies capabilities and open observations under the owner's direction of capability sufficiency over premature perfection, and recommends this sequence:
1. S2 (approve, revise, re-review), with a read-only Clinical Intelligence, Company Knowledge, Think Consultation and identity investigation in parallel;
2. a decision gate, then minimal integration;
3. S3, aligned to that integration;
4. integrated reassessment of the preserved observations on fresh cases;
5. S4, held-out validation of the integrated system;
6. operational readiness.

Sections [10](research/mira-2-implementation-proposal.md#10-s2-proposal-approve-revise-and-re-review-2026-12-03) to [12](research/mira-2-implementation-proposal.md#12-decisions-requiring-owner-approval-2026-12-03) cover the S2 proposal and the owner decisions.

**Roadmap refresh (2026-12-02).** Current work is the S1–S4 sequence of the [Mira 2.0 proposal](research/mira-2-implementation-proposal.md#7-owner-review-outcome-and-implementation-sequence-2026-12-02). S1 (standalone review) is open pending SIM-ALDER and final acceptance. The Clinical Intelligence enhancement and Think Consultation workstreams run alongside it, separately authorized. The [ADR-51 amendment](decisions/adr-051-unified-capability-direction-think-as-clinical-and-project.md) records which direction items are adopted, which are candidates and which are deferred. Studio remains a development and validation environment; a user-facing UI and multi-user safety verification come before internal CRA testing.

## Future product requirement (recorded only, owner 2026-11-27): Communication Intelligence
Future communication intelligence would work from authorized emails, call transcripts, messages and meeting records. Think would identify decisions, requests and unresolved issues, then propose evidence-linked follow-up based on applicable SOPs, the project management plan, institutional requirements and project context. Outputs could support visit reports, follow-up letters, issue logs and CAPA. Keep reported statements, verified facts, procedural requirements and agent recommendations distinct. External actions require authorization. Communication records require access control, privacy, retention and organizational approval. This capability is planned.

## Clinical Utilities

The original utility catalog describes frequent CRA tasks and their evidence requirements. Document Timeline has a legacy deterministic echo implementation and a separate Think full-task demonstration. The remaining catalog is product direction. The reusable workspace is the active delivery path for new agent tasks. [Utility catalog](utilities.md)

## Model strategy

GPT-6-Luna is the working Think model for the current owner workflows. GPT-OSS-120B is the historical comparison baseline, Sonnet 5.5 serves the optional Claude Code workflow, and Jev remains a specialist candidate. Approved experiment profiles determine the model and route. The Luna Responses boundary has live evidence on bounded synthetic tasks. Independent clinical-task quality and E1-L routing acceptance remain open. [Decision record](decisions/README.md) · [Verification and evidence](handoff.md#milestones-and-evidence)

The owner wants the strongest suitable model selected by role. Candidates are GPT-6-Luna for the primary agent, GPT-6.2-Sol or another stronger suitable model for complex reasoning or an independent clinical Judge, Claude Sonnet for default professional document production, and Claude Opus for complex production or visual refinement when justified. Prefer configurable role profiles through the existing Gateway and Harness. Preserve per-execution model identity, usage and cost attribution. Recommend escalation when task evidence indicates a meaningful quality advantage. This direction records candidates for later authorization and evaluation.

## Known limitations and backlog
Current limitations and carried foundation issues are recorded in [limitations](limitations.md).
