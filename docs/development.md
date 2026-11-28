# Development

## Environment (inspected 2026-11-27)
Node 24.20, npm 12.1, wrangler 4.168.0 (project dep). Windows 11. Docker Desktop 26.1.4 installed, **daemon stopped**. WSL: only the `docker-desktop` distro (no user distro). `cf` CLI not installed (we use wrangler). **`wrangler dev` refuses containers on native Windows** ("use WSL instead"), so a local container run needs a WSL distro (install = owner approval) or a private deploy.

## Pinned versions (`package-lock.json` committed)
agents 0.34.1 · @ai-sdk/openai 4.0.125 (declared 2026-11-28; it was already locked as a peer of workers-ai-provider 4.0.1) · @cloudflare/think 0.24.0 · @cloudflare/computer 0.10.0 (must be 0.10.x for Think's peer) · ai 7.0.183 · @ai-sdk/provider 4.0.39 · zod 4.6.7 · just-bash 3.6.1 (agents optional peer, needed to bundle) · wrangler 4.168.0 · typescript 6.0.3 · @cloudflare/workers-types 5.20261125.1. Claude Code CLI: the harness default (2.1.289), installed in the container at first start; Python libs pinned in `src/runtime/setup.ts`. Native Windows install note: npm blocked the `esbuild`/`workerd` postinstall scripts; wrangler still runs (binaries arrive as platform packages).

## Run locally (no container, no cost)
```
npm install
cp .dev.vars.example .dev.vars          # MIRA_API_TOKEN only
npm run dev -- --enable-containers=false # Worker, R2 (local), ProjectAgent (Think) work; DocumentAgent cannot (needs a container)
```
Routes (all need `Authorization: Bearer $MIRA_API_TOKEN`; the Worker refuses everything when no token is set):
`PUT /api/files/<name>` (binary -> R2, returns key) · `POST /api/tasks` `{task, instructions, inputs:[{name,key}], asOf?}` -> 202 + record · `GET /api/tasks/<runId>` · `GET /api/tasks/<runId>/artifacts/<name>` (binary download, `x-mira-sha256`) · `POST /api/tasks/<runId>/abort` · `POST /api/project/ask`.
The caller polls `GET /api/tasks/<id>`; polling also nudges staging/collection forward. Long tasks never depend on one HTTP request.

## Run with real containers (needs Linux/WSL+Docker, **or** a private deploy)
Echo path (no model, free of model spend): `MIRA_RUNTIME=echo` (default) and `POST /api/tasks` with `simulateOutput:true`. The echo adapter is run **with the document toolchain setup** (`DOCUMENT_SETUP`), so it exercises container start, apt/pip/npm/fonts/skills install and snapshot time, staging (binary in), an in-container copy, collection (binary out), R2 re-read and hash check, and records a toolchain probe (`toolchainProbe` in the run record: soffice, pdftoppm, python libs, Korean fonts, skills, node/npm, agent user). Because echo settles almost instantly, staging happens after settle in this mode. Setup is per Durable Object, so every new run re-installs the toolchain (see decisions ADR-4; MEASURED 2026-11-27: ~66-70 s on standard-3, not 10-20 min).

## Private development deploy (owner authorization required)
Prereqs: Cloudflare account on **Workers Paid ($5/mo; Containers need it)**, `wrangler login`, R2 enabled.
```
npx wrangler r2 bucket create mira-files
npx wrangler secret put MIRA_API_TOKEN        # long random value
npx wrangler deploy                           # runtime stays "echo"; no model key exists
```
The workers.dev URL is public but every route needs the bearer token. To disable the URL: `"workers_dev": false` and use a route behind Access.
Paid enablement (separate, explicit step), primary path = **AI Gateway BYOK**: the Anthropic key is stored in the gateway (Provider Keys), the Worker holds only `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN` (secrets, `wrangler secret put <NAME> --env dev`) and no provider key. `src/runtime/gateway.ts` passes `baseUrl` = `https://gateway.ai.cloudflare.com/v1/<acct>/<gw>/anthropic` and `headers` to `claudeCode()` (no `apiKey`, so no `x-api-key` is added; `ContainerEgress` deletes the CLI's placeholder `x-api-key`/`authorization`/`cf-aig-authorization` and sets the route headers, so token and key never enter the container). Headers: `cf-aig-authorization`, `cf-aig-byok-alias` (default `default`; a missing alias returns error 2040, never Unified Billing), `cf-aig-skip-cache: true`, `cf-aig-max-attempts: 1`, `cf-aig-collect-log-payload: false`, `cf-aig-metadata` (`agent_role`, `env`, `run_id`). Container env sets `CLAUDE_CODE_MAX_RETRIES=0`. Then set `MIRA_RUNTIME="claude"`, `MIRA_PAID_EXECUTION="true"` and redeploy; restore both afterwards. A direct `ANTHROPIC_API_KEY` secret is used only when no gateway is configured.
**Gateway settings that cannot be set from this repo (dashboard, or an API token with AI Gateway Edit):** "Require provider credentials" (`byok_only`) to block Unified Billing fallback, a **spend limit** (Settings > Spend limits; eventually consistent, best-effort cost estimate, 429 when exceeded), and log settings. Mira's wrangler OAuth login has no AI Gateway scope (403), and `AI_GATEWAY_TOKEN` only has Run permission.

### Standing `mira-dev` AI Gateway attestation

The owner attests that the existing Gateway requires provider credentials, the OpenAI BYOK alias is `default`, and payload logging, response caching and Gateway retries are disabled. The earlier Luna compatibility smoke and E1-L experiment used this configuration. Use this standing attestation for authorized experiments on this Gateway. Reopen verification only on concrete evidence of a configuration change, credential failure or provider routing mismatch. The known Gateway management API HTTP 403 and unavailable per-call credential-source metadata do not trigger a recheck. Each run still requires its own authorization, runtime and profile verification, and metered request guards.

## Verification matrix (this milestone)
| Check | Level | Result |
|---|---|---|
| `npm install`, lockfile | statically verified | OK |
| `tsc --noEmit` | statically verified | passes |
| `wrangler types` / `wrangler deploy --dry-run` (bindings: 2 DOs, container policy `durable_object`, R2, vars) | statically verified | OK; bundle 6.9 MiB / 1.36 MiB gzip with Think + ContainerHarness together |
| Both harnesses in one Worker | statically verified + locally exercised | bundles; Think DO runs under `wrangler dev` |
| Worker auth (401), R2 binary upload, unknown-task refusal, Project Agent paid-gate refusal | locally exercised (`--enable-containers=false`) | OK |
| DocumentAgent construction | locally exercised | fails as designed without a container (`GET /api/tasks/<id>` returns 500 locally) |
| Container start, setup snapshot, staging, binary in/out, artifact collection | **Cloudflare runtime verified (echo, private `mira-dev` deploy, 2 runs)** | OK; see decisions "Echo runtime evidence 2026-11-27" |
| Skill discovery paths, Korean fonts, LibreOffice render, DOCX in Word | Cloudflare runtime verified (echo) | skills dirs present (docx/pdf/xlsx); Claude Code *discovering* them is not verified. Image inspection by the model: not verified (Gate 1) |
| Usage/duration reporting | implemented | **not verified**: harness usage events are live-only without cache fields; durable usage incl. cache tokens is read from Claude Code's session JSONL (assumed path/format) |
| Echo smoke (container + toolchain probe + real DOCX edit/PDF/PNG round trip) | **Cloudflare runtime verified** | OK; DOCX opened in desktop Word via COM; Korean renders in PDF/PNG |
| Claude Code / document agent works | **Paid model verified (Gate 1, one run, synthetic 4-row Korean DOCX)** | OK: native `claudeCode()` via AI Gateway BYOK, claude-sonnet-5-5; see decisions "Gate 1 results". S01 (Gate 2, one run): complete draft at ~$0.38, 214 s; first-pass quality good, see decisions "Gate 2 results"; independent comparison pending |

## Known blockers and unverified assumptions
1. No local container path on this machine (WSL distro needed). 2. Debian package names and the pip/npm setup in `src/runtime/setup.ts` are unverified (apt-get on trixie, `pymupdf` wheel, LibreOffice headless in a container). 3. `ctx.waitUntil` may not keep a long drive loop alive; the poll-driven `status()` re-enters, but a run with no client polling may settle uncollected until the next poll (the container stays up 30 min). 4. Visual inspection: Claude Code can read PNGs, but whether the daemon/CLI passes image content through is unverified; the task Skill asks for render-and-inspect, Gate 1 must confirm. 5. Whether `exec(..., {stdin:"pipe"})` with `user:"agent"` behaves as typed (documented in `workers-types`, never run). 6. Staging waits for the operation to be `running`; if the agent's first tool call beats staging, it waits on `.staged` by instruction. 7. Judge, Project Agent delegation, Study/Site context, versioned-document store: not built (by scope).

## Proposed first paid smoke test (Gate 1) — needs owner approval
Synthetic Korean DOCX (title + 2-col table, same as the Candidate B feasibility fixture) uploaded via `PUT /api/files`; task: "copy to work/, change the title text, add one table row, render to PDF, inspect the page image, write the DOCX to output/". Settings: `claude-sonnet-5-5`, `MIRA_MAX_TURNS=25`, one private deploy, one run (plus at most one retry if infrastructure, not the model, failed).
Acceptance: deliverable retrieved via `GET .../artifacts/<name>` with matching sha256, opens in Word, Korean renders; recorded: first-start duration, run duration, tool-call count, usage events.
Run it after the echo deploy test has shown the toolchain installs. Timing caveat: the toolchain install is per Durable Object, so this first run includes it (and every later run would too, unless the per-run-DO design is changed).
Budget estimate (**assumption, pricing not verified**): Candidate B's equivalent run was ~39k input / 1.9k output tokens; Claude Code adds a system prompt and several turns, so plan **~$0.50–2 of model spend; set a hard $5 cap** via an Anthropic spend limit on the key. Cloudflare: $5/mo Workers Paid if not already subscribed; container time for the first-start install (~10–20 min on standard-3) plus the run should be cents and within included allotments (verify on the dashboard afterwards).

## Dev deploy (done 2026-11-27, owner-authorized, echo only)
`npx wrangler deploy --env dev` -> worker `mira-dev` (https://mira-dev.warwarsn.workers.dev, every route bearer-authed), R2 `mira-files-dev`, secret `MIRA_API_TOKEN` (env dev). No Docker needed: the managed image is built by the platform. Echo-only test routes: `POST /api/echo/<runId>/{state,stop,wake,rerun}` (refused when `MIRA_RUNTIME=claude`). Client: `scripts/cf-echo-test.mjs`. In Git Bash set `MSYS_NO_PATHCONV=1` when passing `/api/...` paths.

## Template snapshot (experiment, default off) and diagnostics
`MIRA_SEED_SETUP=true` (set with `wrangler deploy --var MIRA_SEED_SETUP:true`; not in wrangler.jsonc): fresh runs start from the template DO's setup snapshot (measured 2-14 s instead of 66-172 s). Admin routes (bearer auth): `POST /api/admin/template/build` (runs setup once via the echo adapter, ~90 s, idempotent, rebuilds when older than 7 days), `/state`, `/reset`; `/corrupt` is a test helper refused when `MIRA_RUNTIME=claude`. After changing `src/runtime/setup.ts` steps, task Skills or the Claude Code version, call `/reset` then `/build` (otherwise seeded starts find a mismatched key and fall back to full setup). Before a paid run: do a free seeded echo run; a failed seeded start invalidates the template and loses that run.
`MIRA_TOOL_PROFILE=lean`: also disallow 16 orchestration tools (-19.9k fixed tokens). Default: full tool set.
Echo-only diagnostics (bearer auth, fixed scripts): `POST /api/echo/<runId>/diag/skills`, `/diag/capture[?disallow=A,B]` (real CLI against a localhost stub: no model, no credentials), `/diag/render?name=<staged input>`. Git Bash needs `MSYS_NO_PATHCONV=1`.

Template notes (after the 2026-11-27 fixes): `POST /api/admin/template/state` shows record, workspace record, marker, failure count and the template container's isolation report. `build` is single-flight and rebuilds from scratch when the template is missing, invalid or older than 7 days. A run's `restoration` field is the evidence that a seeded start really restored the template; `seeded: "attempted"` alone is not. The paid route rejects `seedBogus`, `simulateOutput` and any unknown option; fault injection exists only on echo runs (`--seed-bogus`, `/api/admin/template/corrupt?mode=id|age`). Echo diagnostics now include `/diag/isolation`.

## Document Studio (private development UI)
**URL:** https://mira-dev.warwarsn.workers.dev/ (the page is public static code with no secret; everything behind it needs the token).
**Login:** paste the Studio token, which is in the git-ignored file `runs/.studio-token` (readable only by your Windows account). It lives only in that browser tab's sessionStorage. The admin token (`runs/.admin-token`) is a different secret and does NOT open the Studio; the Studio token does NOT open any admin, diagnostic, echo or template route (`npm run test:studio-auth` checks the whole matrix, 25 checks). This is temporary development authentication: use Cloudflare Access or per-user auth before wider CRA testing.
**Using it (Korean UI):** create a case -> tick the synthetic-data acknowledgement (required again for every upload batch, enforced by the server, recorded with a timestamp) -> upload documents (mark one as the blank template; evidence for revisions is marked separately) -> pick a task or write a custom request -> start. The page shows runtime (Echo or Live AI), whether paid execution is on, models, tool profile, per-run and per-case budget estimates, elapsed time, estimated and CLI-reported cost, artifacts (download, PDF/image/text preview, SHA-256), the automatic document verification, and the Judge findings with the CRA-confirmation list. From a finished run you can request a Judge review; from Judge findings you select findings to apply or reject, add notes or evidence, and request a revision (a new run; every version stays).
**Paid mode:** mira-dev stays echo/false. `npm run mode:status` shows what is deployed; `npm run mode:live -- --confirm` enables real, paid execution (30-turn cap, lean tools); `npm run mode:echo` restores echo mode and refuses while a run is active or accounting is unavailable. The Studio cannot change the mode. Every paid task needs an explicit confirmation panel in the Studio. Restore echo mode after each experiment.
**Budget (estimates, not hard caps):** per run $1.00, per case $2.00, minimum $0.25 to start, set by deployment variables (`MIRA_BUDGET_*`) and enforced server-side: one small Durable Object per case serializes reservations, failed/aborted runs count, unreadable usage blocks further paid starts, and a durable guard job aborts a run at its estimated limit or fails closed when usage cannot be read (an in-flight request can overshoot; the Anthropic credit balance remains the only hard cap).
**Tests (no model, no cost):** `npm run test:studio-auth`, `npm run test:studio-e2e` (needs `MIRA_BASE`, `IN_DIR` with synthetic DOCX files), `POST /api/admin/selftest` (simulated-usage ledger/guard tests).
**Blind Judge case:** `npm run blind-case:prepare` creates a protected case from the 14 original E1 files and the preserved Gate 2 run after verifying its three artifacts against `runs/gate2-baseline.sha256`. After a Judge run: `npm run judge:contamination -- judge-<uuid>` (reads the run's session log and fails if the Judge used or read any writer task Skill).
**Operator-only deletion (never from the Studio):** `POST /api/admin/case-purge` with the admin token and `{"caseId":"case-...","confirm":"case-..."}` erases the case's ledger, its runs' durable records, `runs/<id>/` objects (artifacts, previews, traces), `studio/<case>/` uploads and the index entry. It refuses protected evaluation baselines. For an accidentally uploaded sensitive file, purge the whole case, then confirm with `wrangler r2 object list mira-files-dev --prefix studio/<case>/`. This is a development policy, not a production retention design.

## Foundation remediation (2026-11-27 review): tests, operations, recovery
**Non-LLM tests (no deploy, no network, no cost):**
- `npm run test:unit`: 29 tests of the pure decision modules the Worker and the Durable Objects execute (`src/runtime/lifecycle.ts`, `src/runtime/budget-config.ts`, `src/studio/ledger-core.ts`, `src/studio/findings.ts`, `src/studio/verification.ts`) plus `verify-docx.py` on real fixture DOCX files.
- `npm run test:shim`: runs the REAL `DocumentAgent`, `CaseLedger` and Studio API TypeScript under Node against stubs (fake storage, fake harness, fake R2; `scripts/shim/`). `VARIANT=fixed` (default) checks the current tree. To reproduce the review's defects on the baseline: `git archive --format=tar f6cad10 src skills | tar -x -C <dir>` then `MIRA_SRC_ROOT=<dir> VARIANT=baseline node --import ./scripts/shim/register.mjs scripts/test-agent-shim.mjs`. Not a Cloudflare runtime: containers, the real harness, R2 and routing are not exercised.
- `npm run test:selftest-shim`: the Worker's own simulated-usage `selfTest` (20 checks, including the remediation checks) against the real classes, with Durable Object call serialization emulated; the DEPLOYED selftest remains the only proof of real DO concurrency.
- Deployed echo tests (need a deploy of mira-dev, which was NOT authorized for the remediation): `npm run test:studio-auth` (now includes `/api/admin/reconcile` and `/api/admin/ledger/<case>`), `npm run test:studio-e2e`, `POST /api/admin/selftest`.

**Run outcome.** `RunRecord.outcome` is the single terminal marker: succeeded | partial | aborted | deadline | failed | lost | not_started | refused. Only `succeeded` runs have usable artifacts (`artifactsAvailable`); any other run that collected deliverables keeps them labelled `partialArtifacts` and downloadable, but Judge and Revision refuse it. `lost` means the container disappeared and the real execution and spend are unknown.

**Wall-clock deadline.** `MIRA_RUN_DEADLINE_MIN` (default 30, in `wrangler.jsonc`) is enforced by the durable guard job from the moment inputs are staged, independent of any browser and of whether usage is readable. At the deadline the guard requests an abort and records `deadline_exceeded` with the request time. An abort is a request, not a guarantee: if the run is still not terminal 5 minutes later the guard stops the container once (`forcedStopAt`); artifacts after the last snapshot may then be lost and the run ends as `lost`. Live behaviour of both steps is unverified.

**Paid execution is always accounted.** `/api/tasks` refuses paid execution (the agent refuses too); only Studio runs, which reserve against a case budget, can run live. `MIRA_BUDGET_*` set to `0` means no spending (an invalid value also fails closed to 0), never a fallback to the default.

**Judge finding ids** are namespaced `JF-nn` in the Studio and in `selected-findings.json`; the CRA follow-up list in the documents keeps `F-nn`. The Judge's own `findings.json` is never rewritten.

**Verification levels** (Studio): `failed`, `limited` (something could not be checked: no content controls, nested tables, a soft check failed, a DOCX without results), `structural_ok` (DOCX structure only, never meaning), `not_performed`. Non-DOCX deliverables are always listed as not checked.

**Operator reconciliation (accounting recovery).** When a case shows "정산 보류" (a run whose real spend is unknown: lost container, unreadable usage, an uncertain start) paid starts in that case are blocked until it is resolved.
1. Read the case accounting: `GET /api/admin/ledger/<caseId>` with the admin token (runs, `uncertain`/`unreconciled`, previous reconciliations).
2. Make sure the run is finished: `GET /api/tasks/<runId>` (admin). Reconciliation is refused while the run may be active or cannot be read. It also closes a finished run whose settlement was never delivered (the ledger was unreachable for the whole retry window); that case is otherwise stuck with a held reservation.
3. Find the real spend OUTSIDE Mira (Anthropic billing console and/or AI Gateway logs for the run window). Keep a reference to that evidence.
4. `POST /api/admin/reconcile` (admin token) with `{"caseId","runId","costUsd","reason","evidence"}`; reason and evidence are mandatory (at least 10 characters each). The response is the audit record: who (operator), when, reason, evidence, previous and resulting accounting state; it is also stored with the run in the case ledger.
5. Repeating the same amount is a no-op; a different amount for an already reconciled run, a run with nothing unresolved, and imported baselines are refused. Late usage reports can never lower a recorded spend; only an operator reconciliation can.
Use the least invasive option: do not delete runs or edit storage.

**Backlog (recorded, not implemented):** the Studio case list reads at most 200 R2 index objects without a cursor; before a deployment can exceed about 100 cases, page with the cursor or keep the index in one Durable Object.

## Portability, Python and line endings (2026-11-28)
- **Python:** the local tests need a real Python 3 (standard library only; verified with 3.11.9). `scripts/lib/python.mjs` searches `MIRA_PYTHON`, `python3`, `python`, `py -3` and errors if none works (a missing interpreter is never a skipped test). On Windows `python3` is usually the Microsoft Store stub, which prints "Python" and runs nothing; `verify-docx.py` now runs its validator with `sys.executable`, so no `python3` name is needed. In the container image `python3` is the real interpreter.
- **Line endings:** `.gitattributes` pins LF for `skills/`, `src/`, `scripts/`, `evals/`, `docs/experiments|reviews/`, `*.py`, `*.sh` (Skill front matter parsing, text bundled into the Worker and freeze hashes depend on it). It is not a repository-wide normalization and stores no new content. A checkout made before this file existed keeps CRLF until refreshed: with a clean tree run `git ls-files --eol skills src scripts evals docs/experiments docs/reviews | grep "w/crlf"`, then for each listed path delete and `git checkout -- <path>` (or re-clone).
- **Evidence:** `runs/` is git-ignored. Copy it byte-for-byte (zip, `robocopy`, `rsync`; never through a text-converting tool) and run `npm run verify:e1-evidence` (hashes in `docs/experiments/e1-evidence.sha256`), then `npm run test:e1-preservation`.

## Luna route development status and offline commands

The tested Responses API path is Cloudflare runtime verified and paid model verified. The owner accepted the three-request compatibility smoke as a CONDITIONAL PASS (ADR-23). The per-call Gateway pricing match and outstanding credential-source limitation are recorded in the [closure](experiments/luna-compat-results.md). Use the [E1-L protocol](experiments/e1l-proposed.md) for independent authoring and the freeze procedure. Until separately authorized, use public synthetic inputs for offline runner checks.

Independent E1-L closed as FAIL on lookup accuracy. Use `evals/think-routing/e1l-followup.dev.json` for public development and the [E1-L closure](experiments/e1l-results.md) for the fresh confirmation proposal. The separate [E2 conversion plan](experiments/e2-conversion-investigation.md) requires its own authorization.

`npm run test:think-responses` (usage fields, pricing, stream parsing, outbound-request check) · `npm run test:luna-compat` (the real `agents`/`@ai-sdk/openai` request shape with a fake binding) · `npm run test:think-rt` (real Think SDK in workerd; `luna.test.mjs` uses a fake gateway `fetch`, the older files a fake Workers AI `run`) · `npm run test:think-safety` (mode variables and post-deploy assertions, including `--model openai/gpt-6-luna --byok-alias <name>`). Owner-operated, NOT run here: `npm run mode:think -- --confirm --experiment <id> --cap-usd <n> --model openai/gpt-6-luna --byok-alias <name>`.

## Phase 2 first increment: commands
- `npm run test:utilities` (Document Timeline core, XLSX exporter, extraction validation, workbook mapping, ledger roles, contracts, routing scorer) and `npm run test:utility-shim` (Studio API + shared start function + real CaseLedger under stubs). No model, no network.
- Deployed echo: `npm run test:integration-utility` (needs `MIRA_BASE`, `IN_DIR`). The utility card in the Studio lists utilities from `/api/studio/utilities`; a run is recorded in the case ledger with role `utility`.
- Think v0 (billed Workers AI) is OFF by default: `npm run mode:think -- --confirm` enables only Think (needs the AI binding and an approved plan, `docs/phase2-experiment-plan.md`); `npm run mode:echo` restores. `node scripts/think-feasibility.mjs --dry` validates the 40-utterance development set without any call.

