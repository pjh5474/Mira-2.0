# Company live runtime preparation (company-dev, prepared 2026-12-07)

Prepared for the synthetic smoke test and the SIM-WREN evaluation. **Nothing here is enabled.** Every remote step below (gateway, secrets, deploys, runs) is a separate owner authorization. Related: [SIM-WREN setup guide](sim-wren-setup-guide.md), [comparison procedure](follow-up-letter-comparison-procedure.md), [deployment checklist §C.5](../deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized).

## 1. Company-aware mode switching (`scripts/mode.mjs`)

Without `--env`, every command behaves exactly as before. It targets the personal `dev` environment with:
- the default Wrangler login;
- `MIRA_BASE` or `mira-dev`;
- `runs/.studio-token` and `runs/.admin-token`.

The company environment must be named in full:

```
node scripts/mode.mjs <command> [...] --env company-dev --profile company [--dry-run]
```

| Target | Wrangler | Account pin (must equal `wrangler.jsonc`) | Host | Tokens |
|---|---|---|---|---|
| `dev` (default) | `--env dev`, default login | `ad95030a…` | `MIRA_BASE` or `https://mira-dev.warwarsn.workers.dev` | `runs/.studio-token`, `runs/.admin-token` |
| `company-dev` | `--env company-dev --profile company` | `3f56ec33…` | `https://mira-company-dev.miraculuscs.workers.dev` only | `%USERPROFILE%\.mira\company-dev\studio-token`, `admin-token` |

**Commands accepted for company-dev:** `status`, `product-config`, `product-echo`, `product-think`, `product-live`, `shutdown`. The legacy experiment modes (`echo`, `think`, `live`) are refused there.

**Fail-closed checks.** Each check stops the command before anything is deployed.
- **Before any token is read or Wrangler runs:**
  - The target is known.
  - Company needs `--profile company`, named explicitly. `dev` refuses any `--profile`.
  - No `CLOUDFLARE_*` or `CF_*` credential or profile variable is set in the shell.
  - `MIRA_BASE` is refused for company. For `dev`, it must not name the company host.
  - `wrangler.jsonc` carries the pinned account and Worker name for the target.
- **When a token is used:** it must be non-empty and differ from every other target's token. A personal token is never sent to the company host, and the company token never goes to the personal host.
- **Before any deploy:**
  1. The target's Wrangler login must be authenticated and reach the pinned account (`wrangler whoami --json`; only booleans and account ids are inspected, nothing is printed).
  2. The existing checks then run unchanged:
     - the inspected host is bound to the single deployed version;
     - the Product isolation floor and schema compatibility hold;
     - the activity inventory is complete;
     - no accounting is open;
     - the experiment id is fresh;
     - `modelCredentialsConfigured` is true for `product-live`.
  3. **New:** `product-think` needs the Worker secret name `AI_GATEWAY_ID`, and `product-live` needs `AI_GATEWAY_ID`, `CLOUDFLARE_ACCOUNT_ID` and `AI_GATEWAY_TOKEN`. The names come from `wrangler secret list`; values are never listed.
- **After a deploy:** two consecutive status reads must show exactly the deployed version and preset. This includes the Think model, route and OpenAI route configuration, as before.

**`--dry-run`** runs every check above, read-only. It then runs `wrangler deploy --dry-run` with the same variable set (output in `.wrangler/dry-run-mode-<env>`) and uploads nothing. It needs no `--confirm`.

**Unchanged:**
- the presets and their variables;
- budget limits and execution gates;
- the `--confirm` requirement;
- the container rollout rule: `product-live` deploys **with** a container rollout, while the other presets use `--containers-rollout=none`.

## 2. AI Gateway in the company account (owner steps; not performed)

**How Mira uses the gateway (from the code):**
- **Think (Luna):** the request goes through the Worker's Workers AI binding to the gateway named by `AI_GATEWAY_ID`, with `cf-aig-byok-alias: <MIRA_THINK_BYOK_ALIAS>`, then to OpenAI's Responses endpoint (`gpt-6-luna`).
  - Binding calls are pre-authenticated, so Think needs no gateway token.
  - The request guard refuses anything that is not the configured gateway with these settings:
    - the configured alias;
    - `cf-aig-no-wholesale: true`;
    - `cf-aig-skip-cache: true`;
    - `cf-aig-max-attempts: 1`;
    - `cf-aig-collect-log-payload: false`;
    - `store: false`.
- **Writer (Claude Sonnet 5.5):** the Writer container's model calls leave through `ContainerEgress` to `https://gateway.ai.cloudflare.com/v1/<CLOUDFLARE_ACCOUNT_ID>/<AI_GATEWAY_ID>/anthropic`, with `cf-aig-authorization: Bearer <AI_GATEWAY_TOKEN>`.
  - It sends no `cf-aig-byok-alias`, because `MIRA_BYOK_ALIAS` is unset. The gateway therefore uses its **default** stored Anthropic key.
  - The token and key never enter the container.
- **Reader:** a container parser. No model and no gateway.

**Steps.** Use the Cloudflare dashboard, signed in to the **company** account `3f56ec33…`, never the personal one.

1. **Create the gateway.** Go to AI › AI Gateway › Create Gateway. Suggested name/ID: `mira-company-dev`. Authentication is mandatory for new gateways and cannot be turned off.
2. **Gateway settings** (to match the existing attestation):
   - **Require provider credentials** on (BYOK only; no Unified Billing fallback);
   - **caching** off;
   - **log collection** of payloads off. Mira also sends `cf-aig-collect-log-payload: false` on every request; metadata logs may stay on;
   - **retries** off or the minimum;
   - **rate limiting**: optional;
   - **spend limit** (Settings › Spend limits): recommended as an outer backstop, for example $5. It is best-effort and eventually consistent.
3. **Provider keys (BYOK)** in the gateway's Provider Keys, with keys owned by the company:
   - **OpenAI** key, alias **`default`**. Any alias name works if you pass the same name as `--byok-alias`.
   - **Anthropic** key as the **default** key: the Writer sends no alias.

   Keys live only in the gateway (Secrets Store). Never put them in the Worker, the repository, `.dev.vars*` or the chat.
4. **Gateway token** for the Writer: in the gateway's Settings, use **Create authentication token** (an AI Gateway **Run** token). Save it in your password manager.
   - The token is account-scoped, so it can reach every gateway in the company account. The separate company account is what keeps it isolated from the personal environment.
5. **Worker secrets**, in your own terminal. Each command prompts for the value; never paste one into the chat:

   ```
   npx wrangler secret put AI_GATEWAY_ID --env company-dev --profile company           # the gateway ID from step 1
   npx wrangler secret put CLOUDFLARE_ACCOUNT_ID --env company-dev --profile company   # 3f56ec3309aa3e1dc475e4d21acd334a
   npx wrangler secret put AI_GATEWAY_TOKEN --env company-dev --profile company        # the token from step 4
   ```

   Each `secret put` publishes a new Worker version with the **same code and variables** as the live one (`7ee0ce9c`, echo), so Echo stays on. Record the resulting version id.
   - `ANTHROPIC_API_KEY` (direct key) must **not** be set.
   - `MIRA_BYOK_ALIAS` stays unset.
   - `MIRA_THINK_BYOK_ALIAS` is not a secret: the preset sets it from `--byok-alias`.
6. **Storage.**
   - Provider keys: only in the gateway.
   - Gateway token: in your password manager. Optionally also in a file you create yourself, `%USERPROFILE%\.mira\company-dev\` (already restricted to your Windows account), next to `admin-token`, `studio-token` and `deploy-secrets.json`.
   - The developer never reads these values.
7. **Gateway attestation.** Record your own company attestation, modelled on the [`mira-dev` attestation](../development.md#standing-mira-dev-ai-gateway-attestation), after checking it in the dashboard. Suggested wording for you to confirm:

   > The owner attests that the company AI Gateway `<id>` in account `3f56ec33…` requires provider credentials, the OpenAI BYOK alias is `<alias>`, the default Anthropic key is a company key, and payload logging, response caching and Gateway retries are disabled.

   It is not recorded until you confirm it.

**Verification without a paid request:**
- `npx wrangler secret list --env company-dev --profile company`: the three names appear (no values).
- `node scripts/mode.mjs status --env company-dev --profile company`: `model credentials configured: true`; runtime echo; Think off.
- `node scripts/mode.mjs product-think … --dry-run` and `product-live … --dry-run` (section 4) now pass every check.
- Dashboard: the gateway settings, and both provider keys with their aliases.
- After an authorized `product-think` deploy, the post-deploy check confirms:
  - `thinkOpenAiRouteConfigured`;
  - route `openai-responses`;
  - model `openai/gpt-6-luna`.

  No model request is made until a user sends a conversation message.

The first real gateway call is the first Think request of the smoke test. There is no free test call, and none is made in preparation.

## 3. Model configuration (what actually runs)

| | Think | Writer | Reader |
|---|---|---|---|
| Configured default (no `MIRA_THINK_MODEL`; what `status` shows today) | `@cf/openai/gpt-oss-120b` (Workers AI), **disabled** | `claude-sonnet-5-5` (`MIRA_MODEL`), echo runtime: no model call | off |
| `product-echo` | off (`MIRA_THINK_ENABLED=false`); the reported gpt-oss default is never called | echo; Product production is refused | off |
| `product-think` | **`openai/gpt-6-luna`**: the preset's default for the workspace profile. The route is `openai-responses` through the gateway with the BYOK alias, and the vendor model is `gpt-6-luna`. `--model openai/gpt-6.2-sol` is the only alternative (cap $4.00). gpt-oss is not allowed with the workspace profile | **simulated** (echo runtime, `MIRA_PAID_EXECUTION=false`): no model, no cost | container parser |
| `product-live` | as `product-think` | **`claude-sonnet-5-5`** through the gateway `/anthropic` route, using the default Anthropic key. The preset does not override `MIRA_MODEL` | container parser |
| Procedure assumption ([§ Models](follow-up-letter-comparison-procedure.md)) | GPT-6-Luna | Claude Sonnet 5.5 | parser |

**Reconciliation:**
- **gpt-oss-120b vs Luna.** No conflict. `gpt-oss-120b` is the code default reported while Think is off. Both Product Think presets set Luna explicitly, and the post-deploy check refuses any other model or route. No model is substituted.
- **Missing `--byok-alias`.** The procedure's mode command has no `--byok-alias`, but Luna requires it, so the command as written is refused. Add `--byok-alias <alias>` and the company target flags (section 4).
- **Smoke-test cap of $0.10 is not possible without a code change.** For the workspace profile the Worker requires the experiment cap to **equal** Luna's $0.30 (`workspaceProfileReady`), and the local preset refuses any other value. A $0.10 cap would leave Think unready. I have not changed this budget gate. See the owner decision in section 6.
- **Gateway log label.** `MIRA_ENV` is unset in `env.company-dev`, so gateway request metadata reports `env: dev`. This affects log labelling only; nothing is changed.

## 4. Commands (each separately authorized; none run)

Before each step:
- check that no `CLOUDFLARE_*` variables are set in the shell;
- run `CLOUDFLARE_AUTH_PROFILE=company npx wrangler whoami`;
- run `node scripts/mode.mjs status --env company-dev --profile company`.

### 4a. Smoke test (ECHO-SMOKE, identity A)

```
node scripts/mode.mjs product-think --experiment echo-smoke-1 --cap-usd 0.30 --byok-alias default --env company-dev --profile company --dry-run
node scripts/mode.mjs product-think --confirm --experiment echo-smoke-1 --cap-usd 0.30 --byok-alias default --env company-dev --profile company
```

This preset runs Think with Luna (billed), the Reader, the proposal tool and a **simulated Writer**. Then, in ECHO-SMOKE as A:
1. Ask for a short note from the smoke document.
2. Check the **production proposal**, then tick 작성 실행 승인 → 작성 실행.
3. Open the **generated draft** at its exact version:
   - 문서 보기: the **PDF preview**. The Writer container renders it even for a simulated run; this is an observation to confirm, not a guarantee;
   - 추출된 텍스트;
   - **DOCX 내보내기**: the original DOCX export.
4. Check **사용량**: the Think usage against the experiment.
5. Check **감사 기록**: `draft.preview_pdf`, `draft.export` and the run approval.
6. Return to Echo (4c).

Without a code change, the smoke cap is $0.30 (Luna's fixed experiment cap). Expected spend is a few cents per turn.

### 4b. Scored evaluation (WRN-204, identity B)

```
node scripts/mode.mjs product-live --experiment wren-eval-1 --cap-usd 0.30 --byok-alias default --writer-run-usd 1.00 --writer-case-usd 2.00 --env company-dev --profile company --dry-run
node scripts/mode.mjs product-live --confirm --experiment wren-eval-1 --cap-usd 0.30 --byok-alias default --writer-run-usd 1.00 --writer-case-usd 2.00 --env company-dev --profile company
```

- Use a fresh experiment id, different from the smoke test's. The script refuses an id that already has runs.
- `product-live` deploys **with** a container rollout. The images are unchanged and pinned. The first company deploy with a rollout took about 260 s.
- Then follow README §4 as identity B. Return to Echo afterwards (4c).

**How the limits are enforced:**

| Limit | Value | Enforcement |
|---|---|---|
| Think request | $0.10 | Fixed reservation in the case ledger before each request. A request is not sent if the reservation would exceed the per-conversation or experiment cap. Settled from reported usage. Profile limits bound tokens and steps |
| Think per conversation | $0.30 | `MIRA_BUDGET_THINK_USD`, the same admission |
| Think experiment | $0.30 | `MIRA_THINK_EXPERIMENT_CAP_USD`, a separate experiment ledger across all conversations in the experiment |
| Writer run | $1.00 | Reserved at start. The **running guard** samples the session's token usage every 15 s and stops the run when the estimated cost reaches the limit. It fails closed when usage is unreadable for 90 s, and the 30-minute deadline also applies. Because this is a sampled estimate, a small overrun within one interval is possible |
| Writer case | $2.00 | Admission: a Writer run starts only if the case has at least $0.25 (`MIRA_BUDGET_MIN_START_USD`) remaining; the run is limited to min(per-run, remaining) |
| Gateway spend limit | your choice (section 2) | Cloudflare-side, best-effort backstop |

These are **model-budget ceilings**: Mira's own estimates of provider charges. The total is $2.30, with about $0.20–0.80 expected.

**Not covered by those ceilings:** the infrastructure costs within the Workers Paid plan:
- Worker requests;
- Durable Objects;
- R2;
- container time for the Writer and Reader, including rendering;
- Workers AI binding usage.

These are not metered per run by Mira.

### 4c. Return to Echo

1. Confirm no run is active: wait until the drafts and runs show finished.
2. Run:

   ```
   node scripts/mode.mjs product-echo --env company-dev --profile company --dry-run
   node scripts/mode.mjs product-echo --env company-dev --profile company
   node scripts/mode.mjs status --env company-dev --profile company
   ```

   The command itself refuses to switch while any case or experiment ledger, or the Product inventory, shows open accounting. It reports settled requests with unknown spend separately.
3. Expected status:
   - runtime echo;
   - paid execution disabled;
   - Think disabled;
   - workspace, original reader and proposal tool disabled;
   - execution policy `legacy`;
   - isolation level 2;
   - the version equals the one just deployed (verified twice).

   The secrets remain set but unused.
4. **Emergency only** (an active run cannot be stopped normally):

   ```
   node scripts/mode.mjs shutdown --confirm --env company-dev --profile company
   ```

   Financial closure must then be reconciled separately.

## 5. Verification performed (2026-12-07, local and read-only)

- **`test:product` 64/64**, including the new mode-switching test:
  - default `dev` is unchanged;
  - company host, profile, tokens and account pin;
  - refusal of a missing or wrong profile, `MIRA_BASE` crossing, `CLOUDFLARE_*` variables, a swapped account pin and legacy modes on company;
  - the login-to-account check;
  - required secret names;
  - the presets are unchanged (Luna, $0.30 cap, required alias, $0.10 refused).
- `test:think-safety` 17/17, `test:unit` 51/51, `test:dev-loop` 7/7.
- **CLI refusals**: no profile, legacy `echo` on company, `CLOUDFLARE_API_TOKEN` set, `MIRA_BASE` set for company, the company host given as `MIRA_BASE` for dev, and the $0.10 smoke cap. Each exited 1 before reading anything.
- **Isolation in practice:** `product-echo --dry-run` for **dev** was refused. Both Wrangler profiles currently hold only the company login, so the personal default login does not reach `ad95030a…`. Personal deploys stay blocked until you sign in personally again.
- **Company dry runs (read-only):**
  - `product-echo --dry-run`: all checks passed and the Wrangler dry run passed; nothing was uploaded.
  - `product-think --dry-run`: refused, `AI_GATEWAY_ID` not set.
  - `product-live --dry-run`: refused, model credentials not configured.
- **Company status afterwards:** version `7ee0ce9c`, echo, paid off, Think off, `legacy`, isolation 2. Unchanged.

## 6. Remaining owner actions and authorizations

1. **Decision on the smoke-test cap.** Either:
   - **(a)** accept $0.30, Luna's fixed experiment cap (recommended; no code change, and spend is still a few cents); or
   - **(b)** authorize a small code change so that the workspace profile accepts a lower experiment cap. This touches the Worker's budget gate and needs a deploy.
2. **The OpenAI BYOK alias name** (`default` suggested), used as `--byok-alias`.
3. **Gateway steps** 2.1–2.4 in the dashboard, then the Worker secrets (2.5), each its own remote change.
4. **Your company gateway attestation** (2.7).
5. **Optional:** the gateway spend limit.
6. **Deployment of this commit.** It is not needed for the runtime: `mode.mjs` runs locally, and the audit correction was documentation only. The next authorized deploy is the `product-think` preset itself.
7. **Smoke test** (4a), then return to Echo (4c).
8. **Answer-key seal and Word inspection** (setup guide §0), before the scored run.
9. **Scored evaluation** (4b), then return to Echo (4c).
