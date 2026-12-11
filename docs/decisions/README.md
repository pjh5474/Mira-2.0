# Decisions (Mira 2.0)

For the active design, start with ADR-26 through ADR-31 and the [architecture](../architecture.md). ADR-29 supersedes the Think reader's snapshot startup in ADR-28. Earlier decisions retain their original scope and verification status. The [handoff](../handoff.md) indexes deployment and experiment evidence.

Governance questions for each task: user-visible problem? already provided by the framework/Agent? measurable improvement? actual output that proves it? can it be deferred?

One file per ADR (moved unchanged from the single `docs/decisions.md` on 2026-12-07, owner request; Git history has the original). Add a new ADR as `adr-NNN-<short-slug>.md` and a row here. `docs/decisions.md` keeps the old anchors and points here.

| ADR | Decision |
| --- | --- |
| 1 | [Greenfield (owner, 2026-11-26)](adr-001-greenfield-owner-2026-11-26.md) |
| 2 | [Execution candidates (docs read 2026-11-26)](adr-002-execution-candidates-docs-read-2026-11-26.md) |
| 3 | [Document Skills licence](adr-003-document-skills-licence.md) |
| 4 | [Primary runtime (2026-11-27, supersedes ADR-2 candidate ranking)](adr-004-primary-runtime-2026-11-27-supersedes-adr-2-candidate.md) |
| 5 | [Spending and exposure controls](adr-005-spending-and-exposure-controls.md) |
| 6 | [File boundary](adr-006-file-boundary.md) |
| 7 | [Product direction (owner, 2026-11-27)](adr-007-product-direction-owner-2026-11-27.md) |
| 8 | [Runtime and Skills optimization 2026-11-27 (non-LLM measurements; no paid run; baseline tag `gate2-baseline` = 71a0138, Gate 2 artifacts re-hashed unchanged)](adr-008-runtime-and-skills-optimization-2026-11-27-non-llm.md) |
| 9 | [Template-snapshot fixes and S01 regression 2026-11-27](adr-009-template-snapshot-fixes-and-s01-regression-2026-11-27.md) |
| 10 | [Judge Agent and Document Studio 2026-11-27 (all verification non-LLM; no paid execution)](adr-010-judge-agent-and-document-studio-2026-11-27-all-verification.md) |
| 11 | [First independent Judge evaluation 2026-11-27 (one paid run, authorized)](adr-011-first-independent-judge-evaluation-2026-11-27-one-paid-run.md) |
| 12 | [First owner-approved revision experiment 2026-11-27 (one paid run, authorized)](adr-012-first-owner-approved-revision-experiment-2026-11-27-one.md) |
| 13 | [Foundation remediation after the independent review 2026-11-27 (no deploy, no paid call)](adr-013-foundation-remediation-after-the-independent-review-2026-11.md) |
| 14 | [Remediation integration acceptance 2026-11-27 (one echo-only deploy of d0b0754, no paid call)](adr-014-remediation-integration-acceptance-2026-11-27-one-echo-only.md) |
| 15 | [Clinical Utilities as a product capability 2026-11-27 (direction only; no implementation, no paid call, no data)](adr-015-clinical-utilities-as-a-product-capability-2026-11-27.md) |
| 16 | [Foundation closure and Phase 2 proposal 2026-11-27 (documentation only; no deploy, paid call, resource or data)](adr-016-foundation-closure-and-phase-2-proposal-2026-11-27.md) |
| 17 | [Phase 2 approval and first increment 2026-11-27 (non-LLM; one echo-only deploy; no paid call)](adr-017-phase-2-approval-and-first-increment-2026-11-27-non-llm-one.md) |
| 18 | [Think routing experiment E1: safety changes, freeze, and Jev recorded (2026-11-27)](adr-018-think-routing-experiment-e1-safety-changes-freeze-and-jev.md) |
| 19 | [Phase 2 targeted remediation (2026-11-27; local only: no deploy, paid call, data or model change)](adr-019-phase-2-targeted-remediation-2026-11-27-local-only-no.md) |
| 20 | [Model strategy: GPT-6-Luna as the preferred general-purpose candidate (2026-11-28; investigation and non-LLM tests only; no deploy, paid call, credential change or dependency)](adr-020-model-strategy-gpt-6-luna-as-the-preferred-general-purpose.md) |
| 21 | [Luna route implemented behind one shared inference boundary (2026-11-28; local only: no deploy, paid call, resource, credential change or real data)](adr-021-luna-route-implemented-behind-one-shared-inference-boundary.md) |
| 22 | [Luna compatibility preflight (local only)](adr-022-luna-compatibility-preflight-local-only.md) |
| 23 | [Luna compatibility closure and E1-L preparation (2026-11-28)](adr-023-luna-compatibility-closure-and-e1-l-preparation-2026-11-28.md) |
| 24 | [E1-L evaluation integrity](adr-024-e1-l-evaluation-integrity.md) |
| 25 | [E1-L closure and targeted routing follow-up](adr-025-e1-l-closure-and-targeted-routing-follow-up.md) |
| 26 | [Private clinical workspace](adr-026-private-clinical-workspace.md) |
| 27 | [Targeted private workspace remediation](adr-027-targeted-private-workspace-remediation.md) |
| 28 | [Original document tools for Think](adr-028-original-document-tools-for-think.md) |
| 29 | [Prebuilt document reader on the existing container binding](adr-029-prebuilt-document-reader-on-the-existing-container-binding.md) |
| 30 | [Workspace capacity and completion after the SIM-DAL failure](adr-030-workspace-capacity-and-completion-after-the-sim-dal-failure.md) |
| 31 | [Owner-reviewed case Skills](adr-031-owner-reviewed-case-skills.md) |
| 32 | [Think delegates document production to Claude Code](adr-032-think-delegates-document-production-to-claude-code.md) |
| 33 | [Configurable model roles](adr-033-configurable-model-roles.md) |
| 34 | [Explicit DOCX outline coverage](adr-034-explicit-docx-outline-coverage.md) |
| 35 | [General CRA workflow Skills for synthetic evaluation](adr-035-general-cra-workflow-skills-for-synthetic-evaluation.md) |
| 36 | [Explicit workspace source paths and pending proposal state](adr-036-explicit-workspace-source-paths-and-pending-proposal-state.md) |
| 37 | [Controlled company knowledge through registered sources](adr-037-controlled-company-knowledge-through-registered-sources.md) |
| 38 | [Opt-in extended workspace profile](adr-038-opt-in-extended-workspace-profile.md) |
| 39 | [XLSX Working Files through the existing Writer](adr-039-xlsx-working-files-through-the-existing-writer.md) |
| 40 | [SIM-KESTREL platform remediation](adr-040-sim-kestrel-platform-remediation.md) |
| 41 | [Independent review remediation of ADR-40](adr-041-independent-review-remediation-of-adr-40.md) |
| 42 | [Residual F2, F4 and F5 corrections after closure verification](adr-042-residual-f2-f4-and-f5-corrections-after-closure-verification.md) |
| 43 | [Final execution-boundary corrections for reader accounting and Writer admission](adr-043-final-execution-boundary-corrections-for-reader-accounting.md) |
| 44 | [One execution boundary in the reader](adr-044-one-execution-boundary-in-the-reader.md) |
| 45 | [Up to three production proposals per Think turn](adr-045-up-to-three-production-proposals-per-think-turn.md) |
| 46 | [Configurable primary agent model](adr-046-configurable-primary-agent-model.md) |
| 47 | [Task A comparative outcome and improvement priorities](adr-047-task-a-comparative-outcome-and-improvement-priorities.md) |
| 48 | [Proposed: direct evidence and context augmentation (not authorized)](adr-048-proposed-direct-evidence-and-context-augmentation-not.md) |
| 49 | [Owner decisions on evidence access, Document Review and output contracts](adr-049-owner-decisions-on-evidence-access-document-review-and.md) |
| 50 | [Native Capability First and capability-based architecture](adr-050-native-capability-first-and-capability-based-architecture.md) |
| 51 | [Unified capability direction: Think as Clinical and Project Intelligence](adr-051-unified-capability-direction-think-as-clinical-and-project.md) |
| 52 | [S2 closure dispositions, execution-gate classification and knowledge-access direction (owner decisions 2026-12-03)](adr-052-s2-closure-dispositions-execution-gate-classification-and.md) |
| 53 | [Product Design Track alignment and target entity model](adr-053-product-design-track-alignment-and-target-entity-model.md) |
| 54 | [Product feature development and acceptance model (owner decision 2026-12-03)](adr-054-product-feature-development-and-acceptance-model-owner.md) |
| 55 | [Prebuilt Writer and Judge images (owner acceptance 2026-12-03)](adr-055-prebuilt-writer-and-judge-images-owner-acceptance-2026-12-03.md) |
| 56 | [Company Knowledge follow-up after Stage 1, C3 and element-level verification, S4 carry-over, Product Foundation parallelism (owner decision 2026-12-04)](adr-056-company-knowledge-follow-up-after-stage-1-c3-and-element.md) |
| 57 | [S4 final disposition, Core System readiness closure and Product Foundation transition (owner decisions 2026-12-04)](adr-057-s4-final-disposition-core-system-readiness-closure-and.md) |
| 58 | [Product Foundation approval and slice 1 design (owner decisions 2026-12-04)](adr-058-product-foundation-approval-and-slice-1-design-owner.md) |
| 59 | [IRB Watch integration direction and authentication provider (owner decision 2026-12-04)](adr-059-irb-watch-integration-direction-and-authentication-provider.md) |
| 60 | [Shared product foundation and Cloudflare account portability (owner constraints 2026-12-04)](adr-060-shared-product-foundation-and-cloudflare-account.md) |
| 61 | [Safe application updates while users are active (owner operational constraint 2026-12-04)](adr-061-safe-application-updates-while-users-are-active-owner.md) |
| 62 | [Slice 1 review corrections PF-01–PF-11 (2026-12-04)](adr-062-slice-1-review-corrections-pf-01pf-11-2026-12-04.md) |
| 63 | [Slice 1 closure corrections, contract level (2026-12-04)](adr-063-slice-1-closure-corrections-contract-level-2026-12-04.md) |
| 64 | [Slice 1 residual contract corrections (2026-12-04)](adr-064-slice-1-residual-contract-corrections-2026-12-04.md) |
| 65 | [Slice 1 simplification-first corrections (2026-12-05)](adr-065-slice-1-simplification-first-corrections-2026-12-05.md) |
| 66 | [Final PF-03 result boundary corrections (2026-12-05)](adr-066-final-pf-03-result-boundary-corrections-2026-12-05.md) |
| 67 | [Complete the PF-03 simplification (2026-12-05)](adr-067-complete-the-pf-03-simplification-2026-12-05.md) |
| 68 | [Slice 2, increment 1: Company Knowledge library (2026-12-05)](adr-068-slice-2-increment-1-company-knowledge-library-2026-12-05.md) |
| 69 | [Slice 2, increment 2: formal review requests and queues, and the agent-driven knowledge direction (2026-12-05)](adr-069-slice-2-increment-2-formal-review-requests-and-queues-and.md) |
| 70 | [Slice 2: agent-driven knowledge discovery and Product Think instructions (owner decisions, 2026-12-05)](adr-070-slice-2-agent-driven-knowledge-discovery-and-product-think.md) |
| 71 | [Product frontend stack, Stage A acceptance and brand-independent theming (owner decisions, 2026-12-06)](adr-071-product-frontend-stack-stage-a-acceptance-and-brand.md) |
| 72 | [Stage D corrections, faithful document preview and evaluation-first roadmap (owner decisions, 2026-12-07)](adr-072-stage-d-corrections-faithful-document-preview-and.md) |
| 73 | [Stage D closure: proportionate acceptance, accepted residuals and the synthetic-pilot PDF-copy exception (owner decisions, 2026-12-07)](adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md) |
| 74 | [Company environment: Unified Billing for Think and Writer, and an explicitly named Think model (owner decisions, 2026-12-07)](adr-074-company-unified-billing-and-explicit-think-model.md) |
| 75 | [Standard Sol workspace input limit (2026-12-07)](adr-075-sol-standard-workspace-context.md) |
| 76 | [Korean glyph selection in editable DOCX (2026-12-07)](adr-076-korean-fonts-in-editable-docx.md) |
| 77 | [Production/test separation and the continuous pilot envelope (owner approval, 2026-12-08)](adr-077-production-test-separation-and-continuous-pilot.md) |
| 78 | [Clinical Intelligence and progressive integration](adr-078-clinical-intelligence-progressive-integration.md) |
| 79 | [Pre-approval clarification in Product Think](adr-079-pre-approval-clarification-continuity.md) |
| 80 | [Controlled-template verifier applicability](adr-080-controlled-template-verification-applicability.md) |
| 81 | [Native Product conversation history (N1)](adr-081-native-product-conversation-history.md) |
| 82 | [Native compaction and conversation search (N2)](adr-082-native-compaction-and-conversation-search.md) |
| 83 | [Conversation-scoped working memory (N3)](adr-083-conversation-working-memory.md) |
| 84 | [Joined procedural specialist adapter (Slice 4)](adr-084-joined-procedural-specialist.md) |
| 85 | [Persistent evidence references and claim-level citations (G3–G5)](adr-085-persistent-evidence-references-and-citations.md) |
| 86 | [Audio as a communication source for Contact Log, Operational Records and monitoring (direction only)](adr-086-audio-as-a-communication-source.md) |
| 87 | [Native Foundation acceptance and Knowledge RAG planning](adr-087-native-foundation-acceptance-and-knowledge-rag-planning.md) |
| 88 | [Knowledge RAG on by default in development and testing](adr-088-knowledge-rag-default-on-in-development-and-testing.md) |
| 89 | [Microsoft 365 direction: SharePoint as a Knowledge Source, Teams as a communication source, MCP optional](adr-089-microsoft-365-sharepoint-teams-integration-direction.md) |

Early evidence logs and gate results (2026-11-26/27, not ADRs): [early-evidence-2026-11-26-27.md](early-evidence-2026-11-26-27.md).
