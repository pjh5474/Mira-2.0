# Product Foundation provisioning and deployment checklist

Written 2026-12-04 for slice 1 (ADR-58, ADR-60, ADR-61). **Nothing here is authorized.** Each deployment, resource creation, paid execution and account change needs separate owner approval. This is a checklist, not a deployment platform. Background: [portability inventory](development.md#fresh-environment-in-another-cloudflare-account-portability-inventory), [safe updates](development.md#safe-updates-while-users-are-active-operational-requirements).

## Operational requirements (apply to both paths)

- **Separate environments.** Each environment (dev, later staging and production) has its own Worker name, Durable Object namespaces, R2 bucket, Access application, gateway configuration and secrets. These are `env` blocks in `wrangler.jsonc`. Never point two environments at one bucket or one Access application.
- **Deployment compatibility.** Only additive changes: optional record fields, versioned SQLite migrations that the previous code can still read (OrganizationStore schema v2 adds one nullable column), and RPC shapes that both versions accept. An active Durable Object may run the previous code for up to its deferral window (default 300 s, best effort).
- **Active AI runs.** Deploy only when no Writer, Judge or Revision run and no Think turn is active: run records terminal, ledgers settled or explicitly uncertain. Product cases are not in the Studio list: the mode script reads them from `GET /api/admin/product/activity` (metadata only) and refuses when that inventory is incomplete (ADR-62 §10). No drain gate exists yet (ADR-61 §6), and a deploy during an active run is not exercised. Both are prerequisites for operational use. Every run records the Worker version that admitted it (`deployment`, Think `config.deployment`) and the version that recorded its end (`settledWorkerVersionId`, Think `settled_version`). After any deploy, compare the two on recent runs.
- **Container images.** Worker-only changes deploy with `--containers-rollout=none`. An image change is its own rollout deploy (development.md, prebuilt agent images).
- **Rollback** restores code only. Durable Object storage, applied migrations, R2 and ledgers stay. **Rollback floor (PF-11):** once Product data exists in an environment, never deploy or roll back to code whose `/api/studio/status` reports `productIsolation` below **2** (`PRODUCT_ROLLBACK_FLOOR`; code before `16e88bf` reports none). Every `scripts/mode.mjs` verification refuses such code. **The same restriction applies to every other deployment or rollback path** (`wrangler deploy`, `wrangler rollback`, the Cloudflare Dashboard's deployments, versions and gradual rollouts, CI): none of them checks it, so confirm the target version's level before using them and read `/api/studio/status` afterwards. Level 2 is a minimum security compatibility requirement (owner decision 2026-12-04, ADR-62), not a guarantee: a rollback target must also read every persisted schema and record shape already written (OrganizationStore schema v3 adds one nullable column and is readable by level-2 code; later schemas must state their own minimum. Schema v5 (ADR-64) adds `conversations.exec_gen`: older code can read it but would not maintain the execution generation, so `scripts/mode.mjs` refuses a target below schema 5 once v5 is persisted).
- **Execution configuration** (deployed environment unless the owner decides otherwise):
  - `MIRA_PAID_EXECUTION=false`;
  - `MIRA_SEED_SETUP` unset or `false` (the Product presets set `false` explicitly and verification requires the deployed status to report `snapshotSeeding: false`; ADR-63);
  - `MIRA_EXECUTION_POLICY` unset (the legacy coexistence gate).

  The product workflow uses explicit presets (PF-11), each a separate authorization; inspect any of them first with `node scripts/mode.mjs product-config <mode> [...]` (prints the variables and the local configuration-contract check; deploys nothing):
  - `product-echo`: the product UI and API with every model execution disabled (Think off, `MIRA_EXECUTION_POLICY=legacy`, so Writer starts are refused);
  - `product-think`: Think with the workspace, the original reader and the proposal tool, a simulated (echo) Writer, `per-role` (an experiment envelope with metered Workers AI/Gateway spend);
  - `product-live`: as `product-think` plus the paid Claude Writer, with its own explicit budget (`--writer-run-usd`, `--writer-case-usd`) separate from the Think experiment cap.

  Do not put `MIRA_EXECUTION_POLICY` in `env.dev.vars`: the presets set it per deployment, and a legacy mode refuses to verify under `per-role`.

- **Pre-deployment compatibility (ADR-63, PF-11).** Before any deploy or rollback, `scripts/mode.mjs` establishes what the environment holds:
  - It probes `GET /api/app/me`. A 404 means no Product API and no Product data. *(Superseded by ADR-65: no response probe is used. The host's reported version must equal the single 100% version of `wrangler deployments status --env dev --json`. A bound version that reports a Product isolation level needs its complete inventory. A bound version that reports none is refused unless the owner explicitly asserts that the environment holds no Product data (`--no-product-data`, for example a freshly provisioned environment). A different `MIRA_BASE`, a gradual deployment or an unreadable deployment fails closed, with or without the assertion.)*
  - Any other answer requires the metadata-only Product inventory (`/api/admin/product/activity`), which must be complete and must report `persistedSchema.organizationStore`.
  - It refuses (exit 1, nothing deployed) unless the checkout's Product isolation level is ≥ 2 and its `SCHEMA_VERSION` is ≥ the persisted schema.
  - Anything that cannot be established fails closed. An environment running `f4d29b8` or `16e88bf` Product code reports no persisted schema and therefore needs a manual, owner-authorized procedure.
  - **The Cloudflare Dashboard (deployments, versions, gradual rollouts), `wrangler deploy`, `wrangler rollback` and CI do not run this check.** Before using any of them, confirm by hand that the target's isolation level and schema are compatible. The script cannot enforce it.
- **Paid Product Writer image (ADR-65).** A paid Product run executes only the digest-pinned prebuilt Writer image (`MIRA_AGENT_IMAGES=prebuilt`, an `@sha256:` reference in `wrangler.jsonc`). The image is part of the execution contract the user confirms; without one, no paid Product contract is offered.
- **Paid Writer readiness (`product-live`).** The status must report `modelCredentialsConfigured: true` before and after the deploy. This is a boolean; credentials are never read or printed.

## A. Existing personal account (`mira-dev`)

Already present: the Worker `mira-dev`, R2 `mira-files-dev`, Durable Object migrations `v1`–`v2`, digest-pinned reader, writer and judge images, AI Gateway secrets (standing attestation), and the tokens `MIRA_API_TOKEN` and `MIRA_STUDIO_TOKEN`.

1. **Preconditions:**
   - no active runs or Think turns (`npm run mode:status`, run and ledger views);
   - tests green: `npm run test:product`, `npm run test:shim`, `npm run typecheck` and `npm run check` (dry run bundles `MiraDirectory` and `MiraOrganization`);
   - S4 and E1 evidence untouched.
2. **Access application (Zero Trust):**
   - create a self-hosted application for `mira-dev.<subdomain>.workers.dev` with paths `/app` and `/api/app/*`;
   - add a policy with explicitly listed synthetic test identities (emails), and use one identity provider (one-time PIN is enough for synthetic testing);
   - note the team domain (`<team>.cloudflareaccess.com`) and the application AUD tag.

   Studio (`/`, `/api/studio/*`) and admin routes keep their bearer tokens and are not part of this application.
3. **Identity configuration:**
   - put `MIRA_ACCESS_TEAM_DOMAIN` and `MIRA_ACCESS_AUD` under `env.dev.vars` in `wrangler.jsonc`;
   - the mode script passes only execution vars with `--var`, so the Access vars must be in the file or they are dropped;
   - these are configuration, not code: no identifier enters `src/`.
4. **Storage classes:** the deploy applies migration `v3` (new SQLite classes `Directory` and `OrganizationStore`; existing objects untouched). The OrganizationStore SQLite schema (v1 → v3) migrates itself on first use.
5. **Container images:** unchanged. Deploy with `--containers-rollout=none` (`npm run mode:echo` or `mode:think` do this for Worker-only changes).
6. **Gateway and secrets:** unchanged. No new secret is needed by the product; Access verification uses public JWKS from the team domain.
7. **Deploy (when authorized):**
   - `node scripts/mode.mjs product-echo` first, then verify `mode:status` (execution policy `legacy`, Product isolation level 2);
   - `/app` must answer through Access;
   - `/api/app/me` without Access must return 401;
   - with Access variables unset it must return 503.
8. **Initial organization bootstrap** (admin token; grants no content access):
   - `POST /api/admin/product/institutions {"name","country"}` for the synthetic institutions;
   - `POST /api/admin/product/orgs {"name","ownerEmail"}`;
   - the owner signs in at `/app` with exactly that email and accepts the invitation;
   - in the UI, the owner invites synthetic members, creates a project with a PM, and the PM creates sites and assignments.
9. **Assistant (separate authorization):**
   - `node scripts/mode.mjs product-think --confirm --experiment <id> --cap-usd <n> --model <primary> [--byok-alias <name>]`: Think, the original reader and the proposal tool, a simulated Writer, `per-role`;
   - a paid Writer is `product-live` (additionally `--writer-run-usd` and `--writer-case-usd`), a further separate authorization;
   - each Writer start shows its execution contract and needs the user's confirmation of that exact contract;
   - restore with `node scripts/mode.mjs product-echo` and confirm with `mode:status`.

## B. Fresh company-owned account (ADR-60: fresh deployment, no state migration)

1. **Account:** company-owned, with billing and Workers Paid enabled. The owner decides who has access. Nothing is transferred from the personal account.
2. **Configuration:** add a new `env` block (for example `company-dev`, later `staging` and `production`) with its own:
   - Worker name;
   - R2 bucket name;
   - Durable Object bindings;
   - migrations `v1`–`v3`, the same tags in order (`v1` ProjectAgent and DocumentAgent; `v2` CaseLedger; `v3` Directory and OrganizationStore);
   - `containers` with `scheduling_policy: durable_object`;
   - the `ai` binding, `version_metadata` and observability.
3. **Storage:** create one R2 bucket per environment, with no public access. Durable Object namespaces are created empty by the first deploy.
4. **Container images:**
   - rebuild the reader, writer and judge images and push them to the new account's registry (`npm run image:prepare` flow);
   - pin `registry.cloudflare.com/<new account>/...@sha256:<digest>`;
   - set `MIRA_AGENT_IMAGES=prebuilt` and `MIRA_AGENT_IMAGE_SKILLS` (the Skills digests) for the new images;
   - the reader refuses any image that is not digest-pinned.
5. **Gateway (only if Think or paid runs are authorized there):**
   - create an AI Gateway and store the provider keys in it (BYOK);
   - set `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID` and `AI_GATEWAY_TOKEN` as secrets for that environment;
   - set `MIRA_BYOK_ALIAS` and `MIRA_THINK_BYOK_ALIAS`;
   - attest the gateway configuration again (the `mira-dev` standing attestation does not carry over).
6. **Secrets:**
   - generate new `MIRA_API_TOKEN` and `MIRA_STUDIO_TOKEN` values (never reuse the personal account's values);
   - use `wrangler secret put <NAME> --env <env>`.
7. **Access:**
   - set up a Zero Trust team in the company account and an application for that environment's hostname (`/app`, `/api/app/*`);
   - connect the company identity provider;
   - add a policy restricted to named users or groups;
   - set `MIRA_ACCESS_TEAM_DOMAIN` and `MIRA_ACCESS_AUD` for that environment.

   Users bind again by accepting invitations. Mira user and organization IDs are new in a fresh deployment.
8. **Execution configuration:**
   - `MIRA_RUNTIME=echo`;
   - `MIRA_PAID_EXECUTION=false`;
   - `MIRA_THINK_ENABLED=false` until authorized;
   - `MIRA_SEED_SETUP` unset;
   - budgets (`MIRA_BUDGET_*`, `MIRA_THINK_*`) set explicitly per environment.

   Extend `scripts/mode.mjs` (currently fixed to `--env dev`) to name the environment before using it for a new one.
9. **First deploy:**
   - dry run (`wrangler deploy --dry-run --env <env>`), then deploy;
   - verify the version id, `/api/app/me` (401 without Access, 200 through Access after bootstrap) and Studio token authentication;
   - run one synthetic echo run and confirm its `deployment.workerVersionId`.
10. **Bootstrap:** as in A.8, with company institutions and the company owner's email.
11. **Before genuine multi-user use** (all outstanding):
    - conversation storage purge;
    - drain gate;
    - verification of a deploy during an active run;
    - rate limiting;
    - rotation and untracking of the development tokens (deferred security item);
    - real clinical data and production use stay unauthorized until separately approved.
