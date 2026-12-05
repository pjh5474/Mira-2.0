# Studio and shared platform capabilities

**Status.**
- Studio: Restricted (developer and evaluation environment; never a product route). Core Cloudflare runtime verified for its tested workflows.
- Execution gates, budgets and accounting: shared by Studio and the product; Slice 1 product paths independently verified.

**Decisions.** [ADR-10](../decisions.md#adr-10-judge-agent-and-document-studio-2026-11-27-all-verification-non-llm-no-paid-execution) (Judge and Document Studio), [ADR-53](../decisions.md#adr-53-product-design-track-alignment-and-target-entity-model) (Studio stays separate), [ADR-5](../decisions.md#adr-5-spending-and-exposure-controls), [ADR-19..21](../decisions.md#adr-21-luna-route-implemented-behind-one-shared-inference-boundary-2026-11-28-local-only-no-deploy-paid-call-resource-credential-change-or-real-data) and [ADR-46](../decisions.md#adr-46-configurable-primary-agent-model) (metered model boundary), [ADR-61](../decisions.md#adr-61-safe-application-updates-while-users-are-active-owner-operational-constraint-2026-12-04) (safe updates), [AGENTS.md hard rules](../../AGENTS.md#hard-rules-the-owner-must-authorize-each-of-these-explicitly-in-that-session).

## Studio (restricted)

Studio (`src/studio/`, served at the Worker root, `/api/studio/*` with the Studio token only) is where core capabilities are developed and evaluated before they reach the product: case registration and sources, Think conversations on a case, document production, Judge review of runs or uploaded files with task roles, finding decisions, revision and re-review, the Timeline utility, agent-authored Skills, previews and verification reports. It is **not** a product feature and is never linked from product navigation; the Studio and admin tokens cannot open product routes, and product (tenant) cases are refused by Studio and admin routes except through the product API's internal path.

Features listed as "Core only" in the [index](README.md#feature-inventory) exist here. Moving one into the product means building it on the Product Foundation contracts (registry versions, organization authorization, conversation sources, audit), not exposing Studio.

## Execution gates, budgets and accounting (shared)

What every product feature that runs an agent relies on:
- **Runtime gates:** `MIRA_RUNTIME=echo` and `MIRA_PAID_EXECUTION=false` by default (`src/runtime/gate.ts`); Think has its own gate (`src/runtime/think-gate.ts`); `MIRA_EXECUTION_POLICY=per-role` gates Think and the Writer independently (`src/runtime/execution-policy.ts`).
- **Metered model boundary:** every Think model call goes through `ProjectAgent.getAIBinding()` with admission, a durable dispatch row and terminal usage; missing usage is unknown spend, never $0. No fallback models or automatic retries.
- **Budgets:** case ledger reservations and idempotent settlement (`CaseLedger`, `src/studio/ledger-core.ts`); per-run and per-case limits are estimates, shown in the execution contract.
- **Provenance:** runs record the admitting Worker version and configuration (ADR-61).
- **Operator recovery:** product activity and scoped recovery routes, metadata only (`/api/admin/product/activity`, `/api/admin/product/recovery`).

Frontend: the product shows usage estimates (conversation usage line, Administration › Usage) and the execution contract; it has no controls for gates or modes, which are operator-controlled (`npm run mode:*`).

## Requirements for a future design

- Never present Studio functions as product features, and never route product users to Studio.
- Keep cost visibility honest: estimates labelled as estimates, unknown spend shown as unknown.
