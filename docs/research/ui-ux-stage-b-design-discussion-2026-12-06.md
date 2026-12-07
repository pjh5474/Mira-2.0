# UI/UX Stage B: design discussion proposals (2026-12-06)

Status: **Stage B approved (owner, 2026-12-06).** D1, D2, D4 and D5 approved with requirements ([decisions](#owner-decisions-2026-12-06)); E1, the D4 document representation, D3 and D6–D9 resolved in the [final decisions](#final-decisions-and-stage-c-authorization-2026-12-06). Stage C increments 1–2 [implemented](#stage-c-increments-1-2-as-implemented-2026-12-06), independently reviewed and accepted as the design baseline; Increment 3 [implemented](#corrections-and-increment-3-as-implemented-2026-12-06) and accepted as incremental implementation; Increment 4 [implemented](#increment-4-as-implemented-2026-12-06) and accepted ([checkpoint](#end-of-session-checkpoint-owner-2026-12-06)); paused before Increment 5. Basis: the [assessment](ui-ux-assessment-2026-12-06.md), the [current-interface review page](ui-ux-design-discussion-2026-12-06/index.html) (open locally; screenshot numbers below refer to it) and the owner's decisions in [ADR-71](../decisions.md#adr-71-product-frontend-stack-stage-a-acceptance-and-brand-independent-theming-owner-decisions-2026-12-06). Every proposal keeps the existing API, authorization, approval separation and agent behaviour; it changes presentation and navigation only. Where a proposal would need data the API does not give, it says so.

Owner direction applied throughout: agent-first and project-aware; Conversation not subordinate to Monitoring; document-first review; progressive disclosure that never hides approval conditions or evidence; a minimal, professional productivity application with an approachable AI conversation; no card mosaics, decorative dashboards, gradients or heavy enterprise patterns; brand-independent theming.

## D1. Global structure and navigation

**Recommendation: one left sidebar with a project switcher; project sections in the sidebar, not as tabs.**

```
┌──────────────────────┬──────────────────────────────────────────────┐
│ Mira   Synthetic CRO▾│  SYN-101 Phase II › 대화                      │
│                      │                                              │
│ ⌂ 내 업무             │                                              │
│ ✓ 검토 요청      2   │                                              │
│ 📖 회사 지식          │                (page content)                │
│                      │                                              │
│ 프로젝트  SYN-101 ▾  │                                              │
│   💬 대화             │                                              │
│   📄 문서             │                                              │
│   ✓ 검토              │                                              │
│   👥 팀·기관           │                                              │
│   ⓘ 개요              │                                              │
│                      │                                              │
│ ⚙ 관리 (권한자만)     │                                              │
│ cra@… ▾              │                                              │
└──────────────────────┴──────────────────────────────────────────────┘
```

- Global: 내 업무 (home), 검토 요청 (cross-project review queue with a count of decisions needed), 회사 지식, 관리 (members, usage, audit, institutions; shown only with the permission flags).
- Project: a switcher (a CRA has few projects; PMs may have more) and the project's sections. "Monitoring" disappears as a container: conversations become their own section; monitoring-specific features (Monitoring Companion, plan §2.2) get their place when they exist.
- Breadcrumb in the page header (project › section › item), so a conversation or draft always shows its project (today they show none: 03, 06).
- Korean section names throughout (today the tabs are English).
- Alternative: global sidebar plus project tabs (today's model, cleaned up). Simpler, but puts conversation one level deeper.

## D2. Where conversations live (agent-first)

**Recommendation: a project-scoped conversation workspace now; a persistent assistant panel later, if needed.**

```
┌ sidebar ┐┌ 대화 목록 ──────┐┌ 대화 ─────────────────────────┐┌ 맥락 (접기 가능) ┐
│         ││ + 새 대화        ││ 2차 방문 후속 서한             ││ 연결된 문서 (3)  │
│         ││ ● 2차 방문 후속…  ││                               ││  내가 선택 · v2  │
│         ││   방문 확인 서한  ││  나: …요청…                    ││  Mira가 찾음 · v1│
│         ││ 🔒 잠긴 대화      ││  Mira: …답변… (읽은 문서 2개 ▸) ││ 만든 초안 (1)    │
│         ││                  ││  ┌ 문서 작성 제안 ───────────┐  ││ 사용량 (추정)    │
│         ││                  ││  │ … 실행 조건 … [승인]       │  ││                  │
│         ││                  ││  └──────────────────────────┘  ││                  │
│         ││                  ││ [ 요청을 입력하세요…      ] [보내기]│                  │
└─────────┘└──────────────────┘└───────────────────────────────┘└──────────────────┘
```

- Starting is "just ask": 새 대화 opens an empty thread with the composer focused; attaching documents is an optional action in the composer (today: name and checklist first, then a second page; 02-monitoring). This uses the existing create-then-ask API (create with no selection is supported since ADR-70).
- The thread is the primary column; sources, drafts and usage move to a collapsible context panel. The composer is pinned to the bottom (today it is below all proposals).
- My Workspace keeps a "새 대화" entry with a project picker.
- A persistent assistant panel on every page (document, review) is attractive but raises "which conversation, which context" questions and has no backend concept today; recommended to defer.

## D3. Document production inside the conversation

**Recommendation: one staged card per proposal, in the thread.**

Stages shown as a short step line: 제안 → 실행 조건 확인 → 승인 → 작성 중 → 결과. The card always shows the decision-relevant conditions in plain words: what will be produced, from which documents (named), required content and its basis, **simulated or paid**, cost limit, time limit. Identifiers (instruction version and digest, policy, runtime, contract digest) move behind "기술 정보". Paid consent stays a separate, visually distinct checkbox (F02). Results: running with 실행 취소 (F03); blocked with the Writer's explanation (F05); finished with the draft link and the attention count (F06); a non-success shows "결과 없음 (취소 또는 실패)" because the API does not distinguish them (F04, limitations).

## D4. Document-first review workspace

**Recommendation: the document is the page; status and decisions sit in a side panel beside it.**

```
┌ SYN-101 › 문서 › 방문 후속 서한 (site 01, visit 2)        초안 · v1 · 공유됨 ┐
│┌ 문서 ────────────────────────────────────┐┌ 검토 ─────────────────────┐│
││                                          ││ 공식 검토: 검토 대기          ││
││  (letter text, always visible,           ││ 요청자 cra@… · 12/6          ││
││   scrolls independently)                 ││ [승인] [수정 요청] + 의견     ││
││                                          ││───────────────────────────││
││                                          ││ 필수 내용 확인  ⚠ 2          ││
││                                          ││ 내용 검토 의견 (승인 아님)   ││
││                                          ││ 출처 문서 · 작성 조건        ││
││                                          ││ 이력 · 다운로드              ││
│└──────────────────────────────────────────┘└───────────────────────────┘│
```

- The text is visible without a click (today: behind "본문 보기", decision buttons above it; 12, 07). The view uses the existing read-only text the API already returns (flattened paragraphs); faithful DOCX rendering would need a document renderer, which the addendum excludes for now.
- Formal decision (공식 검토) and content-review note (내용 검토, explicitly "승인 아님") are separate, labelled sections; the four approvals stay separate.
- Required-content flags appear in the panel with translated bases and link to the relevant item; never hidden.
- Room reserved in the panel for Judge findings, finding decisions, revision lineage and release, without implementing them.

## D5. My Workspace and role experiences

**Recommendation: one home page whose first section is "다음 할 일" (a single prioritized list), then recent conversations and my projects; no card mosaic.**

- 다음 할 일 gathers, from existing data: review decisions I must make (`canDecide`), my drafts with attention flags or changes requested, running or blocked document production, locked conversations needing a new start. Each row says the next action.
- Requests I made are listed separately from decisions I must make (today they share one table; 01, 11).
- Roles differ by content, not by separate pages: CRA (sites, conversations, drafts), PM (team and reviews of the project), Reviewer/QA (decisions needed first).
- Owner and Admin without project membership see an explanation and administration shortcuts instead of empty cards (20, 17).
- Not proposed: KPI tiles, charts or dashboards.

## D6. Terminology (user wording)

Proposed glossary, applied only in `presentation.ts` and labels; the API keeps its terms.

| Internal | Proposed user wording |
|---|---|
| Think / assistant | Mira |
| Writer run | 문서 작성 |
| execution contract | 실행 조건 |
| execution approval | 작성 승인 |
| paid execution consent | 비용 발생 동의 |
| simulated (echo) | 시뮬레이션 (비용 없음) |
| required content | 필수 내용 |
| connected / opened / read | 연결됨 / 열어 봄 / 읽음 |
| formal review / content review | 공식 검토 / 내용 검토 의견 |
| locked conversation | 잠긴 대화 (권한 변경) |
| blinded / unblinded | 눈가림 / 비눈가림 |

## D7. Visual system and theming

- **Typography:** Pretendard, self-hosted (needs `font-src 'self'`, accepted in principle); 14 px base for the application, 15–16 px for document text; three heading sizes; tabular figures for dates and amounts.
- **Color:** neutral surfaces and text; one brand primary (placeholder until branding exists; muted blue proposed only as a stand-in); semantic status colors separate from brand: info (pending, running), warning (attention, changes requested), danger (blocked, refused, locked), success (approved, finished), neutral (draft, simulated). Status always with a label and, where useful, an icon.
- **Density:** compact tables (36–40 px rows), borders and whitespace instead of cards and shadows, radius 6 px, one shadow level for popovers and dialogs only.
- **Theming (mandatory):** all of the above as CSS variables in one theme file with shadcn token names plus a small extension: `status-{info,warning,danger,success,neutral}` each with a `-foreground`, and font and radius variables. A rebrand edits that file only ([rules](../features/product-frontend.md#design-tokens-and-theming)).
- **Dark mode:** tokens are defined for it already; proposed not to design or verify it in the first migration (owner choice).

## D8. Responsive behaviour

Desktop CRA/PM first (≥ 1280 px: three columns in conversation and review). Below 1024 px the context panel becomes a drawer; below 768 px the sidebar collapses to a menu and the review panel stacks under the document. Mobile is for reading, approving and short requests, not for long production work.

## D9. Migration order (Stage C, after approval)

Proposed order by value and risk: (1) shell, navigation and tokens; (2) conversation workspace with document production; (3) draft and review workspace; (4) My Workspace and review queue; (5) project documents and Company Knowledge; (6) team, sites and administration; (7) invitation acceptance, then retirement of `/app` by separate decision. Each step with route-level code splitting, the browser check extended to the migrated screens, and both UIs working side by side.

## Decisions requested

| # | Decision | Recommendation | Status |
|---|---|---|---|
| D1 | Navigation | Sidebar with sections | **Approved with requirements** |
| D2 | Conversation placement | Project workspace now | **Approved with requirements** |
| D3 | Staged production card with plain-word conditions; identifiers behind 기술 정보 | Yes | **Approved with requirements** |
| D4 | Document-first review | Document plus side panel | **Approved with requirements** |
| D5 | Home | "다음 할 일" list | **Approved with requirements** (compact composer added) |
| D6 | Glossary | Approve or amend | **Approved, amended** |
| D7 | Pretendard + `font-src 'self'`; neutral + placeholder brand primary; separate status palette; compact density; dark mode deferred | Yes | **Approved; `font-src 'self'` authorized for the new frontend** |
| D8 | Responsive breakpoints | Yes | **Approved (guidelines)** |
| D9 | Migration order | Yes | **Approved (eight steps)** |
| E1 | Home "ongoing work" and "blocked production" without a backend change (see feasibility) | Omit until an aggregated read is authorized | **Accepted** |

## Owner decisions (2026-12-06)

Recorded from the owner's answers; these supersede the corresponding proposals above. All four: centralized semantic theme tokens; existing Product APIs, permissions and contracts only; no backend capability added for layout or navigation.

**D1 navigation: sidebar with sections, approved.**
- A prominent global **새 대화** action; a global **내 대화** entry (the user's own conversations across authorized projects); an **전체 프로젝트** entry so navigation does not depend on the sidebar list.
- Collapsible project groups with expandable project navigation; the active project and section always identifiable.
- Project section order: **개요, 대화, 문서, 검토, 팀·기관**. No separate primary tab system inside projects.
- Breadcrumbs and contextual headings keep project context. The global sidebar is collapsible, to give conversation and review workspaces room.
- Visible navigation and actions come from server-provided permissions.
- Starting a conversation outside a project requires choosing a project; no project-independent conversations.
- Extensible for Monitoring, Communications, Regulatory/IRB, Tasks & Issues and Timeline, but **no empty or disabled entries** for unimplemented features.
- Additional views are composed from existing authorized APIs.

**D2 conversations: project conversation workspace, approved.** The primary interface for working with Mira.
- Project-scoped. Reached from the project's 대화 section and from global 새 대화 / 내 대화. Inside a project the context is inherited; globally a project must be chosen.
- Start by describing the task; no mandatory title or document-selection form; attachment optional and secondary to agent discovery. **No model call to generate titles.**
- Layout: global sidebar; collapsible project conversation list; main conversation area; collapsible context panel. The conversation has priority; panels must not unnecessarily reduce it.
- Context panel: project and conversation scope; connected documents with exact versions; user-selected versus Mira-discovered; documents actually read versus documents supplied for generation (kept distinct); generated drafts and status; usage estimates and execution details.
- Preserved: private and locked states, input during polling, every execution approval requirement.
- No everywhere-visible assistant panel now. Future contextual "Mira에게 묻기" actions should reuse the same conversation system.

**D4 document workspace: document plus side panel, approved.** One workspace for authors, CRA users and formal reviewers.
- Body visible by default and primary. Header: title, project, site where applicable, exact version, current status; breadcrumbs kept.
- Collapsible side panel; document and panel scroll independently; collapsing navigation and panel maximizes the document.
- Panel sections or tabs: **검토, 출처·근거, 이력**. Within 검토, clearly distinct: (1) required-content assessment and its limitations, (2) content review records, (3) formal review requests and decisions. Material warnings visible before a formal decision. The required-content assessment is not presented as a quality pass. Approve and request-changes sit in a clearly identified decision section.
- No artificial scroll-completion requirement; opening a document is not claimed as proof of review.
- Actions follow server permissions, document state and exact version. Review requests, withdrawal, approval, changes requested, content review, sharing and audited export keep their contracts. Formal approval stays distinct from content review, AI-assisted review and release. No duplicate author and reviewer applications.
- Rendering: existing reading capabilities only; keep structure only where the representation has it; no guessed structure; extracted-text inspection clearly distinguished from faithful rendering; the original DOCX through the audited export; no new rendering engine without separate approval.
- Future Judge findings, evidence-linked findings, finding decisions, selective revision, version comparison, re-review and release must fit the layout, but **no placeholders, speculative data structures or unfinished controls**.
- Narrow widths: the panel may become a separate accessible view, without hiding material warnings from the decision flow.

**D5 home: prioritized next actions with a compact composer, approved.** Order: (1) heading, (2) compact Mira composer with project selection, entering the existing project Conversation Workspace, (3) actions needing attention, (4) ongoing work when applicable, (5) recent conversations, (6) my projects.
- Actionable versus informational kept apart. Actionable: formal review decisions required from me; drafts needing my attention; documents with changes requested; blocked production needing intervention. Running production is ongoing work, not a task. Not every locked conversation, pending operation or completed draft is a task.
- Each actionable item: title, project, site where available, reason, status, direct link.
- Deterministic presentation rules on existing authorized data; no AI prioritization, no model calls; no fabricated urgency, deadlines or ownership.
- Shared layout, content by permissions and records: CRA, PM, Reviewer/QA, and Owner/Admin with management shortcuts and an explanation when they have no clinical project membership (administration does not imply clinical access).
- Compact lists and section headings; no KPI tiles, decorative charts or productivity metrics; meaningful empty, loading and error states.
- Future tasks, monitoring activities, IRB deadlines and site action items are extensions only: no task subsystem, aggregation service or placeholder widgets.

## Feasibility with the existing API (checked 2026-12-06)

| Requirement | Existing source | Note |
|---|---|---|
| 전체 프로젝트 | `GET …/workspace` `projects` | Projects the user is a member of, with role and actions. Owner/Admin without membership see none (by design). |
| 내 대화 | `workspace.conversations` (20 most recent, all projects); `GET …/projects/<id>/conversations` (complete, per project) | A complete cross-project list is composed from per-project lists (one request per project). |
| Review decisions required from me; changes requested on my requests | `GET …/reviews` (open requests and those I made, with `canDecide`, `mine`, status; up to 200) | Covered. |
| My drafts needing attention | `workspace.drafts` (20 most recent own drafts, `needsAttention`) | Covered for the 20 most recent. |
| **Blocked production; running production (ongoing work)** | Only in each conversation's view (`GET …/conversations/<id>`), which reads the case ledger and **publishes a finished draft as a side effect** | **Not available as a list.** Fanning out conversation views from home would publish drafts as a side effect of opening home and read every ledger; an aggregated read is a backend change. **Owner decision E1**; recommendation: omit both from home until such a read is separately authorized; they remain visible in the conversation. |
| Conversation states | `open`, `locked` (with reason), `deleted` | Locked shown informationally, per D5. |
| Document structure (D4) | `docxParts`: visible text per story part (body, headers, footers, notes), **paragraphs only**; tables are flattened into paragraphs; no heading levels | Paragraph breaks can be kept; headings and tables cannot without guessing. The view is labelled as extracted text; the DOCX stays available through the audited export. |
| Context panel: read versus supplied | Conversation view: per-turn opened/read records; proposal `files` (Writer inputs) and `context` | Covered; the distinctions exist in the data. |


## Final decisions and Stage C authorization (2026-12-06)

Recorded from the owner's final Stage B decisions; D1, D2, D4, D5, ADR-71 and the brand-independent theming requirement stay in force.

**E1 home aggregation: accepted.** Running and blocked production are omitted from My Workspace for now and stay visible in their conversations. No fan-out of conversation detail requests from home; opening My Workspace must not trigger draft publication or any other state change; no backend aggregation endpoint in this redesign. Limited recent drafts and conversations are used without implying they are every outstanding item. Complete project conversation lists are fetched for explicit navigation, never every conversation detail. Revisit with the operational workflows.

**D4 document representation: accepted.** Keep real paragraph breaks and available story-part boundaries; do not infer heading levels, reconstruct tables or simulate faithful DOCX rendering; label the view as extracted text; keep the authorized, audited DOCX download. No new rendering engine.

**D3 production card: approved.** Inside the thread, progression 제안 → 실행 조건 → 승인 → 작성 → 결과, sized to the current state. Before approval, all decision-relevant conditions: intended output and instructions; named sources and exact versions; required content and basis; execution mode and model; cost and time limits; material runtime and retry conditions; restrictions and limitations. Identifiers and digests may sit behind a technical-details disclosure if the complete contract stays accessible before approval. Separate paid consent and every digest-bound approval requirement are preserved. No fabricated progress, estimates or states; cancellation only where the server authorizes it; where cancellation and failure cannot be distinguished, neutral wording such as "작성 결과 없음 — 취소 또는 실패". A completed run produces a draft, not a verified, approved or issued document.

**D6 terminology: approved, amended.** Korean first, familiar clinical terms kept (CRA, PM, IRB, SOP, Protocol, document names). Mira (Think/Assistant); 문서 작성 (Writer run); 실행 조건 (execution contract); 작성 실행 승인 (execution approval); 비용 발생 동의 (paid consent); 필수 작성 내용 (required content); 필수 내용 점검 (required-content assessment); 연결된 자료 / 열람한 자료 / 읽은 자료 (connected / opened / read); 작성에 사용하도록 전달된 자료 (Writer inputs); 내용 검토 / 공식 검토 (content / formal review); 수정 요청 (changes requested); 해당 버전 승인 (approved); 작성 보류 (blocked); 잠긴 대화 (locked); 눈가림 / 비눈가림. Supplying a document for generation is never presented as proof it was read or used; warnings and technical evidence stay available; no distinction the API does not support.

**D7 visual system: approved.** Minimal, professional productivity application; neutral backgrounds and surfaces; muted-blue placeholder brand primary; Pretendard, self-hosted; 14 px application and 15–16 px document typography; compact tables (about 36–40 px rows); about 6 px radius; restrained borders, shadows and decoration; clear hierarchy and accessible interaction states. **`font-src 'self'` is authorized for the new frontend** when the self-hosted font is introduced; font serving, licensing and production-build CSP compatibility must be verified; no external font origin or other policy change; the legacy frontend's policy and behaviour are preserved. Tokens centralized; status colors independent of brand; no status by color alone. Light mode only; dark mode and theme switching deferred; no theme management subsystem.

**D8 responsive: approved as guidelines.** About ≥1280 px full workspace with optional collapsible panels; below 1024 px contextual panels may become drawers or separate views; below 768 px collapsed navigation and mostly single-column layouts. Usable conversation and document areas over keeping every panel visible; keyboard accessibility, form usability, readable tables and meaningful focus; mobile approval and execution keep material warnings and decision-relevant conditions; no separate mobile application.

**D9 migration order: approved.** (1) shell, navigation, theme, shared components; (2) conversation workspace and document-production interactions; (3) document and review workspace; (4) My Workspace and review queues; (5) project documents and Company Knowledge; (6) team, sites and administration; (7) invitation acceptance and remaining supported screens; (8) frontend acceptance. Route-level code splitting where useful; functional parity, API behaviour and the legacy `/app` preserved throughout.

**Stage C authorization.** Increments 1 and 2 only; then browser and regression checks, screenshots and preview instructions, a report of interactions, limitations and deviations, and a pause for the owner's design and functional review before any other screen is migrated.

## Stage C increments 1-2 as implemented (2026-12-06)

Local, branch `ui-ux`, developer verified only; not deployed. Details and rules: [Product frontend](../features/product-frontend.md); screenshots C01–C16 on the [review page](ui-ux-design-discussion-2026-12-06/index.html#stage-c).

**Deviations from the approved design (interim, for owner review):**
- **Start page.** `/app-next/` opens 내 대화 until My Workspace is migrated (D9 step 4); the D5 home with its compact composer is not built yet.
- **Screens not yet migrated** (내 업무, 검토 요청, 회사 지식, project 개요 / 문서 / 검토 / 팀·기관, administration, 기관 목록, and the draft page a finished run links to) are navigation entries that open the existing `/app` screen, marked with an external-link icon. They are implemented features, not placeholders; nothing unimplemented is listed. 검토 요청 opens `/app` My Workspace (the existing review list) and shows the count of decisions required from the user.
- **Collapsed sidebar (adjusted after the owner's review, 2026-12-06).** Instead of one identical icon per project, the collapsed sidebar has a single 프로젝트 entry that opens a compact list of the user's projects (role shown, current project marked); the expanded sidebar keeps the project hierarchy, and the active project and section stay identifiable in the page header and breadcrumbs. Reuses the existing dropdown component; no new navigation infrastructure.
- **Context panel default.** Open by default only from 1600 px; between 1280 and 1600 px it starts closed so the conversation keeps a comfortable width (D2: panels must not unnecessarily reduce the working area); below 1280 px it is a drawer.

## Independent design review of `14ed134` (preserved unchanged, 2026-12-06)

The independent screenshot-based design review of increments 1–2, provided by the owner, as received:

> **Recommendation — Conditional go for Increment 3, the Document & Review Workspace.** Keep the current shell and visual direction. Fix the mobile approval layout before moving on, then make the draft-to-review handoff the first workflow Increment 3 delivers.
>
> I reviewed all 19 React captures from C01 through C16b. Every PNG in the ZIP matched the committed capture at `14ed134` byte for byte. The local preview didn’t respond, so this is a screenshot-based design review. [Stage C review page](<C:/Users/warwa/Documents/Mira/docs/research/ui-ux-design-discussion-2026-12-06/index.html:172>)
>
> ### Before Increment 3
>
> - **Give execution approval priority on mobile (C04–C06, C15a).** At 390 px, the pinned composer takes about 145 px, while the approval checkbox, separate paid consent, and `작성 실행` are all below the fold in the captured view. Let the composer collapse to one line and add an in-card `승인 항목으로 이동` link that scrolls to the controls without submitting. Keep the full conditions available and verify at 390 px that the user can review them, reach both controls, and see the cost beside the consent. [Mobile approval](<C:/Users/warwa/Documents/Mira/docs/research/ui-ux-design-discussion-2026-12-06/C15a-mobile-paid-approval.png>)
> - **Make cost and approval copy easier to scan (C04–C06, C16).** The simulation says there’s no charge, but the next row still shows a `$1.00` reservation. Lead with `시뮬레이션 · 모델 비용 없음` and label the dollar amounts as configured limits. Put `미리보기 · 유료 실행 불가` beside the action in the paid fixture. Move the visible digest into `기술 정보` and keep the plain-language note that changed conditions require fresh approval.
>
> ### Start Increment 3 with the draft handoff
>
> - **Carry the exact draft version into review (C10, C14).** The green result card says the draft was created, but the next action is a small `초안 열기 (기존 화면)` link. Make `초안 열고 점검 결과 확인` the primary action. Open the exact version with the document visible and `필수 내용 점검` easy to find. When the available data identifies unresolved items, surface `확인 필요` alongside `초안 작성됨`. Keep content review and formal approval distinct. [Draft result](<C:/Users/warwa/Documents/Mira/docs/research/ui-ux-design-discussion-2026-12-06/C10-draft-created.png>)
>
> ### Follow-up polish
>
> - **C01–C03, C13.** Keep drafting before project selection. Explain beside the disabled send button that a project is required to send, and change the attachment dialog’s `연결 없음` action to `선택 없이 계속`. The conversation and project tables are readable as-is.
> - **C07–C09, C12.** Keep the distinct running, no-result, blocked, and locked states. Give blocked runs one next step based on the Writer’s explanation, such as confirming the missing deadline and sending it in the conversation. Keep `새 대화 시작` prominent on the locked screen and put the raw English server reason under `기술 정보`.
> - **C11, C14–C16b.** Keep the provenance categories and the single collapsed project picker. At 1024 px, start with the conversation list closed so the thread gets more than half the viewport. In the picker, use a distinct icon from `전체 프로젝트` and allow project names to wrap. Add a visible close button to the mobile navigation drawer.
>
> The mobile approval layout is the only issue I’d make a prerequisite. The other changes fit within Increment 3 or a later polish pass.

(The screenshots it refers to were later refreshed in place from newer builds; the review describes the `14ed134` captures.)

## Review closure and Increment 3 authorization (owner, 2026-12-06)

- **Accepted as the design baseline** for subsequent migration: the application shell, navigation, visual direction, typography, information density and Conversation Workspace. Design-direction acceptance, not final frontend acceptance or live Product-quality validation.
- **Before Increment 3:** the mobile execution approval (compact composer keeping its text; an in-card 승인 항목으로 이동 that moves to the controls without submitting, approving or consenting; complete conditions; reachable approval, paid consent and action; cost beside the paid consent; digest-bound approval unchanged; verified at 390 px with the paid-consent fixture), and the cost and approval wording (시뮬레이션 · 모델 비용 없음; configured limits and reservations distinguished from spending; 미리보기 · 유료 실행 불가 on the display-only paid preview; digests under 기술 정보; the fresh-approval sentence kept). No change to limits, accounting or contracts.
- **Increment 3 — Document & Review Workspace (D4)**, starting with the draft-to-review handoff (primary action 초안 열고 점검 결과 확인; the exact version, never a newer or different one; 확인 필요 only from available assessment data; document body and assessment immediately accessible). Document-first layout with contextual header, collapsible review panel, independent scrolling, navigation back, responsive behaviour; one workspace for authors, CRA users and reviewers. Extracted text only, labelled, with the audited DOCX export. Every supported draft and review interaction preserved, with assessment, content review, formal requests, formal decisions and (unimplemented) release kept distinct; material warnings visible before formal approval; no pass/fail reduction; server permissions only; no artificial scroll completion and no claim that opening means reviewing; room for later Judge, finding decisions, revision, comparison, re-review and release without unfinished controls.
- **Minor polish** applied opportunistically (list below). Then report and pause before Increment 4.

## Corrections and Increment 3 as implemented (2026-12-06)

Local, branch `ui-ux`, developer verified only; not deployed. Details: [Product frontend](../features/product-frontend.md); screenshots C01–C16b (refreshed) and D01–D10 on the [review page](ui-ux-design-discussion-2026-12-06/index.html#stage-c).

**Corrections (before Increment 3).** Small screens with an approval pending get a one-line composer that keeps its text and expands when used; 승인 항목으로 이동 in the card header moves focus to the approval checkbox without changing any state; the paid consent box shows reservation, limits and model; 실행 방식 leads with 시뮬레이션 · 모델 비용 없음 and the amounts are labelled 설정된 비용 한도 (not spending); the action row names the paid model, which the preview's display-only fixture sets to 미리보기 · 유료 실행 불가; the visible digest moved into 기술 정보.

**Polish applied.** Send hint for global 새 대화; 선택 없이 계속; locked server reason under 기술 정보 with 새 대화 시작 as the main button; one fixed next-step sentence after a blocked run's own explanation (no new model call, nothing inferred); conversation list closed initially below 1280 px; a distinct picker icon with wrapping project names; a close button in the mobile navigation drawer. Found and fixed during verification: screen-reader-only labels extended the page, so a jump to a panel section scrolled the whole page and its header away; the shell root now contains them.

**Deviations and decisions taken in implementation (for owner review):**
- **Opening the workspace reads the text.** The body is shown by default (as approved), so each opening is one audited review view on the server (`review-text`, purpose `review`); `/app` read it only on a button press. Not refetched on window focus.
- **Header facts without an API change.** Project, site, sharing scope, version number and document id come from the existing project overview and document list; the version shown is always the one in the address.
- **Confirmations added** for formal approval, sharing and withdrawal; 수정 요청 stays disabled until a reason is written (the server also requires it). The formal review request form appears only with `draft.share` (in `/app` it was always shown and the server refused).
- **Entry points.** The conversation card and context panel open the new workspace; My Workspace and the review queues still open the `/app` draft page until Increment 4.

## Increment 3 checkpoint and Increment 4 authorization (owner, 2026-12-06)

- **Increment 3 accepted** on the reported developer verification, with its limitations (extracted text, bundle size, remaining browser coverage); incremental implementation acceptance, not final frontend acceptance. Shell, visual identity, Conversation Workspace and the document-first review workspace retained.
- **Points to keep:** an audited document view stays distinct from content review and formal approval, without repeated view events caused by re-rendering; a project ID in the client route is not evidence of ownership or membership (context comes from authorized records); missing assessment information is never presented as "no issues". An actual material defect gets the smallest justified correction, without a new stabilization cycle.
- **Increment 4 authorized:** My Workspace (D5, E1) replacing the interim start page, prioritized actions from existing authorized data, migrated global and project review queues with decisions required kept apart from requests made and exact-version links, role-aware content (CRA, PM, Reviewer/QA, Owner/Admin without clinical membership). Then report and pause before Increment 5 (project documents and Company Knowledge).

## Increment 4 as implemented (2026-12-06)

Local, branch `ui-ux`, developer verified only; not deployed. Details: [Product frontend](../features/product-frontend.md#what-exists-as-built); screenshots E01–E10 on the [review page](ui-ux-design-discussion-2026-12-06/index.html#stage-c-4).

**Correction under the Increment 3 points (material defect found).** The Document & Review Workspace took the project name, role and permissions from the address; with a valid draft under another project's address it showed that project's context around the draft (the server still protected the content). It now shows context, and reads the audited text, only after the project's authorized document list contains the exact version, and otherwise shows a not-found notice. Found at the same time: the starting-documents dialog cached a draft-filtered list under the complete document list's key, so after opening it the document page could miss its own draft; filtering now happens on read. The audited text read was checked: one per opening, not repeated on re-render or window focus.

**Decisions taken in implementation (for owner review):**
- **Action rules.** 내 결정 필요 (canDecide), 수정 요청 (newest of my own requests on that version is changes requested), 필수 내용 확인 필요 (my 20 most recent drafts with a recorded attention flag, unless my newest request on that version was approved); one row per version, group order as listed, newest first; no other ranking. An approved draft drops out of 확인할 일 even though its assessment still flags items (the decision is the human check); its flags stay on the document page.
- **PM.** "Project review responsibilities" are shown as the open formal reviews of projects whose team the user manages (`project.members`), labelled as coordination; PMs cannot decide formal reviews (server rule unchanged).
- **Sites.** Shown for action rows from the project's own document list and site records (read-only, one read per project with an action item); no site is guessed.
- **Composer.** The existing start flow (also used by global 새 대화) in a compact form; with one Mira project it is preselected. Typed text is kept until the conversation exists; a refused first request keeps its text in the opened conversation.
- **Layout fixes found in verification:** the composer's bottom row now wraps (overlapped at 390 px, also in global 새 대화); the home grid no longer widens with long titles.

## End-of-session checkpoint (owner, 2026-12-06)

- **Increment 4 accepted** on the reported developer verification. Accepted implementation decisions: an approved draft leaves the home action list when the applicable latest formal review request was approved, its required-content flags stay visible on the document page, and formal approval does not establish that every assessment concern was resolved; PM review coordination is shown apart from formal decision authority, from server permissions; site labels come from authorized project document and site records, never guessed; the exact-version project-context validation; the shared document-list cache correction; the audited document view without duplicate events from ordinary re-rendering. No further correction or stabilization cycle.
- **Paused.** Next UI/UX task: Increment 5 (project documents and Company Knowledge), then Increments 6–7, Stage D acceptance and separately authorized legacy retirement and deployment. Track A (deployment and the SIM-WREN evaluation on `slice-2`) is independent of this migration. Resume points: [handoff](../handoff.md#start-here-checkpoint-2026-12-06-two-tracks-development-paused).

## Increment 5 as implemented (2026-12-07)

Authorized by the owner on 2026-12-07 together with the acceptance of the integrated baseline `a1b92aa`. Local, branch `slice-2`, developer verified only; not deployed. As built: [Product frontend](../features/product-frontend.md), [Project documents](../features/project-documents.md#frontend-integration), [Company Knowledge](../features/company-knowledge.md#frontend-integration). Screenshots F01–F08 on the [review page](ui-ux-design-discussion-2026-12-06/index.html#stage-c-5).

**Scope.** A frontend migration of the existing project-document and Company Knowledge interactions: no Worker, API, store, schema or configuration change; no new document-management capability.

**Functional parity with `/app`:**

| Legacy interaction | `/app-next` |
|---|---|
| Project document list (title, kind, scope, version name, `v<seq>`, digest prefix, 비눈가림 전용) | Same fields, plus size and registration date; kind and scope filters, search |
| Draft title / version → draft page | Opens the Document & Review Workspace at that exact version |
| Non-draft version → download | 내려받기 (same audited `content` route) |
| 문서 등록 (file, title, kind, scope, 비눈가림 자료) | Same fields in a dialog; file checked before upload; server refusal shown in the dialog |
| Company Knowledge grouped by kind, version table, 현행 | Table with kind and status filters and search; side panel with the version history (현행 / 이전 버전) |
| Version download | Per version |
| 새 버전 등록 (file, effective date, note) | Same, plus the applicability change the existing route already accepts (sent only when edited) |
| 폐기 / 다시 사용 | Same; retirement confirmed with a not-deletion explanation; new versions only after restoration (server rule) |
| 회사 지식 등록 (file, title, kind, applicability, effective date) | Same in a dialog |

**Decisions taken in implementation (for owner review):**
- **Current version.** Shown as the latest registered version, which is the API's only definition; there is no "set current" action because the API has none. Registering a version is presented as making it current.
- **Retired documents.** Hidden by the default 사용 중 filter, with their count in the status filter and in the empty state; 폐기됨 and 전체 show them, labelled.
- **Project document scope filter.** Built from the scopes present in the list; no empty choices.
- **Applicability on a new version.** Exposed because the existing version route accepts it (the legacy page did not); prefilled with the current text and sent only when changed.
- **Navigation.** 회사 지식 and the project 문서 entries are now migrated screens; My Workspace (문서, 회사 지식 관리), the project review queue and the Document & Review Workspace breadcrumb link to them.
- **Shared components.** The file chooser with the server's file rules and the confirmation dialog are shared; nothing more general.

**Deviations and unsupported interactions:** none of the legacy interactions is missing. Project documents have no version history, classification, effective date or applicability in the API, so none is shown. Registered documents are downloaded, not viewed (as in `/app`).

**Verification (developer, 2026-12-07).** `app:browser-check` 150/150: 31 new checks run before the Increment 3 checks (which share the CRA's private draft). They cover the authorized list and scope labels, download route and digest, filters and empty results, exact-version draft navigation and the breadcrumb back, registration validation without upload, a real site registration, reviewer visibility (no private draft of another user, no registration), blinded-PM visibility and the server's refusal shown in the dialog, unblinded CRA visibility, the owner without membership refused, the member library without management, manager registration, a new version becoming current with the previous one kept, a conversation still pinned to v1, retirement with confirmation, retired filtering and server state, restoration, and 390 px layouts. The 119 earlier checks are unchanged and pass. `test:product` 62/62, `test:shim` 94/94, Worker and frontend type checks, `npm run check`, and dry runs for the top level, `dev` (`ASSETS`) and `company-dev` (no `ASSETS`).

**Paused** before Increment 6 (Team, Sites and Administration), which needs the owner's go-ahead.

## Increment 5 acceptance and Increment 6 authorization (owner, 2026-12-07)

The owner accepted Increment 5 (`048d9a1`) and both of its implementation decisions, with one wording correction: applicability on a new Company Knowledge version is presented according to the API's semantics. Applicability is a document-level field, so the form now labels it 문서의 적용 범위 and states that it is one value for the document, not per version, and that changing it changes what is shown for all versions. Retired knowledge stays hidden by default. The Increment 5 limitations were accepted without new backend capabilities. Increment 6, Team, Sites and Administration, was authorized as a frontend migration with no new capabilities, APIs, schema, agent or authorization changes.

## Increment 6 as implemented (2026-12-07)

Local, branch `slice-2`, developer verified only; not deployed. As built: [Product frontend](../features/product-frontend.md), [Identity and organization](../features/identity-and-organization.md#frontend-integration), [Projects, sites and team](../features/projects-sites-and-team.md#frontend-integration). Screenshots G01–G11 on the [review page](ui-ux-design-discussion-2026-12-06/index.html#stage-c-6).

**Scope.** Frontend only: no Worker, API, store, schema, permission or configuration change. Routes `/p/:projectId/team`, `/admin/members`, `/admin/usage`, `/admin/audit`, `/institutions`; the sidebar and My Workspace link to them. The project 개요 remains in `/app` (Increment 7).

**Functional parity with `/app`:**

| Legacy interaction | `/app-next` |
|---|---|
| `membersView`: member list (email, name, role, status) | Same, with status filter (활성 default, 제외됨, 전체) and search |
| 제외 / 복원 | Same routes, each confirmed with member, organization role and change and the server's consequences; not offered for oneself, nor by an Admin for an Owner (the server refuses both) |
| Pending invitations with 초대 취소 | Same (email, role, invited, expires), revocation confirmed; Owner invitations revocable only by an Owner (as the server rules) |
| 초대 (email, role member/admin) | Same roles; **Member preselected** (legacy also defaulted to member) |
| Project creation (name, protocol, PM, blinded, restrict by site) | Same fields in a dialog; **no PM preselected** (legacy preselected the first member); summary of the result; states that the creator gets no access unless chosen as PM |
| `tableView` usage | Per project, user and run role: runs, active and reserved, settled, unknown runs; unknown never $0; incomplete report warned; estimates labelled as not invoices |
| `tableView` audit | Time, wording plus recorded action code, actor, project and target (withheld shown as —); area filter and search |
| `teamTab`: team table (role, unblinded, sites) | Same, with unblinded access and unblinding authority as separate marks (column only on blinded projects) and the caller's own access summarized |
| 구성원 추가 / 역할 변경 / 프로젝트에서 제외 | Same route; add and change in dialogs with **no preselected role** (legacy preselected PM); consequences listed; removal confirmed |
| 비눈가림 부여 / 해제 | Same route, only for the holder of unblinding authority, never for oneself; both confirmed, revocation states that conversations lock and do not reopen |
| Site list with 배정 / 해제 | Same route; assignment in a dialog, unassignment confirmed |
| 기관 추가 | Same (institution from the directory, site number); a duplicate number is flagged, the server decides |
| `institutionsView` | Same directory with search |

**Decisions taken in implementation (for owner review):**
- **Unsafe defaults removed.** Role selections in team dialogs and the PM in project creation start empty; the invitation role starts at Member, the least privilege.
- **Unblinding-authority delegation not exposed.** The route exists (Owner) but is not in `/app`; the Owner is normally not a project member and cannot open the team, so a control would need an organization-level team view, which is a new capability. Project-level usage and audit routes are likewise not exposed (not in `/app`).
- **Names never invented.** Projects the administrator is not a member of appear by identifier on usage and audit; users by the email in the member list; audit targets by identifier with a name only where the caller already has one; withheld targets as —.
- **Consequences stated as rules, not predictions.** Confirmations list what the server does (locks, cleared unblinded access, invalidated approvals) without predicting which conversations are affected.
- **Usage totals.** One summary strip sums the rows shown and says so; no other aggregation.
- **Shared components.** `Confirm` gained `details`, `variant` and an accessible `label`; `ChangeSummary` shows target and change. No admin framework.

**Deviations and unsupported interactions:** none of the legacy interactions is missing. Server audit `detail` is not returned by the organization audit route, so it is not shown.

**Verification (developer, 2026-12-07).** `app:browser-check` 208/208: 58 new checks after the Increment 3–4 checks (they change memberships, sites and access): Owner without project membership (members, separation statement, refused project team, workspace without the created project), project creation with no preselected PM, invitation with Member preselected, invalid-email refusal, invitation and revocation, Admin not offered Owner changes, team table distinctions, add, role change (no preselected role) and project removal, the only-PM refusal, site registration, assignment and unassignment, blinding grant and revocation by the authority and not for oneself, CRA without management, a Member refused administration, the institution directory, organization removal refused for the only PM, removal and restoration without project roles (server-verified), usage wording and unknown spend (a substituted response with unknown runs and an incomplete report), audit wording, codes and withheld targets, and 390 px layouts. One earlier check (legacy entries are marked) now looks inside a project, where 개요 is the remaining legacy entry. `test:product` 62/62, `test:shim` 94/94, `test:unit` 51/51, Worker and frontend type checks, `npm run check`, and dry runs: `ASSETS` only for `dev`; `company-dev` none.

**Paused** before Increment 7 (invitation acceptance and remaining screens), which needs the owner's go-ahead.

## Increment 6 acceptance and Increment 7 authorization (owner, 2026-12-07)

The owner accepted Increment 6 (`d192ec5`) on the reported developer verification, with its decisions and limitations: document-level applicability wording; explicit role and PM selection without unsafe defaults; Member as the default invitation role; organization roles, project roles, site assignments and blinding authorities kept separate; API-only administrative capabilities left API-only; unknown cost never shown as zero; project identifiers where names are not authorized; the existing audit and usage coverage limits. No stabilization cycle. Increment 7, the final planned migration increment (project overview, invitation and onboarding, remaining legacy dependencies), was authorized with the same restrictions; `/app` stays until a separate retirement decision.

## Increment 7 as implemented (2026-12-07)

Local, branch `slice-2`, developer verified only; not deployed. Screenshots H01–H08 on the [review page](ui-ux-design-discussion-2026-12-06/index.html#stage-c-7).

**Scope.** Frontend only: no Worker, API, store, schema, permission, invitation-semantics or configuration change.

**Functional parity with `/app`:**

| Legacy interaction | `/app-next` |
|---|---|
| Project header (name, role, protocol, blinded, restricted) and tabs | `/p/:projectId/overview` (also `/p/:projectId`): header with protocol, role, blinded and site-restriction labels; 바로 가기 to 대화 (with `assistant.use`), 문서, 검토, 팀·기관 |
| 요약: document, draft and own-conversation counts; site and team counts | The same counts beside each destination, from the lists those screens use |
| 내 권한: raw action codes | 할 수 있는 일 in user wording (code as tooltip), with role, assigned sites and, on blinded projects, unblinded access and authority |
| 확인이 필요한 초안 (from the document list's recorded assessment) | Same source; each opens its exact version; states that drafts without a recorded assessment are not listed and absence is not a pass |
| — | 진행 중인 공식 검토 (up to five open requests, mine to decide first) from the existing project review queue; **Mira와 새 대화** in the header (`assistant.use`) |
| Welcome gate (`gate`, `invitationsView`): account, invitation cards with role note and validity, accept with progress / done / retry, no-invitation steps with 새로 고침, sign-in and workspace errors with retry, Access logout | Same, full page without the shell (`app/welcome.tsx`, rendered by `OrgProvider` when there is no organization workspace); role notes rewritten to the actual permissions (legacy Admin note omitted usage, audit and knowledge; Owner note omitted unblinding delegation); a refused acceptance names the server's reasons (expired, revoked, used); after acceptance the accepted organization is remembered and its workspace opens at the start page (a fresh load, as `boot()`) |
| Workspace failure with invitations waiting → gate | Same rule |

**Decisions taken in implementation (for owner review):**
- **Overview content is the legacy content plus the existing project review queue.** No new reads beyond lists already used by other screens; no conversation detail, draft text, content download or audited view is requested (browser-checked).
- **Legacy-link mechanism removed.** No navigation entry leads to `/app` any more (`legacyHref` / `LegacyMark` deleted); project names in breadcrumbs, the projects page, My Workspace's project list and the collapsed project picker (for roles without Mira) open the React overview.
- **Acceptance navigation.** A full reload to `/app-next/` after the 650 ms success state, mirroring `/app`, so the remembered organization and every query start from the new membership.
- **Role explanations** state organization permissions and that project documents and conversations need project membership; a closing note on the invitation page says joining does not grant project access.

**Deviations and unsupported interactions:** none of the legacy interactions is missing. The legacy overview showed raw permission codes; the new one shows user wording.

**Verification (developer, 2026-12-07).** `app:browser-check` 232/232: the overview for CRA (role, site, attention draft at its exact version, open review, destinations, no detail or audited reads, no invented metrics or placeholders), the new-conversation action, PM on the blinded project (blinding status and authority, unblinded-only material neither listed nor counted), Reviewer/QA, the Owner refused, 390 px; the welcome gate without invitation (full page, account, Access logout, refresh), the unchanged `/app` gate, two invitations with roles, explanations and validity, 390 px, a real refusal (the Owner revoked the invitation after the page showed it: the reason, 다시 시도, no success, no workspace), acceptance (progress, success, the accepted organization's workspace at the start page) and the new Owner without clinical access; Studio's script, stylesheet and policy, and its token-only API (401); and "no navigation entry leads to `/app`", replacing the earlier "legacy entries are marked" check. The 208 earlier checks pass unchanged. `test:product` 62/62, `test:shim` 94/94, `test:unit` 51/51, type checks, `npm run check`, dry runs (`ASSETS` only for `dev`).

## Frontend migration completion report (Stage D preparation, 2026-12-07)

**Migrated Product screens (all in `/app-next`, React):** 내 업무 `/`; 검토 요청 `/reviews`; 내 대화 `/conversations`; 새 대화 `/conversations/new`; 전체 프로젝트 `/projects`; 회사 지식 `/knowledge`; project 개요 `/p/:p/overview` (and `/p/:p`), 대화 `/p/:p/conversations[/:c]`, 문서 `/p/:p/documents`, Document & Review Workspace `/p/:p/d/:v`, 검토 `/p/:p/reviews`, 팀·기관 `/p/:p/team`; 구성원 `/admin/members`; 사용량 `/admin/usage`; 감사 기록 `/admin/audit`; 기관 목록 `/institutions`; the welcome gate (invitation acceptance, no organization); `/c/:c` redirect; `/foundation` (component and CSP check, not a Product screen).

**Remaining legacy dependencies:** none for supported Product workflows; no React navigation leads to `/app`. `/app` itself remains served unchanged and is still the Product entry wherever `/app-next` is not deployed (every deployed environment today). Its retirement is a separate decision.

**Existing API-only capabilities (no UI in either frontend):** unblinding-authority delegation (Owner); project-level usage and audit (`projects/<p>/usage`, `projects/<p>/audit`); organization export (`GET export`). Platform-operator routes (organization and institution creation with the admin token) are not Product UI.

**Unimplemented future Product features (not shown anywhere):** Judge findings, finding decisions, revision, version comparison, re-review and release; IRB Watch; Monitoring Companion (Contact Log, Tasks and Issues, monitoring preparation, timeline); enterprise connectivity (NAS, email, EDC); dark mode and theme switching.

**Mira Studio (independent, unchanged):** `/` (page), `/studio.js`, `/studio.css`, `/api/studio/*` (Studio token only), admin `/api/*` (admin token only). Not part of the migration.

**Known limitations:** [limitations](../limitations.md#product-frontend-react-foundation-ui-ux-branch-2026-12-06-on-slice-2-since-2026-12-07) (entry bundle 636 kB; light mode only; extracted-text draft view; audit 200 newest; identifiers where names are not authorized; attention lists only from recorded assessments; review and home coverage limits).

**Outstanding independent verification (Stage D):**
- Independent review of increments 3–7 and of the integration merge `a1b92aa` (only increments 1–2 were independently reviewed).
- Blinded-draft browser verification (no blinded-draft fixture exists).
- Accessibility beyond the checks run (no screen-reader or keyboard-only audit), and browsers other than headless Chrome.
- The full Worker with the `ASSETS` binding under `wrangler dev` or a Cloudflare runtime; the frontend has only run against the local preview with stubbed Think and Writer, so no live Product model output has been seen through it.

**Company deployment prerequisites (each separately authorized):** owner acceptance of Stage D; [deployment checklist §C.5](../deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized): add `/app-next` and `/app-next/*` to the "Mira Company Dev" Access application (same AUD) and verify unauthenticated redirects including case, slash, query and encoded-slash variants; only then add `assets` to `env.company-dev`; confirm headers and CSP on `/app-next/`; deploy as a Worker-only update and repeat the C.4 step 6 checks; later, a decision on the default entry and `/app` retirement.

**Paused** before Stage D, which needs the owner's authorization.

## Stage D correction pass (2026-12-07)

**Reviews (kept unchanged):**
- [Stage D independent frontend acceptance review](../reviews/2026-12-07-stage-d-independent-frontend-acceptance-review.md) (Codex, `c0b013b`): NO-GO.
- [Product strategy review](../reviews/2026-12-07-independent-product-strategy-review.md) (Grok, advisory).

**Owner decision:** [ADR-72](../decisions.md#adr-72-stage-d-corrections-faithful-document-preview-and-evaluation-first-roadmap-owner-decisions-2026-12-07). It authorizes a focused correction pass (SD-01 to SD-05, SD-V01, the OWN-01 investigation), defers SD-06, and adopts the evaluation-first roadmap.

### Correction pass as implemented (developer verified; independent closure verification pending)

| ID | Original condition (review) | Correction | Implementation | Regression (`app:browser-check`) |
|---|---|---|---|---|
| SD-01 | A CRA's project membership was removed elsewhere. Back rendered the cached draft body while the delayed denial was pending | Nothing protected renders on entry until the version metadata, project overview and document list have answered since mount. Cached text or rendering is shown only after that, and only for this version's SHA-256. On denial both are removed from the cache. The same gate applies to the conversation, Project Documents, Overview, My Workspace and the queues. A back/forward-cache restore is hidden and reloaded | `useCurrentData` in `app/query-client.ts`; `useCurrentWorkspace` in `app/org.tsx`; `document-workspace.tsx` (`authorized`, eviction effect); `main.tsx` (`pagehide` / `pageshow`); `globals.css` | A warm reviewer browser with access revoked outside it, by unblinding withdrawal and by membership removal. Back with the metadata check delayed 2.5 s; a DOM observer confirms no body, rendering, title, export or decision at any point; focus is outside protected content; Back again makes no new content read; direct load is refused. The bfcache hide and reload are also checked |
| SD-02 | A refreshed GET changed the contract digest and reservation while both boxes were checked; the start stayed enabled | Both confirmations are bound to the proposal id and digest, the contract digest and the retry target. They are invalid in the same render when any changes. Submission checks the identity; a refused start clears both | `production-card.tsx` (`consentIdentity`, `submit`) | The contract is changed through the page's own refresh with both boxes checked. An observer records zero renders with a confirmation or an enabled start for the new contract. A new confirmation sends exactly the new digest, the server refuses it with 409, and no confirmation remains |
| SD-03 | A SYN-101 conversation opened under a SYN-202 route rendered with the SYN-202 breadcrumb | The conversation's own `projectId` decides. Under another project nothing is rendered, and the canonical address replaces it, as `/c/:id` does | `conversations/workspace.tsx` (`Navigate`) | In-app and direct navigation; an observer records zero renders of the thread or proposal under SYN-202 |
| SD-04 | A CRA changed to Reviewer/QA could enable 작성 실행; the server returned 403 | Start and cancel need the current role's `execution.approve`, the server's check for both routes (`production` and `runs/<id>/abort`). The proposal stays readable. Checking or unknown is not permitted | `production-card.tsx` (`useProjectOverview`, `permission`) | The PM changes the CRA to Reviewer/QA: the proposal and conditions are readable with the reason, with no checkbox, start or cancel. With the role restored, cancel returns |
| SD-05 | One eligible project and a delayed workspace left Send disabled with a project prompt | The selection is derived on every render: a valid explicit choice is kept, the sole eligible project is used, and an ineligible choice is dropped | `conversations/workspace.tsx` (`useProjectChoice`) | `cra2@` (one eligible project) with the workspace response delayed 1.5 s: Send is enabled in that project with no prompt |
| SD-06 | Remaining invitations unreachable after joining one organization | Not implemented (owner) | [limitations](../limitations.md#product-frontend-react-foundation-ui-ux-branch-2026-12-06-on-slice-2-since-2026-12-07) | — |

**SD-V01 (generated blinded draft).** The preview fixture (8) produces a draft through the real Product path:
- an unblinded-only site 01 source registered by the CRA;
- a conversation with that source and a saved proposal;
- a start through the Product route, the stand-in Writer result, and publication in the conversation view.

The draft inherits blinding and site 01 and is private. The browser check covers:
- **Author (`cra@`):** exact-version link, breadcrumb, rendering and text, and export of the exact digest. The author then shares the draft through the page (it stays at site 01, unblinded only) and requests one formal review.
- **Eligible reviewer (`qa@`, Reviewer/QA, unblinded, new fixture user):** the queue entry, the Overview entry, rendering, text and decision controls, but no export (403).
- **Blinded PM and `cra2@` (CRA, site 02 only, unblinded, new fixture user):** no title, count contribution, attention item or review entry in Project Documents, Overview, My Workspace or either queue. Direct navigation shows nothing. Metadata, text, rendering and export requests are all refused (404).
- While the draft was private, the PM, `cra2@` and `qa@` were refused all four.
- The warm-cache transition is the SD-01 row above.

**Check correction.** The audit-redaction check now first establishes from the server's audit answer that `document.register` events exist with withheld targets, then that the page shows exactly those, each as withheld. The unknown-spend check remains presentation evidence only (substituted response), not billing evidence.

### OWN-01: rendered document preview (reported separately from the review findings)

**Investigation.** The owner's recollection is correct in substance. Findings:
- **Where it runs.** Since Studio step 4 (`e79f482`), `DocumentAgent #postprocess` (`src/agents/document-agent.ts`) renders every DOCX, XLSX or PPTX deliverable of 20 MB or less at the end of a Writer run, inside the Writer container. The command is `soffice --headless --convert-to pdf` with a 120 s timeout. The image carries `libreoffice-writer` and `libreoffice-calc`, Korean fonts and Poppler (`runs/agent-image/context/apt.txt`). Echo runs perform the same render.
- **What it produces.** DOCX becomes PDF, not page images. It renders only if the file in the container still has the collected SHA-256.
- **Storage.** The PDF is stored at `runs/<run>/previews/<name>.pdf` with `customMetadata.sourceSha256`, and recorded on the run's artifact as `previewKey` / `previewOfSha256`. A child run reuses its parent's rendering of identical bytes.
- **How Studio serves it.** The token-authenticated `GET /api/studio/cases/<c>/runs/<r>/previews/<name>`. Studio shows it as a blob in a frame (`frame-src blob:`).
- **Cost.** No model cost; container seconds inside the run (`timings.previewMs`).
- **Status at `c0b013b`.** Operational, but unused by Product: Product drafts are published from the same runs, yet no Product route reached the rendering.
- **Known limit.** LibreOffice layout is not Word's (S01: 2 pages in LibreOffice and 3 in Word; SIM-ALDER rendered as 4 pages).

**Bounded integration (implemented; no new infrastructure, image, persistence contract, schema or cost):**
- **Server.** `GET /api/app/orgs/<org>/versions/<v>/preview` (`src/product/api.ts`), read-only:
  - `readVersion(…, "review")`: the review view's authorization (draft.review or draft.export, site, blinding, personal scope, every derivation source);
  - the run is found through the version's `run_id`, which `readVersion` now returns to the Worker only;
  - it serves only an artifact with this version's name and SHA-256, whose `previewOfSha256` and stored `sourceSha256` equal it, and whose bytes start with `%PDF`;
  - `issue(…, "review")` is the linearization and audit point (`draft.review_view`);
  - the response is `application/pdf`, `inline`, `no-store`, with `x-mira-sha256`;
  - otherwise it answers 404 `not_rendered` or `not_generated`, or 410 on a mismatch.
  - It is not export, and not reachable with Studio credentials; Studio's route is unchanged.
- **Policy.** `/app-next` adds `frame-src blob:` (Studio's existing directive). `/app` is unchanged.
- **Frontend.**
  - 문서 보기 (primary) and 추출된 텍스트 (second view) in the Document & Review Workspace. The blob is held in memory only, under the SD-01 gate and eviction, and checked against the version's SHA-256.
  - The page uses the browser's PDF viewer (pages, zoom) and offers 새 탭에서 열기. The label says it is a LibreOffice rendering that can differ from Word and that the DOCX is the original.
  - Missing, failed and mismatched states each say so and show the text; nothing is presented as a successful render or as an assessment.
  - Assessment, sources, formal review and export are unchanged.
- **Fixture.** The SD-V01 draft is rendered by a local LibreOffice with the container's command when one is installed. The seeded and attention drafts deliberately have no rendering (fallback path).

**Evidence.** Screenshot [D-OWN01](ui-ux-design-discussion-2026-12-06/D-OWN01-rendered-preview.png): the rendered page with its table and signature line, in Chrome's PDF viewer inside the workspace.
- `test:product` adds one test:
  - not rendered; not generated or not a draft;
  - served with the digest header, `inline` and `no-store`, and audited;
  - another site refused;
  - stored digest mismatch gives 410; another bytes' artifact is refused;
  - Reviewer/QA views but is refused export;
  - refused after removal.

**Not verified:**
- the container path through Product with a real run (Cloudflare runtime);
- mobile browsers;
- cross-browser PDF framing.

**Owner decision point.** The browser's PDF viewer can save or print the rendering. This makes the rendered view, like the extracted text, a readable copy for anyone with `draft.review`. It is never the editable DOCX. If that is not acceptable for roles without `draft.export`, the preview could be limited to `draft.export` holders, at the cost of Reviewer/QA losing the visual view.

**Relationship to deployment.** The preview ships with the React frontend: it needs no separate infrastructure and is part of the corrections under independent verification. It is not a prerequisite for SIM-WREN (ADR-72 decision 3).

### Verification (developer, 2026-12-07)

| Command | Result |
|---|---|
| `app:browser-check` | **291/291** (232 earlier, with two adjusted as noted below, plus 59 new: SD-01 to SD-05, SD-V01, OWN-01, the audit precondition) |
| `test:product` | 63/63 (one new: OWN-01) |
| `test:shim` / `test:unit` / `test:studio-client` | 94/94 / 51/51 / 13/13 |
| `typecheck`, `app:typecheck`, `app:build` | pass |
| `check` (top level, `dev`, `company-dev`) | pass; `ASSETS` only in `dev` |

Adjusted earlier checks:
- the `/app-next` policy check now expects `frame-src blob:`;
- the CRA home action check excludes the new fixture draft, which is the CRA's own and legitimately flagged.

Browser transport: the developer run (Chrome, headless) completed. The independent reviewer's earlier Edge run of the full suite stalled; its 232/232 was never independently reproduced, and this 291/291 is developer verification too. Screenshots: `D-SD01…`, `D-SD02…`, `D-SD04…`, `D-SD05…`, `D-SDV01…` in [the screenshot folder](ui-ux-design-discussion-2026-12-06/).

**Remaining before company React deployment:**
1. Codex closure verification.
2. Owner acceptance.
3. Access coverage of `/app-next` and `/app-next/*` under the intended audience, verified before `assets` is added to `company-dev`.
4. A Worker-only deploy.
5. The synthetic Echo smoke: signed-out denial, invited and project-scoped access, headers, legacy `/app`, Studio.

These steps are listed in [checklist §C.5](../deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized).

## Stage D closure decisions (owner, 2026-12-07)

The [closure verification](../reviews/2026-12-07-stage-d-closure-verification.md) of `fe3084c` (Codex, kept unchanged) returned NO-GO with residuals. The owner's dispositions are [ADR-73](../decisions.md#adr-73-stage-d-closure-proportionate-acceptance-accepted-residuals-and-the-synthetic-pilot-pdf-copy-exception-owner-decisions-2026-12-07): proportionate acceptance, not a claim that every finding is fixed.

| Item | Review | Disposition | Change |
|---|---|---|---|
| SD-01 | Partially closed: content visible during a focus recheck; cached conversation-list title on Back | Residual accepted for the synthetic pilot | None (documented in limitations) |
| SD-02 | Partially closed: A → B → A restored consent | Corrected | `production-card.tsx`: a stale confirmation is dropped while rendering, for good |
| SD-03, SD-04 | Closed | — | — |
| SD-05 | Partially closed: an old project's attachment sent under a new project | Corrected | `workspace.tsx` `Starter`: starting documents are reset when the effective project changes |
| SD-06 | Accepted deferral | — | — |
| SD-V01 | Partially closed (SD-01 residual) | Core accepted; residual deferred with SD-01 | None |
| OWN-01 | Partially closed: saveable PDF for reviewers without export; audit said "text view" | Synthetic-pilot PDF-copy exception to ADR-62 | `issue(…, "pdf")` audits `draft.preview_pdf` (초안 PDF 사본 제공); the text view's detail says "extracted text view" |

Focused checks added (`app:browser-check` 294/294, `test:product` 63/63): the A → B → A consent sequence; an attachment chosen in SYN-101, dropped on switching to SYN-202, with the conversation created in SYN-202 without it; `test:product` OWN-01 asserts the PDF action and that no text-view event is recorded for it.

