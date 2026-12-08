# ADR-77 Production and test separation, and the continuous pilot envelope (owner approval, 2026-12-08)

**Status.** Implemented on `develop`, verified locally, and accepted on `company-test` (2026-12-08): provisioned and deployed in Echo, then a live `product-pilot` acceptance with one Think request and one approved Writer run, envelope reuse across a redeploy, and return to Echo ([record](../deployment-checklist.md#d11-implementation-record-local-develop-2026-12-08)). Released as `v2.0.0-pilot.1` and activated on Production (`company-dev`, version `b2d6e17e`, $60 envelope) on 2026-12-08. The plan is [deployment checklist §D](../deployment-checklist.md#d-stable-company-product-and-a-separate-company-test-environment-proposed-2026-12-08-planning-only).

## Context

The owner is turning Mira from experiment-oriented deployment into a continuously available internal Product pilot, with development and testing separated from the stable company service. Two problems blocked ordinary use.

- **The Think budget is shared organization-wide.** Every Think request booked into one experiment ledger, `experiment-<id>`. For Sol, `workspaceProfileReady` required the ledger's cap to equal exactly $4.00. The ledger also applied the per-conversation request counts (10 requests, 14 bookings for Product). So the whole organization had $4.00 and 10 requests in total, and `mode.mjs` demanded a fresh experiment ID on every deploy.
- **No separate test environment existed** besides the production Worker.

## Decision

### Git branches
- `main` is the stable release branch. `develop` is the active development branch. Feature branches are optional.
- The accepted baseline is tagged `v2.0.0-pilot.0` on `f4b7598`, the code behind `mira-company-dev` version `42cf4aba`.
- `main` was fast-forwarded to `361f8f4`, and `develop` was created there. `slice-2`, `ui-ux`, the research branches and `gate2-baseline` are kept unchanged.
- Releases: verify the tested commit, `git merge --ff-only` it into `main`, tag it `v2.0.0-pilot.N`, then deploy to Production after owner approval.

### Test environment `company-test`
- **Account:** the same company account as `company-dev`.
- **Its own resources:**
  - Worker `mira-company-test`, so its Durable Object namespaces and container application are its own;
  - private R2 bucket `mira-files-company-test`;
  - Access application and audience;
  - gateway `mira-test-gateway`;
  - secrets, and the operator token directory `%USERPROFILE%\.mira\company-test\`.
- **Images:** it reuses the company-registry image digests.
- **Configuration:** fail-closed `product-echo` in `wrangler.jsonc`, with `MIRA_ENV=company-test` and `MIRA_ENV_INDICATOR=TEST`.
- **Deploy refusal:** `mode.mjs` targets it with `--env company-test --profile company`, and `targetConfigProblems` refuses every deploy command until the block has its own valid Access audience. The check also refuses:
  - any block that shares a Worker, host, bucket, token directory or audience with another target;
  - any block that is not fail-closed in the file;
  - any block whose TEST indicator does not match its environment.

### TEST indicator
- The value comes only from the deployment's configuration and is read by `environmentIndicator` (`src/runtime/environment.ts`). Only the exact value `TEST` is recognized.
- The Product receives it in `/api/app/me` (`environment`) and shows a small fixed badge on every screen, including the welcome gate.
- Studio receives it in `/api/studio/status` (`environmentIndicator`) and shows it beside the title once signed in.
- There is no separate frontend or theme.

### Continuous pilot envelope (`product-pilot`)
- An envelope ID of the form `pilot-YYYY-MM` is an **environment-level Think budget envelope** for one calendar month of the current single-organization pilot. It is not per-organization billing. It reuses the existing ledger (`experiment-<id>`) and the existing settlement, reconciliation and Reader checks.
- It differs from an experiment envelope in exactly two ways (`think-accounting.ts` `PILOT_ENVELOPE`, `envelopeCapReady`; `project-agent.ts`):
  - **Cap:** the owner's explicit monthly amount, at least the model's experiment reservation ($4.00 for Sol) and at most $200.
  - **No request counts on the envelope:** the per-conversation request and booking counts are not applied to the envelope ledger. They still apply to each conversation's own ledger.
- **Status:** the deployment reports `thinkExperiment.kind = "pilot"`.
- **The `product-pilot` preset** is `product-live` with a pilot envelope:
  - it keeps Sol through Unified Billing, the $2.00 request reservation and the $4.00 Think conversation ceiling;
  - it keeps the live Claude Sonnet 5.5 Writer, with its $1.00 run limit and the $6.00 shared conversation ceiling;
  - it keeps the existing Reader, explicit paid approval, and the authorization, version identity and audit boundaries.
- **Reuse across release deploys:** `freshEnvelopeRequired` exempts the pilot preset from the fresh-ID rule. Before deploying, `mode.mjs` refuses if the envelope has open runs or unreconciled spend, because one unreconciled row blocks every new Think reservation in the shared envelope.
- **Reserved IDs:** `pilot-YYYY-MM` IDs belong to `product-pilot` only. Experiment presets refuse them and keep their exact cap.
- **Rotation** is manual: a deliberate `product-pilot` deploy with the next month's ID. Nothing rotates automatically. If an envelope is not rotated, Think keeps using it until its cap is spent and then refuses with `pilot budget: budget_exhausted` before any dispatch. The Writer is not affected by the envelope.

### Budget planning values (owner, configurable; not yet applied)
- **Production:** gateway-wide monthly limit $60, Writer sub-limit $40, Think pilot envelope $60.
- **Test:** gateway-wide monthly limit $15.
- Purchasing credits and changing gateway limits are separate owner actions.
- AI Gateway spend limits are eventually consistent, not strict hard caps. Concurrent requests can briefly exceed them.

### Not changed
- Experiment presets and their accounting.
- The Writer's admission, approval and per-conversation ledger. There is no Writer dual ledger and no new billing service.
- `company-dev` and the personal environments.
- Production stays fail-closed `product-echo` in `wrangler.jsonc`. Live is applied only by `mode.mjs product-pilot`, so any plain deploy returns it to Echo.
- Workers Builds is not configured.

## Consequences

- **Spend ceilings:** the pilot envelope bounds Think spend for the whole environment. Writer spend has no Mira-side ceiling at organization level, only per run and per conversation. The organization-wide Writer ceiling is the gateway spend limit (eventually consistent) and the prepaid credit balance (a hard stop only with auto top-up off).
- **Emergency return to Echo:** `mode.mjs shutdown --confirm --env company-dev --profile company`. Revoking the Writer's gateway token is not a reliable way to stop Think: Think calls through the Workers AI binding. A gateway spend limit applies to both Think and the Writer only as far as its rules cover them, and only eventually.
- **Clinical data:** real clinical data remains a separate decision.

## Verification (local, 2026-12-08)

- `test:product`: 67 of 67, including environment separation, preservation of the existing targets, the pilot preset and the TEST indicator.
- `test:think-rt`: 113 of 113. The new `pilot.test.mjs` covers four behaviors on the pinned SDK in workerd:
  - pilot status;
  - no cross-conversation request count, with each conversation's limit kept;
  - cap exhaustion refused before dispatch;
  - envelope reuse across a simulated release on the same storage.
- `app:browser-check`: 300 of 300, both with the indicator and without it.
- Dry runs passed for the top level, `dev`, `company-dev` and `company-test`.
- The remaining suites pass (unit, shim, Think safety, accounting, responses, Luna compatibility, typecheck, app typecheck), apart from the E1 working-copy hashes noted in the [handoff](../handoff.md).
