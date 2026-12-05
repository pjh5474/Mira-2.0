# Conversations, Think and the Reader

**Status.**
- Private conversations with the Mira Assistant (Think): Product (Slice 1). Independently verified (`1406664`). Not deployed; Think in a deployed product needs the per-role execution policy with Think enabled, which is metered model spend and separately authorized ([plan §16 blockers](../research/product-foundation-implementation-plan.md#16-slice-1-as-implemented-2026-12-04)).
- Reader (original PDF, DOCX, XLSX for Think): Core Cloudflare runtime verified (SIM-DAL recovery); used by product conversations with an organization re-check (independently verified).
- Agent-driven knowledge discovery and contextual document roles: Planned, next priority (owner sequence 2026-12-05); implementation proposal awaiting owner decisions.
- Product-specific Think instructions: Planned, next priority. Product turns still use the Studio workspace prompt ("You are Mira for one synthetic clinical study"), a known gap identified by the independent assessment.

**Decisions.** [ADR-51](../decisions.md#adr-51-unified-capability-direction-think-as-clinical-and-project-intelligence) (Think as project intelligence), [ADR-46](../decisions.md#adr-46-configurable-primary-agent-model) (GPT-6-Luna default), [ADR-29](../decisions.md#adr-29-prebuilt-document-reader-on-the-existing-container-binding) and [ADR-44](../decisions.md#adr-44-one-execution-boundary-in-the-reader) (Reader), [ADR-58](../decisions.md#adr-58-product-foundation-approval-and-slice-1-design-owner-decisions-2026-12-04) §4–§5 (scope integrity, revocation, lifecycle), [ADR-66](../decisions.md#adr-66-final-pf-03-result-boundary-corrections-2026-12-05) and [ADR-67](../decisions.md#adr-67-complete-the-pf-03-simplification-2026-12-05) (result boundary), [ADR-69](../decisions.md#adr-69-slice-2-increment-2-formal-review-requests-and-queues-and-the-agent-driven-knowledge-direction-2026-12-05) decision 1.

## Purpose and CRA workflow

The assistant is where a CRA delegates work: "draft the visit 2 follow-up letter from these notes using the site template", "what is still open from the last visit?", "does this letter meet SOP-MON-01?". It works inside the project's authorized context, reads the original documents rather than summaries, and proposes document work for the user to approve. Conversations are private to their user.

- **CRA / PM / Reviewer** (`assistant.use`) start conversations, ask questions, read replies and act on proposals.
- **Think** (the agent) understands the request, inspects the pinned documents (through the Reader for PDF/DOCX/XLSX), answers, and proposes document production with a required-content contract. It never authorizes execution, approval or release.
- **Software** decides scope (which versions the conversation may use), re-checks access on every operation, meters and settles model spend.

## Functional specification (as built)

- **Start:** a conversation is created in a project with a title and the versions chosen in the picker (project documents the user may read, and current Company Knowledge versions). The server records the sources; the model never chooses scope.
- **Private:** only its owner sees a conversation; organization admins and other project members cannot, including the owner of the organization.
- **Ask:** the user sends a message with an idempotency key. The turn runs Think (profile `workspace`) on the conversation's case with the designated sources; the UI polls every 5 seconds while a turn or production is pending. Replies, turn state and notices are shown in order.
- **Usage:** estimated Assistant and Writer usage per conversation (runs, settled spend, active reservations, unknown-spend runs; unknown is never $0).
- **Revocation lock:** every operation re-checks the owner's membership, permission and current read access to every source. If any source became unreadable (site assignment, blinding, role, scope), the conversation is locked permanently; re-granting access does not reopen it.
- **Delete:** the owner deletes a conversation; it disappears from every product view at once, and its active Writer runs are cancelled through their own abort path. Think session content is retained by the platform until session purge is built (limitation).
- **Product result boundary:** in Product cases, Think sees production status only; produced drafts are not Reader-readable and not reused raw as prior drafts (ADR-66).
- **Reader:** original PDF, DOCX and XLSX are read in a digest-pinned, network-disabled container, with original locations, typed values and coverage limits. In product conversations the organization store re-checks the conversation, `assistant.use` and every source before any container starts.

Not built: agent-driven discovery (below), multi-user conversations, adding sources to an existing conversation, conversation rename, Think session purge, proactive suggestions.

### Agent-driven knowledge discovery (planned)

Owner direction (ADR-69, decision 1; [handoff](../handoff.md#next-session)):
- The user describes the CRA task conversationally. Think discovers the accessible Company, Project and Institution Knowledge and Operational Records, inspects the relevant documents with the existing registry, Reader and retrieval capabilities, reasons about applicability and decides each document's **task-specific role** (requirement, evidence, template, prior correspondence...).
- Roles are contextual, never stored on files. No deterministic SOP-applicability or role-classification engine.
- Manual selection stays as an optional way to direct the agent. The current picker's "current version only" rule is a picker constraint; historical versions remain usable in appropriate clinical contexts.
- Today's interim mechanism: the user ticks documents when starting a conversation. Nothing built so far blocks the intended workflow (review requests carry no reference lists or file roles).

## How it works

- API: `conversation()` in `src/product/api.ts` (ask, ask-status, production, runs abort, delete, view) and the `deliver` fence: access is checked again immediately before any response leaves the Worker.
- Store: `createConversation`, `conversationAccess`, `agentAccess`, `readerAccess`, `listConversations`, `deleteConversation`, `touchConversation` in `OrganizationStore`.
- Case engine (shared with Studio): a product conversation is backed by its own case (`CaseState.tenant`) reached only through `engine()` after authorization; `src/studio/api.ts`, `src/studio/case.ts`, `src/studio/think-sources.ts` (source catalog `sources.txt`).
- Think: `ProjectAgent` (`src/agents/project-agent.ts`), metered binding `getAIBinding()`, gates `src/runtime/think-gate.ts`, accounting `src/runtime/think-accounting.ts`.
- Reader: `DocumentAgent` (`src/agents/document-agent.ts`), `src/runtime/document-reader.ts`, `src/runtime/read-original.py`.

## Frontend integration

| Where | Element / action | API | Who |
|---|---|---|---|
| `#/p/<p>/monitoring` (`monitoringTab`) | "내 대화 (나만 볼 수 있음)" list with "잠김" pill and reason; lock explanation | `GET /orgs/<org>/projects/<p>/conversations` | `assistant.use` (others see "이 역할은 Assistant를 사용할 수 없습니다.") |
| | "새 대화": title, project document checkboxes (drafts excluded), Company Knowledge checkboxes, "대화 시작" (requires at least one document) | `POST /orgs/<org>/projects/<p>/conversations` `{title, versionIds}` → navigates to `#/c/<id>` | `assistant.use` |
| `#/c/<c>` (`conversationView`) | header "비공개 대화", sources list, usage line; turn cards (time, state, request, reply, notice) | `GET /orgs/<org>/conversations/<c>` | owner only |
| | message box and "보내기" | `POST /orgs/<org>/conversations/<c>/ask` `{text, key}` | owner |
| | "대화 삭제" (confirmation dialog) | `DELETE /orgs/<org>/conversations/<c>` | owner |
| | proposal cards (see [Document production](document-production.md#frontend-integration)) | | owner |
| | locked conversation: notice with reason and explanation | 409 from the view | owner |
| My Workspace | "내 대화" list | workspace | owner |

**Backend implemented, no frontend control yet:** `GET /orgs/<org>/conversations/<c>/ask-status?key=` (recover a turn's outcome by its idempotency key).

## Usage

Deployed product: open a project › Monitoring, start a conversation with the relevant documents and ask for the work. Local preview: conversations can be created and the seeded "Visit 2 follow-up letter" conversation is visible to the CRA, but Think is stubbed, so messages do not get real replies.

## Requirements for a redesign

- Keep the assistant available in the context the user is working in (project, later site and document), with the server-set scope visible (which sources it uses).
- Keep privacy explicit, the locked state with its reason, deletion with confirmation, and the usage estimate (including unknown spend).
- Design for the intended conversational delegation: manual document selection should become optional, not a required first step.
- Proposals, execution approval and drafts stay distinct steps (see [Document production](document-production.md)).
