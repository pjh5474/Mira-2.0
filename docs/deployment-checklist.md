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
4. **Storage classes:** the deploy applies migration `v3` (new SQLite classes `Directory` and `OrganizationStore`; existing objects untouched). The OrganizationStore SQLite schema (v1 → v7 on `slice-2`) migrates itself on first use.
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
   - `node scripts/mode.mjs product-think --confirm --experiment <id> --cap-usd <n> --authorize-experiment <id>@<n> --predecessor-experiment <id|none> --model <primary> (--byok-alias <name> | --unified-billing)` (F1: only from verified Echo; refused while any usage, or the named predecessor's ledger, is unresolved): Think, the original reader and the proposal tool, a simulated Writer, `per-role`;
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

## C. Initial `product-echo` in the company environment (prepared 2026-12-05)

This section turns §B into the exact first deployment for the code baseline `1406664`. It uses only `wrangler` and the existing configuration; there is no new tooling. `product-echo` serves the Product UI and API with every model execution disabled (Think off; Writer starts refused). That is enough for the owner to open Mira in the browser, bootstrap an organization, invite synthetic users, upload synthetic documents and create projects, sites and conversations. **Nothing here is authorized yet.**

**Status (2026-12-07, deploy candidate `slice-2`).** Done: C.1 #4 (names approved), C.2 (configuration committed in `3e9ad3e`), the account and authentication selection (C.2a), the company images (C.3, pinned in the block), the R2 bucket (C.4 step 2), the secret values (C.4 step 3), the hostname and Access (C.1 #3, `67a0742`) and **the first deploy (C.4 steps 4–6, see "Deployed" below step 6)**. Remaining: the organization bootstrap and owner browser acceptance (C.4 steps 7–8, Action F, separately authorized).

Each step is still separately authorized.

### C.1 What the owner provides or does personally

| # | Owner step | Why it cannot be delegated |
|---|---|---|
| 1 | Company Cloudflare account with billing and **Workers Paid** (Containers and Durable Objects need it), and a `workers.dev` subdomain registered (or a company custom domain on that account). | Account ownership and billing |
| 2 | A deploying identity: the named profile `npx wrangler auth create company` (interactive OAuth into the **company** account; C.2a), or an account API token from the "Edit Cloudflare Workers" template, extended with R2 and Containers edit permissions (confirm the exact permission names in the dashboard). Give the deployer the **account ID**. | Credentials stay with the owner |
| 3 | **Zero Trust** in the company account: a team (`<team>.cloudflareaccess.com`), one identity provider (company IdP, or one-time PIN for the synthetic phase), and a self-hosted Access application for the environment's hostname with paths `/app` and `/api/app/*`. The policy lists only named synthetic-test users or groups. Give the deployer the **team domain** and the application **AUD tag**. | Identity and policy are the owner's decision |
| 4 | Decide the names: environment `company-dev`, Worker `mira-company-dev`, bucket `mira-files-company-dev` (proposed). | Naming is the owner's decision |
| 5 | Approve resource creation (the R2 bucket, secrets) and then the deploy, each explicitly. | Separate authorizations |
| 6 | After the deploy: sign in at `https://<host>/app` with the email used for the organization bootstrap, accept the invitation, and perform browser acceptance. | Owner acceptance |

Container images (C.3) need a Linux x86-64 Docker builder. The owner can build them, or authorize the deployer to.

### C.2 Configuration (one new `env` block; personal `env.dev` untouched)

**Committed in `3e9ad3e` (2026-12-07).** As committed, the block differs from the list below in four ways:
- the top level and `env.dev` also pin `account_id` to the personal account;
- the block sets `workers_dev: false` and `preview_urls: false` until the hostname is decided;
- it left out the images, `MIRA_AGENT_IMAGES` and `MIRA_AGENT_IMAGE_SKILLS` until C.3 (now added, see C.3);
- it leaves out the Access variables until C.1 #3.

Add `env.company-dev` to `wrangler.jsonc` as a copy of `env.dev` with these changes:
- **`account_id`**: the company account ID. This pins every `--env company-dev` command to the company account, even when the shell is logged into the personal account.
- **`name`**: `mira-company-dev`.
- **`r2_buckets`**: `[{ "binding": "MIRA_FILES", "bucket_name": "mira-files-company-dev" }]`.
- **`migrations`**: the same `v1`–`v3` tags in order (already in the copy). The first deploy creates the five Durable Object classes empty.
- **`containers[0].images`**: the company registry references from C.3 (`registry.cloudflare.com/<company account>/…@sha256:<digest>`). Never use the personal account's references.
- **`vars`**:
  - the `product-echo` set (`node scripts/mode.mjs product-config product-echo`): `MIRA_RUNTIME=echo`, `MIRA_PAID_EXECUTION=false`, `MIRA_THINK_ENABLED=false`, the four `MIRA_THINK_*_ENABLED=false`, `MIRA_THINK_WORKSPACE_PROFILE=standard`, `MIRA_EXECUTION_POLICY=legacy`, `MIRA_SEED_SETUP=false`;
  - the existing model and budget defaults;
  - `MIRA_AGENT_IMAGES=prebuilt` with the printed `MIRA_AGENT_IMAGE_SKILLS`;
  - `MIRA_ACCESS_TEAM_DOMAIN` and `MIRA_ACCESS_AUD` from C.1 #3.

  Putting `MIRA_EXECUTION_POLICY=legacy` in this block (unlike `env.dev`) is deliberate: the first deploy cannot go through `scripts/mode.mjs` (C.4), so the file itself must be fail-closed.

A local dry run of such a block bundles cleanly (checked 2026-12-05 with placeholder names and 2026-12-07 on the committed block; nothing contacted the account): `npx wrangler deploy --dry-run --env company-dev --outdir .wrangler/dry-run-company`.

### C.2a Account and authentication selection (2026-12-07, Wrangler 4.168.0)

- **Accounts.** The account comes from `wrangler.jsonc`, never from the login:
  - top level and `env.dev`: the personal account;
  - `env.company-dev`: the company account.

  Under a company login, a personal-environment command fails with an authentication error rather than reaching the company account (checked read-only with `wrangler deployments status --env dev`).
- **Credentials.** Wrangler resolves credentials in this order:
  1. environment credentials (`CLOUDFLARE_API_KEY` with `CLOUDFLARE_EMAIL`, or `CLOUDFLARE_API_TOKEN`), which override any profile;
  2. `--profile <name>`;
  3. `CLOUDFLARE_AUTH_PROFILE`;
  4. a directory binding (`wrangler auth activate`);
  5. `default`.

  Keep the shell, the user and machine environment, and `.env` files free of `CLOUDFLARE_*` credentials. Do not bind this directory to a profile.
- **Profiles.** Named profiles are experimental in this version.
  - `company` (`wrangler auth create company`) holds the company OAuth login.
  - `default` (`wrangler login`) is for the personal account. It held the company login on 2026-12-07 until the owner logs in personally again.
  - Every company command names both the environment and the profile: `npx wrangler <command> --env company-dev --profile company`. Run `wrangler whoami` before each step (it takes no `--profile`; use `CLOUDFLARE_AUTH_PROFILE=company npx wrangler whoami`).
- **Local variables (`wrangler dev` only; deploys never read them).** Wrangler reads `.dev.vars.<env>` when it exists, otherwise `.dev.vars`.
  - The company values are in `.dev.vars.company-dev`; the personal values are in `.dev.vars`. Neither environment loads the other's Gateway credentials.
  - Both files are git-ignored (`.dev.*`, except `.dev.vars.example`).

### C.3 Digest-pinned images (company registry)

Push the three images to the company registry (the registry is per account), then record their digests:
- **Writer/Revision and Judge:** the existing flow, [development.md, prebuilt agent images](development.md#prebuilt-agent-images-owner-decision-2026-12-03-default-off). Run `npm run image:prepare`, `docker build` the targets `writer` and `judge` from `src/runtime/agent.Dockerfile`, then `npx wrangler containers push --profile company`.
- **Reader:** `docker build --platform linux/amd64 --file src/runtime/reader.Dockerfile --tag mira-original-reader:<rev> <context>` followed by `npx wrangler containers push mira-original-reader:<rev> --profile company` ([runbook](experiments/original-document-owner-test.md)).
  - `<context>` is a staged folder holding only the four files the Dockerfile copies (`src/runtime/reader-system.txt`, `reader-requirements.txt`, `reader-launch.py`, `read-original.py`, at the same paths).
  - Do not use the repository root: there is no `.dockerignore`, so the root would send `.dev.vars*` and `runs/` tokens to the Docker engine.
- **Pinning:** read each digest with `docker image inspect --format '{{join .RepoDigests "\n"}}' …` and pin `@sha256:` references only.
- Push with `--env company-dev --profile company`, so the account comes from the block.

**Done 2026-12-07 (from `0b59f2a`, linux/amd64).** The three images are in the company registry and pinned in `env.company-dev`.

| Image | Digest | Local size |
|---|---|---|
| `mira-original-reader` | `sha256:0596fb35…eaee` | 233 MB |
| `mira-agent-writer` | `sha256:63ebfba7…da90` | 1.99 GB |
| `mira-agent-judge` | `sha256:b9d1a187…557d4b` | 1.99 GB |

- **Same digests as `env.dev`:** the images are content-identical to the personal images verified on 2026-12-04.
- **Skills:** `MIRA_AGENT_IMAGE_SKILLS` is the `npm run image:prepare` output for `0b59f2a`. It equals the code's `skillsDigest`, and `checkAgentImage` accepts both roles.
- **Inside the images:**
  - the baked `/opt/mira-image.json` manifests match;
  - the Judge image holds no Writer task Skill;
  - no credential file is in any image.

`product-echo` runs no container. The images are still required now:
- the configuration must be complete and digest-pinned from the first deploy;
- `product-think` (the Reader) and any paid Writer (ADR-65) need them next.

### C.4 Exact first deployment (when authorized)

`scripts/mode.mjs` cannot perform the first deploy:
- its preflight binds the host to an existing deployment, and a fresh Worker has none;
- it is fixed to `--env dev` and to the personal token files.

The first deploy is therefore a direct `wrangler deploy` of the fail-closed block from C.2. There is no Product data yet, so no inventory is needed.

1. **Gate (local):** `npm run typecheck`, `npm run test:product`, `npm run test:shim`, `npm run check` are green on the deploy commit. `git status` is clean.
2. **Bucket:** `npx wrangler r2 bucket create mira-files-company-dev --env company-dev --profile company`. No public access, no custom domain.

   **Done 2026-12-07.** The bucket is in the company account:
   - location APAC (automatic hint), Standard storage class;
   - 0 objects;
   - r2.dev public access disabled, no custom domain;
   - no CORS configuration;
   - only Cloudflare's default lifecycle rule (abort incomplete multipart uploads after 7 days); none was added.

   The existing binding `MIRA_FILES` → `mira-files-company-dev` already matches; the config was not changed.
3. **Secrets.** Two bearer tokens, both required by `secrets.required` and by the code (`src/studio/auth.ts`):
   - `MIRA_API_TOKEN`: the admin/operator token for admin, diagnostic and bootstrap routes. It is needed for the organization bootstrap (step 7).
   - `MIRA_STUDIO_TOKEN`: the Studio token, for `/api/studio/*` only, including the status check in step 6. It must differ from the admin token, or Studio is disabled.

   Both are needed for any deploy, echo included. Each is a new random 64-hex value, never the personal value. No Gateway or model secrets are set for `product-echo`.

   **Prepared 2026-12-07.** The values are outside the repository, in `%USERPROFILE%\.mira\company-dev\`. Only the owner's Windows account can read the folder.
   - `deploy-secrets.json` holds both values. It is JSON, so dotenv `$` expansion cannot apply.
   - `admin-token` and `studio-token` each hold one value.
   - Not in `runs/`: `runs/` is not git-ignored, and the personal `runs/.admin-token` and `runs/.studio-token` are tracked (§B.11).

   **Registration happens with the first deploy, not before it.** `wrangler secret put` on a Worker that does not exist yet would create the Worker. Wrangler 4.168.0 also refuses a first deploy whose `secrets.required` are missing. So the secrets are uploaded in the same version as the code with `--secrets-file` (step 5).

   Rules for the secrets file:
   - no `MIRA_*` variable may be set in the deploying shell, because process values override file values;
   - after the deploy, `wrangler secret list --env company-dev --profile company` must show both names as secrets.
4. **Dry run:** `npx wrangler deploy --dry-run --env company-dev --profile company --secrets-file "%USERPROFILE%\.mira\company-dev\deploy-secrets.json" --outdir .wrangler/dry-run-company`. It passed on 2026-12-07: the values were shown as `(hidden)` and none was found in the output or in `.wrangler/`.
5. **Deploy, with the container rollout** so that the image map is registered (no `--containers-rollout=none` on this first deploy): `npx wrangler deploy --env company-dev --profile company --secrets-file "%USERPROFILE%\.mira\company-dev\deploy-secrets.json"`. Record the `Current Version ID`. Later deploys need no secrets file, because existing secrets are kept.
6. **Verify** (`<host>` = `mira-company-dev.<company subdomain>.workers.dev`):
   - `npx wrangler deployments status --env company-dev --profile company --json` shows one version at 100%, equal to step 5.
   - `GET https://<host>/api/studio/status` with the company Studio token reports runtime `echo`, paid execution `false`, Think off, execution policy `legacy`, `snapshotSeeding: false`, Product isolation level ≥ 2, and the Worker version from step 5.
   - `GET https://<host>/api/app/me` without Access returns **401** (a **503** means the Access variables are missing from the block).
   - `https://<host>/app` answers through the Access login.

   **Deployed 2026-12-07** from `67a0742`.
   - **Identity:** `mira-company-dev` at `https://mira-company-dev.miraculuscs.workers.dev`, version `a6911ea5-6ad7-4eb9-be8a-9c7e80442620`, deployment `dfd7e8a9-f1f0-426f-b404-95883e7661e5` (100%). The deploy took about 260 s, mostly the container image registration.
   - **Infrastructure:**
     - the five Durable Object bindings, migration tag `v3`;
     - `MIRA_FILES` → `mira-files-company-dev`;
     - the three company-registry images;
     - container application `mira-company-dev-documentagent-company-dev`, `ready`, 0 instances;
     - `MIRA_API_TOKEN` and `MIRA_STUDIO_TOKEN` are `secret_text`;
     - no Gateway or model secrets (`modelCredentialsConfigured: false`).
   - **Status (Studio token):**
     - runtime `echo`, `paidExecution: false`, Think and all Think features off;
     - `executionPolicy: legacy`, `snapshotSeeding: false`, `productIsolation: 2`;
     - the version above.
   - **Inventory (admin token, metadata only):** complete, 0 organizations, 0 cases, no persisted schema.
   - **Access, without credentials:**
     - `/app`, `/app/`, `/app/x/y`, `/APP`, `/app?x=1`, `/api/app`, `/api/app/me`, `/api/app/orgs`, `/api//app/me` and `/api/app/../app/me` all redirect (302) to the team login with `kid` = the application AUD.
     - Encoded-slash variants (`/app%2F`, `/api/app%2Fme`, `/api%2Fapp/me`) are not matched by Access but reach the Worker, which returns 401. Missing, forged RS256, `alg:none` and garbage `Cf-Access-Jwt-Assertion` values all get 401. The Worker's own signature, issuer and audience check is the boundary there.
     - The version preview URL does not resolve (1042).
   - **Tokens:**
     - Studio status: none, a wrong value or the admin token → 401; the Studio token → 200.
     - Admin inventory: none, a wrong value or the Studio token → 401; the admin token → 200.
     - Admin bootstrap without a token → 401.
     - `/` serves the public Studio page; everything behind it needs a token.
   - **Worker-only update 2026-12-07** (`5b3d756`: the redesigned welcome/invitation gate; no API, storage or permission change):
     - command: `npx wrangler deploy --env company-dev --profile company --containers-rollout=none`;
     - result: version `b7717622-ec1f-4623-bebb-15498ad34da4`, deployment `658549ff-6f42-4737-959d-9eed4a3f6fc9` (100%);
     - before it: inventory complete and idle (0 active), 1 organization, schema 7;
     - the dry-run bundle contains no preview users or preview-script text;
     - after it: status echo, paid off, Think off, `legacy`, isolation 2; inventory unchanged (1 organization, schema 7);
     - Access, token isolation and the encoded-slash 401 are as before; both secrets are still `secret_text`; the bucket is still private and empty;
     - the container application timestamp is unchanged (no rollout) and there are 0 instances.
   - **React frontend update 2026-12-07** (`ec68747` on `2ddefd3`, the accepted Stage D checkpoint, ADR-73; owner-authorized Worker and static-asset update):
     - **Access first:** the owner added `/app-next` and `/app-next/*` to "Mira Company Dev". Before the assets were enabled, unauthenticated `/app-next`, `/app-next/`, deep links, `/app-next/assets/…`, `/APP-NEXT/`, a query and `/app-next/%2Fx` all redirected (302) to the team login with `kid` = the existing AUD. `/app-next%2F` is not matched by Access and reaches the Worker, which serves the React files only on `/app-next` and `/app-next/…` and answers 401.
     - **Before:** version `b7717622` at 100%; inventory complete, idle (0 active, 0 cases), 1 organization, schema 7; status echo, paid off, Think off, `legacy`, isolation 2.
     - **Configuration:** `env.company-dev` gained the `env.dev` assets block (`frontend/dist`, `ASSETS`, `run_worker_first`, `html_handling` and `not_found_handling` `none`). Nothing else changed; the dry run listed the same bindings and variables plus `ASSETS`, and the bundle contains no preview users or fixture code.
     - **Command:** `npx wrangler deploy --env company-dev --profile company --containers-rollout=none` (128 static files uploaded).
     - **Result:** version `deb3742c-a29d-4f8a-b135-aa01927feff6`, deployment `a56e7590-e1bb-4c9e-bf3b-2cf98555195a` (100%).
     - **After:**
       - status echo, paid off, Think off, `legacy`, no seeding, isolation 2, no model credentials, the new version;
       - inventory unchanged (complete, 1 organization, 0 cases, 0 active, schema 7);
       - both secrets still `secret_text`;
       - container application last modified at the first deploy, 0 instances (no rollout).
     - **Access after:** the same `/app-next` variants and `/app`, `/app/`, `/api/app/me` redirect to the login with the AUD; `/app-next%2F`, `/app-next%2Fassets` and `/api/app%2Fme` return 401, also with garbage and `alg:none` assertions.
     - **Tokens after:** `/` (public Studio page) 200; Studio status without a token or with the admin token 401; admin inventory without a token or with the Studio token 401.
     - **Not verified (needs the owner's browser behind Access):** the React page loading, its headers and CSP on the deployed entry, deep links and assets after sign-in, `/api/app/me` 200, the authenticated Echo workflow. The headers and CSP are the Worker code verified locally (`app:browser-check`), not yet observed on the deployment.
   - **`/app` consolidation deployed 2026-12-07** (`254e53e`: route consolidation `90ad1c3`, ADR split `7c0f140`/`254e53e`; owner-authorized Worker and static-asset update):
     - before: version `deb3742c` at 100%; inventory complete, idle (0 active, 0 cases), 1 organization, schema 7; echo, paid off, Think off, `legacy`, isolation 2;
     - command: `npx wrangler deploy --env company-dev --profile company --containers-rollout=none`;
     - result: version `7ee0ce9c-e68a-41d5-b165-69dedb3c34c5`, deployment `f8772dff-bbfb-4ba1-8d64-b04dd2dca948` (100%);
     - after: version at 100%; echo, paid off, Think off, `legacy`, isolation 2, no model credentials; inventory unchanged (1 organization, 0 cases, schema 7); both secrets `secret_text`; container application unchanged, 0 instances;
     - Access: `/app`, `/app/*` (deep links, assets, case and `%2F`-segment variants), `/app-next` and `/app-next/*` (with query) and `/api/app/*` redirect to the login with the existing AUD; `/app%2F`, `/app-next%2F`, `/api/app%2Fme` get 401 from the Worker (also with forged assertions); Studio and admin token boundaries as before;
     - owner browser checks pending: `/app/` and a deep link after sign-in and reload, an `/app-next/…` bookmark landing on `/app/…`, the `/app` CSP, Studio at `/`.
   - **Owner acceptance and `/app` consolidation (2026-12-07; the preparation record):**
     - the owner's browser checks of `deb3742c` passed; the React Product is accepted for the synthetic pilot (ADR-73);
     - the React frontend moves to `/app`; the legacy page is retired; `/app-next/…` answers 301 to `/app/…` (path and query kept);
     - Access already covers `/app`, `/app/*`, `/app-next` and `/app-next/*` with the same AUD (verified again without credentials; no policy change);
     - deploy when authorized with `npx wrangler deploy --env company-dev --profile company --containers-rollout=none`, then repeat these step 6 checks plus: `/app/` and a deep link load after sign-in, `/app-next/…` lands on `/app/…`, the `/app` CSP is the base policy plus `font-src 'self'` and `frame-src blob:`.
   - **Not yet verified:**
     - the one-time PIN login and the "Mira Test Users" allowlist (they need the owner's browser sign-in);
     - `/api/app/me` returning 200 through Access;
     - any container start, Reader, Writer, Judge or echo run;
     - the deployed selftest.
7. **Organization bootstrap** (company admin token; grants no content access):
   - `POST /api/admin/product/institutions {"name","country"}` for each synthetic institution;
   - `POST /api/admin/product/orgs {"name","ownerEmail"}` with the owner's Access email.

   The OrganizationStore SQLite schema (to v7, `SCHEMA_VERSION` in `src/product/organization.ts` on `slice-2`) migrates itself on first use; there is no manual database step.

   **Done 2026-12-07 on version `a6911ea5`** (before it, the owner's Access sign-in showed "no invitation").
   - **Institutions** (from `evals/sim-wren/README.md` §3; the city comes from the fixture definitions, hence `KR`):
     - Hanbit University Hospital (`inst-5c953d69-c756-42a6-b0e3-bcea71d0321b`);
     - Gaon Medical Center (`inst-94d38034-bb06-4bbf-af67-466eceaac139`).

     The route has no duplicate check, so do not post them again.
   - **Organization:** "Miraculus" (`o-f5ff7605-420b-4f7b-9b44-14dcbbdf0d5d`), with one owner invitation (`i-1e90cede-3c74-412e-8da6-d7381e7bdb83`) for the owner's Access email.
   - **Inventory afterwards:** complete, 1 organization, 0 cases, persisted OrganizationStore schema **7**.
   - **Not visible to the admin API:** there is no admin read route for institutions or invitations. The owner's view (`/api/app/me`, the institutions page) is the check.
   - **Further members:** the owner invites them in the app (`org.members`); the platform route creates only the owner invitation. Each invited email must also be in the Access policy.
   - **Rollback floor now applies (ADR-62/63):**
     - never deploy or roll back to code below Product isolation 2 or below OrganizationStore schema 7;
     - `wrangler rollback` and the dashboard do not check this.
8. **Owner (browser):**
   - sign in at `/app`, accept the owner invitation, invite synthetic members, and create a project with a PM;
   - the PM creates sites and assignments;
   - upload synthetic documents and open a conversation.

   Think and the Writer are deliberately unavailable in `product-echo`.

**Rollback:** `npx wrangler rollback --env company-dev --profile company` is safe only before Product data exists (ADR-62 floor). After bootstrap, never roll back below this version. To take the environment offline instead, disable the Access application or the Worker route.

### C.5 Before the next step (`product-think`; separately authorized)

- **React frontend (`/app-next`) in the company environment.** **Done 2026-12-07** (version `deb3742c`, see C.4 step 6). The steps below are kept as the record of what was required.
  - `env.company-dev` deliberately has no `assets`, so the Worker does not serve `/app-next` there. A deploy from the integrated baseline therefore changes nothing for `/app-next`.
  - Before adding `assets` to the block:
    1. add `/app-next` and `/app-next/*` to the "Mira Company Dev" Access application (same AUD);
    2. verify unauthenticated requests redirect to the team login with that AUD, including the case, slash, query and encoded-slash variants;
    3. confirm the Worker headers and CSP on `/app-next/` (the `/app` policy plus `font-src 'self'`);
    4. deploy as an authorized Worker-only update and repeat the C.4 step 6 checks.
  - `/app-next` makes calls only to `/api/app/*`, which stays protected by Access and by the Worker's own token check either way.
- `scripts/mode.mjs` must name its target environment and token files. **Done 2026-12-07 (local, not a deploy):** `--env company-dev --profile company` targets the company Worker, host, account pin and `%USERPROFILE%\.mira\company-dev\` tokens; without `--env` the personal `dev` behaviour is unchanged. See the [company live runtime preparation](experiments/company-live-runtime-preparation.md) for commands, gateway steps and verification.
- **Gateway in the company account:**
  - create the gateway with BYOK keys;
  - set the `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID` and `AI_GATEWAY_TOKEN` secrets and the BYOK aliases;
  - make a new owner gateway attestation (the `mira-dev` attestation does not carry over);
  - approve an experiment plan and its cap.
- The §B.11 items still stand before genuine multi-user use. Real clinical data and production use remain unauthorized.

## D. Stable company Product and a separate company test environment (proposed 2026-12-08; planning only)

**Status (updated 2026-12-08).** The owner accepted this plan with the clarifications recorded in [ADR-77](decisions/adr-077-production-test-separation-and-continuous-pilot.md).
- **Done:** the branch transition (D.2), and the local implementation on `develop` (D.11).
- **Not done:** no cloud resource has been created and no Worker deployed. Secrets, gateway limits and paid execution are unchanged, and no model was called.
- **Still pending:** each remaining step in D.10 needs separate owner approval. The text below D.11 is the original plan; where implementation changed or corrected it, D.11 and ADR-77 take precedence.

**Original status.** Proposal only. Nothing was created, deployed, pushed or changed in any account; no secret, model call or data was touched. Each step in D.10 needs separate owner approval. Owner direction (2026-12-08): move Mira from experiment-oriented deployment to a continuously available internal Product pilot, with development and testing separated from the stable company service.

### D.1 Current inventory (inspected 2026-12-08)

**Git** (`origin` = `github.com/pjh5474/Mira`, default branch `main`):

| Ref | Commit | Relation to `slice-2` | Notes |
|---|---|---|---|
| `slice-2` (HEAD) = `origin/slice-2` | `6865fed` | — | Accepted Product baseline. Pushed. Clean tree |
| `main` (local) | `e950981` | ancestor; 82 commits behind | 15 commits ahead of `origin/main`, not pushed |
| `origin/main` | `a807e4d` | ancestor of local `main` and of `slice-2` | |
| `ui-ux` (local) | `60800b5` | ancestor; fully merged (`a1b92aa`) | 1 commit ahead of `origin/ui-ux` (`9364521`, also an ancestor). Read-only reference |
| `origin/cursor/cra-workflow-product-research-8b91` | `e7f3ad1` | **not** merged, 1 commit (research notes) | Leave untouched |
| `origin/cursor/independent-architecture-research-8b91` | `4ebf1e9` | **not** merged, 1 commit (research notes) | Leave untouched |
| tag `gate2-baseline` | `71a0138` | ancestor | Preserved evidence |

`main..slice-2` is a pure fast-forward: `slice-2..main` and `slice-2..origin/main` are empty. The code deployed to `mira-company-dev` (version `42cf4aba`) is the `f4b7598` tree; `f4b7598..6865fed` changes only documentation, reports and `CLAUDE.md`.

**Cloudflare** (from `wrangler.jsonc`; no account was queried):

| Environment | Account | Worker / host | R2 | Images | Access | Mode now |
|---|---|---|---|---|---|---|
| top level | personal `ad95…` | `mira` | `mira-files` | none | none | echo |
| `dev` | personal `ad95…` | `mira-dev` (`mira-dev.warwarsn.workers.dev`) | `mira-files-dev` | personal registry, digest-pinned | bearer only | echo |
| `company-dev` | company `3f56…` | `mira-company-dev` (`mira-company-dev.miraculuscs.workers.dev`) | `mira-files-company-dev` | company registry, digest-pinned | "Mira Company Dev", AUD `5db5…c670` | `product-echo`, version `42cf4aba` |

`company-dev` also holds: five Durable Object classes (migrations `v1`–`v3`), the `DocumentAgent` container application, gateway `mira-gateway` (Unified Billing credits), secrets `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN`, and the organization "Miraculus" with its projects, documents, conversations, ledgers and the SIM-WREN Round 1 records. `scripts/mode.mjs` knows two targets, `dev` (default) and `company-dev`.

### D.2 Proposed branch transition

No merge is needed and nothing is rewritten: `main` only moves forward.

1. Tag the accepted, deployed code: annotated **`v2.0.0-pilot.0`** on `f4b7598` (the tree behind `mira-company-dev` `42cf4aba`; message names the Worker version and ADR-73..76). The tag marks exactly what was accepted and deployed; later docs-only commits do not change it.
2. `git branch develop 6865fed` (from `slice-2`, including this plan once committed).
3. `git switch main && git merge --ff-only slice-2`: `main` = `6865fed` (accepted code plus the closeout documentation). `--ff-only` refuses if anything diverged.
4. Keep `slice-2`, `ui-ux` and both `cursor/*` branches as they are (read-only history; no deletion). `gate2-baseline` stays.
5. Push `main` (fast-forward of `origin/main`), `develop` and the tag: **owner approval required**.
6. Update the branch convention in `AGENTS.md`/`CLAUDE.md`: `develop` is the active branch; `main` changes only by a release decision; optional feature branches from `develop`.

**Release flow afterwards:** test on `develop` in `company-test` → owner release approval → `git switch main && git merge --ff-only develop` (so `main` points at the exact commit that was tested) → annotated tag `v2.0.0-pilot.N` → production deploy (D.6). A production hotfix branches from `main`, is tested in `company-test`, fast-forwards `main`, and is then merged back into `develop`.

### D.3 Environment and resource separation

| Resource | `company-dev` (stable Product, keep) | `company-test` (new) |
|---|---|---|
| Account | company `3f56…` | same company account |
| Worker / host | `mira-company-dev` / `mira-company-dev.miraculuscs.workers.dev` | `mira-company-test` / `mira-company-test.miraculuscs.workers.dev` (`workers_dev: true`, `preview_urls: false`) |
| Durable Objects | existing namespaces (bound to the Worker name) | new, empty namespaces, created by migrations `v1`–`v3` on the first deploy |
| R2 | `mira-files-company-dev` | **new private** `mira-files-company-test` |
| Containers | `DocumentAgent` application of `mira-company-dev` | separate `DocumentAgent` application and instances of `mira-company-test`; **same company-registry digests** (no rebuild or push) |
| Static assets | `frontend/dist` (`/app`) | same, per-environment `assets` block |
| Access | "Mira Company Dev", AUD `5db5…` | **new** application "Mira Company Test" for the test host, same paths (`/app*`, `/app-next*`, `/api/app*`), own policy and AUD; same team domain |
| AI Gateway | `mira-gateway` | **new** `mira-test-gateway` (own token, own spend limits and logs; payload logging, cache and retries off; *Require provider credentials* off for Unified Billing) |
| Secrets | existing values, untouched | new values: `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN` (never reused), `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN` |
| Operator tokens (local) | `%USERPROFILE%\.mira\company-dev\` | `%USERPROFILE%\.mira\company-test\` (must differ; `mode.mjs` already refuses a token equal to another target's) |
| Gateway label | `MIRA_ENV=company-dev` | `MIRA_ENV=company-test` |
| Data | existing organization and records, never copied | new synthetic organization and synthetic fixtures only (`evals/clinical-originals`, `evals/document-production`); no company operational or clinical documents; no sealed answer keys |
| Runtime presets | continuous `product-pilot` (D.4), emergency `product-echo` | `product-echo` default; experiment presets (`product-think`, `product-live`) and `product-pilot` for release testing |

The personal `dev` and top-level environments, their account pins and the `default` login are unchanged.

### D.4 Continuous Product Live mode

**What blocks ordinary use today (inspected):**
- Think requires `MIRA_THINK_EXPERIMENT_ID` and a positive cap (`src/runtime/think-gate.ts`); every Think request reserves in one shared ledger `experiment-<id>` (`ProjectAgent`, `project-agent.ts` ~L1123–1163).
- `workspaceProfileReady` (`src/runtime/think-accounting.ts`) requires the experiment cap to **equal** the model's `experimentUsd` (Sol $4.00), and `mode-vars.mjs` caps it at $5. The whole organization therefore shares **$4.00** of Sol Think.
- The Product request limits (`PRODUCT_REQUEST_LIMITS`, 10 requests / 14 bookings) are applied to the experiment ledger as well as the conversation's case ledger, so the **whole organization** gets at most 10 Think requests per experiment.
- `mode.mjs` refuses an experiment ID that already has runs ("use a fresh experiment id"), so a release redeploy cannot keep the same envelope.
- The Writer has per-run ($1.00) and per-conversation (shared case $6.00) limits, but **no organization-level limit in Mira**.

**Already per conversation (keep unchanged):** every Product conversation is its own `CaseLedger` (`case-<uuid>`, `src/product/api.ts`). It already enforces the $2.00 Sol request reservation, the $4.00 Think role cap, 10 Think requests / 14 bookings, the shared $6.00 case ceiling with $4.00 protected for Think, the Writer's $1.00 run reservation, unknown spend never treated as $0, `unreconciled_usage` blocking and zero retries. Explicit approval of the exact proposal digest, the document, permission and audit boundaries, and the Reader stay unchanged.

**Smallest change: a declared monthly pilot envelope** (implemented locally 2026-12-08; see D.11 for the actual behavior).
1. An envelope ID of the form `pilot-YYYY-MM` (still in `MIRA_THINK_EXPERIMENT_ID`, so the ledger, status, operator ledger routes and the Reader/production checks keep working unchanged) marks a pilot envelope.
2. For a pilot envelope only, the envelope cap is the owner's explicit monthly organization cap (bounded, e.g. ≤ $200), checked as `cap >= model experimentUsd` instead of equality. Experiment envelopes keep the exact equality.
3. For a pilot envelope only, the per-conversation request counts are not applied to the envelope ledger (they still apply to each conversation's case ledger).
4. A new preset `product-pilot` in `scripts/lib/mode-vars.mjs` = `product-live` with the pilot envelope: it requires `--model` (company), `--unified-billing`, `--writer-run-usd`, `--writer-case-usd` and `--cap-usd`; it **may reuse** the current month's envelope (release redeploys) but still refuses while any run is open or unreconciled; the post-deploy check verifies model, billing, caps and envelope.
5. Tests: pilot cap accepted only for `pilot-YYYY-MM`; experiment IDs unchanged; envelope exhaustion refuses before dispatch; conversation counts still enforced; `product-config product-pilot` contract.

Rotation is a deliberate monthly `product-pilot` deploy with the next `pilot-YYYY-MM` (the open-run check makes it safe; no date logic in the Worker). Experiment presets, their fresh-ID rule and experiment accounting stay as they are for `company-test`.

**Production defaults (proposed):** Think on, `openai/gpt-6.2-sol`, Unified Billing, standard workspace (128,000 estimated input tokens, 16 steps, 120 s); request $2.00; Think per conversation $4.00 and 10 requests; shared conversation ceiling $6.00; live Claude Sonnet 5.5 Writer, $1.00 per run, `MIRA_MAX_TURNS=30`, lean tools; existing Reader, Judge configuration, approval, permission and audit boundaries; pilot envelope cap set by the owner (planning figure $60/month, D.8).

**Organization-level spending controls: not sufficient today.** Mira's only organization-wide limit is the Think experiment envelope (too small, experiment-coupled), and the Writer has none. Until the pilot envelope exists, the organization-wide ceilings are outside Mira: the prepaid Unified Billing balance (a hard stop only if auto top-up is off) and AI Gateway spend limits (documented: per gateway, scoped by provider, model or metadata, fixed or sliding windows, `429` when exceeded, **eventually consistent**, so concurrent requests can briefly overshoot). Proposal: activation of continuous Live requires (a) the pilot envelope for Think, (b) a gateway-wide monthly spend limit on `mira-gateway` and a rule for the Writer (`provider = anthropic`, or metadata `agent_role = writer`), (c) auto top-up off. A Mira-side organization Writer ceiling (booking Writer reservations in the pilot envelope) is possible but adds dual-ledger Writer settlement; defer it unless the pilot shows the need.

**Emergency return to Echo** (existing, unchanged): `node scripts/mode.mjs shutdown --confirm --env company-dev --profile company` (immediate echo deploy, verified, no quiescence wait), or `product-echo` when nothing is open. **Corrected 2026-12-08:** do not rely on revoking the gateway token to stop Think. `AI_GATEWAY_TOKEN` authenticates the Writer's egress, but Think reaches the gateway through the Workers AI binding. A gateway spend limit stops only the traffic its rules cover, and only eventually: limits are eventually consistent, not strict hard caps. The deploy-based shutdown is the reliable path. Because `wrangler.jsonc` keeps `company-dev` fail-closed (`product-echo` in the file) and Live is applied only by `mode.mjs --var` overrides, **any plain `wrangler deploy --env company-dev` or Git-triggered deploy reverts production to Echo** (safe, but Live becomes unavailable until `product-pilot` is reapplied).

**Clinical data.** Continuous Live in this plan is for the synthetic internal pilot. Real clinical data remains unauthorized and is a separate owner decision (data processing terms, Unified Billing Zero Data Retention routing, retention and export, IRB/sponsor obligations, §B.11 items).

### D.5 Required configuration changes (when authorized)

- `wrangler.jsonc`: add `env.company-test` as a copy of `env.company-dev` with: `name: mira-company-test`; bucket `mira-files-company-test`; the same migrations, container block and company-registry digests; the same `assets`; `vars` = the `product-echo` set with `MIRA_ENV=company-test`, the test Access team domain and **new AUD**, the same `MIRA_AGENT_IMAGE_SKILLS`. `env.company-dev` is unchanged.
- `scripts/lib/mode-vars.mjs`: a `company-test` entry in `TARGETS` (worker, account, profile `company`, host, `.mira/company-test`, `explicitModel: true`) and `TARGET_COMMANDS`; the `product-pilot` preset (D.4); a static check that no two targets share a Worker, host, bucket or token directory.
- `src/runtime/think-accounting.ts`, `src/runtime/think-gate.ts`, `src/agents/project-agent.ts`: the pilot-envelope rules (D.4 items 2–3) with tests.
- Docs: `AGENTS.md`/`CLAUDE.md` branch convention; an ADR for the pilot envelope and environment split; `docs/features/studio-and-platform.md`; `docs/limitations.md` (no Mira-side organization Writer cap; drain still not built). The AGENTS.md hard rule "Do not enable Unified Billing" predates ADR-74 and should be reworded to "only in the company environments, by preset".
- Run `npm run types` after the `wrangler.jsonc` edit.

### D.6 Build and deployment workflow

**Recommended: keep the existing scripts; no CI/CD framework.** Every deploy below uses `--profile company`, and no `CLOUDFLARE_*` credentials in the shell.

| Step | Command |
|---|---|
| Local gate | `npm run typecheck && npm run test:product && npm run test:shim && npm run app:build && npm run check` |
| Dry run (any env) | `npx wrangler deploy --dry-run --env company-test --outdir .wrangler/dry-run-company-test` |
| First `company-test` deploy (fresh Worker; `mode.mjs` cannot bind a host that has no deployment) | see D.11 "Provisioning sequence", step 4 (with the required-secret bootstrap, `--secrets-file`) |
| `develop` → test, code update | `node scripts/mode.mjs product-echo --env company-test --profile company` (or the preset under test; `--dry-run` first) |
| Test Live release check | `node scripts/mode.mjs product-pilot --confirm --experiment pilot-YYYY-MM --cap-usd <small test cap> --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-test --profile company` |
| `main` → production (after release approval) | from a clean checkout of the tagged `main`: `node scripts/mode.mjs product-pilot --confirm --experiment pilot-YYYY-MM --cap-usd <monthly> --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company` |
| Status | `node scripts/mode.mjs status --env company-test --profile company` |
| Emergency | `node scripts/mode.mjs shutdown --confirm --env company-dev --profile company` |

`mode.mjs` already deploys Worker-only changes with `--containers-rollout=none`, reads the open-run inventory, verifies the served version twice and refuses on any mismatch. Image changes stay a separate, deliberate rollout deploy: push once to the company registry, pin the digest in both company blocks, roll out `company-test` first.

**Workers Builds (optional, later; `company-test` only).** Documented behaviour (checked 2026-12-08): connect the repository to the existing `mira-company-test` Worker, production branch `develop`, deploy command `npx wrangler deploy --env company-test --containers-rollout=none`, non-production builds off. The `mira` + `-company-test` naming matches the documented environment-name rule. Workers Builds **does not honour the `build.command` in `wrangler.jsonc`**, so the build command must be `npm run app:build`. Each push would deploy the file's fail-closed `product-echo` (Live tests are reapplied with `mode.mjs`) and skip `mode.mjs`'s open-run check, which is acceptable for test only. **Do not connect Builds to `mira-company-dev`:** a push to `main` would bypass release approval and the open-run check and silently return production to Echo. Connecting also needs the Cloudflare GitHub app on `pjh5474/Mira` in the company account (owner decision).

**Durable Object migrations** stay additive and identical in both company blocks (ADR-61); a new migration lands in `company-test` first. Rollback never goes below the Product isolation floor 2 / schema 7.

### D.7 Owner actions (dashboard and accounts)

1. Approve the branch transition and the pushes (D.2).
2. Zero Trust: create the "Mira Company Test" self-hosted application for `mira-company-test.miraculuscs.workers.dev` (paths as company-dev), with a policy listing only named test users; send the AUD.
3. Approve creation of the R2 bucket `mira-files-company-test` (private, no r2.dev, no custom domain).
4. AI Gateway: create `mira-test-gateway` (payload logging off, cache off, retries off, *Require provider credentials* off); create a gateway token with Run permission; set spend limits on both gateways (gateway-wide monthly, plus a Writer rule); confirm Unified Billing auto top-up is off and the credit balance.
5. Provide or approve the five `company-test` secret values (`wrangler secret put … --env company-test --profile company`; values never pass through the agent).
6. Approve the first `company-test` deploy, then bootstrap a synthetic test organization (admin token in `%USERPROFILE%\.mira\company-test\`).
7. Optional: Billing → Spend limits / alerts for Workers and Durable Objects (account-wide).
8. Later: approve the pilot-envelope implementation, its tests on `company-test`, and the first `product-pilot` deploy to `company-dev`.

### D.8 Estimated additional infrastructure cost (planning figures, not measured)

| Item | Estimate |
|---|---|
| Workers Paid subscription | none additional (account-level, already held) |
| Second Worker requests/CPU, Durable Objects, R2 (synthetic fixtures) | within included allowances at pilot volume; expected ≈ $0–2/month |
| Containers for `company-test` | billed only while instances run; small for occasional test runs, mostly within included usage |
| Access | none additional for a small named-user policy on the Zero Trust free tier (verify seat count) |
| AI Gateway | no gateway fee; logs follow Workers Logs limits/pricing for gateways created after 2026-09-24 |
| Workers Builds (if used) | 6,000 build minutes/month included on paid plans |
| **Model usage (dominant)** | Observed Sol Think turns: $0.047 and $0.090. Ceilings: $2.00 per request, $6.00 per conversation. Example pilot (5 users × 3 Think turns/day × 22 days ≈ 330 turns at ~$0.10 ≈ $35, plus ~100 Writer drafts at ≤ $1.00 reserved): roughly **$60–130/month** for production; **$10–20/month** cap for `company-test`. Writer actual cost per run is not yet measured from the Product view (SIM-WREN open item). |

### D.9 Risks and migration considerations

- **Data safety.** The new Worker name gives `company-test` separate Durable Object namespaces; the separate bucket name is the remaining single point of error (static check in D.5). No `company-dev` resource is modified by any test step.
- **Unattended spend.** Continuous Live removes the owner from each activation. Mitigated by per-conversation limits, the pilot envelope, gateway spend limits (eventually consistent) and a prepaid balance without auto top-up.
- **Plain deploys revert production to Echo** (fail-safe). Production deploys must use `mode.mjs product-pilot`; never connect Builds to production.
- **No drain (ADR-61 §6).** The open-run check refuses a deploy while runs are open but does not stop new admissions; release during a quiet window, and the emergency `shutdown` remains available.
- **Monthly rotation** is a manual deploy; a missed rotation keeps the old envelope until its cap is exhausted, then Think refuses (safe).
- **User-facing wording.** Refusals still say "experiment budget"; a wording change for the pilot envelope is cosmetic.
- **Shared credits (to confirm in the dashboard).** Unified Billing credits are expected to be one account balance used by both gateways; per-gateway spend limits are what separate the environments.
- **Evidence.** Existing evidence, tags and the SIM-WREN records are untouched; `company-test` must not host the sealed answer key or held-out sets.
- **Identity.** Directories are per environment; test users accept a separate invitation in `company-test`.

### D.10 Implementation sequence (each step separately approved)

1. Approve this plan; perform D.2 locally; push on approval.
2. On `develop`: `env.company-test`, the `company-test` target and static checks, the `product-pilot` preset and pilot-envelope rules with tests; offline `product-config` and dry runs.
3. Owner dashboard actions D.7 (1–5).
4. First `company-test` deploy (Echo), synthetic bootstrap, browser acceptance.
5. `product-pilot` on `company-test` with a small cap; synthetic end-to-end run with approval; verify accounting and refusals at the envelope cap.
6. Release: fast-forward `main`, tag `v2.0.0-pilot.1`, gateway spend limits confirmed, `product-pilot` on `company-dev`, status and synthetic check.
7. Optional: Workers Builds for `company-test`.

### D.11 Implementation record (local, `develop`, 2026-12-08)

**Branches and tag (pushed with owner authorization).**
- `v2.0.0-pilot.0` is an annotated tag on `f4b7598`.
- `main` and `develop` are at `361f8f4`; `origin/main` was fast-forwarded from `a807e4d`.
- `slice-2` also points at `361f8f4` locally, because the plan commit was made on it. It is one commit ahead of `origin/slice-2` and was not pushed.
- `ui-ux`, `cursor/*` and `gate2-baseline` are unchanged.

**What was built.**
- **`env.company-test`** (`wrangler.jsonc`) is identical to `env.company-dev` except:
  - the name `mira-company-test` and the bucket `mira-files-company-test`;
  - `MIRA_ENV=company-test` and `MIRA_ENV_INDICATOR=TEST`;
  - `MIRA_ACCESS_AUD` is absent until the owner supplies it.
- **`scripts/lib/mode-vars.mjs` and `scripts/mode.mjs`:**
  - the `company-test` target: profile `company`, host `https://mira-company-test.miraculuscs.workers.dev`, tokens in `%USERPROFILE%\.mira\company-test\`;
  - `targetConfigProblems`, which every deploy command runs;
  - the `product-pilot` preset;
  - envelope reuse with a quiescence check.
- **Worker:**
  - the pilot envelope (`PILOT_ENVELOPE`, `envelopeCapReady`; the envelope booking without request counts);
  - `thinkExperiment.kind` in status;
  - `environmentIndicator` in `/api/app/me` and `/api/studio/status`.
- **Frontend:** the fixed TEST badge (`frontend/src/components/environment-indicator.tsx`). Studio shows a TEST pill after sign-in.

**Actual pilot behavior.**
- **The envelope:** `pilot-YYYY-MM` is an environment-level Think envelope; for the current pilot that means one organization.
  - Its cap is the owner's monthly amount, from $4.00 to $200 for Sol.
  - It counts reserved plus settled spend across all conversations.
  - It applies no request counts. A request that a conversation's own limit refuses still books a zero-cost row in the envelope and releases it.
  - When less than one request reservation ($2.00 for Sol) remains, new Think requests are refused before dispatch with `pilot budget: budget_exhausted`.
- **One unreconciled row blocks all Think.** An unknown-spend row in the envelope blocks every new Think reservation in the environment until an operator reconciles it, as with experiments. `product-pilot` refuses to deploy while the envelope has open or unreconciled runs.
- **Rotation is manual.** On a new month, redeploy `product-pilot` with the next ID. If you don't, the old envelope continues until its cap is spent.
- **Releases:** a release redeploy reuses the month's envelope and keeps its history.
- **Writer:** it is not booked in the envelope. Its limits are the $1.00 run limit and the $6.00 shared conversation ceiling, plus the gateway Writer sub-limit.

**Budget planning values (owner, configurable; not applied).**

| Environment | Gateway-wide monthly limit | Writer sub-limit | Think pilot envelope |
|---|---|---|---|
| Production (`mira-gateway`, `company-dev`) | $60 | $40 | $60 (`--cap-usd 60`) |
| Test (`mira-test-gateway`, `company-test`) | $15 | — | $15 (`--cap-usd 15`; the minimum for Sol is $4.00) |

Gateway spend limits are eventually consistent, not strict hard caps: concurrent requests can briefly exceed them. They complement Mira's per-request, per-conversation and per-run reservations and the pilot envelope; they do not replace them.

**Verification (local).**
- `test:product` 67 of 67, `test:think-rt` 113 of 113 (including the new `pilot.test.mjs`), `app:browser-check` 300 of 300 with and without the indicator.
- `typecheck` and `app:typecheck` pass.
- `test:unit`, `test:shim` (94 scenarios), `test:selftest-shim`, `test:think-safety`, `test:accounting`, `test:think-responses`, `test:luna-compat`, `test:e1r` and `test:studio-client` pass.
- Dry runs passed for the top level, `dev`, `company-dev` and `company-test`. The test dry run lists `mira-files-company-test`, `ASSETS`, `MIRA_ENV=company-test` and `MIRA_ENV_INDICATOR=TEST`.
- `mode.mjs product-config product-pilot` reports no issues. A `company-test` deploy command was refused with the missing-AUD message until the owner supplied the AUD.
- `test:e1-preservation` and `verify:e1-evidence` fail **on this Windows working copy only**, as before this work. `core.autocrlf=true` converted the E1 files on checkout. All 40 committed blobs match their committed manifests, and the files were not touched.

**E1 evidence checks on this checkout (recorded 2026-12-08, owner brief).** `test:e1-preservation` and `verify:e1-evidence` **fail on this Windows working copy**, so the full local test suite does not pass here. Cause: `core.autocrlf=true` rewrote the line endings of `runs/think-feasibility/` at checkout, so the files on disk no longer hash to their manifests. The committed historical bytes are intact: every entry of the committed `*.sha256` manifests was checked against `git show HEAD:<path> | sha256sum` (40 of 40 match). The evidence, its manifests and the checks were not modified; no normalization or re-hashing is planned. A clean checkout with `core.autocrlf=false` would be expected to pass both checks; that has not been run.

**Owner-supplied values (2026-12-08).**
- `MIRA_ACCESS_AUD` of "Mira Company Test": supplied by the owner and committed in `env.company-test.vars`. `targetConfigProblems` now reports no problem for `company-test`.
- Team domain `mira-team-domain.cloudflareaccess.com` and host `mira-company-test.miraculuscs.workers.dev`: as configured; confirm in the Access application.
- **Gateway name:** the owner created the gateway as **`mira-test-gateway`** (the plan said `mira-gateway-test`). The ID is not in `wrangler.jsonc`; it is set as the secret `AI_GATEWAY_ID` at step 7, so either name works. The docs use the created name.
- The owner put `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN` and `ADMIN_USER_IDS` in the repository's `.dev.vars` (git-ignored; names checked, values not read). `.dev.vars` is read only by local `wrangler dev`; **a deploy never uploads it**. For `company-test` these values must be registered as Worker secrets at step 7.

**Budget decisions (owner, 2026-12-08).** Production: gateway $60/month, Writer sub-limit $40, Think pilot envelope $60. Test: gateway $15/month, Think pilot envelope $15. Unified Billing auto top-up off. All per-request, per-conversation and Writer admission limits unchanged. The test budget may be changed later for the separately authorized Sonnet 5.5 versus Opus 5.5 comparison. None of these is applied yet; applying them is an owner dashboard action.

**Provisioning sequence for `company-test`** (manual; each cloud step separately authorized; synthetic data only; nothing copied from `company-dev`; the company image digests are reused as committed).

1. **Access application** (owner, done 2026-12-08). Zero Trust → Access → Applications → self-hosted "Mira Company Test", domain `mira-company-test.miraculuscs.workers.dev`, paths `/app`, `/app/*`, `/app-next`, `/app-next/*` and `/api/app/*` (the same set as "Mira Company Dev"), a policy listing only the named synthetic-test users. Studio (`/`, `/api/studio/*`) and admin routes are token-protected by the Worker and are not behind Access, as in `company-dev`.
2. **Private R2 bucket** (done 2026-12-08, see the provisioning record below). `npx wrangler r2 bucket create mira-files-company-test --env company-test --profile company`. No public r2.dev access, no custom domain. Checked 2026-12-08: the company account (`3f56ec33…`) has `mira-assets` and `mira-files-company-dev` only.
3. **Independent admin and Studio tokens** (owner, local only). In PowerShell, without printing them:
   ```powershell
   $d = "$env:USERPROFILE\.mira\company-test"; New-Item -ItemType Directory -Force $d | Out-Null
   function New-Hex { $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) }
   $a = New-Hex; $s = New-Hex
   Set-Content -NoNewline -Encoding ascii "$d\admin-token" $a; Set-Content -NoNewline -Encoding ascii "$d\studio-token" $s
   @{ MIRA_API_TOKEN = $a; MIRA_STUDIO_TOKEN = $s } | ConvertTo-Json | Set-Content -Encoding ascii "$d\deploy-secrets.json"
   Remove-Variable a, s
   ```
   These must differ from each other and from every `company-dev` token. `scripts/mode.mjs` reads `admin-token` and `studio-token` from this directory.
4. **First Echo deployment with the required secrets** (separately authorized). Gateway credentials are not needed. In a shell with no `CLOUDFLARE_*` or `MIRA_*` variables:
   ```powershell
   $env:CLOUDFLARE_AUTH_PROFILE = "company"; npx wrangler whoami; Remove-Item Env:CLOUDFLARE_AUTH_PROFILE   # account 3f56ec33…
   npm ci; npm run typecheck; npm run test:product; npm run app:build
   npx wrangler deploy --dry-run --env company-test --profile company --secrets-file "$env:USERPROFILE\.mira\company-test\deploy-secrets.json" --outdir .wrangler/dry-run-company-test
   npx wrangler deploy --env company-test --profile company --secrets-file "$env:USERPROFILE\.mira\company-test\deploy-secrets.json"
   ```
   The deploy creates the Worker, its Durable Objects and its container application, with the committed company image digests. Then check: one version at 100%; Studio status (test Studio token) shows `echo`, `legacy`, `environmentIndicator: "TEST"`; `/api/app/me` answers 401 without Access; `/app` redirects to the team login with the **test** AUD; the admin route refuses without the test admin token.
5. **Synthetic organization bootstrap** (separately authorized, test admin token): `POST /api/admin/product/institutions {"name","country"}` for each synthetic institution and `POST /api/admin/product/orgs {"name","ownerEmail"}` with the owner's Access email, as in C.4 step 7. No document, project or user is copied from `company-dev`.
6. **Owner browser acceptance.** Sign in at `https://mira-company-test.miraculuscs.workers.dev/app`, confirm the TEST badge on every screen, accept the invitation, and exercise the Product with synthetic material only. Later Echo deploys use `node scripts/mode.mjs product-echo --env company-test --profile company`.
7. **Test gateway configuration** (owner dashboard, then separately authorized secret registration). On `mira-test-gateway`: payload logging, caching and retries off; *Require provider credentials* off; spend limit $15/month gateway-wide; an AI Gateway Run token for it; auto top-up off. Register `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID` (`mira-test-gateway`) and `AI_GATEWAY_TOKEN` as secrets of `mira-company-test` (`npx wrangler secret put <NAME> --env company-test --profile company`, values typed by the owner, never printed).
8. **Continuous `product-pilot` verification** (separately authorized; paid):
   ```powershell
   node scripts/mode.mjs product-pilot --dry-run --experiment pilot-2026-12 --cap-usd 15 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-test --profile company
   node scripts/mode.mjs product-pilot --confirm --experiment pilot-2026-12 --cap-usd 15 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-test --profile company
   ```
   Then confirm status shows `thinkExperiment.kind = "pilot"` with cap 15, run one synthetic Think request and one approved Writer run, redeploy the same preset (the envelope must be reused with its history), and return to Echo with `mode.mjs product-echo`. Only after this check: promote the tested `develop` commit to `main` (`--ff-only`), tag `v2.0.0-pilot.1`, and activate Production with owner approval.

**Provisioning record (owner-authorized, 2026-12-08; steps 1–5 done, Echo only).**
- **Code:** `develop` `110b0f6` (pushed). `company-dev` untouched (still `42cf4aba` at 100%); `main` not promoted.
- **Step 2:** R2 bucket `mira-files-company-test` created in the company account (APAC, empty); r2.dev public access disabled.
- **Step 3:** test-only `admin-token`, `studio-token` and `deploy-secrets.json` generated in `%USERPROFILE%\.mira\company-test\` with a cryptographic generator; never printed; checked distinct from each other and from the `company-dev` tokens.
- **Step 4:** `npm ci`, `typecheck`, `test:product` (67 of 67), `app:build` and the dry run passed, then `wrangler deploy --env company-test --secrets-file …`. Version **`a662e664-16df-4573-90a0-ba4df6a5b53d`** at 100%. Container images are the committed company-registry digests (reader `0596fb35…`, writer `63ebfba7…`, judge `b9d1a187…`). Secrets registered: `MIRA_API_TOKEN` and `MIRA_STUDIO_TOKEN` only.
- **Verified after deploy:**
  - Studio status with the test Studio token: `runtime echo`, `paidExecution false`, `thinkEnabled false`, `executionPolicy legacy`, `productIsolation 2`, `environmentIndicator "TEST"`, `modelCredentialsConfigured false`, `thinkExperiment null`.
  - Studio status: 401 without a token, 401 with the `company-dev` Studio token, 401 with the test admin token.
  - Admin route: 401 without a token and with the Studio token; 200 with the test admin token.
  - Access: `/app`, `/app/conversations`, `/app-next/`, `/api/app/me` and `/api/app/orgs` redirect (302) to `mira-team-domain.cloudflareaccess.com` with `kid` = the test AUD, also with a forged assertion or the Studio token. `/api/app%2Fme`, `/app%2F` and `/api/app%2Forgs` reach the Worker and get 401.
- **Step 5 (synthetic bootstrap, test admin token; nothing copied from `company-dev`):**
  - institutions "Hanbit University Hospital" (`inst-206063a8-91a5-4dc7-aeb5-6f088a1071b0`) and "Gaon Medical Center" (`inst-4bd0cd68-4085-4099-8e6e-25e580a828c0`), country `KR`; the route has no duplicate check, do not post them again;
  - organization "Miraculus Test" (`o-69ea39ff-11c7-4843-91d3-6445f5c5ced1`) with one owner invitation (`i-8e505ea7-e659-4f33-a6c9-ec1579b15431`) for the owner's Access email (chosen by the owner);
  - inventory: complete, 1 organization, 0 cases, OrganizationStore schema 7.
- **Rollback floor now applies to `company-test` too (ADR-62/63):** never deploy or roll back below Product isolation 2 or OrganizationStore schema 7.
- **Next:** step 6 (owner browser acceptance), step 7 (gateway settings and secret registration). Paid execution, model calls, gateway spend limits and `product-pilot` remain unauthorized.

**Live acceptance record (owner-authorized, 2026-12-08; steps 6–8 done).**
- **Before activation:** the owner completed browser acceptance (step 6) and the gateway configuration and secret registration (step 7). Secret registration produced version `f618b056-3703-4bfa-b03d-adcf26b2666c`, verified in Echo with `modelCredentialsConfigured: true`, TEST indicator, Think and paid execution off, nothing active. Secrets present (names only): `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN`.
- **Configuration check and dry run:** `mode.mjs product-config product-pilot` reported no issues; `product-pilot --dry-run` passed.
- **Activation:** `mode.mjs product-pilot --confirm --experiment pilot-2026-12 --cap-usd 15 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-test --profile company` → version **`fcd02c0e-8a31-420a-94c0-2b26f4b3e1fb`**. Status: `runtime claude`, paid execution on, Think on with `openai/gpt-6.2-sol` and `thinkBilling unified`, `executionPolicy per-role`, Writer `claude-sonnet-5-5`, budget $1.00 per run and $6.00 per conversation, `thinkExperiment {"id":"pilot-2026-12","capUsd":15,"kind":"pilot"}`, Think request $2.00 and conversation $4.00. Envelope ledger before use: not found (empty); Product: 1 organization, 0 cases.
- **Owner browser run (synthetic):** project `PILOT-ACCEPT` with `evals/clinical-originals/dal-register.xlsx` as source and `evals/document-production/site-visit-follow-up-template.docx` as template; one Think request; one explicitly approved Writer execution. The owner reported: Think answered and proposed the document; the execution contract was approved; the draft was generated, previewed and downloaded.
- **Settlement (operator view):**
  - Think: envelope `experiment-pilot-2026-12` holds one row, `think-8c276c4c-6e4d-4597-9bd0-013302dd6461`, outcome `answered`, reserved $2.00, **settled $0.036641**, not uncertain, not unreconciled. The $2.00 reservation is Sol's; the envelope booking itself is the routing evidence available to the operator (gateway payload logging is off by design).
  - Writer: the Product case shows no active, uncertain or unknown-spend run, so the Writer run settled with a known amount. Its cost is **not measured** in this record: the operator API is metadata-only for Product cases by design (PF-06), and the owner did not supply the Usage-screen figure. The $1.00 per-run figure is Mira's admission reservation and budget, not a guaranteed provider-side hard cap.
- **Release redeploy with the same envelope:** the same command → version **`f82fdb17-cb84-4dfb-9fdf-97dec5ca29f1`**. `mode.mjs` checked the envelope was quiescent; status kept `pilot-2026-12`, cap 15, kind `pilot`; the envelope ledger response was **byte-identical** before and after (SHA-256 `f8cdcef806f1e89e8cb205b5bd42fc0c6aa5bb7255bdc9c0062c48826ce8255`); Product still 1 case, no problems.
- **Return to Echo:** `mode.mjs product-echo --env company-test --profile company` → version **`7f7a2700-ca6d-4935-bcdb-ba8f002f24c7`** at 100%: `runtime echo`, paid off, Think off, `legacy`, TEST indicator, `thinkExperiment null`. Product: 1 organization, 1 case, **no active, uncertain or unreconciled run**, schema 7. The envelope ledger is unchanged and will be reused by the next `product-pilot` activation in December.
- **`company-dev`:** untouched throughout (`42cf4aba` at 100%). `main` not promoted.
- **Limitations of this acceptance:** environment and runtime acceptance only, not document quality; the Writer cost was not measured; Writer model routing is evidenced by the configuration and the successful run, not by gateway logs; Production gateway spend limits ($60/$40) and auto top-up remain owner dashboard actions before Production activation.

**Release record: `v2.0.0-pilot.1` and Production activation (owner-authorized, 2026-12-08).**
- **Release:** `main` fast-forwarded `361f8f4..32c1cc5` (the `develop` commit accepted on `company-test`; only docs changed since the tested code `110b0f6`). Annotated tag `v2.0.0-pilot.1` (object `2a60dff`) on `32c1cc5`. Both pushed. The `company-dev` block of `wrangler.jsonc` is identical to the previously deployed `f4b7598`, so the image digests are unchanged; OrganizationStore schema stays 7 and Product isolation 2 (rollback floor respected).
- **Preflight (`company-dev`, before deploy):** version `42cf4aba` in `product-echo`; inventory complete, 1 organization, 4 cases, no active, uncertain or unreconciled run, schema 7; no `pilot-2026-12` ledger; secrets present (names): `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN`. Experiment ledgers `echo-smoke-1`, `echo-smoke-2`, `wren-eval-1` (and the absent `kestrel-brief-01`) snapshotted. The owner reported the Production gateway spend limits applied and auto top-up off (not inspected by the agent). Quiet window; the preflight is not a full admission drain.
- **Checks from `main`:** `app:build`; `mode.mjs product-config product-pilot` → no issues; `product-pilot --dry-run` passed (bucket `mira-files-company-dev`, the Production AUD, `MIRA_ENV=company-dev`, no TEST indicator).
- **Activation:** `node scripts/mode.mjs product-pilot --confirm --experiment pilot-2026-12 --cap-usd 60 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company` → version **`b2d6e17e-de37-4b52-a666-cfb6ce1cbbf0`** at 100%, verified by the script. Images: reader `0596fb35…`, writer `63ebfba7…`, judge `b9d1a187…` (unchanged).
- **Post-deploy verification:**
  - Status: `runtime claude`, paid execution on, Think on (workspace on), `per-role`, isolation 2, no environment indicator, `thinkExperiment {"id":"pilot-2026-12","capUsd":60,"kind":"pilot"}`, Think `openai/gpt-6.2-sol` with `unified` billing, request $2.00, conversation $4.00, Writer `claude-sonnet-5-5`, $1.00 per run, $6.00 per conversation, credentials configured.
  - Data: inventory unchanged (complete, 1 organization, 4 cases, nothing active, schema 7); the three experiment ledgers byte-identical to their snapshots; `mira-files-company-dev` bound.
  - Envelope independence: Production `pilot-2026-12` is empty (`ledger_not_found` until first use); `company-test`'s `pilot-2026-12` still holds its one settled row (separate Worker, separate Durable Objects).
  - Boundaries: Studio 401 without a token and with the `company-test` Studio token; admin 401 without a token, with the Studio token and with the `company-test` admin token; `/app` and `/api/app/me` redirect to Access with the Production AUD (`5db50062…`); `/api/app%2Fme` 401 from the Worker; Studio root 200.
  - `company-test`: `7f7a2700` at 100%, Echo, paid off, Think off, TEST indicator.
- **Final state:** `company-dev` stays in `product-pilot` (continuous Live for the internal synthetic pilot, owner-approved). Real clinical data remains a separate decision. No paid model call was made by the agent for this release.

**Production activation (later, separately approved; not before the test release check).**

```powershell
node scripts/mode.mjs product-pilot --dry-run --experiment pilot-2026-12 --cap-usd 60 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company
node scripts/mode.mjs product-pilot --confirm --experiment pilot-2026-12 --cap-usd 60 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company
```
