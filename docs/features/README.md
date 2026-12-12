# Mira feature documentation

This is the living reference for what Mira does: each feature's CRA workflow, as-built behaviour, frontend integration, code and status. It exists so that:
- the owner can see what has been built, how to use it and what remains planned;
- a future UI/UX redesign (with a design specialist) keeps every capability, interaction and API contract, while being free to change layout and visual design;
- development sessions keep one current picture of the product instead of reconstructing it from ADRs and handoff notes.

It does **not** replace the authoritative records. Decisions live in [decisions.md](../decisions/README.md) (ADRs), the system design in [architecture.md](../architecture.md), the product plan in the [Product Foundation implementation plan](../research/product-foundation-implementation-plan.md), current status and next steps in the [handoff](../handoff.md), and known gaps in [limitations.md](../limitations.md). Feature pages link to them rather than repeat them. When a feature page and an ADR disagree, the ADR governs and the feature page is corrected.

Last broad code review was on 2026-12-07 after the Stage D correction pass on `c0b013b` on branch `slice-2`. It covers the React frontend Increments 1–7, the Stage D corrections, the rendered draft preview (OWN-01) and the company echo deployment of `5b3d756`. The second company smoke subsequently exercised Product with live Sol and simulated Writer. The owner accepted the workflow and confirmed the synthetic Word font correction at `f4b7598`. SIM-WREN Round 1 then ran Product end to end with live Sol and a paid Claude Sonnet 5.5 Writer. Formal rubric scoring is incomplete, and the observed quality findings are not yet corrected. The company environment is back on Echo. [Round 1 record](../experiments/sim-wren-eval-1-results.md) · [closeout handoff](../handoff.md#end-of-day-closeout-and-sim-wren-round-1-conclusion-2026-12-07)

## How to read the status columns

**Implementation status** (what exists in code):

| Label | Meaning |
|---|---|
| **Product** | Implemented and connected to the product frontend (`/app`). |
| **Product (backend only)** | Implemented in the product API and store, but no frontend control calls it yet. |
| **Partial** | Some of the intended capability exists in the product; the rest is planned. |
| **Core only** | Implemented in Mira's core system (Studio, case engine, Skills, utilities) but not integrated into the product. |
| **Planned** | Approved direction or backlog; no implementation. Nothing on such a page describes as-built behaviour. |
| **Restricted** | Implemented but intentionally limited or kept out of the product (for example Studio, developer-only routes). |

**Verification and acceptance status** is kept separate, because implementation is not acceptance (AGENTS.md, "Evidence and Accountability"):

| Label | Meaning |
|---|---|
| **Developer verified** | Local automated tests and checks by the implementing developer (`npm run test:product` etc.). Not independent. |
| **Independently verified** | An independent review verified the implementation or its corrections. |
| **Owner accepted** | The owner accepted the behaviour (as a reviewer of the design, in the browser, or as a CRA user; the page says which). |
| **Deployed** | Running in a Cloudflare environment. Production (`mira-company-dev`) runs `v2.0.0-pilot.8` (2026-12-13) with every capability company-test has: Think's record tools, automatic organization, large-document reading, audio, the Procedure Specialist and Knowledge RAG ([release record](../release-pilot6.md)). Older per-page "not deployed" notes are dated history. |

Real clinical data and production use are not authorized for any feature ([ADR-57](../decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md)).

## Feature inventory

Branch context (current): `main` is the release branch and carries `v2.0.0-pilot.5`, which is live in Production. `develop` is active. The Slice 1 and Slice 2 notes on the pages below are historical.

| Feature | Page | Implementation | Verification / acceptance |
|---|---|---|---|
| Sign-in (Cloudflare Access), Mira user identity | [Identity and organization](identity-and-organization.md) | Product | Slice 1: independently verified; not deployed |
| Organizations, invitations, organization members | [Identity and organization](identity-and-organization.md) | Product | Slice 1: independently verified |
| Roles and permissions (organization and project), default deny | [Identity and organization](identity-and-organization.md) | Product | Slice 1: independently verified; `draft.approve` (Slice 2): developer verified |
| Unblinding authority and unblinded access | [Identity and organization](identity-and-organization.md) | Partial (granting is in the UI; owner delegation is backend only) | Slice 1: independently verified |
| Usage and audit views; organization export | [Identity and organization](identity-and-organization.md) | Product (organization views); backend only (project views, export) | Slice 1: independently verified |
| Platform operator administration | [Identity and organization](identity-and-organization.md) | Restricted (admin token routes, no UI) | Slice 1: independently verified |
| Projects, study sites, team, site assignment; institution list | [Projects, sites and team](projects-sites-and-team.md) | Product | Slice 1: independently verified |
| Project document registry and immutable versions | [Project documents](project-documents.md) | Product | Slice 1: independently verified |
| Company Knowledge (SOPs, working files, templates) | [Company Knowledge](company-knowledge.md) | Product | Developer verified; owner accepted the review of the increment; stale-picker and date corrections independently verified |
| Private conversations with the Mira Assistant (Think) | [Conversations and Think](conversations-and-think.md) | Product | Slice 1: independently verified; Think not exercised in the local preview |
| Native Foundation and reply evidence references | [Conversations and Think](conversations-and-think.md) | Product | Owner accepted progression after the six-turn company-test Sol continuation. The decision records observed capabilities and remaining verification limits. [ADR-87](../decisions/adr-087-native-foundation-acceptance-and-knowledge-rag-planning.md) |
| Knowledge RAG integration | [Implementation and evaluation](../research/knowledge-rag-integration-plan.md) | Product discovery (hybrid AI Search in `findDocuments`); company-test and Production (pilot.8), each in its own private namespace | kr-sol-1 closed (11.42 against 11.25 of 12); on in company-test by ADR-88; in Production by owner decision 2026-12-13, with the 15 existing versions backfilled. Index cleanup of retired and deleted versions and in-ledger usage stay open |
| Standard Sol workspace context | [Conversations and Think](conversations-and-think.md) | Product and Studio | 128,000 estimated input tokens per call, locally exercised and verified in company Worker status. The second company smoke answered and settled. |
| Reader (original documents for Think) | [Conversations and Think](conversations-and-think.md) | Product (inside conversations) | Core: Cloudflare runtime verified (SIM-DAL); product path: independently verified |
| Agent-driven knowledge discovery (Project + Company Knowledge), contextual document roles | [Conversations and Think](conversations-and-think.md#knowledge-discovery-as-built-adr-70) | Product (branch `slice-2`, ADR-70) | [Independent review](../reviews/2026-12-05-adr-70-independent-review.md) of `ada6648`: CONDITIONAL PASS; P1 and original P2 [closed](../reviews/2026-12-05-adr-70-closure-verification.md) at `74e5465`; audit-retry residual corrected (developer verified). The owner confirmed discovery and reading in the second company Sol smoke. |
| Product-specific Think instructions | [Conversations and Think](conversations-and-think.md#knowledge-discovery-as-built-adr-70) | Product (branch `slice-2`, ADR-70) | Developer verified (scripted). Exercised live in SIM-WREN Round 1. The owner observed conservative handling of reported and completed actions, with formal scoring incomplete. [Record](../experiments/sim-wren-eval-1-results.md) |
| Document production (proposal, execution approval, Writer) | [Document production](document-production.md) | Product | The owner accepted the second company smoke and the corrected synthetic DOCX in Word. In SIM-WREN Round 1 the paid Writer completed and published a draft. Content-completeness and DOCX-layout findings are open. The environment is back on Echo. [Record](../experiments/sim-wren-eval-1-results.md) |
| Clinical Intelligence Slice 1, grounded production handoff | [Document production](document-production.md#functional-specification-as-built) | Implemented locally in Product | Scripted Think and Echo stand-in exercised the Product path. Clinical quality evaluation pending. [ADR-78](../decisions/adr-078-clinical-intelligence-progressive-integration.md) |
| Clinical Intelligence Slice 2, controlled-template verification | [Document production](document-production.md#functional-specification-as-built) | Implemented locally in shared document runtime | Plain, forms-only and mixed templates verified offline. Live Writer adherence and exact inspected-render identity remain open. [ADR-80](../decisions/adr-080-controlled-template-verification-applicability.md) |
| Interactive Intelligence before approval | [Conversations and Think](conversations-and-think.md#pre-approval-clarification) | Implemented locally in Product | Scripted multi-turn, attribution, partial-draft and approval checks. Clinical evaluation and proposal amendment remain separate. [ADR-79](../decisions/adr-079-pre-approval-clarification-continuity.md) |
| Scoped native Think context | [Reconciliation](../research/native-think-context-reconciliation.md) | Proposed | Existing native session and custom input projection investigated. Product change awaits owner approval and local comparison. |
| Optional native specialist consultation | [Product adapter proposal](../research/clinical-specialist-product-adapter.md) | Product (`consultProcedure`, ADR-84); on by default in company-test and Production (pilot.8) | Offline mechanics verified (think-rt). Offered live twice and never chosen by Think (nf-live-2, nf-live-3); no measured value beyond the shared clinical Skills; a removal candidate ([assessment](../release-pilot6.md#decisions)) |
| Required-content contract and draft assessment | [Document production](document-production.md#required-content-contract-and-draft-assessment) | Product | Slice 1: independently verified. **Open:** in SIM-WREN Round 1 the text check reported visible content as not found in six groups, including a confirmed verbatim false negative. The root cause is not yet investigated. [Record](../experiments/sim-wren-eval-1-results.md#8-confirmed-improvement-opportunities-recorded-not-implemented) |
| Drafts: content review record, read-only text, export, sharing | [Document production](document-production.md#functional-specification-as-built) | Product | Slice 1: independently verified |
| Review requests, review queues, human formal approval | [Review and approval](review-and-approval.md) | Product | **Independently verified** at `73be49c` (PASS; all four items closed: pending visibility, approval status consistency, approved-version restriction, synthetic DOCX preview). Owner browser acceptance and deployed acceptance pending |
| Judge-assisted review | [Review and approval](review-and-approval.md#judge-assisted-review) | Core only (Studio) | S1 and S4 verified on synthetic cases. Owner accepted the [Clinical Intelligence cohort plan](../research/clinical-intelligence-judge-baseline-plan.md) in principle. Execution approval is pending and Product integration is planned. |
| Finding-level decisions, revision, re-review | [Review and approval](review-and-approval.md#finding-level-decisions-revision-and-re-review) | Core only (Studio) | Core: S4 evidence; product integration not started |
| Release (issuance, transmission) | [Review and approval](review-and-approval.md#release) | Planned | — |
| Contact Log, Communications | [Operational records](operational-records.md) | Released; company-test and Production (pilot.6) | Product 80/80, think-rt Product 48/48, live cl-live-1 |
| Issues, Actions and Decisions | [Operational records](operational-records.md#issues-actions-and-decisions-built-2026-12-11-company-test) | Released; company-test and Production (pilot.6) | Product 78/78, live ia-live-1 |
| Owner links, Contact Log item links, partial approval; Project Timeline (milestones, overview, site comparison, activity history) | [Operational records](operational-records.md#project-timeline-built-2026-12-11-company-test-schema-12) | Released; company-test and Production | Product 80/80, think-rt Product 48/48, live tl-live-1 |
| Audio recordings: Communications and conversation upload, background transcription, titles, site suggestions, transcript review, proposals, playback at cited time spans | [ADR-86](../decisions/adr-086-audio-as-a-communication-source.md) | Released; company-test and Production (pilot.8, owner decision) | Product 84/84, live au-live-1 |
| Notes, Project Q&A (direct, recorded, Mira review, publication), automatic organization (Clef-flash) | [Operational records](operational-records.md#notes-project-qa-and-automatic-organization-built-2026-12-11-company-test-schema-14) | Released; company-test and Production, including automatic organization (pilot.6) | Product 85/85 |
| Monitoring Intelligence: visits, visit workspace, preparation, post-visit records, MVR/FUL drafts, report deadlines from project rules | [Operational records](operational-records.md#monitoring-intelligence-built-2026-12-11-company-test-schema-15) | Released; company-test and Production | Product 86/86 |
| Project Workbook: deterministic XLSX (all logs) and per-list CSV | [Operational records](operational-records.md#project-workbook-and-contextual-documents-built-2026-12-12-company-test) | Released; company-test and Production | Product 89/89, browser check 315/315; developer verified |
| Contextual document generation: Protocol Deviation Report from an issue | [Operational records](operational-records.md#project-workbook-and-contextual-documents-built-2026-12-12-company-test) | Released; company-test and Production | Product 90/90; Think path not yet exercised live |
| Tasks and Issues, open items and commitments | [Operational records](operational-records.md) | Planned (Slice 3) | — |
| Monitoring Companion (feature group: preparation, visit support, MVR and follow-up letters, findings and issues, action tracking, next visit) | [Operational records](operational-records.md#monitoring-companion-planned-feature-group) | Planned (first part: Slice 3 monitoring preparation) | — |
| Calendar, Portfolio | [Operational records](operational-records.md) | Planned | — |
| Meeting Minutes from recordings (and later Teams transcripts) | [ADR-86](../decisions/adr-086-audio-as-a-communication-source.md#future-extensions-recorded-2026-12-11) | Planned | — |
| Voice Instructions (push-to-talk in Conversations) | [ADR-86](../decisions/adr-086-audio-as-a-communication-source.md#future-extensions-recorded-2026-12-11) | Planned | — |
| Clinical Toolkit: Document Timeline | [Clinical Toolkit](clinical-toolkit.md) | Core only (Studio, echo extraction) | Core: echo Cloudflare runtime verified; Think Timeline demonstration PASS |
| Clinical Toolkit: other utilities (backlog) | [Clinical Toolkit](clinical-toolkit.md) | Planned | — |
| Clinical and document Skills; agent-authored Skills | [Clinical Toolkit](clinical-toolkit.md#as-built-core) | Core only (Skills are used by Think, Writer and Judge; authoring is Studio only). Shared clinical writing Skills (MVR, Follow-up Letter, Deviation Report, CAPA) on company-test | Core: live owner PASS for agent-authored Skills; writing Skills compared live 8/8 ([results](../experiments/clinical-skills-compare-results.md)) |
| IRB Watch integration, My IRB, Institution Knowledge | [IRB Watch and connectivity](irb-watch-and-connectivity.md) | Planned (ADR-59) | — |
| Enterprise connectivity (NAS, email, EDC) | [IRB Watch and connectivity](irb-watch-and-connectivity.md#enterprise-connectivity-planned) | Planned | — |
| Studio (developer and evaluation environment) | [Studio and platform](studio-and-platform.md) | Restricted (never a product route) | Core: Cloudflare runtime verified |
| Execution gates, budgets and accounting | [Studio and platform](studio-and-platform.md#execution-gates-budgets-and-accounting-shared) | Product (shared contract) | Slice 1 independently verified. Sol Think-only case-budget option locally verified. |
| Product conversation request limits (ten Think requests per conversation and evaluation run; $0.10 reservation and $0.30 ceilings unchanged) | [Conversations and Think](conversations-and-think.md#knowledge-discovery-as-built-adr-70) | Product (branch `slice-2`) | Developer verified; owner accepted (2026-12-05) |
| Draft confidentiality: drafts keep the site and blinding restrictions of every source connected when the brief was saved | [Document production](document-production.md#functional-specification-as-built) | Product (branch `slice-2`, ADR-70 P1) | Independently verified (P1 closed); conservative over-restriction owner accepted |
| Local synthetic preview | [Local preview](#local-synthetic-preview) | Development aid | Developer verified (HTTP); not yet clicked through by the owner |
| Product frontend (React, `/app/`; the one Product frontend since 2026-12-07, `/app-next` redirects): shell, navigation, theme, Conversation Workspace, Document & Review Workspace, My Workspace and review queues, Project Documents and Company Knowledge, Team, Sites and Administration, Project Overview and the welcome gate | [Product frontend](product-frontend.md) | Pilot (synthetic data). Deployed to company-dev at `/app` as `7ee0ce9c` (2026-12-07; `/app-next` redirects); owner route confirmation pending | Accepted by the owner for the synthetic-data pilot under [ADR-73](../decisions/adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md) after the company browser checks (2026-12-07) |

**Monitoring Companion** (owner decision 2026-12-05) is a planned workflow-oriented feature group, not a separate agent or subsystem: monitoring preparation, visit support, MVR and Follow-up Letter production, findings and issue management, follow-up action tracking and next-visit preparation, reusing Knowledge, Conversation, Document Production, Review, Contact Log and Task/Issue capabilities. Scope to be set through CRA workflow simulations; see [Operational records](operational-records.md#monitoring-companion-planned-feature-group).

## Development sequence (owner, 2026-12-05)

After the [independent product and architecture assessment](../reviews/2026-12-05-independent-product-architecture-assessment.md) (advisory): keep the architecture and put practical agent intelligence and end-to-end CRA task completion before more workflow machinery.

1. Agent-driven Knowledge Discovery (Think finds and reads accessible Project and Company Knowledge; manual selection optional). **Implemented on `slice-2` (ADR-70). Independent review CONDITIONAL PASS; P1 and original P2 independently closed; audit-retry residual developer verified.**
2. Product-specific Think instructions. **Implemented with step 1 (ADR-70).**
3. A practical synthetic Follow-up Letter production and quality comparison with a general-purpose AI (separately authorized paid run). **SIM-WREN materials prepared, independently reviewed and corrected. Round 1 is concluded: the live Product run and an owner comparison with a general-purpose Claude Opus. The original results are preserved, and formal rubric scoring is incomplete. The proposed next step is an audit of the existing skills and prompts.** [Round 1 record](../experiments/sim-wren-eval-1-results.md) · [Procedure](../experiments/follow-up-letter-comparison-procedure.md) · [Materials](../../evals/sim-wren/README.md)
4. Judge-assisted review.
5. Finding-level decisions, authorized revision and re-review.
6. Release.

**Superseded for steps 4–6 (owner, 2026-12-07, [ADR-72](../decisions/adr-072-stage-d-corrections-faithful-document-preview-and.md)).** The owner accepted the central conclusion of the [2026-12-07 strategy review](../reviews/2026-12-07-independent-product-strategy-review.md): engineering maturity is not evidence of product usefulness. The immediate sequence is:
1. Stage D corrections.
2. Independent closure verification.
3. Owner acceptance.
4. Company React deployment.
5. Synthetic Echo runtime acceptance.
6. SIM-WREN live-model evaluation.
7. A development decision from its evidence.

Steps 4–6 above (Judge-assisted review, finding decisions and revision, release) are candidates, not an approved sequence. The next priority follows the evaluation's observed failure or value; ADR-72 decision 4 has the table, including the project-continuity candidate (confirmed follow-up items retrievable in the next conversation).

## Product direction that applies to every feature

These are owner decisions; each feature page applies them. Sources: [AGENTS.md principles](../../AGENTS.md#principles), [ADR-50](../decisions/adr-050-native-capability-first-and-capability-based-architecture.md), [ADR-53](../decisions/adr-053-product-design-track-alignment-and-target-entity-model.md), [ADR-54](../decisions/adr-054-product-feature-development-and-acceptance-model-owner.md), [ADR-65](../decisions/adr-065-slice-1-simplification-first-corrections-2026-12-05.md), [ADR-69](../decisions/adr-069-slice-2-increment-2-formal-review-requests-and-queues-and.md).
- **Practical CRA and PM workflows first.** Features are designed from realistic clinical workflow simulations (visit follow-up, review before issue, open items), and accepted by the owner as a CRA user, not by test counts.
- **Compose three capabilities.** Think (project intelligence), Judge (independent review) and the Claude Harness (document execution) with authorized project context. No feature-specific agent, runtime or workflow engine.
- **Agents reason; software controls.** Agents interpret documents, applicability and evidence. Deterministic code handles authorization, scope, version pinning, approvals, lifecycle, audit and budgets. No deterministic clinical-interpretation engines.
- **Agent-driven knowledge, manual selection optional.** Users should be able to delegate a task conversationally; the agent discovers and inspects authorized knowledge and decides each document's task-specific role. Picking documents and assigning roles by hand is an interim mechanism that stays as an option.
- **Four approvals are never merged.** Run (execution) approval, content review, formal approval and external release are separate acts by permitted people. AI review is not approval; approval is not release.
- **Simplicity and proportionality.** Reuse the Product Foundation contracts (registry, authorization, conversation sources, execution, accounting, audit). Simplify or restrict before adding defensive logic.

## Shared contracts (used by every product feature)

A redesigned frontend must respect these; they are enforced on the server, so the UI can only hide or show controls, never grant access.
- **One API surface.** Every product call is `/api/app/...` with a verified Cloudflare Access identity (`cf-access-jwt-assertion`). State-changing requests must carry the header `x-mira-app: 1`. Responses are JSON with `error` (and sometimes `reason`) on failure. Code: `handleProduct` in `src/product/api.ts`.
- **Organization-scoped routes.** Content lives under `/api/app/orgs/<orgId>/...`. The organization's Durable Object (`OrganizationStore`, `src/product/organization.ts`) decides every content operation from its own records; the Worker only authenticates and forwards.
- **Not found vs denied.** Content the caller may not read is answered 404 ("not found"), so existence is not revealed. 403 means the caller can see the object but may not perform the action. 409 means the state does not allow it (for example, a stale version or a request that is no longer open).
- **Version identity.** Every document version is immutable, identified by id and SHA-256, and stored under `org/<orgId>/d/<docId>/<versionId>/<name>` in R2. Work pins versions; approvals bind to the exact version and digest.
- **Audit.** Every material act is an audit event (actor, action, project, target, detail). Code: `#audit` in `OrganizationStore`; views: `auditLog`.
- **Frontend.** The React application in `frontend/`, served by `serveProduct` (`src/product/static.ts`) at `/app` ([Product frontend](product-frontend.md)). The earlier single-file page (`src/product/app.js.txt`, hash routes `#/…`) was retired on 2026-12-07. Where a feature page's frontend table still names `#/…` screens, it describes that retired page; the current screens are in [Product frontend](product-frontend.md).

## Local synthetic preview

`npm run product:preview` runs the real Worker under the Node shim with synthetic seed data, in memory, on `127.0.0.1` only (`scripts/product-preview.mjs`). Open `http://127.0.0.1:8788/preview` and choose a synthetic user: Owner, Admin, PM, CRA (site 01) or Reviewer/QA. `--port N` changes the port.

Seeded: one organization ("Synthetic CRO (preview)"), project SYN-101 with sites 01 and 02, a Monitoring Plan and site 01 visit notes, two Company Knowledge documents (SOP-MON-01 and an action-item checklist working file), and a **shared draft DOCX follow-up letter** (site 01, visit 2) with an **open formal review request**. The letter deliberately contains ordinary review points (one action item has no due date although SOP-MON-01 requires one) so the Reviewer/QA can approve or request changes.

Limits: Think and the Writer are stubbed (`product-echo`), so the assistant does not answer and no new drafts are produced; storage is in memory and lost on exit; identities are local stand-ins, not Cloudflare Access. It is a development aid, not a deployment.

**UI/UX fixtures (branch `ui-ux`, opt-in):** `npm run product:preview -- --fixtures` additionally seeds labelled `[시뮬레이션]` states the default preview cannot show: a proposal awaiting execution approval, a paid-consent screen (display only), Writer runs running / cancelled / blocked, a finished draft with required-content warnings, and a blinded, site-restricted project SYN-202 with an unblinded CRA, a blinded document and a locked conversation. They are produced through the real Product routes and case ledger; only the Writer is an in-process stand-in (no model, no cost). With the flag the preview's policy is `per-role` with an echo Writer (so execution conditions can be computed); without it the preview is unchanged. The paid-consent screen rewrites one conversation's execution conditions and their digest for display; the server refuses a start from it (409). Details: [Stage A report](../research/ui-ux-stage-a-frontend-foundation-2026-12-06.md#preview-fixtures).

**Product frontend:** after `npm run app:build`, the preview serves the React frontend at `/app/` through the Worker's own serving code (choosing a user opens it; `/app-next` redirects). Without a build, `/app` is not served.

## Keeping this documentation current

A feature increment is **not complete** until its feature page reflects the implementation. Update the relevant page in the same change (or the same session) when:
- a feature is implemented or extended, or its behaviour changes;
- a frontend interaction, route or API contract is added or changed;
- a capability is restricted, removed or deferred;
- verification or acceptance status changes (record which review and which commit);
- a product workflow decision is made or revised (link the ADR).

Keep it proportional: Markdown only, link to ADRs and plans instead of copying them, cite stable file paths and symbol names (not line numbers), and do not document internal helpers or describe planned behaviour as built. This rule is recorded in [AGENTS.md](../../AGENTS.md#working-conventions).
