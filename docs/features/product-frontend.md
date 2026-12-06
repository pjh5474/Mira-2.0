# Product frontend (React foundation)

Status: **Development aid, branch `ui-ux` only** (Stage A accepted on developer verification, [ADR-71](../decisions.md#adr-71-product-frontend-stack-stage-a-acceptance-and-brand-independent-theming-owner-decisions-2026-12-06)). Not deployed, not the Product interface: `/app` (`src/product/app.js.txt`) remains the Product interface until an explicit migration decision. No screen has been migrated or redesigned; the visual identity is undecided (Stage B).

## What exists (as built)

- **Location.** `frontend/` (own `tsconfig.json`, Vite config, shadcn `components.json`), built to `frontend/dist/app-next/` (git-ignored). Stack and versions: [Stage A report §2](../research/ui-ux-stage-a-frontend-foundation-2026-12-06.md#2-dependencies-exact-versions-all-devdependencies-they-are-bundled-at-build-time-the-worker-imports-none-of-them).
- **Serving.** Workers Static Assets as a file store with `run_worker_first: true`; the Worker's `serveProductNext` (`src/product/static.ts`) serves `/app-next/*` (GET/HEAD) with the same headers and CSP as `/app`, `index.html` for client routes, 404 for a missing file. Same origin; `/api/app/*`, Studio and Access are unchanged.
- **Pages.** Stage A check pages only: workspace data check (`/app-next/`), conversation lifecycle check (`/app-next/c/<id>`), component and CSP check (`/app-next/foundation`).
- **Commands.** `npm run app:dev` (Vite dev server proxying `/api/app` and `/preview` to a running local preview), `app:typecheck`, `app:build`, `app:browser-check` (26 checks under the real CSP with the preview's fixtures).

## Rules every frontend change keeps

- **Contracts.** Only the existing `/api/app/*` API through `src/lib/api.ts` (`x-mira-app: 1`, same origin, no cache); 404 / 403 / 409 semantics, idempotency keys and permission flags from the server ([shared contracts](README.md#shared-contracts-used-by-every-product-feature)). The UI hides or shows controls; it never decides access. No parallel authorization system.
- **Server state.** TanStack Query with organization-scoped keys (`["org", orgId, …]`); other organizations' queries are removed on switch; a failed query shows its error instead of earlier data; no retry on 4xx; polling only while work is pending; no persistent browser storage of clinical content.
- **Local input.** Composer, review notes and form text are React state and survive refreshes; scroll position is kept.
- **Wording.** Statuses, error codes and required-content bases are mapped to user wording in one place (`src/lib/presentation.ts`); the server's technical text stays available as detail. The presentation layer must not invent a state the API does not provide (for example cancelled versus failed Writer runs; see [limitations](../limitations.md#product-frontend-react-foundation-ui-ux-branch-2026-12-06)).
- **CSP.** The policy is unchanged and must stay so without an owner decision. Base UI runs under `CSPProvider disableStyleElements`; positioning uses CSSOM styles (allowed). No inline script or `<style>`, no `dangerouslySetInnerHTML`, no external resource. Untrusted text (model, user, document) renders as text nodes. Web fonts need `font-src 'self'` (accepted in principle, not yet applied).

## Design tokens and theming

Mandatory requirement (ADR-71 decision 6): Mira's branding may change, so a palette change must mostly mean editing one theme definition.

- **Source of truth.** CSS variables in `frontend/src/styles/globals.css` (`:root`, and the dark scheme), exposed to Tailwind through `@theme inline` as semantic tokens. shadcn/ui conventions first (`background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`, `sidebar-*`, `--radius`); extend only for a demonstrated product need.
- **Centralized there:** brand and primary colors; background and surfaces; foreground and muted text; sidebar and navigation; borders and focus rings; hover, selected and disabled states; semantic status colors; font families; radius; shadows and spacing conventions.
- **Status colors are not brand colors.** Clinical and operational states (pending, attention, blocked, approved, locked, simulated) use their own semantic tokens (today, provisionally, `status-info`, `status-warn`, `status-bad`, `status-ok`), so a rebrand cannot change their meaning.
- **Components** use semantic utilities (`bg-primary`, `text-muted-foreground`, `border-border`, `bg-status-warn/10`), never product-level hardcoded colors such as `bg-blue-600`. Every state also has a text label or icon: no state is shown by color alone. Contrast and focus visibility are checked for each theme.
- **Not built (by decision):** theme management, organization-specific or database themes, runtime theme editors, user theme preferences, dynamic CSS generation, a theming framework.
- **Current values** are the shadcn base-nova neutral preset plus provisional status colors and system Korean fonts: a temporary baseline, not Mira's identity.

## Not yet

Stage B (owner design discussion: information architecture, navigation, typography, colors, density, component styles, conversation and review workspaces, role experiences), Stage C (incremental screen migration with route-level code splitting), Stage D (acceptance). Agenda: [Stage A report §8](../research/ui-ux-stage-a-frontend-foundation-2026-12-06.md#8-agenda-for-the-stage-b-design-discussion) and the [Stage B discussion](../research/ui-ux-stage-b-design-discussion-2026-12-06.md).
