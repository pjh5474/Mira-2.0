# Company Knowledge (SOPs, working files, templates)

**Status.** Product (Slice 2 increment 1, branch `slice-2`). Developer verified. The owner accepted the review of this increment; the stale-picker and calendar-date corrections (`a317c38`) are independently verified. Not deployed.

**Knowledge RAG (hybrid AI Search in `findDocuments`).** On by default in company-test and off in Production ([ADR-88](../decisions/adr-088-knowledge-rag-default-on-in-development-and-testing.md)). Every uploaded Company Knowledge or project version is queued for native indexing in the private `mira-knowledge` instance, under the organization's folder. Blinded documents are not indexed. Hits only add candidates: the registry validates each one, and Original Reader remains the evidence path. The persistent index was created and backfilled on 2026-12-10 with 33 versions from 2 organizations: the kr-sol-1 corpus (18) and the SYN-101 nf-live set (15). By owner decision both are kept for integration testing. kr-sol-1 found a small, non-material gain (11.42 against 11.25 of 12) on 18 documents; the practical contribution is to be observed as the corpus grows. [Assessment](../experiments/kr-sol-1-execution.md#assessment-and-closure-2026-12-10)

**Decisions.** [ADR-68](../decisions/adr-068-slice-2-increment-1-company-knowledge-library-2026-12-05.md) (including §4a: current version in the picker, historical versions stay readable), [ADR-57](../decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md) §1 (Company Knowledge adopted for the tested uploaded-document Judge path), [ADR-69](../decisions/adr-069-slice-2-increment-2-formal-review-requests-and-queues-and.md) decision 1 (agent-driven discovery). Plan [§7](../research/product-foundation-implementation-plan.md#7-knowledge-domains-and-shared-context). Limitations: [Slice 2 increment 1](../limitations.md#slice-2-increment-1-company-knowledge-2026-12-05-branch-slice-2-local-only-adr-68).

## Purpose and CRA workflow

A CRO's SOPs, working files (checklists, trackers) and company templates define how monitoring work must be done and what a letter or report must contain. A CRA drafting a follow-up letter, or a reviewer checking one, needs the version in force, with its applicability, and needs the agent to apply it.

- **Admin / Owner** registers documents, adds new versions with an effective date and change note, retires or restores documents.
- **Every organization member** reads Company Knowledge (it is never blinded or site-scoped).
- **CRA / PM** use it in work: Mira finds and applies the relevant documents itself (ADR-70); ticking the current version when starting a conversation stays an optional way to direct it (see [Conversations and Think](conversations-and-think.md#knowledge-discovery-as-built-adr-70)).

Workflow simulation (follow-up letter): the CRA starts a conversation with the visit notes and SOP-MON-01; Think reads the SOP's requirements (send within 7 working days, every action with owner and due date) and the Writer drafts the letter against them. In review, SOP-MON-01 is the standard a Reviewer/QA (and later the Judge) checks the letter against.

## Functional specification (as built)

- **Kinds:** `sop`, `working_file`, `template`. Organization scope, domain `company`, no project.
- **Per document:** title, kind, applicability statement (free text; the agents interpret it), retired flag.
- **Per version:** immutable bytes and digest (same upload path and limits as project documents), sequence, optional effective date (a real calendar date, `YYYY-MM-DD`; `2026-02-30` is refused), optional change note.
- **Manage** (`knowledge.manage`: owner, admin): register, add version, retire / restore. Each is an organization-level audit event.
- **Use in a conversation:** the picker offers the current version of each non-retired company document. Selecting a non-current version (a stale page) is refused with 409 and a refresh instruction. Once selected, it is an ordinary conversation source pinned by version, labelled for Think's source catalog and the Writer's brief with kind, title, version, effective date and applicability (a company template is staged as a template).
- **Retiring** stops new selection only; conversations that pinned a version keep it. Historical versions stay readable and downloadable.

Agent discovery (ADR-70): Mira searches company documents with the project's documents (`findDocuments`; current versions, or earlier versions and retired documents on request) and connects the version it opens, with its label. Not built: content search, automatic applicability matching, notification of new versions, use in formal review (Judge-assisted review is sequenced after the Follow-up Letter quality comparison).

## How it works

- API: `/orgs/<org>/knowledge` routes in `handleProduct` (`src/product/api.ts`), `effectiveDate`, the shared `store` upload helper.
- Store: `canManageKnowledge`, `registerKnowledge`, `addKnowledgeVersion`, `retireKnowledge`, `listKnowledge`, and `createConversation` (current-version check) in `OrganizationStore`; `knowledgeLabel` / `KIND_LABEL` produce the label passed to Think and the Writer.
- Schema v6 (unreleased, `slice-2` only): `documents.applicability`, `documents.retired_at`, `versions.effective_from`, `versions.change_note`. No new tables.
- Tests: "Company Knowledge ..." tests in `scripts/test-product.mjs`.

## Frontend integration

| Where | Element / action | API | Who |
|---|---|---|---|
| Sidebar "Knowledge › 회사 지식" → `#/knowledge` (`knowledgeView`) | grouped by kind (SOP / 작업 파일 / 회사 양식); per document: title, kind pill, "폐기됨" if retired, applicability; version table (v<seq>, "현행" on the current one, file link, digest prefix, effective date, change note, registered date) | `GET /orgs/<org>/knowledge` | every member |
| | file link: download that version | `GET /orgs/<org>/versions/<v>/content` | every member |
| | "새 버전 등록": file, effective date, change note | `PUT /orgs/<org>/knowledge/<docId>/versions?name&effectiveFrom&note` | `manage` true |
| | "폐기" / "다시 사용" | `POST /orgs/<org>/knowledge/<docId>/retire` `{retired}` | `manage` true |
| | "회사 지식 등록": file, title, kind, applicability, effective date | `PUT /orgs/<org>/knowledge?name&title&kind&applicability&effectiveFrom` | `manage` true |
| Project › Monitoring › "새 대화" (`monitoringTab`) | "회사 지식 (SOP · 작업 파일 · 회사 양식)" checkboxes with kind, version, effective date | `POST /orgs/<org>/projects/<p>/conversations` `{title, versionIds}` | `assistant.use` |
| | on 409 with a refresh instruction: "목록 새로 고침" button | reloads the view | |

Empty state: "아직 등록된 회사 지식이 없습니다."

**React frontend (`/app-next/knowledge`, Stage C increment 5, 2026-12-07; developer verified, not deployed).** `frontend/src/features/knowledge/`. The same routes and permissions; the legacy screen above is unchanged and still served.
- **Library.** A compact table (title, kind, current version with the number of versions, effective date, applicability, status 사용 중 / 폐기됨). Kind filter with counts, status filter (사용 중 by default; 폐기됨 and 전체 show retired documents, with their count), search by title or applicability. Rows fold to one line under the title below 768 px.
- **Document detail** (side panel, full width on a phone; deep link `?doc=<documentId>`). Applicability; version history newest first, the current version marked 현행 and every other 이전 버전, each with effective date, change note, registration date, file, size, digest prefix and its own download. The panel states that the current version is the latest registered one, that versions do not change, and that conversations keep the version they pinned.
- **Management** (`manage` true only; the server re-checks). 회사 지식 등록 (file, title defaulting to the file name, kind, applicability, effective date). 새 버전 등록 (file, effective date, change note and, only if edited, applicability: the existing `applicability` parameter of the version route, which the legacy page did not expose). Applicability is a **document-level** field (one value per document, not per version): the form labels it 문서의 적용 범위 and says that changing it changes the applicability shown for the document and all its versions. The registered version becomes current. 폐기 with a confirmation that says it is not deletion; a retired document keeps its versions and downloads and offers 다시 사용 instead of new versions.
- **Validation.** The file is checked before upload against the server's rules (supported extension, usable name, 1 byte–50 MiB); server refusals (409 retired, invalid date, missing title) are shown in the form in user wording.
- **Cache.** One query (`orgKey(org, "knowledge")`) serves this page and the conversation starting-context dialog, which filters to current, non-retired documents with `select`.

## Usage

Local preview: sign in as **Admin** and open 회사 지식 to see SOP-MON-01 and the action-item checklist, add a version or retire one. As **CRA**, open SYN-101 › Monitoring and see the company documents offered for a new conversation.

## Requirements for a redesign

- Keep: browsing by kind with applicability, version history (current marker, effective date, change note, digest) and downloads; registration, new versions, retire and restore for managers.
- Keep the ability to direct the agent to specific company documents, but do not make manual selection the primary path: the intended experience is that the agent discovers applicable Company Knowledge itself.
- Keep the stale-selection refusal recoverable (refresh), and never present a historical version as unavailable for appropriate clinical contexts.
