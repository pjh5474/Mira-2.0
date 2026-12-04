# Product Foundation provisioning and deployment checklist

Written 2026-12-04 for slice 1 (ADR-58, ADR-60, ADR-61). **Nothing here is authorized.** Each deployment, resource creation, paid execution and account change needs separate owner approval. This is a checklist, not a deployment platform. Background: [portability inventory](development.md#fresh-environment-in-another-cloudflare-account-portability-inventory), [safe updates](development.md#safe-updates-while-users-are-active-operational-requirements).

## Operational requirements (apply to both paths)

- **Separate environments.** Each environment (dev, later staging and production) has its own Worker name, Durable Object namespaces, R2 bucket, Access application, gateway configuration and secrets. These are `env` blocks in `wrangler.jsonc`. Never point two environments at one bucket or one Access application.
- **Deployment compatibility.** Only additive changes: optional record fields, versioned SQLite migrations that the previous code can still read (OrganizationStore schema v2 adds one nullable column), and RPC shapes that both versions accept. An active Durable Object may run the previous code for up to its deferral window (default 300 s, best effort).
- **Active AI runs.** Deploy only when no Writer, Judge or Revision run and no Think turn is active: run records terminal, ledgers settled or explicitly uncertain. No drain gate exists yet (ADR-61 §6), and a deploy during an active run is not exercised. Both are prerequisites for operational use. Every run records the Worker version that admitted it (`deployment`, Think `config.deployment`) and the version that recorded its end (`settledWorkerVersionId`, Think `settled_version`). After any deploy, compare the two on recent runs.
- **Container images.** Worker-only changes deploy with `--containers-rollout=none`. An image change is its own rollout deploy (development.md, prebuilt agent images).
- **Rollback** restores code only. Durable Object storage, applied migrations, R2 and ledgers stay.
- **Execution configuration** (deployed environment unless the owner decides otherwise):
  - `MIRA_PAID_EXECUTION=false`;
  - `MIRA_SEED_SETUP` unset or `false`;
  - `MIRA_EXECUTION_POLICY` unset (the legacy coexistence gate).

  The full product workflow needs two things, each a separate authorization:
  - Think on (`npm run mode:think`, an experiment envelope with metered Workers AI/Gateway spend);
  - `MIRA_EXECUTION_POLICY=per-role`, because under the legacy gate a Writer start is refused while Think is enabled.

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
4. **Storage classes:** the deploy applies migration `v3` (new SQLite classes `Directory` and `OrganizationStore`; existing objects untouched). The OrganizationStore SQLite schema (v1 → v2) migrates itself on first use.
5. **Container images:** unchanged. Deploy with `--containers-rollout=none` (`npm run mode:echo` or `mode:think` do this for Worker-only changes).
6. **Gateway and secrets:** unchanged. No new secret is needed by the product; Access verification uses public JWKS from the team domain.
7. **Deploy (when authorized):**
   - `npm run mode:echo` first, then verify `mode:status`;
   - `/app` must answer through Access;
   - `/api/app/me` without Access must return 401;
   - with Access variables unset it must return 503.
8. **Initial organization bootstrap** (admin token; grants no content access):
   - `POST /api/admin/product/institutions {"name","country"}` for the synthetic institutions;
   - `POST /api/admin/product/orgs {"name","ownerEmail"}`;
   - the owner signs in at `/app` with exactly that email and accepts the invitation;
   - in the UI, the owner invites synthetic members, creates a project with a PM, and the PM creates sites and assignments.
9. **Assistant (separate authorization):**
   - `npm run mode:think ... --workspace` (an experiment envelope with a cap);
   - optionally `--originals`, which sets `MIRA_THINK_ORIGINALS_ENABLED=true` for the product document reader;
   - the Writer stays echo;
   - Writer starts from a product conversation additionally need `MIRA_EXECUTION_POLICY=per-role` in `env.dev.vars` (separately authorized);
   - without it, Think answers and proposes, but production is refused.
   - Restore `npm run mode:echo` afterwards and confirm with `mode:status`.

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
