# Development

## Environment (inspected 2026-11-27)
Node 24.20, npm 12.1, wrangler 4.168.0 (project dep). Windows 11. Docker Desktop 26.1.4 installed, **daemon stopped**. WSL: only the `docker-desktop` distro (no user distro). `cf` CLI not installed (we use wrangler). **`wrangler dev` refuses containers on native Windows** ("use WSL instead"), so a local container run needs a WSL distro (install = owner approval) or a private deploy.

## Pinned versions (`package-lock.json` committed)
agents 0.34.1 · @cloudflare/think 0.24.0 · @cloudflare/computer 0.10.0 (must be 0.10.x for Think's peer) · ai 7.0.183 · @ai-sdk/provider 4.0.39 · zod 4.6.7 · just-bash 3.6.1 (agents optional peer, needed to bundle) · wrangler 4.168.0 · typescript 6.0.3 · @cloudflare/workers-types 5.20261125.1. Claude Code CLI: the harness default (2.1.289), installed in the container at first start; Python libs pinned in `src/runtime/setup.ts`. Native Windows install note: npm blocked the `esbuild`/`workerd` postinstall scripts; wrangler still runs (binaries arrive as platform packages).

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
