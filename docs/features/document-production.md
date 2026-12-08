# Document production (Writer) and drafts

**Status.** Product (Slice 1). Independently verified (`1406664`). The owner accepted the company smoke with the simulated Writer and confirmed the corrected synthetic DOCX in Word. In SIM-WREN Round 1 the paid Claude Sonnet 5.5 Writer produced, published and rendered a draft in company Product. Formal rubric scoring is incomplete, and the observed findings are open and not corrected. They cover the text check's false negatives, Writer content completeness and DOCX table and line-break layout. The company environment is back on Echo, with the paid Writer off. Core Writer: paid model verified on synthetic cases (SIM-LINDEN, SIM-ORCHARD, S4). [Round 1 record](../experiments/sim-wren-eval-1-results.md) · [closeout handoff](../handoff.md#end-of-day-closeout-and-sim-wren-round-1-conclusion-2026-12-07)

**Decisions.** [ADR-32](../decisions/adr-032-think-delegates-document-production-to-claude-code.md) (Think delegates production to the Claude Harness), [ADR-45](../decisions/adr-045-up-to-three-production-proposals-per-think-turn.md), [ADR-55](../decisions/adr-055-prebuilt-writer-and-judge-images-owner-acceptance-2026-12-03.md), [ADR-57](../decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md) §5 and [plan §11](../research/product-foundation-implementation-plan.md#11-required-content-correction-s4-veilwater-carry-forward) (required content), [ADR-58](../decisions/adr-058-product-foundation-approval-and-slice-1-design-owner.md) §5–§7, [ADR-62](../decisions/adr-062-slice-1-review-corrections-pf-01pf-11-2026-12-04.md) PF-04 and PF-08 (draft export, execution contract).

## Purpose and CRA workflow

CRAs write many site-facing documents from visit evidence: visit confirmation letters, follow-up letters with action items, reports in a site or company template. Mira drafts them from the authorized sources, completes the template, and says honestly what it could not verify, so the CRA reviews a draft instead of writing from scratch.

Workflow simulation (Slice 1 acceptance shape): a CRA opens a conversation with the visit notes, the site template and the SOP; asks for the follow-up letter; Think proposes it with a required-content contract (for example "reply route: to resolve from sources 09–15"); the CRA reviews the exact proposal and execution conditions and approves the run; the Writer produces an editable DOCX and a required-content ledger; the CRA checks the flagged items, records a content review, exports the draft for review and, if appropriate, shares it with the project.

Responsibilities:
- **Think:** proposes the document, its sources, template and required content with a basis (`owner_reserved`, `to_resolve_from_sources`, `specified`). Never turns "I did not inspect it" into an owner reservation. Cannot start the Writer.
- **User** (`execution.approve`): approves one exact proposal and execution contract; confirms paid execution explicitly.
- **Writer** (Claude Code in the Harness): writes the document, fills verifiable items with citations, leaves placeholders only for owner-reserved or unverifiable items with reasons, blocks on conflicting sources, returns `required-content.json`.
- **Software:** binds the approval to the proposal and contract digests, reserves budget, re-checks access at admission and delivery, verifies artifacts, checks the document text, publishes the draft once.

## Functional specification (as built)

**Proposal and execution.**
- **Clinical Intelligence handoff (locally exercised).** The existing proposal carries the audience, evidence attribution, conditional clocks and content destinations in its instructions. The Product Writer wrapper (`2026-12-08.2`) adds user-statement and human-decision attribution to Slice 1's template, final-DOCX, placement and placeholder guidance. Think carries material clarification answers in the brief. `request.md` preserves the latest verbatim user input and `requiredContent` keeps its source requirements. The approval screen and API bind the instruction version and digest. Scripted Think and the Echo Writer stand-in exercised these mechanics through the Product routes. Live drafting quality and Writer inspection behavior remain to be evaluated. [ADR-78](../decisions/adr-078-clinical-intelligence-progressive-integration.md) · [ADR-79](../decisions/adr-079-pre-approval-clarification-continuity.md)
- **Controlled-template verification (locally exercised).** The shared Writer instructions prioritize content and attribution and preserve spare rows. The verifier checks fixed structure and explicit protection. Plain fillable cells can coexist with controls. Studio reports limited coverage for unmarked protection and when added repeated-entry rows require review against the approved instructions. Existing traces document observed repairs and page accesses. Published-preview provenance binds the preview to delivered bytes. Live Writer adherence and inspected-render byte identity remain unverified. [ADR-80](../decisions/adr-080-controlled-template-verification-applicability.md)
- A Think turn may produce up to three production proposals. Each shows the output, instructions, files and required content. In Product conversations the files are the task-specific subset Think chose from the connected sources; nothing is designated automatically (ADR-70).
- A saved proposal becomes eligible for approval after its Think turn is answered, settled and reconciled. A proposal the API marks `unavailable` with no Writer attempt shows “제안 실행 불가”. The card keeps the proposal readable at the first stage and offers no execution controls. The synthetic local browser check covers this state. [Company smoke follow-up](../handoff.md#company-sol-smoke-follow-up-2026-12-07-paused-before-reactivation)
- The owner accepted the second company smoke's runtime workflow through draft publication, preview and export, and confirmed Korean glyph display in the corrected synthetic DOCX in Word. The Echo correction sets an explicit East Asian face on the new Korean test markers and preserves the template styles. The deployed live Writer receives instructions for choosing the intended Korean font on new text. [Smoke record](../handoff.md#second-company-sol-smoke-accepted-runtime-word-check-open-2026-12-07) · [ADR-76](../decisions/adr-076-korean-fonts-in-editable-docx.md)
- Before approval the user sees the **execution contract**: simulated or paid (model), per-run and per-case limits, template, inputs, required content (or the stated reason there is none), instruction version and digest, policy and runtime, retry marker. Approval applies only to that contract digest; if it changes, the start is refused (409) and must be re-confirmed.
- Start requires the "reviewed and approve" confirmation; paid execution also requires the paid-cost confirmation. Admission re-checks access and the execution policy; Think never supplies the approval.
- While the Writer executes, the user can cancel it (only while the run is executing). A failed attempt that is retryable shows "다시 실행".
- If the Writer blocks on conflicting sources, the proposal shows the blocking conflicts instead of a draft.

**Drafts.**
- A succeeded run is published once as the user's **personal draft** (kind `draft`, scope `user`), derived from every conversation source connected when its brief was saved (the proposal's `context`, ADR-70 correction P1; proposals without it: every current conversation source), so it keeps their site and blinding restrictions even when the Writer received fewer files, with the required-content assessment, Writer notes and run identity. Status notice: "Draft for review. Not approved, issued, released or transmitted." (after a formal review decision the notice follows that decision; see [Review and approval](review-and-approval.md)).
- **Content review** (`draft.review`): a recorded review note. It is explicitly not formal approval.
- **Read-only text** (`draft.review` or `draft.export`): the draft's visible text of supported DOCX parts; no editable bytes.
- **Export for review** (`draft.export`): the editable bytes, verified against the registered digest, file name prefixed `DRAFT - `, status header `x-mira-status`; attempts, denials and issuance are audited.
- **Share with the project** (`draft.share`, owner of the draft): promotes it to the narrowest common scope of its sources (project, or one site); drafts mixing sites are refused. Because those sources are everything the conversation had connected when the brief was saved, a conversation that touched another site's documents produces drafts that cannot be shared, and one that touched a blinded document produces blinded drafts (deliberate over-restriction accepted by the owner, ADR-70 P1; [independent review](../reviews/2026-12-05-adr-70-independent-review.md)). The UI shows the existing refusal message; start a conversation limited to the relevant site for a shareable draft.

### Required-content contract and draft assessment

Shown on the draft page ("필수 내용 점검"):
- contract status (declared, none required with rationale, empty without rationale, missing);
- per item: basis, the Writer's own report (self-report, not evidence; value, sources, reason), the platform's document text check (`text_present` with the parts found, `text_absent`, `not_found_in_inspected`, `unverified` with reason, `not_applicable`), and an attention flag (verified but omitted, unresolved mandatory, owner action, not reported, blocked, value conflict, unverified source...);
- whether the inspection was complete (skipped parts are listed);
- limitations. "No flags" is never presented as completeness; human review is always required.

Not built: in-product editing, revision of a draft from findings (see [Review and approval](review-and-approval.md#finding-level-decisions-revision-and-re-review)), release, a separate Evidence Inspector component (the assessment table is v1), persistent Interactive Task Resolution.

## How it works

- Product API: production start and abort in `conversation()` (`src/product/api.ts`), `publishDraft` (registers the verified artifact and its assessment), version routes (`meta`, `review-text`, `export`, `review`), `DRAFT_NOTICE` / `draftNotice`.
- Store: `publishDraft`, `draftForRun`, `reviewDraft`, `reviewsOf`, `shareDraft`, `readVersion`, `issue` in `OrganizationStore`.
- Case engine: `src/studio/document-production.ts` (proposals, contract), `src/studio/required-content.ts` (assessment), `src/studio/api.ts` (`/document-production/<id>`, the shared start function), `src/studio/ledger-core.ts` (reservations, settlement).
- Execution: `DocumentAgent` (`src/agents/document-agent.ts`), prebuilt image `src/runtime/agent.Dockerfile`, execution policy `src/runtime/execution-policy.ts`, Writer settings `src/runtime/writer-settings.ts`, gate `src/runtime/gate.ts`.
- Skills: `skills/tasks/custom-document-task`, `skills/document/*`.
- DOCX text check: `src/product/docx-text.ts`.

## Frontend integration

| Where | Element / action | API | Who |
|---|---|---|---|
| `#/c/<c>` proposal card (`proposalCard`) | output, instructions, "사용 자료", "필수 내용" (item, basis pill, sources) | conversation view | owner |
| | "실행 조건 (승인 대상)" contract table (`contractView`); unavailable contract shows an error and blocks starting | conversation view (`execution` per proposal) | owner |
| | checkbox "제안 내용, 자료와 위 실행 조건을 검토했고 이 작성 실행을 승인합니다."; paid only: "유료 실행 비용 발생에 동의합니다."; "작성 실행" / "다시 실행" | `POST /orgs/<org>/conversations/<c>/production/<proposalId>` `{sha256, reviewed, confirmPaid, contractSha256, retryFrom?}` | `execution.approve` |
| | state pill; cancel button while executing | `POST /orgs/<org>/conversations/<c>/runs/<runId>/abort` | `execution.approve` |
| | "초안 검토하기 →" when a draft exists; blocked notice with conflict text | | |
| `#/d/<v>` draft page (`draftView`) | title, status notice, "시뮬레이션(echo)" note, "필수 내용 점검" table and limitations, "Writer 메모" | `GET /orgs/<org>/versions/<v>/meta` | readers of the draft |
| | "공식 검토" card (see [Review and approval](review-and-approval.md#frontend-integration)) | | |
| | "검토" card: previous content reviews; note; "내용 검토 기록" | `POST /orgs/<org>/versions/<v>/review` `{note}` | `draft.review` |
| | "검토용 초안 내보내기 (권한 필요 · 기록됨)" | `GET /orgs/<org>/versions/<v>/export` | `draft.export` |
| | "본문 보기 (읽기 전용)" | `GET /orgs/<org>/versions/<v>/review-text` | `draft.review` or `draft.export` |
| `/app-next` Document & Review Workspace only (OWN-01, 2026-12-07) | "문서 보기": the Writer run's LibreOffice PDF of these exact bytes (primary view; 추출된 텍스트 second) | `GET /orgs/<org>/versions/<v>/preview` (PDF, `x-mira-sha256`; 404 `not_rendered` / `not_generated`, 410 when the stored rendering does not declare this version's digest; audited as `draft.review_view`) | `draft.review` or `draft.export` |
| | "프로젝트에 공유" (own drafts) | `POST /orgs/<org>/documents/<docId>/share` | `draft.share` |
| My Workspace, Project Documents, Overview | links to drafts; "확인이 필요한 초안" lists drafts whose assessment needs attention | workspace, documents | |

## Usage

Deployed product: as above, from Project › Monitoring. Local preview: production does not run (Writer stubbed); open the seeded shared draft "Follow-up letter, site 01 visit 2" from My Workspace or Project › Documents to see the draft page, read the DOCX text ("본문 보기"), export it and record a content review. Its assessment says it was seeded without a Writer run.

## Requirements for a redesign

- Keep proposal review, the full execution contract and explicit approval (and separate paid confirmation) as a deliberate step; never start execution implicitly.
- Keep the required-content assessment with its distinctions (contract basis, Writer self-report, platform text check, attention flags, incomplete inspection, limitations); never compress it into a single "pass".
- Keep the draft status notice, content review (labelled "not formal approval"), read-only text, audited export and sharing, each with its own permission.
- Show blocked results and cancellation where they apply.
