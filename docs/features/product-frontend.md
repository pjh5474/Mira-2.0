# Product frontend (React, `/app-next/`)

Status: **Development aid, branch `ui-ux` only.** Stage A accepted on developer verification ([ADR-71](../decisions.md#adr-71-product-frontend-stack-stage-a-acceptance-and-brand-independent-theming-owner-decisions-2026-12-06)); Stage B approved ([decisions](../research/ui-ux-stage-b-design-discussion-2026-12-06.md#final-decisions-and-stage-c-authorization-2026-12-06)); Stage C **increments 1–2 implemented locally and awaiting the owner's design and functional review**: the shell, navigation, theme and shared components, and the Conversation Workspace with document production. Not deployed. `/app` (`src/product/app.js.txt`) remains the Product interface; every screen not yet migrated opens there.

## What exists (as built)

- **Location.** `frontend/` (own `tsconfig.json`, Vite config, shadcn `components.json`), built to `frontend/dist/app-next/` (git-ignored). Stack and versions: [Stage A report §2](../research/ui-ux-stage-a-frontend-foundation-2026-12-06.md#2-dependencies-exact-versions-all-devdependencies-they-are-bundled-at-build-time-the-worker-imports-none-of-them).
- **Serving.** Workers Static Assets as a file store with `run_worker_first: true`; the Worker's `serveProductNext` (`src/product/static.ts`) serves `/app-next/*` (GET/HEAD) with the `/app` headers and the `/app` policy plus `font-src 'self'` (D7), `index.html` for client routes, 404 for a missing file. Same origin; `/api/app/*`, Studio and Access are unchanged; the `/app` policy is unchanged.
- **Routes** (`frontend/src/main.tsx`, lazily loaded per route):

  | Route | Screen |
  | --- | --- |
  | `/app-next/` | Redirects to 내 대화 until My Workspace is migrated |
  | `/conversations` | 내 대화: the user's conversations in every project where they may use Mira, newest first, locked ones labelled |
  | `/conversations/new` | Global 새 대화: the request can be typed first; sending needs a chosen project |
  | `/p/:projectId/conversations` | New conversation in the project; the project's conversation list beside it |
  | `/p/:projectId/conversations/:conversationId` | Conversation Workspace |
  | `/c/:conversationId` | Resolves a conversation to its project route |
  | `/projects` | 전체 프로젝트: member projects with role, blinded and site-restriction labels |
  | `/foundation` | Stage A component and CSP check page |

- **Shell** (`src/app/shell.tsx`). A collapsible sidebar: organization selector (more than one organization only), the prominent 새 대화 action (only with `assistant.use` in some project), 내 업무, 내 대화, 검토 요청 (with the count of open requests the user can decide), 회사 지식, 전체 프로젝트; collapsible project groups (개요, 대화, 문서, 검토, 팀·기관; 대화 only with `assistant.use`); 구성원, 사용량, 감사 기록 by organization permission; 기관 목록. Entries for screens not yet migrated open the existing `/app` screen and are marked with an external-link icon. Collapsed, the project groups become one 프로젝트 entry that opens a compact list of the user's projects (current one marked; a project opens its conversations, or its overview in `/app` without `assistant.use`); the page header and breadcrumbs keep the active project and section. Below 768 px the sidebar is a drawer behind a menu button.
- **Conversation Workspace** (`src/features/conversations/`).
  - Starting: the composer comes first; the title is the request's first line (no model call); optional starting documents (project documents, current Company Knowledge versions) in a dialog, sent as the conversation's starting context. A refused first request keeps the conversation, the text and its idempotency key.
  - Thread: the user's requests, Mira's answers as plain text, per-turn 열람한 자료 · 읽은 자료, status for unanswered turns; the composer is pinned below, survives polling and is cleared only after the server accepts a request. Polling (5 s) only while a turn or a run is pending.
  - Document production (`production-card.tsx`): one card per proposal in the thread with the stages 제안 → 실행 조건 → 승인 → 작성 → 결과, sized to the state. Before approval: output, instructions, named sources with versions, required content and its basis, execution mode and model, cost and time limits, retry, Writer inputs with role and origin (and the note that supplying is not proof of reading), template and restrictions; identifiers, digests and the complete contract behind 기술 정보. 작성 실행 needs 작성 실행 승인, and paid execution also the separate 비용 발생 동의; the start sends the shown proposal and contract digests. Running shows no progress or estimate; 실행 취소 (with confirmation) only when the server reports the run cancellable. Results: 초안 작성됨 (a draft, not verified, approved or issued; the draft page opens in `/app`), 작성 보류 with the Writer's explanation, 작성 결과 없음 — 취소 또는 실패.
  - Context panel (대화 맥락): scope, 연결된 자료 (n/60), 열람한 자료 · 읽은 자료, 작성에 사용하도록 전달된 자료, drafts and estimated usage, kept distinct. Inline from 1280 px and open by default from 1600 px; a drawer below 1280 px. The project conversation list is a column from 1024 px and a drawer below.
  - Delete with confirmation; a locked conversation shows its lock and explanation, not its content.
- **Commands.** `npm run app:dev` (Vite dev server proxying `/api/app` and `/preview` to a running local preview), `app:typecheck`, `app:build`, `app:browser-check` (68 checks under the real headers and policy with the preview's fixtures: policies, font serving, shell, navigation, every production state, polling, panels, the collapsed-sidebar project list, 1024 px and 390 px layouts, `/app` still rendering, no policy violation or console error; `--shots <dir>` saves screenshots).
- **Local preview.** `npm run app:build`, then `npm run product:preview -- --fixtures`; open `http://127.0.0.1:8788/preview`, choose a user, then `/app-next/`. Screenshots: [review page, Stage C](../research/ui-ux-design-discussion-2026-12-06/index.html#stage-c).

## Rules every frontend change keeps

- **Contracts.** Only the existing `/api/app/*` API through `src/lib/api.ts` (`x-mira-app: 1`, same origin, no cache); 404 / 403 / 409 semantics, idempotency keys and permission flags from the server ([shared contracts](README.md#shared-contracts-used-by-every-product-feature)). The UI hides or shows controls; it never decides access. No parallel authorization system.
- **Server state.** TanStack Query with organization-scoped keys (`["org", orgId, …]`); other organizations' queries are removed on switch; a failed query shows its error instead of earlier data; no retry on 4xx; polling only while work is pending; no persistent browser storage of clinical content. Home (when migrated) follows E1: no fan-out of conversation detail requests, no state change on opening, limited lists not presented as complete.
- **Local input.** Composer, review notes and form text are React state and survive refreshes; scroll position is kept.
- **Wording.** User wording lives in one place (`src/lib/presentation.ts`): the D6 glossary (`TERMS`), status, production-state, input-role and origin mappings and error mapping; the server's technical text stays available as detail. The presentation layer must not invent a state or distinction the API does not provide, and never presents a supplied document as read.
- **Policy.** `/app-next` adds only `font-src 'self'` to the `/app` policy (owner-authorized, D7). Base UI runs under `CSPProvider disableStyleElements`; positioning uses CSSOM styles (allowed). No inline script or `<style>`, no `dangerouslySetInnerHTML`, no external resource or font origin. Untrusted text (model, user, document) renders as text nodes.

## Design tokens and theming

Mandatory requirement (ADR-71 decision 6): Mira's branding may change, so a palette change must mostly mean editing one theme definition.

- **Source of truth.** CSS variables in `frontend/src/styles/globals.css` (`:root`), exposed to Tailwind through `@theme inline` as semantic tokens. shadcn/ui conventions first (`background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`, `sidebar-*`, `--radius`); Mira additions only for a demonstrated need: `message-user`, `overlay`, layout widths and `--row-height`.
- **Status colors are not brand colors.** `status-info`, `status-warning`, `status-danger`, `status-success`, `status-neutral`, each with `-subtle` and `-border`, so a rebrand cannot change a state's meaning. `StatusBadge` always shows an icon and a label: no state by color alone.
- **Components** use semantic utilities (`bg-primary`, `text-muted-foreground`, `bg-status-warning-subtle`), never hardcoded palette colors.
- **Current values (D7).** Neutral surfaces; muted-blue placeholder primary `oklch(0.47 0.09 255)` (not Mira's identity); Pretendard Variable 1.3.9 (OFL-1.1), self-hosted dynamic subset vendored in `frontend/src/assets/fonts/pretendard/` with its licence, which is also served at `/app-next/fonts/pretendard-LICENSE.txt`; 14 px application text, 15 px document and conversation text; 38 px rows; 6 px radius; restrained borders and shadows, no blur. Light mode only.
- **Not built (by decision):** dark mode and theme switching, theme management, organization-specific or database themes, runtime theme editors, user theme preferences, dynamic CSS generation, a theming framework.

## Not yet

D9 steps 3–8: the document and review workspace (D4, extracted text), My Workspace and review queues (D5, E1), project documents and Company Knowledge, team, sites and administration, invitation acceptance and remaining screens, frontend acceptance. Until then those screens open in `/app`. Limitations: [Product frontend limitations](../limitations.md#product-frontend-react-foundation-ui-ux-branch-2026-12-06).
