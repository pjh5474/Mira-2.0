# UI/UX Stage A: React frontend foundation and design-discussion preparation (2026-12-06)

Scope: the owner's "UI/UX Design Discussion Preparation" instructions and the "Frontend Technology Decision and Redesign Strategy Addendum" (Stage A only). Branch `ui-ux`, created from `slice-2` at `9dbb2f5`; `slice-2` (`9dbb2f5`) and `main` (`e950981`) are unchanged. Nothing deployed or pushed, no paid model call, no cloud resource touched. No Product API contract, authorization rule, agent instruction, evaluation material or historical evidence was changed.

Status labels follow AGENTS.md: everything below is **implemented and locally exercised** (developer verified). Nothing is independently verified, owner accepted or Cloudflare runtime verified.

Design-discussion material: [current interface review page](ui-ux-design-discussion-2026-12-06/index.html) (open locally in a browser) and the [assessment baseline](ui-ux-assessment-2026-12-06.md).

## 1. Frontend architecture

```
frontend/                       the React Product frontend (own tsconfig; excluded from the Worker typecheck)
  index.html                    entry document (no inline script or style)
  vite.config.ts                base /app-next/, output frontend/dist/app-next/, dev proxy to the local preview
  components.json               shadcn/ui configuration (Base UI, base-nova preset as a neutral placeholder)
  src/main.tsx                  providers (Base UI CSPProvider, TanStack Query, Tooltip) and routes (React Router)
  src/app/                      query-client.ts (server-state rules), org.tsx (user, organization, cache isolation), shell.tsx (layout)
  src/lib/                      api.ts (the one API client), contracts.ts (typed views of existing responses), presentation.ts (user wording), utils.ts
  src/components/ui/            shadcn components as generated (button, dialog, select, popover, tooltip); added only when needed
  src/components/status.tsx     status badge, error message with technical detail, loading
  src/features/                 workspace/, conversations/, foundation/  (Stage A check pages only; not redesigned screens)
  src/styles/                   globals.css (Tailwind v4 + design tokens as CSS variables), shadcn.css (vendored, MIT)
```

Principles kept: standard React patterns; server state in TanStack Query, local input in React state; no global state framework; no custom data synchronization; one presentation mapping file; components added only when used.

**Stage A pages** (served at `/app-next/`, all labelled "기반 점검, 재설계 아님"): a read-only workspace data check, a conversation lifecycle check (polling, composer preservation, idempotency, error mapping, execution conditions display) and a component/CSP check. Product work still happens in `/app`.

## 2. Dependencies (exact versions, all `devDependencies`: they are bundled at build time; the Worker imports none of them)

| Package | Version | Purpose |
|---|---|---|
| react, react-dom | 19.3.1 | UI framework |
| @types/react / @types/react-dom | 19.3.3 / 19.3.0 | Types |
| vite | 8.4.1 | Build and dev server |
| @vitejs/plugin-react | 6.3.1 | JSX transform, Fast Refresh (dev) |
| tailwindcss, @tailwindcss/vite | 4.3.5 | Styling, design tokens as CSS variables |
| tw-animate-css | 1.4.0 | Animation utilities used by shadcn components (static CSS) |
| @base-ui/react | 1.9.0 | Headless primitives under shadcn/ui (Base UI chosen; Radix not installed) |
| class-variance-authority | 0.7.1 | Component variants (shadcn) |
| cn | 0.5.2 | Class merging used by current shadcn output (by shadcn, MIT, no dependencies; replaces clsx + tailwind-merge, which were installed first and removed) |
| react-router | 8.5.3 | Routing (`createBrowserRouter`, basename `/app-next`) |
| @tanstack/react-query | 5.108.5 | Server state |
| lucide-react | 1.88.0 | Icons (tree-shaken: 8 kB in the bundle) |

Not added: the `shadcn` package (the CLI is run ad hoc as `npx shadcn@4.24.1 add …`; its 640-line `tailwind.css` is vendored instead of depending on the CLI package), `@cloudflare/vite-plugin`, TanStack Table, React Hook Form, React Markdown, resizable panels, fonts. TypeScript stays at the repository's 6.0.3.

Side effects of the install, checked: no existing runtime package changed version. Vite's peer requirement lifted the root `@types/node` (type-only, dev-only) from 18.19.130 to 26.6.11; `cloudflare` keeps its own nested 18.x. The Worker typecheck is unaffected (its tsconfig loads only `@cloudflare/workers-types`). npm reports blocked install scripts for five existing packages (esbuild, workerd and others); this is the repository's existing `allowScripts` policy, not new.

## 3. Cloudflare build and serving integration

Chosen: **Workers Static Assets as a file store, with the Worker always first.**

- `wrangler.jsonc` (top level and `env.dev`): `"assets": { "directory": "./frontend/dist", "binding": "ASSETS", "run_worker_first": true, "html_handling": "none", "not_found_handling": "none" }` and `"build": { "command": "npm run app:build" }`.
  - `run_worker_first: true`: every request reaches the Worker first, so no asset can be served around its routing, CSP or headers (the routing-precedence risk the addendum names).
  - `html_handling: "none"`, `not_found_handling: "none"`: no implicit redirects, index rewriting or SPA fallback inside the asset layer; the Worker decides.
  - `build.command`: `wrangler dev`, `deploy` and `--dry-run` build the frontend first, so the asset directory always exists. Existing commands are unchanged.
- `src/product/static.ts` `serveProductNext`: GET/HEAD under `/app-next` only. An exact built file by path; any other path without an extension gets `index.html` (client routes); a missing file with an extension is 404 (never HTML). Every response gets the **same headers and CSP as `/app`** (`no-store`, `nosniff`, `DENY`, `no-referrer`). `src/index.ts` calls it after the existing static pages, before any API route. `src/env-extra.d.ts` declares `ASSETS?: Fetcher` (optional: the Node shim tests have no binding, and behaviour there is unchanged).
- `/app`, `/api/app/*`, Studio routes, Access verification, environments, containers, execution modes and spending controls are untouched. Same origin by construction.
- **Interim path:** the React frontend is at `/app-next/` until an explicit migration decision; the migration would then serve it at `/app` and retire the text-imported files.

Alternatives considered: the official Cloudflare Vite plugin would make Vite the Worker's dev and build tool, a larger change to the existing Wrangler-based development, the Node shim tests and `think-rt`, for no benefit here; importing the built files as text modules (today's `/app` mechanism) would avoid the assets binding but does not fit hashed chunks or later code splitting, and the addendum names Static Assets.

## 4. CSP compatibility

The policy is unchanged: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.

| Area | Finding | Evidence |
|---|---|---|
| React 19 | No eval, no inline script. | Browser check: no violation |
| Vite production build | `index.html` has one same-origin module script and one stylesheet; no inline code. `assetsInlineLimit: 0`, `modulePreload.polyfill: false`. | Built `index.html`; browser check |
| Vite dev server | Injects an inline module script (Fast Refresh). Development only, not served with the CSP; CSP is claimed only for the production build. | `npm run app:dev` output |
| Tailwind CSS v4 | Static stylesheet. | No violation |
| Base UI positioning (Dialog, Select, Popover, Tooltip) | Inline positions are set through React's `style` prop (CSSOM), which `style-src 'self'` permits. | All four open, operate and close with no violation |
| Base UI `<style>` elements | **Select and ScrollArea render an inline `<style>` (scrollbar hiding), which the policy blocks.** Fixed without a policy change: `<CSPProvider disableStyleElements>` plus the one rule in `globals.css`. | Negative control: without the setting the check fails (`style-src-elem inline`); with it, zero violations |
| Base UI prehydration script | Server-rendering only; stubbed in browser builds. | Package source |
| Fonts | The policy has no `font-src`, so `default-src 'none'` blocks **any web font, including self-hosted**. The shadcn preset's Geist font was removed; system Korean fonts are used. A brand or Korean web font (for example Pretendard) needs `font-src 'self'`: **owner decision**. | Policy; globals.css |
| Untrusted text | Model, user and document text are React text nodes; a markup/script sample renders literally and creates no element. | Browser check |
| Not yet assessed | React Markdown (use without raw HTML, filter link protocols), resizable panels: assess when adopted. | — |

## 5. Server state and conversation behaviour (foundation rules)

- Query keys `["org", orgId, …]`; switching organization removes every query of other organizations. In memory only: nothing about documents, conversations or drafts is persisted in the browser (the remembered organization ID `mira.org` is shared with `/app` and is an identifier only).
- Pages render a failed query's error **instead of** its previous data (`useServerData`), so content from before an access loss, a lock or a deletion is never shown beside the error. 4xx are never retried; focus triggers a re-check.
- Polling only while a turn or Writer run is pending (`refetchInterval` from the data); composer text and notes are React state, untouched by refreshes; one idempotency key per submission, reused when the same text is retried.
- Errors: `presentError` maps known codes and statuses (404, 403, 409) to user wording; the server's text stays available as technical detail.

## 6. Local verification results

| Check | Result |
|---|---|
| `npm run app:typecheck` | pass |
| `npm run app:build` | pass: JS 574 kB (186 kB gzip), CSS 39 kB (7.5 kB gzip). Vite warns above 500 kB; react-dom, Base UI and React Router dominate. Route-level code splitting belongs to Stage C. |
| `npm run app:browser-check` (preview with fixtures, real Worker headers, Chrome headless) | **26/26 pass**: CSP header identical to `/app`; SPA fallback; missing asset 404; JS content type; workspace data over the same origin; mapped statuses; Dialog, Select, Popover, Tooltip; untrusted text; running conversation polled (2 refreshes in 11.5 s) with composer text preserved; idle conversation not polled; refused request mapped with technical detail kept; composer text kept after a refusal; locked conversation shows the lock and no content; `/app` still renders; zero CSP violations; zero console errors |
| Negative control | Removing `disableStyleElements` makes the check fail (2 failures), so the CSP check detects violations |
| `npm run typecheck` (Worker) | pass |
| `npm run test:product` | 62 passed, 0 failed |
| `npm run check` and `wrangler deploy --dry-run --env dev` | pass; the custom build runs; `env.ASSETS` bound in both |
| workerd (wrangler dev with a throwaway config: real `serveProductNext`, the same `assets` settings, no other bindings) | Every response, including the hashed JS, carries the Worker's CSP (no bypass); `/app-next`, `/app-next/`, `/app-next/index.html`, `/app-next/c/x` → application page; missing asset → 404; `/app` unchanged |
| Vite dev server | Sign-in and `/api/app/me` work through the proxy to the preview |
| Default preview (no `--fixtures`) | Unchanged: the original two conversations and one project; `legacy` policy |

Not run: the full Worker under `wrangler dev` (the AI binding is remote), any Cloudflare runtime, `test:think-rt` (no SDK or agent change).

## Preview fixtures

`npm run product:preview -- --fixtures` (see [features README](../features/README.md#local-synthetic-preview)). Seven labelled `[시뮬레이션]` states, produced through the real ledger, Product start route (with the shown contract digest), abort route, publication, locking and blinding code; only the Writer is an in-process stand-in whose run record is set to each state, and every Think turn shown is a labelled simulation at $0:

| Fixture | State | Screenshot |
|---|---|---|
| 작성 제안: 실행 승인 대기 | Proposal, required content, simulated execution conditions, approval checkbox | F01 |
| 유료 실행 동의 화면 (표시 전용) | Paid conditions and the separate cost consent. **Display only**: a paid contract exists only with `MIRA_RUNTIME=claude`, which the preview never uses; the preview's HTTP layer rewrites this one conversation's contract for display, and the server refuses a start from it (digest mismatch) | F02 |
| 작성 실행 중 | Writer running, cancellable | F03 |
| 작성 취소됨 | Cancelled through the abort route, settled as a real owner abort settles (`aborted`) | F04 |
| 작성 보류 (자료 간 충돌) | Blocked with the Writer's conflict explanation | F05 |
| 초안 완료: 필수 내용 확인 필요 | Published draft with attention flags | F06, F07 |
| SYN-202 눈가림 연구 | Blinded, site-restricted project; owner delegates unblinding authority to the PM; PM grants the CRA unblinded access; blinded document; conversation locked by withdrawing access (stays locked after re-granting) | F08–F13 |

With the flag the preview's own environment uses `MIRA_EXECUTION_POLICY=per-role` (runtime `echo`, paid execution off, Think off) so the real route can compute execution conditions; without the flag the preview keeps `product-echo`'s `legacy` policy, which refuses every Writer start and therefore never shows execution conditions.

UX findings the fixtures surfaced (current `/app`): a cancelled run appears only as "unavailable", indistinguishable from a failure (the server does not distinguish them in this view); required-content bases are translated in the proposal but raw codes (`to_resolve_from_sources`) on the draft page and in the contract row; the lock reason and the draft notice are English server text; a Writer draft is listed as "Draft: <file name>".

## 7. Decisions for the owner

1. **Interim route `/app-next/`.** Recommended: keep it local until Stage D; if it is deployed earlier, the company Access application must cover `/app-next/*` (it is public static code, like `/app`, but should sit behind the same Access policy).
2. **Branch isolation.** `ui-ux` changes `wrangler.jsonc` (assets and build command), `src/index.ts` and `src/product/static.ts`. The company `product-echo` deployment and SIM-WREN continue from `slice-2`/`main`; `ui-ux` is not merged into a deployment candidate before frontend acceptance. When it is, the deployment checklist gains "Node dependencies installed; the frontend builds".
3. **Web fonts.** System fonts now. A Korean brand font needs `font-src 'self'` in the CSP.
4. **`cn` instead of `clsx` + `tailwind-merge`** (current shadcn output; one small package by the shadcn author). Approve, or revert to the pair with a local `cn()`.
5. **Visual identity.** The shadcn base-nova neutral tokens are a placeholder; colors, typography, radius and density are for Stage B.

## 8. Agenda for the Stage B design discussion

Information architecture and layout questions, with the current interface on the [review page](ui-ux-design-discussion-2026-12-06/index.html):

1. **Global structure.** Top level: My Workspace, Projects, Company Knowledge, Reviews, Administration? Where Institutions live. Role-specific home (CRA: my sites, conversations, drafts; PM: project status, reviews, team; Reviewer: decisions needed).
2. **Conversation placement (agent-first).** A project-scoped conversation workspace (not under Monitoring), a persistent assistant panel available across project pages, or both. Start by typing the request; documents attached optionally.
3. **Project structure.** Today's tabs plus the planned Sites, Communications, Regulatory/IRB, Tasks & Issues and Timeline (plan §2.2): which are tabs, which are sections, which are cross-project views.
4. **Document and review workspace (document-first).** Document pane with a side panel for status, required-content check, formal review, content review, export and share; room for Judge findings, finding decisions, revision lineage and release without merging approvals.
5. **Execution approval.** A staged card in the conversation (proposal → conditions → approval → progress → result) with the binding conditions always visible and identifiers behind a disclosure; paid consent visually separate.
6. **Terminology.** A glossary for CRA/PM/Reviewer wording (Think, Writer, execution contract, required content, connected/read/given, simulated) applied through `presentation.ts`.
7. **Visual system.** Color and semantic status colors, Korean typography (and the font CSP decision), density for tables and documents, desktop-first with responsive behaviour.
