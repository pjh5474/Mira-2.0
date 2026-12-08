# Review, formal approval, revision and release

This page covers the Slice 2 workflow "review and correct a document before issue" ([plan §10](../research/product-foundation-implementation-plan.md#slice-2-review-and-correct-a-document-before-issue)).

| Part | Implementation | Verification / acceptance |
|---|---|---|
| Review requests, review queues, human formal approval or changes requested | Product (branch `slice-2`, `bac5346`; corrections `2af24dd`, `73be49c`) | **Independently verified** at `73be49c` (PASS: 58/58 Product checks, TypeScript, lifecycle probes, local DOM walkthrough). All four items closed: pending review visibility, approval status consistency, approved-version review restriction, synthetic DOCX preview. Owner browser acceptance and deployed Product acceptance remain separate and pending. |
| Judge-assisted review | Core only (Studio) | Core: paid model verified on synthetic cases (S1 standalone review, S4 Company Knowledge path). Product integration not started. |
| Finding-level decisions, revision, re-review | Core only (Studio) | Core: S4 evidence (authorized revision scope executed); not in the product. |
| Release (issuance, transmission) | Planned | — |

**Decisions.** [ADR-69](../decisions/adr-069-slice-2-increment-2-formal-review-requests-and-queues-and.md) (formal review; including decision 2a, the corrections), [ADR-57](../decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md) §1 (Company Knowledge in the uploaded-document Judge path), [ADR-49](../decisions/adr-049-owner-decisions-on-evidence-access-document-review-and.md) (Document Review), [ADR-58](../decisions/adr-058-product-foundation-approval-and-slice-1-design-owner.md) §3 (separately authorized approvals). Plan [§5 "four different approvals"](../research/product-foundation-implementation-plan.md#5-roles-and-authorization). Limitations: [Slice 2 increment 2](../limitations.md#slice-2-increment-2-formal-review-requests-2026-12-05-branch-slice-2-local-only-adr-69).

## Purpose and CRA workflow

Before a letter or report goes to a site, someone other than its author checks it against the evidence and the company's procedures, the author corrects what is wrong, and an authorized person approves the exact version. Only then may it be released. Mira keeps these acts distinct and attributable:

1. **Draft creation:** the CRA produces a draft ([Document production](document-production.md)).
2. **Review request:** the CRA (or anyone with `draft.share`) shares the draft with the project and asks for a formal review, optionally saying what to check. They do not list reference documents or assign their roles.
3. **Review:** a Reviewer/QA reads the draft (read-only text or export) and, in the planned Judge-assisted step, the Judge's evidenced findings.
4. **Changes requested:** the reviewer sends it back with a reason. The author produces a new version (planned: revision from accepted findings) and requests review again.
5. **Formal approval:** the reviewer approves that exact version (id and SHA-256). Approval is a recorded event, not an electronic signature (no Part 11 claim).
6. **Release or issuance:** a separate, later act by a permitted person (planned). **An approved version is not automatically released, issued or transmitted**, and Mira never sends or files anything itself.

Who does what:
- **Requester** (`draft.share`): requests, may withdraw an open request; cannot decide it.
- **Reviewer/QA** (`draft.approve`, reviewer role only): decides once per request; cannot decide a request they made or a draft they authored.
- **PM:** sees the project queue (any project member sees it, filtered by what they may read).
- **Judge** (planned in the product): finds and evidences defects and proposes corrections; never approves, never applies changes.

## Functional specification (as built)

**Requests.**
- Only for a **shared** draft version the requester can read (a personal draft must be shared first: 409). One open request per version (409 otherwise). A **formally approved version cannot receive an ordinary new request** (409 "this version is formally approved; request the review of a new version instead"); the approval record and its version and digest binding stay unchanged, and a new version gets its own requests (ADR-69 decision 2b). Optional scope text (up to 2,000 characters).
- The request pins the version id and SHA-256. A decision is refused (409) if the version's digest no longer matches.
- States: `open` → `approved` | `changes_requested` (reason required) | `withdrawn` (by the requester). Decided once.
- Audit events: `review.request`, `review.approved` (detail: "formal approval of this exact version; not release, issuance or transmission"), `review.changes_requested`, `review.withdrawn`. The organization export includes requests on readable versions.

**Queues.**
- **My queue** (`GET /reviews`): requests the user can decide or made.
- **Project queue** (`GET /reviews?project=<p>`): the project's requests.
- Both are filtered through the ordinary version read check (membership, site scope, blinding, personal scope): a request on a version the viewer cannot read is invisible, and acting on it returns 404.
- **Pending work first:** open requests are listed before closed history (newest first within each group). The display limit (200) is applied only after the read check and queue eligibility, so newer closed or unreadable requests never hide actionable open requests (correction `2af24dd`).
- The full history of one version, newest first, is on the draft page (`GET /versions/<v>/review-requests`).

**Approval status on the document.** The draft's status notice (draft page, read-only text, and the `x-mira-status` header of the export) follows that version's latest formal review decision for its exact digest (correction `2af24dd`):

| Latest decision for this version | Notice |
|---|---|
| none, open or withdrawn | Draft for review. Not approved, issued, released or transmitted. |
| changes requested | Draft for review. Changes requested at formal review; not approved, issued, released or transmitted. |
| approved | Formally approved (this exact version). Not released, issued or transmitted. |

The exported file name keeps its `DRAFT - ` prefix: approval does not change the document's kind and is not issuance.

Not built (Slice 2 remainder): withdrawal or reopening of an approval when issues are found after approval (deferred to the release and document lifecycle discussion), Judge-assisted review, Evidence Inspector for findings, finding-level decisions, revision and re-review in the product, release, notifications, assignment of a specific reviewer, project-specific approval procedures.

## Judge-assisted review

**As built in the core (Studio only).** The Judge is a separate Claude Code run in a fresh container with only the `document-review` Skill (`skills/tasks/document-review`). It reviews either a finished Writer or revision run, or uploaded case files chosen per request as targets and reference sources, optionally with task-specific source roles (C3: `requirement`, `evidence`). Findings (`JF-nn`) are schema-validated, with kind, review priority, cited SOP classification, affected locations, coverage and review basis. S4 adopted Company Knowledge for this uploaded-document path only (4/4 grounded procedural defects found with knowledge, 0/4 without). Code: `src/studio/api.ts` (`sub === "judge"`, `judgeView`), `src/studio/findings.ts`, `src/studio/verification.ts`. Evidence: [S1 standalone review acceptance](../experiments/s1-standalone-review-acceptance.md), [S4 record](../experiments/s4-integrated-evaluation-record.md).

**Clinical Intelligence baseline accepted in principle.** Two blinded Studio cases use the frozen V2-A and V2-B outputs, their original authoring requests and matching sources. Execution approval and diagnostic scoring are pending. The cohort produces findings only. Product Judge integration is planned under the existing finding approval, authorized revision and re-review model. [Execution plan](../research/clinical-intelligence-judge-baseline-plan.md) · [ADR-78](../decisions/adr-078-clinical-intelligence-progressive-integration.md)

**Planned in the product (not started; sequenced after knowledge discovery, Product Think instructions and the Follow-up Letter quality comparison).** The assessment recommends that the reviewer, not the request, starts the Judge run, and that CRA self-review reuse the same Judge without queue authority; a CRA must be able to select self-review findings and separately authorize revision of their own draft, and AI findings alone never authorize edits. Earlier outline: a review request starts the ADR-57 Judge path on the pinned registered draft version (not raw Writer artifacts, ADR-66). The agent identifies the relevant Company Knowledge and project evidence itself; the CRA does not assign reference-document roles. Findings are shown with evidence for the Reviewer/QA, who still makes the human decision.

## Finding-level decisions, revision and re-review

**As built in the core (Studio only).** The owner decides each finding: `accepted`, `rejected` or `deferred`; only an accepted finding can authorize a modification, with approved locations. A Revision run applies exactly the authorized findings (bound by the digest of the selected-findings file; lineage checked server-side), then an independent re-review (`reviewMode`: `closure` or `independent`). Code: `src/studio/findings.ts`, `src/studio/api.ts`, `skills/tasks/document-revision`. Evidence: S4 DUSKMARSH (six authorized locations modified, unrelated content preserved).

**Planned in the product:** the same decisions on registered draft versions, location approval by a permitted role, revision producing a new registered version, re-review, then formal approval (plan §10, Slice 2).

## Release

**Planned.** A permitted person (PM, Lead CRA, CRA within sites; plan §5) releases an approved version: a recorded act that marks the exact version as issued and makes it available for sending outside Mira. Mira never transmits or files anything itself. No release state, route or UI exists today.

## How it works (as built)

- Store: `requestReview`, `#reviewView`, `decideReview`, `withdrawReview`, `reviewRequests` (`REVIEW_QUEUE_LIMIT`) in `OrganizationStore` (`src/product/organization.ts`); table `review_requests` (schema v6, `slice-2` only).
- API: `versions/<v>/review-requests` (POST, GET), `reviews` (GET, `?project=`), `reviews/<r>/decision`, `reviews/<r>/withdraw` in `handleProduct`; `draftNotice` with `DRAFT_NOTICE`, `CHANGES_REQUESTED_NOTICE`, `APPROVED_NOTICE` (`src/product/api.ts`).
- Permission: `draft.approve` in `src/product/permissions.ts` (reviewer role only).
- Tests (`scripts/test-product.mjs`): "Slice 2 review workflow: ..." (permissions, decisions, history, approval notice on meta, review-text and export, no new request on an approved version) and "Slice 2 review queues: newer closed or unreadable requests never hide an older open request; open work comes first".

## Frontend integration

| Where | Element / action | API | Who |
|---|---|---|---|
| `#/` My Workspace, "검토" card (`reviewTable`) | rows: draft title (link to `#/d/<v>`), status pill (검토 대기 / 승인됨 (발행 아님) / 수정 요청 / 철회됨), "내 결정 필요" when the user can decide, requester, request date, decision (who, when, note) | `GET /orgs/<org>/reviews` | every member (own queue) |
| `#/p/<p>/reviews` "프로젝트 검토 대기열" | same table for the project | `GET /orgs/<org>/reviews?project=<p>` | project members |
| `#/d/<v>` "공식 검토" card (`reviewCard`) | explanation that approval is for this exact version and is not issuance, distribution or transmission; one card per request (status, requester, date, scope, decision and note) | `GET /orgs/<org>/versions/<v>/review-requests` | readers of the version |
| | decision note, "이 버전 승인", "수정 요청" (note required) | `POST /orgs/<org>/reviews/<r>/decision` `{decision: "approved" \| "changes_requested", note}` | `canDecide` |
| | "요청 철회" | `POST /orgs/<org>/reviews/<r>/withdraw` | `canWithdraw` (requester) |
| | when the version is approved: "이 버전은 공식 승인되었습니다. 새 검토는 새 버전에 대해 요청합니다." instead of the form | | readers |
| | when no request is open and the version is not approved: scope text, "공식 검토 요청" | `POST /orgs/<org>/versions/<v>/review-requests` `{scope}` | readers; the server requires `draft.share` and a shared draft |
| `#/d/<v>` header | status notice (table above) | `GET /orgs/<org>/versions/<v>/meta` (`notice`) | readers |

Empty states: "검토할 요청이나 내가 요청한 검토가 없습니다." (My Workspace), "검토 요청이 없습니다." (project). Errors (for example "share the draft with the project before requesting a formal review") appear under the draft's actions.

## Usage

Local preview (`npm run product:preview`):
1. Sign in as **Reviewer/QA**. My Workspace › 검토 shows "Follow-up letter, site 01 visit 2" with "내 결정 필요".
2. Open it. Read the letter with "본문 보기 (읽기 전용)" or export the DOCX. Compare it with SOP-MON-01 (회사 지식) and the visit 2 notes: action item 2 has no due date, which SOP-MON-01 requires.
3. Either "수정 요청" with a reason, or "이 버전 승인". After approval the status notice reads "Formally approved (this exact version). Not released, issued or transmitted."
4. Sign in as **CRA** to see the decision in My Workspace and on the draft; after changes were requested, a new request can be made on the draft page; after approval it cannot (a new version would need its own request). Sign in as **PM** to see the project queue (Project › Reviews).

The preview cannot produce a revised version (the Writer is stubbed) and has no Judge.

## Requirements for a redesign

- Keep queues as workspaces: actionable open requests first and clearly marked ("my decision needed"), closed history available after them or on the draft.
- Keep the version-specific status consistent everywhere the document appears, and keep the distinctions visible: content review ≠ formal approval ≠ release; changes requested is its own state.
- Keep the request (optional scope, no reference lists or file roles), decide (approve / changes requested with reason), withdraw and history interactions, with the server's refusal messages.
- Leave room for Judge findings with evidence, finding-level decisions, revision lineage and release next to the formal review, without merging them into one "approve" action.
