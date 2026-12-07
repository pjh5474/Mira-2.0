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
   - `node scripts/mode.mjs product-think --confirm --experiment <id> --cap-usd <n> --model <primary> (--byok-alias <name> | --unified-billing)`: Think, the original reader and the proposal tool, a simulated Writer, `per-role`;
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
