# Project documents and versions

**Status.** Product (Slice 1). Independently verified (`1406664`). Not deployed.

**Decisions.** [ADR-58](../decisions/adr-058-product-foundation-approval-and-slice-1-design-owner.md) §2 and §4 (registry, scope integrity), [ADR-60](../decisions/adr-060-shared-product-foundation-and-cloudflare-account.md) §1 (one registry identity reused by later domains), [ADR-62](../decisions/adr-062-slice-1-review-corrections-pf-01pf-11-2026-12-04.md) PF-04 (draft bytes only through export). Plan [§6](../research/product-foundation-implementation-plan.md#6-tenant-isolation-and-data-ownership), [§7](../research/product-foundation-implementation-plan.md#7-knowledge-domains-and-shared-context).

## Purpose and CRA workflow

Project Knowledge (protocol, monitoring plan, visit notes, correspondence, site templates) is the evidence a CRA works from. Each file must be the exact version that was used, readable only by people allowed to see it (site restriction, blinding), and usable by the assistant without copying it into chat.

- A **CRA** registers visit notes for their site; a **PM** registers project-wide plans and templates.
- Everyone in the project with `doc.read` sees the documents their scope allows and can download non-draft versions.
- Drafts produced by Mira are registry documents too (kind `draft`); see [Document production](document-production.md#functional-specification-as-built).

## Functional specification (as built)

- **Document:** title, kind (`source`, `template`, `draft`; company kinds are in [Company Knowledge](company-knowledge.md)), scope (`project`, `site`, or `user` for personal drafts), optional site, `blinded` flag, project.
- **Version:** immutable; id `v-...`, sequence number, file name, size, SHA-256, creator, time. Stored at `org/<orgId>/d/<documentId>/<versionId>/<name>` in R2. The digest and size are computed while streaming and checked before registration; a refused registration deletes the bytes.
- **Upload limits:** one file per request, at most 50 MiB, extensions `docx`, `xlsx`, `pdf`, `md`, `txt`, `csv`, `pptx`.
- **Who may register:** `doc.register` (PM, Lead CRA, CRA within assigned sites, Contributor within assigned sites). A blinded document can be registered only by an unblinded member.
- **Who may read:** `doc.read` plus scope: site-scoped documents need a site assignment when the project restricts by site; blinded documents need `unblinded`; personal (`user`) drafts only their owner. A derived version is readable only if every version it was derived from is readable, so drafts never escape their sources' scope.
- **Download:** non-draft versions through `content`; the bytes are re-verified (size and SHA-256) before they are sent. A download of a non-blinded registered document (project document or Company Knowledge) is **not** an audit event; a blinded document's read is (`blinded.read`), and an integrity failure is (`document.content_failed`). Audit events cover approvals, releases, membership, blinded access, draft review views, PDF deliveries and exports (Product Foundation plan, Audit Event). Draft bytes are never served through `content` (403); they leave only through the audited draft export.
- **Every pinned use re-checks current access.** A version pinned in a conversation does not override a later loss of access (the conversation locks instead; see [Conversations and Think](conversations-and-think.md)).

Mira's catalog (ADR-70) lists the project documents a user can read (metadata, drafts excluded) so the assistant can find and open them; see [Conversations and Think](conversations-and-think.md#knowledge-discovery-as-built-adr-70). Not built: adding a new version to an existing project document from the UI (project documents are registered as new documents; company documents have versioning), applicability and effective dates for project documents, user-facing search, folders, file placement checks and expiry tracking (plan §3 "Later").

## How it works

- API: `upload` and `store` in `src/product/api.ts` (streaming digest, size check, key discipline, cleanup on refusal); `versions/<v>/content|export|meta|review-text` routes with `verifiedBytes`.
- Store: `canRegister`, `registerDocument`, `listDocuments`, `readVersion` (pure decision per purpose: `view`, `export`, `review`, `meta`), `issue` (the final decision and audit after the Worker's I/O), `outcome` in `OrganizationStore`.
- Access rules: `scopeReadable`, `promotionScope` in `src/product/permissions.ts`.
- Text of DOCX parts for checks and the read-only view: `src/product/docx-text.ts` (`docxParts`, visible text only, bounded inflation).

## Frontend integration

| Where | Element / action | API | Who |
|---|---|---|---|
| `#/p/<p>/documents` (`documentsTab`) | document table: title (drafts link to `#/d/<versionId>`), kind (자료 / 양식 / 초안), scope (project / site / personal), version name, `v<seq>`, first 12 hex of the digest; "비눈가림 전용" pill for blinded documents | `GET /orgs/<org>/projects/<p>/documents` | `doc.read` (filtered) |
| | click a non-draft version name: download | `GET /orgs/<org>/versions/<v>/content` | readers |
| | "문서 등록" form: file, optional title, kind (source / template), scope (project or a site), "비눈가림 자료" (blinded projects only), "등록" | `PUT /orgs/<org>/projects/<p>/documents?name&title&kind&scope&siteId&blinded` (body = file bytes) | `doc.register` |

The upload form states that only synthetic data may be used. Empty state: "볼 수 있는 문서가 없습니다." Errors appear under the form.

**React frontend (`/app-next/p/<projectId>/documents`, Stage C increment 5, 2026-12-07; developer verified, not deployed).** `frontend/src/features/documents/project-documents.tsx`. The same routes and permissions; the legacy tab above is unchanged and still served.
- **List.** The server's permission-filtered list, newest first: title (drafts link to the Document & Review Workspace at that exact version), 비눈가림 전용 label, kind (자료 / 양식 / 초안), sharing scope with the site's number and institution (private drafts: 비공개 초안 · 나만 볼 수 있음), file name, `v<seq>`, size and digest prefix, registration date; action 검토 화면 (drafts) or 내려받기 (registered documents, the `content` route). Kind filter with counts, a scope filter built from the scopes present, search by title or file name. Below 768 px the columns fold into one line under the title.
- **Registration** (`doc.register` only; a dialog): file, optional title (file name otherwise), kind, scope (project or one of its sites), 비눈가림 자료 (blinded projects only). The form says that a scope the registrant cannot read (unassigned site, unblinded material without unblinded access) is refused; the server decides and its refusal is shown in the dialog. The file is checked before upload against the server's rules.
- **Not shown, because the API does not provide it:** version history (registration creates version 1; there is no route for a new version of a project document), classifications, effective dates or applicability.
- The Document & Review Workspace breadcrumb 문서 and the links in My Workspace and the project review queue now open this page.

## Usage

Local preview: as **PM**, open SYN-101 › Documents to see the Monitoring Plan and register a file; as **CRA (site 01)**, see the site 01 visit notes; the shared draft letter appears as a draft row.

## Requirements for a redesign

- Keep: the per-project document list with kind, scope, version identity (sequence and digest prefix) and blinded marking; downloads of non-draft versions; registration with kind, scope, site and blinded choice.
- Keep drafts visibly distinct from evidence documents, and draft bytes reachable only through the export path.
- Do not cache or display content the API did not return; access is decided per request.
