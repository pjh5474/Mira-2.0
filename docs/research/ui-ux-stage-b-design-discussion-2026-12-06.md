# UI/UX Stage B: design discussion proposals (2026-12-06)

Status: **proposals for owner discussion; nothing decided or built.** Basis: the [assessment](ui-ux-assessment-2026-12-06.md), the [current-interface review page](ui-ux-design-discussion-2026-12-06/index.html) (open locally; screenshot numbers below refer to it) and the owner's decisions in [ADR-71](../decisions.md#adr-71-product-frontend-stack-stage-a-acceptance-and-brand-independent-theming-owner-decisions-2026-12-06). Every proposal keeps the existing API, authorization, approval separation and agent behaviour; it changes presentation and navigation only. Where a proposal would need data the API does not give, it says so.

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

| # | Decision | Recommendation |
|---|---|---|
| D1 | Navigation: sidebar with project switcher and sections, or global sidebar plus project tabs | Sidebar with sections |
| D2 | Conversation placement: project conversation workspace now, assistant panel later | Workspace now |
| D3 | Staged production card with plain-word conditions; identifiers behind 기술 정보 | Yes |
| D4 | Document-first review: document plus side panel; text always visible | Yes |
| D5 | Home: single "다음 할 일" list; roles by content | Yes |
| D6 | Glossary above | Approve or amend |
| D7 | Pretendard + `font-src 'self'`; neutral + placeholder brand primary; separate status palette; compact density; dark mode deferred | Yes |
| D8 | Responsive breakpoints | Yes |
| D9 | Migration order | Yes |
