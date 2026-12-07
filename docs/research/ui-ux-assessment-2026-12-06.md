# Mira Product frontend: UI/UX assessment and redesign preparation (2026-12-06)

Scope: assessment only. No application, contract, authorization, agent-instruction or evaluation change. Branch `slice-2` at `9dbb2f5`. Functional reference: [docs/features](../features/README.md).

Method: read `src/product/app.js.txt`, `app.css.txt`, `app.html`, `static.ts` and the feature pages; ran `npm run product:preview` (synthetic, in memory, `product-echo`); drove the installed Chrome headless over the DevTools protocol (scratch script, no new dependency) as each synthetic user at 1400 px and 390 px. One state-changing act was performed in the in-memory preview: the Reviewer/QA requested changes on the seeded letter (screens 25–26).

Screenshots: [ui-ux-assessment-2026-12-06/](ui-ux-assessment-2026-12-06/).

## 1. What was and was not browser-verified

**Opened in the browser** (screenshot number): user picker (00); My Workspace for CRA, Reviewer, PM, Admin, Owner (01, 11, 14, 17, 20); project Overview, Documents, Monitoring, Reviews, Team (02-*, 13, 13b, 15, 16, 16b); conversation with agent-discovered sources and a simulated turn (03); conversation with a user-selected source (04); ask refused in `product-echo` (05); draft view, read-only text (06, 07); draft view as the deciding Reviewer (12) and after "changes requested" (25, 26); Company Knowledge read-only and manager views (08, 18); institutions (09); not-found error (10); organization Members, Usage, Audit (19, 21, 22); 390 px workspace and draft (23, 24).

**Not opened** (the preview cannot produce them; assessed from code only): document-production proposal card, execution contract and approval, paid confirmation, Writer running / cancel / blocked / retry; a draft with required-content items and attention flags; locked conversation; invitation acceptance (user with no organization); organization switcher (one organization seeded); blinded project (unblinding grant, blinded document marker, blinded upload checkbox); stale Company Knowledge selection (409 + refresh); approved review state; any real Think answer. A real model was not run.

## 2. Current screen inventory

All screens share `layout()`: a 220 px left sidebar (brand, organization · email, optional organization `<select>`, groups Workspace / Knowledge / Resources / Management) and a `main` column (max 1100 px). Hash routes; one script.

| Screen (route) | Purpose / users | Information and actions | Code | States present |
|---|---|---|---|---|
| Invitations (no route; shown when the user has no organization) | Pending invitees | Organization, role, **Accept** | `invitationsView` | Empty text with email |
| My Workspace `#/` | Everyone; cross-project start | My projects (name, protocol, role); assigned sites; review queue (title, status, "my decision needed", requester, date, decision); my drafts (attention / draft, personal / shared); recent conversations (locked) | `myWorkspace` | Empty text per card; review queue failure silently empty |
| Project header + tabs `#/p/<id>/<tab>` | Project members | Name, my role, protocol, blinded, restricted-by-site; tabs Overview, Documents, Monitoring, Reviews, Team | `projectView` | 404 → "볼 수 없음" |
| Overview | Members | Counts (documents, drafts, my conversations, sites, team); **raw permission list**; drafts needing attention | `overviewTab` | "없음" |
| Documents | Members with `doc.read`; registration with `doc.register` | Title, kind (자료/양식/초안), scope (project/site/personal), version name, v-seq · SHA-256 prefix, blinded marker; download (non-draft) or open (draft); upload: file, title, kind, scope/site, blinded | `documentsTab` | Empty; upload error inline |
| Monitoring (= conversations) | `assistant.use` | My private conversations (title, locked + reason, updated); **New conversation**: title, optional project documents and current Company Knowledge versions | `monitoringTab` | Empty hint; role without assistant; 409 stale → refresh button |
| Reviews | Members | Project review queue (same table as workspace) | `reviewTable` | Empty |
| Team | Members; management by permission | Team (email, role, unblinded, unblinding authority, sites); unblinding toggle (authority holder, blinded project); add / change role / remove (`project.members`); sites with per-site assign / unassign (`site.assign`); add site from institution list (`site.manage`) | `teamTab`, `siteAssign` | Errors in one message slot at the bottom |
| Conversation `#/c/<id>` | Owner of the conversation | Title + "비공개 대화"; connected sources (collapsible: title, file, project/company · version, "내가 선택"/"Mira가 찾음"); usage estimate (runs, settled, reserved, unknown spend); turns (time, state, request, reply, opened/read documents, notice); proposals; composer (**보내기**, **대화 삭제** with confirm) | `conversationView`, `sourcesCard`, `usageText` | 5 s polling while pending; 409 locked notice; ask errors inline |
| Proposal (inside conversation) | Conversation owner with `execution.approve` | Output name, instructions, files, required content (item, basis, sources); execution contract (mode/model, limits, template, inputs, required-content contract, instruction version + digest, policy · runtime · retry); reviewed checkbox, paid checkbox, **작성 실행** / **다시 실행**; running → **실행 취소**; blocked → conflict text; done → "초안 검토하기 →" | `proposalCard`, `contractView` | Not observable in preview |
| Draft `#/d/<versionId>` | Readers of the draft; reviewers | Server status notice; simulated marker; required-content assessment (contract status, incomplete inspection, item table: basis, Writer self-report, document text check, approved value, attention flag; limitations); Writer notes; **formal review** card (requests, decide approve / changes requested with note, withdraw, new request with optional scope); **content review** card (notes, record, audited export, read-only text, share to project) | `draftView`, `reviewCard` | Errors in one shared slot |
| Company Knowledge `#/knowledge` | All members; managers (`manage`) | Grouped by kind (SOP, 작업 파일, 회사 양식): title, kind, retired, applicability, version table (v-seq, current, file + digest, effective date, note, registered); download; managers: new version (file, date, note), retire / restore, register new (file, title, kind, applicability, effective date) | `knowledgeView` | Empty |
| Institutions `#/institutions` | All | Public institution names and country | `institutionsView` | Empty |
| Members `#/admin/members` | `org.members` | Members (email, org role, removed), remove / restore; pending invitations, revoke; invite (email, role); **create project** (name, protocol, PM, blinded, restrict by site) when `project.create` | `membersView` | Errors at bottom |
| Usage `#/admin/usage` | `org.usage` | Raw columns (`project_id`, `user_id`, `reservedUsd`, …), "estimate, not billing", incomplete flag | `tableView` | "기록이 없습니다" |
| Audit `#/admin/audit` | `org.audit` | at, actor (user id), action code, project id, target id | `tableView` | Empty |
| Error | Anyone | "볼 수 없음" + server message | `route` catch | Single generic page |

Backend-only (no screen today, APIs exist): project usage and audit views, organization export, unblinding delegation, platform administration.

## 3. Main weaknesses

### 3a. Functional workflow problems (highest impact first)

1. **A reviewer can decide formal approval without seeing the document** (12). The draft page leads with the automated check and the approve / changes-requested buttons; the letter itself is behind "본문 보기" at the bottom, rendered as one line per paragraph and table cell, with tables flattened ("Item / Detail / Protocol / …") (07). The core review act lacks its object.
2. **Two different "검토" on one page.** "공식 검토" (formal approval) and "검토" (content review record) sit in adjacent cards with similar textareas and primary buttons; the workspace card "검토" mixes requests I must decide with requests I made. The distinction the product insists on (content review ≠ formal approval ≠ release) is stated in small grey text, not carried by structure.
3. **Conversations hide under "Monitoring"**, and starting one is two steps (fill a title and optional checklist, then type the request on the next page). The intended agent-first path ("ask, and Mira finds the documents") is visually secondary to the document checklist (02-monitoring).
4. **Lost context on conversation and draft pages.** `layout("")` highlights nothing in the sidebar; there is no project name, breadcrumb or back link (03, 06). The draft heading is the file name, not the document title, project, site or version.
5. **Dead end after "changes requested"** (25, 26). The CRA sees the state but has no next step in the product (revision is planned, step 5). The request form re-appears for any viewer, including the Reviewer; the server decides, but the page offers it without a client-side hint.
6. **Polling wipes user input (code reading).** While a turn or run is pending, `route()` re-renders the whole page every 5 s via `shell.replaceChildren`, so text typed into the composer or a review note is discarded and scroll resets. Not observable in the preview (no pending runs).
7. **Owner and Admin land on an empty workspace** (17, 20). This follows the rule that organization administration does not grant clinical access, but the page does not say so, and "create project" is buried at the bottom of Members.
8. **Risky management defaults** (15). The role select defaults to **PM**; the member select lists every organization member (including people already in the project); "프로젝트에서 제외" sits next to "저장" without confirmation; site rows each carry a user select defaulting to the first team member with ambiguous "배정 / 해제". Company Knowledge "폐기" has no confirmation (18).
9. **Overview has little to act on** (02-overview): counts and a raw permission string (`doc.read, assistant.use, …`), no open reviews, recent conversations or drafts for this project.
10. **No loading or partial states.** Each route awaits every request before rendering; a slow call shows the previous page. Failures collapse into a single "볼 수 없음 / not found" page or one message slot at the bottom of a long form.

### 3b. Technical terminology and language exposed to CRA users

Mixed Korean / English throughout: English tabs (Overview, Documents, Monitoring, Reviews, Team), group headings (WORKSPACE, KNOWLEDGE), server notices ("Draft for review. Not approved, issued, released or transmitted."), error codes ("think_unavailable — The assistant is not available…"), read-only text note ("Export needs draft.export"). Implementation terms: echo, Writer, product-echo, `legacy · echo` policy, instruction version + digest, SHA-256 prefixes in every table, "필수 내용 계약", "Writer 보고 (자체 보고, 증거 아님)", "문서 문자열 확인", "(최대 60개)", raw state words (`answered`, `running`), audit/usage raw ids and field names (22). The seeded draft shows a red "이전 형식의 점검입니다" alarm that reads as a failure.

Several of these must stay *available* (digests, contract, limitations are evidence and accountability requirements); the issue is that they are primary rather than progressive.

### 3c. Visual problems

- Flat hierarchy: every block is the same card, a 20 px page title, several solid primary buttons per page (12 has three).
- Form layout: inputs are `width:100%` inside flex `.row`, so "inline" forms stack into tall full-width columns (15, 18, 19); no visible labels (placeholder only); the date inputs have no label at all.
- Tables wrap poorly: column headers break ("결 / 정"), status pills wrap vertically ("검토 / 대기") (01); at 390 px tables become unreadable (23).
- Default browser link styling (underlined blue / visited purple) beside the styled navigation.
- Long timestamps ("2026. 12. 6. 오후 12:53:41") repeated in every row.
- Outline pills with low contrast; status is the same small grey pill whether draft, shared, or pending.
- Mobile: sidebar stacks above content with no collapse (23).
- Accessibility: unlabelled inputs, default focus styles, error messages not associated with fields.

## 4. Functional contracts a redesign must preserve

From the feature pages' "Requirements for a redesign" and the code (server-enforced; the UI only shows or hides):

- **API:** every call `/api/app/...`, `credentials: same-origin`, header `x-mira-app: 1` on every request (required on state changes); JSON `error` / `reason`; 404 = not found or not readable (never reveal existence), 403 = visible but not allowed, 409 = state conflict (stale version, locked conversation, contract changed).
- **Permission signals the UI keys on:** `ws.orgActions` (`org.members`, `org.usage`, `org.audit`, `project.create`), project `me.actions` (`doc.register`, `assistant.use`, `project.members`, `site.assign`, `site.manage`, …), `me.unblindingAuthority`, knowledge `manage`, review `canDecide` / `canWithdraw`, proposal `cancellable`, workspace `needsAttention`.
- **Four separate acts:** execution approval (reviewed checkbox + separate paid confirmation, bound to `contractSha256` and proposal `sha256`; never implicit), content review record, formal approval / changes requested (reason required for changes), release (planned). AI review is not approval. Status shown consistently wherever a version appears.
- **Execution contract shown in full before approval**; a 409 means re-check. Cancel only when the server says `cancellable`. Blocked results and retry shown.
- **Required-content assessment never compressed into a pass:** contract status, Writer self-report vs platform text check, attention flags, incomplete inspection, limitations; legacy string checks shown as recorded.
- **Conversations:** private label; connected ≠ read ≠ given to the Writer (origin "내가 선택" / "Mira가 찾음", exact version); locked state with reason, permanent; delete with confirmation; usage estimate including **unknown spend (never $0)** and reservations as bookings; idempotency `key` per ask.
- **Documents:** version identity (sequence + digest), blinded marker, drafts distinct from evidence and reachable only through the audited export; Company Knowledge current marker, effective date, retire / restore, stale-selection refresh; manual selection optional and secondary.
- **Administration:** separation of organization administration from clinical access visible; invitations, revoke, remove / restore, one-PM-minimum refusal, usage "estimate, not billing" and "incomplete", unblinding grant.
- **Security of the page:** strict CSP (`script-src 'self'`, `style-src 'self'`, no external origins, no inline script or style attribute strings), text inserted as text only (the one frontend test asserts no `innerHTML` and no `token` in the script), no caching of content the API did not return.

## 5. Frontend implementation assessment

- **Technology:** one vanilla JavaScript IIFE (`src/product/app.js.txt`, 487 lines, ~50 KB) with a small hyperscript helper `h()`, a hash router (`route()`), and a 32-line stylesheet with CSS custom properties and a dark-mode variant. No framework, no build step: Wrangler imports the three files as text and `static.ts` serves them at `/app` with the CSP above. Korean UI.
- **Data flow:** `api()` wraps `fetch`; `boot()` loads `me` and `workspace` once into `state`; each route fetches what it needs and re-renders the whole `#shell`. No client cache, no component state; polling is a full re-render.
- **Reuse:** page-level functions (`reviewTable`, `reviewCard`, `sourcesCard`, `contractView`, `proposalCard`, `usageText`) and a handful of CSS classes (`card`, `row`, `split`, `tabs`, `pill`, `notice`). Status vocabularies are local maps (`REVIEW`, `ATT`, `KIND`, `ROLE`, `BASIS`).
- **Tests:** frontend coverage is one assertion (no `innerHTML`, no `token`). Server contracts are well covered by `npm run test:product`, so a frontend-only change cannot weaken authorization, but UI regressions would only be found by hand in the preview.
- **Readiness for a redesign:** good. The frontend is small, has no framework lock-in, depends only on the documented API, and every permission decision is server-side. The main friction points are the full-page re-render (needs partial updates for polling and form preservation), the absence of shared form / table / status components, and the CSP (styles must live in `app.css`; no inline `style` attributes).

**Recommendation: a frontend-only restructuring, delivered incrementally, within the existing stack.** Keep vanilla JS, `h()`, the hash router, the API helper and the three served files (optionally split into more same-origin files served by `static.ts`, which needs an owner-approved change to `static.ts` only). First extract shared primitives (layout with breadcrumb, status badge from one vocabulary, labelled form field, table, confirm, inline error, loading), then rebuild screens one at a time against the preview. A new framework is not needed for this size and would add a build step and dependency the project does not otherwise have.

## 6. Recommended redesign priorities

1. **Draft / review page as a document-first workspace:** the letter rendered readably (paragraphs, headings, tables) as the main pane; status, formal review, content review, export and share in a side panel with one status vocabulary; decide buttons after (or beside) the content. Leave room for Judge findings, finding decisions, revision lineage and release without merging them into one "approve".
2. **Information architecture and context:** breadcrumb / project context on conversation and draft pages; a project-level "Assistant" or "Conversations" entry instead of "Monitoring"; Korean labels throughout; a role-aware workspace that explains empty states (admin without projects) and puts "my decision needed" first.
3. **Conversation flow:** start by typing the request (title derived or optional), documents as an optional "attach" action; turns as a chat stream; proposal → execution contract → approval as a clearly staged card; preserve composer input during polling.
4. **Status and terminology layer:** a single mapping from server states and codes to Korean CRA wording, with technical evidence (digests, contract, instruction version, Writer self-report) behind a "details" disclosure rather than removed.
5. **Management forms:** labelled fields, safe defaults (no PM default), confirmation for removal and retirement, per-row assignment shown as current assignees with add / remove.
6. **Visual system:** typography scale, one primary action per area, compact tables with consistent date format, status badges, responsive navigation.

Material constraints: no new dependency or framework without owner approval; strict CSP; text-only DOM insertion; synthetic data only; server messages are English today (translation needs a client-side code-to-text map or a backend change, which is out of scope here); several states (proposal, contract, blocked, locked, blinded) cannot be shown in the preview and need seeded fixtures or scripted states before their redesign can be checked in the browser.
