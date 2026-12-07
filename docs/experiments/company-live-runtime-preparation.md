# Company live runtime preparation (company-dev, prepared 2026-12-07)

Prepared for the synthetic smoke test and the SIM-WREN evaluation; updated the same day for Unified Billing and Sol ([ADR-74](../decisions/adr-074-company-unified-billing-and-explicit-think-model.md)). **Nothing here is enabled.** Every remote step below (gateway, secrets, deploys, runs) is a separate owner authorization. Related: [SIM-WREN setup guide](sim-wren-setup-guide.md), [comparison procedure](follow-up-letter-comparison-procedure.md), [deployment checklist §C.5](../deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized).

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

**Think model and billing (ADR-74):** `product-think` and `product-live` for company-dev require `--model openai/gpt-6.2-sol` or `--model openai/gpt-6-luna`, plus either `--unified-billing` (the company choice) or `--byok-alias <name>`.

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

## 2. AI Gateway with Unified Billing (owner decision 2026-12-07; ADR-74)

**Owner decisions:**
- gateway `mira-gateway` in the company account;
- **Cloudflare Unified Billing** ($10 of credits bought);
- no OpenAI or Anthropic keys;
- Think model: **GPT-6.2 Sol** for document work, with Luna selectable;
- Writer: Claude Sonnet 5.5.

**Review against the Cloudflare documentation (read 2026-12-07):**

| Question | Finding | Change |
|---|---|---|
| Does the mandatory BYOK alias prevent Unified Billing? | **Yes.** On a provider-native request, a named alias without a stored key fails (error 2040) instead of falling back. Worse, the Think guard also required `cf-aig-no-wholesale: true`, which forbids Unified Billing outright (error 2044) | Think billing is now explicit: `MIRA_THINK_BILLING=unified` requires both headers to be **absent**. `byok` (the default) is unchanged |
| Does Think support Unified Billing without a stored key? | Yes, once the two headers are absent. Think calls the gateway's provider-native OpenAI Responses endpoint through the Workers AI binding (pre-authenticated, so no gateway token is needed), and the gateway supplies Cloudflare-managed credentials | as above |
| Does the Claude Code Writer support it through `/anthropic`? | **Yes, unchanged.** The request carries only `cf-aig-authorization`. The harness egress strips the CLI's placeholder `x-api-key`. No alias is sent (`MIRA_BYOK_ALIAS` unset) and no `cf-aig-no-wholesale` | none |
| Do placeholder credential headers interfere? | **No.** Think: the AI SDK provider removes the vendor credential header, and the guard refuses any `authorization`, `x-api-key` or `cf-aig-authorization`, verified on the real pinned SDK in workerd. Writer: the egress strips the placeholder. A real `x-api-key` would bypass Unified Billing; none is ever sent | none |
| Are both models supported on their request paths? | Both are third-party catalog models (`openai/gpt-6.2-sol`, `openai/gpt-6-luna`) with the Responses format and a 1.05M-token context. Mira sends the vendor ids `gpt-6.2-sol` and `gpt-6-luna`. Claude Sonnet 5.5 (`anthropic/claude-sonnet-5.5`) uses the native endpoint with the vendor id `claude-sonnet-5-5` | none |

**Gateway settings (dashboard, `mira-gateway`):**
- **Authentication:** on. It is mandatory for new gateways.
- **Require provider credentials:** **off**. When on, it blocks Unified Billing.
- **Provider Keys:** **none** for OpenAI or Anthropic. A stored `default` key would be used *instead of* credits.
- **Caching:** off.
- **Log payloads:** off. Mira also sends `cf-aig-collect-log-payload: false` on every request.
- **Retries:** off or the minimum. Mira sends `cf-aig-max-attempts: 1`.
- **Zero Data Retention for Unified Billing:** optional. Both Think models list ZDR support.
- **Spend limit:** optional. Credits are the outer limit.

**Token permission:** an **AI Gateway Run** token for the Writer (`AI_GATEWAY_TOKEN`). It is account-scoped, and the company account keeps it isolated. Think needs no token.

**Worker secrets (names):**
- `AI_GATEWAY_ID` = `mira-gateway`;
- `CLOUDFLARE_ACCOUNT_ID` = `3f56ec3309aa3e1dc475e4d21acd334a`;
- `AI_GATEWAY_TOKEN`.

These are **already set by the owner**: company-dev now reports version `a22240ad…` and `model credentials configured: true`, still Echo with Think off. The dry runs found all three names.
- Do not set `ANTHROPIC_API_KEY` or `MIRA_BYOK_ALIAS`.
- `MIRA_THINK_BILLING` and the model are preset variables, not secrets.

**Company gateway attestation** (wording for the owner to confirm; not recorded until confirmed):

> The owner attests that the company AI Gateway `mira-gateway` in account `3f56ec33…` requires authentication, holds no OpenAI or Anthropic provider keys, has *Require provider credentials* turned off so that requests are billed to the account's Unified Billing credits, and has payload logging, response caching and Gateway retries disabled.

**Verification without a paid request:**
- `npx wrangler secret list --env company-dev --profile company` lists the three names.
- `mode.mjs status` shows `model credentials configured: true`.
- The Sol `--dry-run` commands in section 4 pass. Both did on 2026-12-07.
- After the authorized deploy, the post-deploy check confirms:
  - model `openai/gpt-6.2-sol`;
  - route `openai-responses`;
  - `thinkBilling: unified`;
  - `thinkOpenAiRouteConfigured`.

The first paid request is the first Think turn of the smoke test.

## 3. Model configuration

**The Think model is explicit in the company environment.** `product-think` and `product-live` with `--env company-dev` require `--model`, and the preset default is never used there. The code default for the personal environment stays Luna (ADR-46).

| | Think | Writer | Reader |
|---|---|---|---|
| `product-echo` | off (status reports the unused default `@cf/openai/gpt-oss-120b`) | echo | off |
| `product-think`, company | **`openai/gpt-6.2-sol`** (intended), or `openai/gpt-6-luna`: Responses through `mira-gateway`, Unified Billing | simulated | container parser |
| `product-live`, company | as above | **`claude-sonnet-5-5`** through `/anthropic`, Unified Billing | container parser |

**Sol and Luna (Cloudflare catalog, read 2026-12-07; prices per 1M tokens, short context):**

| | Sol `openai/gpt-6.2-sol` | Luna `openai/gpt-6-luna` |
|---|---|---|
| Input / cached / cache write / output | $2.00 / $0.10 / $2.50 / $10.00 | $0.10 / $0.01 / $0.125 / $0.50 |
| Long context | higher tier, threshold not stated by Cloudflare. Mira prices nothing above 272K input and counts it as unknown spend | the same |
| API, context | Responses (and Chat Completions), 1.05M tokens | the same |
| Tool calling, reasoning | `tools` and `tool_choice` in the schema. Reasoning effort is model-dependent; Mira sends `low` | the same |
| Pinned SDK | `@ai-sdk/openai` lists `gpt-6.2-sol` for Responses (ADR-46) | yes |
| Earlier evidence | BYOK smoke 2026-12-01 (one text turn, no tools) | E1-L, Timeline and the Luna experiments |

The Mira pricing table matches the catalog for both models, so no price or reservation is changed.

**Not yet established for Sol:**
- multi-step tool turns, Reader use and production proposals;
- any Unified Billing request.

The smoke test (4a) is the first evidence for these.

**Sol budgets (ADR-46, unchanged; the Worker requires these exact values for the workspace profile):**

| Limit | Sol | Luna |
|---|---|---|
| Per request (reserved before each request) | $2.00 | $0.10 |
| Think per conversation (case) | $4.00 | $0.30 |
| Experiment (all conversations) | $4.00 | $0.30 |
| Case budget needed for a $2.00 Writer share | **$6.00** (two Sol requests, $4.00, stay protected) | $2.20 (the procedure's $2.00 left $1.80) |

The per-request reservation covers the worst case:
- one Sol call at the standard profile's limits (32,000 input tokens all priced as cache writes, plus 3,072 output tokens) is at most about $0.11;
- 16 steps therefore stay under $1.78, within the $2.00 reservation;
- admission refuses any call that would cross the reservation.

**Expected cost:** these are estimates, not measurements.

| Run | Ceiling (model spend) | Expected |
|---|---|---|
| Smoke (Sol Think, simulated Writer) | $4.00 | about $0.05–0.40 |
| SIM-WREN with Sol | $6.00 ($4.00 Think + $2.00 Writer) | Think about $0.30–1.50 (a discovery turn reading eleven documents is roughly $0.30–0.60 with prompt caching) + Writer $0.15–0.50 |
| SIM-WREN with Luna (alternative) | $2.30 | about $0.20–0.80 |

**Against the $10 balance.** The two Sol ceilings add up to exactly $10.00, and expected use is about $0.5–2.5. If the credits ran out mid-run, the gateway would refuse further requests. Mira records a failed call as an error or unknown spend and never as zero, but a turn or draft could be cut off.
- **Recommendation:** add about $5 of credits before the scored run, so that the worst case of both runs cannot exhaust the balance.
- **Alternative:** run the smoke test with Luna (ceiling $0.30). That leaves Sol under Unified Billing unproven until the scored run.

## 4. Commands (each separately authorized; none run)

Before each step:
- check that no `CLOUDFLARE_*` variables are set in the shell;
- run `node scripts/mode.mjs status --env company-dev --profile company`.

### 4a. Smoke test (ECHO-SMOKE, identity A; Sol, Unified Billing, simulated Writer)

```
node scripts/mode.mjs product-think --experiment echo-smoke-1 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --env company-dev --profile company --dry-run
node scripts/mode.mjs product-think --confirm --experiment echo-smoke-1 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --env company-dev --profile company
```

The owner's "smoke Think cap $0.30" is Luna's cap. Sol's experiment cap is fixed at $4.00, and $0.30 is refused for Sol. The Luna alternative is `--cap-usd 0.30 --model openai/gpt-6-luna --unified-billing`.

Then, in ECHO-SMOKE:
1. Ask for a short note from the smoke document.
2. Review the proposal, approve it, and execute.
3. Open the draft at its exact version: 문서 보기 (PDF preview), 추출된 텍스트, and **DOCX 내보내기**.
4. Check **사용량** and **감사 기록** (`draft.preview_pdf`, `draft.export`).
5. Check the gateway log: provider `openai`, model `gpt-6.2-sol`, billed to credits.
6. Return to Echo (4c).

### 4b. Scored evaluation (WRN-204, identity B; Sol, Unified Billing, paid Writer)

```
node scripts/mode.mjs product-live --experiment wren-eval-1 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company --dry-run
node scripts/mode.mjs product-live --confirm --experiment wren-eval-1 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company
```

- Use a fresh experiment id. `product-live` deploys **with** a container rollout of the same pinned images (about 260 s).
- `--writer-case-usd` is the case budget the Think requests and the Writer share. $6.00 keeps the Writer's $2.00 after Sol's protected $4.00.
- Luna alternative: `--cap-usd 0.30 --model openai/gpt-6-luna --unified-billing --writer-run-usd 1.00 --writer-case-usd 2.00`.
- Then follow README §4 as identity B, and record the configuration (procedure §7.2), then return to Echo (4c).

**How the limits are enforced:**

| Limit | Enforcement |
|---|---|
| Think request ($2.00 Sol / $0.10 Luna) | A fixed reservation before each request, in both the case and the experiment ledger. Each model call inside it is admitted only if the measured prior usage plus the call's worst case stays within it. Settled from reported usage |
| Think case and experiment | Admission: no request starts if its reservation would exceed either cap |
| Writer run ($1.00) | Reserved at start. A running guard samples token usage every 15 s and stops the run at the limit; it fails closed after 90 s without usage, with a 30-minute deadline. A small overrun within one interval is possible |
| Case ($6.00 Sol / $2.00 Luna) | A Writer starts only if at least $0.25 remains after the protected Think allocation |
| Unified Billing credits | Cloudflare-side outer limit |

These are **model-budget ceilings** (Mira's estimates of provider charges, billed to the credits). **Not covered by them:** infrastructure on the Workers Paid plan (Worker requests, Durable Objects, R2, container time for the Writer and Reader).

### 4c. Return to Echo

```
node scripts/mode.mjs product-echo --env company-dev --profile company --dry-run
node scripts/mode.mjs product-echo --env company-dev --profile company
node scripts/mode.mjs status --env company-dev --profile company
```

- The switch is refused while any case or experiment ledger, or the Product inventory, has open accounting.
- Expected status afterwards:
  - runtime echo;
  - paid execution disabled;
  - Think, workspace, original reader and proposal tool disabled;
  - policy `legacy`;
  - isolation 2;
  - the version just deployed, verified twice.
- Emergency only: `node scripts/mode.mjs shutdown --confirm --env company-dev --profile company`.

## 5. Verification performed (2026-12-07; local and read-only)

**Tests:**

| Suite | Result |
|---|---|
| `test:product` | 64/64, including mode switching, explicit model, Sol presets and the Unified Billing variables |
| `test:think-safety` | 18/18, including Unified Billing gate, mode variables and the post-deploy billing check |
| `test:think-responses` | 19/19, including the Unified Billing request shape and refusals, with BYOK unchanged |
| `test:think-rt` | 106/106, including the real pinned SDK in workerd sending no alias, no no-wholesale and no provider key, and an ambiguous configuration never reaching the provider |
| `test:luna-compat`, `test:unit`, `test:dev-loop` | 10/10, 51/51, 7/7 |
| type check | clean |

**CLI:**
- refusals: a missing `--model` on company, Sol with Luna's cap, and alias plus Unified Billing together;
- company dry runs of the Sol `product-think` and `product-live` commands above: **passed**;
- company status: Echo, Think off, version `a22240ad…`, credentials configured.

The earlier mode-switching checks (personal and company isolation) still hold.

## 6. Remaining owner actions and authorizations

1. Confirm the gateway settings in section 2 (*Require provider credentials* off, no provider keys) and the attestation wording.
2. Decide on the credits: add about $5 (recommended), or run the smoke test on Luna.
3. Authorize the **smoke test** (4a) and the return to Echo.
4. Seal the answer key's hash and inspect the Word files (setup guide §0).
5. Authorize the **scored evaluation** (4b) and the return to Echo.

The audit correction and these script changes need no separate deployment. The Worker code changes (Unified Billing for Think) reach company-dev with the first authorized preset deploy (4a), which deploys this checkout.
