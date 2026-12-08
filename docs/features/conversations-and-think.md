# Conversations, Think and the Reader

**Status.**
- Private conversations with the Mira Assistant (Think): Product (Slice 1). Independently verified (`1406664`). Not deployed; Think in a deployed product needs the per-role execution policy with Think enabled, which is metered model spend and separately authorized ([plan §16 blockers](../research/product-foundation-implementation-plan.md#16-slice-1-as-implemented-2026-12-04)).
- Reader (original PDF, DOCX, XLSX for Think): Core Cloudflare runtime verified (SIM-DAL recovery); used by product conversations with an organization re-check (independently verified).
- Agent-driven knowledge discovery (Project documents and Company Knowledge): Product (branch `slice-2`, [ADR-70](../decisions/adr-070-slice-2-agent-driven-knowledge-discovery-and-product-think.md)). [Independent review](../reviews/2026-12-05-adr-70-independent-review.md) of `ada6648`: CONDITIONAL PASS; the two material findings (P1 confidentiality across Think and Writer, P2 repeated openings) were corrected in `74e5465`, and the [closure verification](../reviews/2026-12-05-adr-70-closure-verification.md) closed P1 and both original P2 cases. A residual (retry after a failed staging record) is corrected with developer verification only and must be independently closed before operational use with blinded material. No real model has run it yet (the synthetic Think and Writer evaluation is separately authorized). Not deployed.
- Product-specific Think instructions: Product (branch `slice-2`, ADR-70), same verification status. Studio keeps its own prompt.

**Decisions.** [ADR-51](../decisions/adr-051-unified-capability-direction-think-as-clinical-and-project.md) (Think as project intelligence), [ADR-46](../decisions/adr-046-configurable-primary-agent-model.md) (GPT-6-Luna default), [ADR-29](../decisions/adr-029-prebuilt-document-reader-on-the-existing-container-binding.md) and [ADR-44](../decisions/adr-044-one-execution-boundary-in-the-reader.md) (Reader), [ADR-58](../decisions/adr-058-product-foundation-approval-and-slice-1-design-owner.md) §4–§5 (scope integrity, revocation, lifecycle), [ADR-66](../decisions/adr-066-final-pf-03-result-boundary-corrections-2026-12-05.md) and [ADR-67](../decisions/adr-067-complete-the-pf-03-simplification-2026-12-05.md) (result boundary), [ADR-69](../decisions/adr-069-slice-2-increment-2-formal-review-requests-and-queues-and.md) decision 1 (direction), [ADR-70](../decisions/adr-070-slice-2-agent-driven-knowledge-discovery-and-product-think.md) (discovery as built).

## Purpose and CRA workflow

The assistant is where a CRA delegates work: "prepare the visit 2 follow-up letter", "what should I prepare for the next visit at site 01?", "is this consent issue a protocol deviation?". It finds the documents the task needs in the project and the company knowledge, reads the originals rather than summaries, decides what each document is for in this task, and proposes document work for the user to approve. The user does not need to know which component (Think, Reader, Writer) does what. Conversations are private to their user.

- **CRA / PM / Reviewer** (`assistant.use`) start conversations, ask questions, read replies and act on proposals.
- **Think** (the agent) understands the request, searches the catalog, opens and reads the relevant documents (through the Reader for PDF/DOCX/XLSX), answers, and proposes document production with a required-content contract and only the files that document needs. It never authorizes execution, approval or release.
- **Software** decides what the agent may reach (versions the user can read now, never drafts), connects a version only when the agent opens it, re-checks access on every operation, records versions and audit, meters and settles model spend.

## Functional specification (as built)

- **Start:** a conversation is created in a project with a title and, optionally, up to 60 versions chosen in the picker (project documents the user may read, and current Company Knowledge versions; drafts are never offered or accepted). A selection is the user's starting context, not a mandatory Writer input (ADR-70 decision 1).
- **Private:** only its owner sees a conversation; organization admins and other project members cannot, including the owner of the organization.
- **Ask:** the user sends a message with an idempotency key. The turn runs Think (profile `workspace`) with the product instructions on the conversation's case; nothing is designated. The UI polls every 5 seconds while a turn or production is pending. Replies, turn state, the documents Mira opened and read, and notices are shown in order.
- **Standard Sol context.** The standard Sol workspace uses a 128,000 estimated-token ceiling per Responses call. The mode script checks that value against Worker status. Think still has 16 steps and a $2.00 request reservation, and can refuse a continuation that exceeds either limit. Local synthetic verification exercises the larger input and the unavailable proposal on refusal. The second company smoke answered and settled at $0.046873. [ADR-75](../decisions/adr-075-sol-standard-workspace-context.md) · [Smoke record](../handoff.md#second-company-sol-smoke-accepted-runtime-word-check-open-2026-12-07)
- **Request limits:** up to ten Think requests per conversation and per evaluation run (`PRODUCT_REQUEST_LIMITS`; Studio keeps two), within the unchanged $0.10 reservation and $0.30 conversation and evaluation-run ceilings, which usually bind first. A refused request shows its reason (for example `budget: ...`).
- **Usage:** estimated Assistant and Writer usage per conversation (runs, settled spend, active reservations, unknown-spend runs; unknown is never $0).
- **Revocation lock:** every operation re-checks the owner's membership, permission and current read access to every connected source (selected or found). If any source became unreadable (site assignment, blinding, role, scope), the conversation is locked permanently; re-granting access does not reopen it.
- **Delete:** the owner deletes a conversation; it disappears from every product view at once, and its active Writer runs are cancelled through their own abort path. Think session content is retained by the platform until session purge is built (limitation).
- **Product result boundary:** in Product cases, Think sees production status only; produced drafts are not Reader-readable and not reused raw as prior drafts (ADR-66).
- **Reader:** original PDF, DOCX and XLSX are read in a digest-pinned, network-disabled container, with original locations, typed values and coverage limits. In product conversations the organization store re-checks the conversation, `assistant.use` and every source before any container starts.

Not built: discovery of Institution Knowledge and Operational Records, multi-user conversations, the user adding a document to a running conversation (Mira does it by opening), conversation rename, Think session purge, proactive suggestions.

### Knowledge discovery (as built, ADR-70)

- **Catalog (visible).** `findDocuments(query?, includeHistory?)` searches the metadata of the project's documents and the organization's Company Knowledge that the user can read now: title, file name, kind, site, version, current or not, registration date, and for company documents the effective date, applicability and change note; whether the version is already connected. Current versions by default; `includeHistory` adds earlier versions and retired company documents. Drafts never appear. Matching is plain word matching on metadata (at most 40 results, newest first among equal matches). The catalog grants no access, connects nothing and is not audited.
- **Connected.** `openDocument(versionId)` connects a version that is not yet a source (`attachSource`: the same rules as a selection, checked now; historical versions allowed; audited `conversation.source_attached`; origin `agent`). Connections are append-only: a version is never replaced or removed, a second version of the same file name gets a `.v<seq>` suffix, and at 60 versions the agent is told the limit was reached and nothing was replaced.
- **Opened.** A product turn stages nothing at its start. `openDocument` stages a text source into the turn workspace (audited authorization for that source, re-check before the read and before the write, PF-07 staging record, audit `conversation.source_opened` `text_staged`) and returns its path, or returns the `documentId` of an original for `readDocument` (`reader`). A binary without a reader (for example a DOCX template when originals are off) is connected and can still be a Writer input. Per turn: at most 8 text sources and 16,000 bytes.
- **Inspected.** Only an actual read (`read` of the path, a successful Reader selection) counts as consulted; opening is never shown as reading.
- **Writer inputs and access scope.** A proposal names the files this document needs; they are pinned by name and digest and must be connected sources. It also records `context`, every source connected when the brief was saved, because the brief can carry information from any of them (correction P1). The draft derives from that set, so its site and blinding restrictions are kept even when the Writer received fewer files. Later openings never change a saved proposal, its scope or an approved execution.
- **One opening per version.** Repeated or parallel openings of a version in a turn share one opening and one path; an entry recorded before ADR-70 (same key and digest, no version id) is reused (correction P2).
- **sources.txt** lists the connected documents with their labels, versions and `selectedByUser` / `openedByMira`; it gives no paths, so nothing looks open before it is opened.
- **Instructions** (`PRODUCT_INSTRUCTIONS`, organization cases only): find the knowledge yourself; selected documents first for the first request and reusable later; respect an explicit instruction to use a document but say why if it looks inappropriate; decide roles; check versions and applicability; metadata is not evidence; a gap is not a user decision; ask only about material uncertainty; produce a document only when wanted, with only the files it needs.

**Clinical Intelligence Slice 1 (locally exercised).** When producing a proposal, Think's guidance calls for the user's objective and audience, applicable versions and locations, material deadline triggers and conditions, responsibility and details for the document or internal handoff. The proposal and source access use existing tools. Local workerd tests use scripted responses to verify the prompt and source access. Clinical-quality evaluation is pending. [ADR-78](../decisions/adr-078-clinical-intelligence-progressive-integration.md)

### Pre-approval clarification

Reply to Think in the same private conversation. Before the first approvable proposal, Think can carry up to four eligible prior exchanges within a 12,000-character window. User messages are attributed by conversation turn. Previously consulted versions remain pointers to reopen through the authorized Reader where needed. The instructions cover focused questions, unavailable procedures, conflicting sources, human-reserved decisions and supported partial review drafts. An approved brief can carry attributed answers and explicit open items. On a different task, Think follows the new objective and uses earlier answers only when relevant. After the first approvable proposal, this expanded window ends and the existing approval remains available against the saved contract. The initial path is locally exercised with scripted Think. Live question quality, later amendments and specialist activation have separate gates. [ADR-79](../decisions/adr-079-pre-approval-clarification-continuity.md)

Each Product conversation retains its own native Think session through its stable Case ID. Product's document turns currently select model-facing history from that session through the booked and settled request path, using the bounded reply preview. An offline comparison with scoped native context is proposed for owner approval. The four-exchange window remains in effect. Amendment of an approvable proposal depends on task identity, successor linkage and serialized supersession. [Native Think context reconciliation](../research/native-think-context-reconciliation.md)

CRA scenarios (scripted-model runtime tests, `scripts/think-rt/product-discovery.test.mjs`): (A) "prepare the follow-up letter for visit 2" with nothing selected: search, open the visit notes, SOP and company template, read, propose with those three files; (B) "what should I prepare for the next visit?": the user's selected Monitoring Plan plus the notes Mira found, a reply, no Writer run; (C) the same conversation turns to "is this a protocol deviation? prepare the report": Mira finds the protocol, the deviation SOP and the deviation form, proposes with four files (not the Monitoring Plan); a version opened after the brief was saved leaves it unchanged. These tests script the model's choices; they verify the mechanics, not the agent's judgement.

## How it works

- API: `conversation()` in `src/product/api.ts` (ask, ask-status, production, runs abort, delete, view) and the `deliver` fence: access is checked again immediately before any response leaves the Worker.
- Store: `createConversation`, `discoverDocuments`, `attachSource`, `conversationAccess`, `agentAccess`, `readerAccess`, `listConversations`, `deleteConversation`, `touchConversation` in `OrganizationStore`.
- Case engine (shared with Studio): a product conversation is backed by its own case (`CaseState.tenant`) reached only through `engine()` after authorization; `src/studio/api.ts`, `src/studio/case.ts`, `src/studio/think-sources.ts` (source catalog `sources.txt`).
- Think: `ProjectAgent` (`src/agents/project-agent.ts`: `PRODUCT_INSTRUCTIONS`, `#discoveryTools`, `#product`), metered binding `getAIBinding()`, gates `src/runtime/think-gate.ts`, accounting and tool lists `src/runtime/think-accounting.ts` (`workspaceTools(..., product)`), request check `src/runtime/think-responses.ts`. On-demand staging: `stageWorkspaceSource`, `writeSourceCatalog` in `src/studio/think-sources.ts`.
- Reader: `DocumentAgent` (`src/agents/document-agent.ts`), `src/runtime/document-reader.ts`, `src/runtime/read-original.py`.

## Frontend integration

| Where | Element / action | API | Who |
|---|---|---|---|
| `#/p/<p>/monitoring` (`monitoringTab`) | "내 대화 (나만 볼 수 있음)" list with "잠김" pill and reason; lock explanation | `GET /orgs/<org>/projects/<p>/conversations` | `assistant.use` (others see "이 역할은 Assistant를 사용할 수 없습니다.") |
| | "새 대화": title, optional project document checkboxes (drafts excluded) and Company Knowledge checkboxes ("Mira가 ... 필요한 문서를 찾아 읽습니다 ... (선택 사항)"), "대화 시작" (works with nothing selected) | `POST /orgs/<org>/projects/<p>/conversations` `{title, versionIds}` (0–60) → navigates to `#/c/<id>` | `assistant.use` |
| `#/c/<c>` (`conversationView`) | header "비공개 대화"; "연결된 문서 N개 (최대 60개)" (`sourcesCard`): title, file name, 프로젝트 / 회사 지식, `v<seq>`, "내가 선택" or "Mira가 찾음", with the note that connected is not read; usage line; turn cards (time, state, request, reply, "연 문서" / "읽은 문서", notice) | `GET /orgs/<org>/conversations/<c>` (`sources[]`: `versionId, name, title, version, domain, origin, addedAt`; `turns[].activity`, `turns[].sources[].consulted`) | owner only |
| | message box and "보내기" | `POST /orgs/<org>/conversations/<c>/ask` `{text, key}` | owner |
| | "대화 삭제" (confirmation dialog) | `DELETE /orgs/<org>/conversations/<c>` | owner |
| | proposal cards (see [Document production](document-production.md#frontend-integration)) | | owner |
| | locked conversation: notice with reason and explanation | 409 from the view | owner |
| My Workspace | "내 대화" list | workspace | owner |

**Backend implemented, no frontend control yet:** `GET /orgs/<org>/conversations/<c>/ask-status?key=` (recover a turn's outcome by its idempotency key).

## Usage

Deployed product: open a project › Monitoring, start a conversation (selecting documents is optional) and ask for the work; Mira finds and opens what it needs. Local preview: as **CRA**, open "2차 방문 후속 서한 (문서 선택 없이 시작)": its three sources were connected through the real discovery path and show "Mira가 찾음" with versions; its single turn is a **labelled simulation** (no model ran). New conversations can be started with or without documents, but Think is stubbed, so messages get no real replies.

## Requirements for a redesign

- Keep the assistant available in the context the user is working in (project, later site and document), with the server-set scope visible (which sources it uses).
- Keep privacy explicit, the locked state with its reason, deletion with confirmation, and the usage estimate (including unknown spend).
- Keep document selection optional and secondary; show connected documents with exact versions and who connected them, and keep "connected", "read" and "given to the Writer" visibly distinct.
- Proposals, execution approval and drafts stay distinct steps (see [Document production](document-production.md)).
