# Development

## Environment (inspected 2026-11-27)
Node 24.20, npm 12.1, wrangler 4.168.0 (project dep). Windows 11. Docker Desktop 26.1.4 installed, **daemon stopped**. WSL: only the `docker-desktop` distro (no user distro). `cf` CLI not installed (we use wrangler). **`wrangler dev` refuses containers on native Windows** ("use WSL instead"), so a local container run needs a WSL distro (install = owner approval) or a private deploy.

## Pinned versions (`package-lock.json` committed)
agents 0.34.1 · @ai-sdk/openai 4.0.125 (declared 2026-11-28; it was already locked as a peer of workers-ai-provider 4.0.1) · @cloudflare/think 0.24.0 · @cloudflare/computer 0.10.0 (must be 0.10.x for Think's peer) · ai 7.0.183 · @ai-sdk/provider 4.0.39 · zod 4.6.7 · just-bash 3.6.1 (agents optional peer, needed to bundle) · wrangler 4.168.0 · typescript 6.0.3 · @cloudflare/workers-types 5.20261125.1. Claude Code CLI: the harness default (2.1.289), installed in the container at first start; Python libs pinned in `src/runtime/setup.ts`. Native Windows install note: npm blocked the `esbuild`/`workerd` postinstall scripts; wrangler still runs (binaries arrive as platform packages).

## Run locally (no container, no cost)
```
npm ci                                # for a fresh checkout when installation is authorized
cp .dev.vars.example .dev.vars          # MIRA_API_TOKEN only
npm run dev -- --enable-containers=false # Worker, R2 (local), ProjectAgent (Think) work; DocumentAgent cannot (needs a container)
```
Routes (all need `Authorization: Bearer $MIRA_API_TOKEN`; the Worker refuses everything when no token is set):
`PUT /api/files/<name>` (binary -> R2, returns key) · `POST /api/tasks` `{task, instructions, inputs:[{name,key}], asOf?}` -> 202 + record · `GET /api/tasks/<runId>` · `GET /api/tasks/<runId>/artifacts/<name>` (binary download, `x-mira-sha256`) · `POST /api/tasks/<runId>/abort` · `POST /api/project/ask`.
The caller polls `GET /api/tasks/<id>`; polling also nudges staging/collection forward. Long tasks never depend on one HTTP request.

## Run with real containers (needs Linux/WSL+Docker, **or** a private deploy)
Echo path (no model, free of model spend): `MIRA_RUNTIME=echo` (default) and `POST /api/tasks` with `simulateOutput:true`. The echo adapter is run **with the document toolchain setup** (`DOCUMENT_SETUP`), so it exercises container start, apt/pip/npm/fonts/skills install and snapshot time, staging (binary in), an in-container copy, collection (binary out), R2 re-read and hash check, and records a toolchain probe (`toolchainProbe` in the run record: soffice, pdftoppm, python libs, Korean fonts, skills, node/npm, agent user). Because echo settles almost instantly, staging happens after settle in this mode. Setup is per Durable Object, so every new run re-installs the toolchain (see decisions ADR-4; MEASURED 2026-11-27: ~66-70 s on standard-3, not 10-20 min).

## Initial private development provisioning (historical)
The existing `mira-dev` environment does not need these setup steps for the original-document milestone. Provisioning, credential changes and deployments require separate owner authorization.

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

## Local verification and owner previews

Clinical Intelligence uses `npm run test:product` for conversation, approval, Writer handoff and Echo draft retrieval. The `product-discovery.test.mjs` and `product-staging.test.mjs` workerd suites exercise scripted Think and Reader scope. Slice 2's plain-cell, forms-only and mixed verifier fixtures run under `npm run test:unit`, and the shared agent checks run under `npm run test:shim`. These checks establish mechanics. The scoped native Think comparison and the joined specialist Product adapter await owner approval. Make any paid cohort a separate execution decision. [Current checkpoint](research/clinical-intelligence-handoff-2026-12-08.md#slice-2-and-native-capability-checkpoint) · [ADR-80](decisions/adr-080-controlled-template-verification-applicability.md)

The corrected original-document preview passed all seven local owner checks. The production reader and authenticated delivery were subsequently Cloudflare runtime verified. The SIM-DAL recovery acceptance still failed on the omitted typed date. Preserve those records and reuse the verified reader evidence. [Local acceptance](experiments/original-document-owner-test.md#local-acceptance) · [Recovery result](experiments/sim-dal-recovery-results.md)

At Agent-authored Skills baseline `6fb8768`, all ten Studio workspace tests passed under local workerd and the pinned Think SDK. Typecheck, 16 Responses boundary tests, 13 mode and safety tests, both E1 preservation checks and both SIM-DAL evidence manifests passed. Use the existing lockfile dependencies. The workspace tests and next owner preview use a scripted provider and start no document container.

```powershell
npm run typecheck
npm run test:think-responses
npm run test:think-safety
node --test --test-timeout=180000 scripts/think-rt/workspace.test.mjs
npm run verify:e1-evidence
npm run test:e1-preservation
node scripts/think-rt/workspace-preview.mjs --skills
```

Run `npm run test:think-rt` after an SDK change. Start the next owner walkthrough with the Skills preview and its new synthetic note. Live Luna requires separate authorization. The original SIM-DAL runbook preserves the reader preflight and closure procedure. Revisit the preflight only when a concrete change or failure warrants it. [Skills owner procedure](experiments/agent-authored-skills-owner-test.md) · [Historical originals procedure](experiments/original-document-owner-test.md#before-any-live-owner-test) · [Earlier verification](decisions/README.md)

## Dev deploy (done 2026-11-27, owner-authorized, echo only)
`npx wrangler deploy --env dev` -> worker `mira-dev` (https://mira-dev.warwarsn.workers.dev, every route bearer-authed), R2 `mira-files-dev`, secret `MIRA_API_TOKEN` (env dev). No Docker needed: the managed image is built by the platform. Echo-only test routes: `POST /api/echo/<runId>/{state,stop,wake,rerun}` (refused when `MIRA_RUNTIME=claude`). Client: `scripts/cf-echo-test.mjs`. In Git Bash set `MSYS_NO_PATHCONV=1` when passing `/api/...` paths.

## Template snapshot (experiment, default off) and diagnostics
`MIRA_SEED_SETUP=true` enables historical specialist seeding. Fresh specialist runs start from the template DO's setup snapshot (measured 2–14 s instead of 66–172 s). Admin routes require bearer auth. `POST /api/admin/template/build` runs setup via the echo adapter and can consume container compute. `/state` reports the snapshot and `/reset` invalidates it. Echo-only `/corrupt` is a test helper. Setup changes can invalidate a snapshot key. The Think originals reader uses its own prebuilt image. [Originals procedure](experiments/original-document-owner-test.md#before-any-live-owner-test)
`MIRA_TOOL_PROFILE=lean`: also disallow 16 orchestration tools (-19.9k fixed tokens). Default: full tool set.
Echo-only diagnostics (bearer auth, fixed scripts): `POST /api/echo/<runId>/diag/skills`, `/diag/capture[?disallow=A,B]` (real CLI against a localhost stub: no model, no credentials), `/diag/render?name=<staged input>`. Git Bash needs `MSYS_NO_PATHCONV=1`.

Template notes (after the 2026-11-27 fixes): `POST /api/admin/template/state` shows record, workspace record, marker, failure count and the template container's isolation report. `build` is single-flight and rebuilds from scratch when the template is missing, invalid or older than 7 days. A run's `restoration` field is the evidence that a seeded start really restored the template; `seeded: "attempted"` alone is not. The paid route rejects `seedBogus`, `simulateOutput` and any unknown option; fault injection exists only on echo runs (`--seed-bogus`, `/api/admin/template/corrupt?mode=id|age`). Echo diagnostics now include `/diag/isolation`.

## Prebuilt agent images (owner decision 2026-12-03; default off)
Writer/Revision and Judge containers can start from digest-pinned images through the SDK's custom-image route (`image: { kind: "custom", image }`, agents@0.34.1) instead of installing the toolchain at every fresh per-run container (measured 53–139 s of setup and provisioning). One fresh container per run, egress, authorization, budgets and Skill restrictions are unchanged; seeding, pre-warming and reuse stay off. `src/runtime/agent.Dockerfile` bakes what `DOCUMENT_SETUP` installs (same apt and pip lists and docx version, Claude Code 2.1.289, the anthropics/skills commit) plus the SDK's own bundled daemon as entrypoint. Target `writer` has every task Skill and target `judge` only `document-review`. The build context (`npm run image:prepare` → `runs/agent-image/context`) holds only package lists, the daemon, task Skills and a manifest: no credentials, no case data.

Task Skills are baked per role, and a run refuses before its container starts when the deployment's declared Skills digest (`MIRA_AGENT_IMAGE_SKILLS`) differs from the code's. Editing a task Skill therefore means `image:prepare`, a rebuild of both images and a redeploy (about the cost of one fresh setup). Installing task Skills at start through `exec` instead would avoid the rebuild, but it is another moving part on every run, and today Skills change rarely, so the simpler option was kept. At staging, the run records the container's image and the baked `/opt/mira-image.json` (`agentImage` in the run record) and stops if either does not match.

Build and push (owner, on a Linux x86-64 Docker builder; PowerShell):
```powershell
npm run image:prepare          # prints MIRA_AGENT_IMAGE_SKILLS for the vars below
$revision = git rev-parse --short HEAD
docker build --platform linux/amd64 --file src/runtime/agent.Dockerfile --target writer --tag "mira-agent-writer:$revision" runs/agent-image/context
docker build --platform linux/amd64 --file src/runtime/agent.Dockerfile --target judge --tag "mira-agent-judge:$revision" runs/agent-image/context
npm exec -- wrangler containers push "mira-agent-writer:$revision"
npm exec -- wrangler containers push "mira-agent-judge:$revision"
docker image inspect --format '{{join .RepoDigests "\n"}}' "registry.cloudflare.com/<account>/mira-agent-writer:$revision"
docker image inspect --format '{{join .RepoDigests "\n"}}' "registry.cloudflare.com/<account>/mira-agent-judge:$revision"
```
**Image rollout (verified 2026-12-03).** `npm run mode:echo` deploys with `--containers-rollout=none`, which does NOT register a changed image map: runs are then refused with "no writer image is configured" (fail-closed). After adding or changing an image entry, deploy once WITH the container rollout, using the echo vars: `npx wrangler deploy --env dev` plus each `--var` from `modeVars("echo")` (`scripts/lib/mode-vars.mjs`), then `npm run mode:status` to confirm the version. Later echo deploys can skip the rollout again.

Then, in `env.dev`, add `"writer"` and `"judge"` beside `"reader"` in `containers[].images` as `{ "image": "registry.cloudflare.com/<account>/mira-agent-<role>@sha256:<digest>" }`, and set the vars `MIRA_AGENT_IMAGES: "prebuilt"` and `MIRA_AGENT_IMAGE_SKILLS` (the printed JSON). The image map travels with the Worker version and does not restart running containers (Cloudflare scheduling-policy docs); register it with the rollout deploy above, not the normal echo deploy. A run whose image is not exposed is refused, not run on the managed setup. Size: an image may not exceed the instance disk (the harness starts `standard-1`, 8 GB; the reader uses `standard-3`), and the account holds 50 GB of images in total. Remove the var to return to the managed setup. Qualifications: the images match the managed route by package list, not by base: `cloudflare/debian-trixie` could not be resolved to a digest, so they use the reader's pinned `debian:trixie-slim` with checksum-pinned Node 24.22.1, and its Node and base packages may differ. Debian packages are unpinned, as in the setup route; the pushed digest is the reproducible identity. `skillsMatch` trusts the baked manifest; it does not hash the installed files, so the deployed `/diag/skills` listing is the role-isolation evidence (the build also fails if a Judge image holds a Writer task Skill). The `startup` breakdown in a run's view (provisioning, preset install, setup, readiness, staging) is the before/after measure: a prebuilt run has no setup log, so its setup fields are null.

## Routine test selection (development-loop decision 2026-12-03)
`npm run test:affected` lists the suites a working-tree change affects (`-- --run` runs them in parallel and reports every failure; `--serial` stops at the first; `think-rt` and `check` share one serial lane; an ALL selection includes `check`); `npm run test:dev-loop` checks the container-script argument contract, startup timing and the prebuilt-image evidence. Routine work runs the affected suites, batches fixes before a deploy and reruns only failed scenarios; an expectation found wrong is corrected from retained evidence, not by rerunning. Milestones and releases still run everything.

## Document Studio (private development UI)

Start with the [Skills owner preview](experiments/agent-authored-skills-owner-test.md). The [originals runbook](experiments/original-document-owner-test.md) and [prepared-source runbook](experiments/clinical-workspace-owner-test.md) preserve earlier workflows. Think profiles and the optional Claude specialist have distinct activation gates. The [handoff](handoff.md#baseline-and-deployment) records the latest verified deployment and the local implementation baseline.

### Optional Claude specialist
**URL:** https://mira-dev.warwarsn.workers.dev/ (the page is public static code with no secret; everything behind it needs the token).
**Login.** Use the current environment's authorized Studio credential. The Studio and admin credentials grant different route scopes, covered by `npm run test:studio-auth`. The legacy personal `mira-dev` token paths are tracked in Git and covered by the separate [credential and browser-profile workstream](limitations.md#development-credential-and-browser-profile-exposure).
**Using it (Korean UI):** create a case -> tick the synthetic-data acknowledgement (required again for every upload batch, enforced by the server, recorded with a timestamp) -> upload documents (mark one as the blank template; evidence for revisions is marked separately) -> pick a task or write a custom request -> start. The page shows runtime (Echo or Live AI), whether paid execution is on, models, tool profile, per-run and per-case budget estimates, elapsed time, estimated and CLI-reported cost, artifacts (download, PDF/image/text preview, SHA-256), the automatic document verification, and the Judge findings with the CRA-confirmation list. From a finished run you can request a Judge review; from Judge findings you select findings to apply or reject, add notes or evidence, and request a revision (a new run; every version stays).
**Paid specialist mode.** Only an owner-authorized operator can enable an approved profile. The Studio cannot change the mode. Restore echo after an experiment using its runbook and verify the exact restored version twice. Every paid task requires explicit confirmation in Studio.
**Budget (estimates, not hard caps):** per run $1.00, per case $2.00, minimum $0.25 to start, set by deployment variables (`MIRA_BUDGET_*`) and enforced server-side: one small Durable Object per case serializes reservations, failed/aborted runs count, unreadable usage blocks further paid starts, and a durable guard job aborts a run at its estimated limit or fails closed when usage cannot be read (an in-flight request can overshoot; the Anthropic credit balance remains the only hard cap).
**Tests (no model, no cost):** `npm run test:studio-auth`, `npm run test:studio-e2e` (needs `MIRA_BASE`, `IN_DIR` with synthetic DOCX files), `POST /api/admin/selftest` (simulated-usage ledger/guard tests).
**Blind Judge case:** `npm run blind-case:prepare` creates a protected case from the 14 original E1 files and the preserved Gate 2 run after verifying its three artifacts against `runs/gate2-baseline.sha256`. After a Judge run: `npm run judge:contamination -- judge-<uuid>` (reads the run's session log and fails if the Judge used or read any writer task Skill).
**Operator-only deletion.** `POST /api/admin/case-purge` with the admin token and `{"caseId":"case-...","confirm":"case-..."}` covers the case ledger, specialist records, `runs/<id>/`, `studio/<case>/` uploads and the index entry. Protected baselines are refused. Think conversation state is outside this purge path. [Retention limitation](limitations.md)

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
4. `POST /api/admin/reconcile` (admin token) with `{"caseId","runId","costUsd","reason","evidence"}`; reason and evidence are mandatory JSON strings (at least 10 characters each; other types are refused with 400, ADR-65). Studio Writer, Judge and Revision bookings are accepted; Product cases use `/api/admin/product/recovery` (Writer and Think only). The response is the audit record: who (operator), when, reason, evidence, previous and resulting accounting state; it is also stored with the run in the case ledger.
   Pilot experiment utility and transcription entries (`util-<uuid>`, `stt-<uuid>`: lightweight organization calls and audio transcription) use `POST /api/admin/product/utility-recovery` with `{"runId","costUsd","reason","evidence"}`. Look up the real spend in the AI Gateway or Workers AI logs by the `run_id` metadata. An entry that is still open (no outcome recorded) is refused because it may be running.
   **company-test (owner, 2026-12-11):** unknown spend is recorded as unknown and does not block later paid starts (`unknownSpendAdmits`, `src/studio/limits.ts`). Reconciliation is optional, for the report afterwards. Unknown entries still count their whole reservation against the cap. Every other environment keeps the strict block.
5. Repeating the same amount is a no-op; a different amount for an already reconciled run, a run with nothing unresolved, and imported baselines are refused. Late usage reports can never lower a recorded spend; only an operator reconciliation can.
Use the least invasive option: do not delete runs or edit storage.

**Backlog (recorded, not implemented):** the Studio case list reads at most 200 R2 index objects without a cursor; before a deployment can exceed about 100 cases, page with the cursor or keep the index in one Durable Object.

## Portability, Python and line endings (2026-11-28)
- **Python:** the local tests need a real Python 3 (standard library only; verified with 3.11.9). `scripts/lib/python.mjs` searches `MIRA_PYTHON`, `python3`, `python`, `py -3` and errors if none works (a missing interpreter is never a skipped test). On Windows `python3` is usually the Microsoft Store stub, which prints "Python" and runs nothing; `verify-docx.py` now runs its validator with `sys.executable`, so no `python3` name is needed. In the container image `python3` is the real interpreter.
- **Line endings:** `.gitattributes` pins LF for `skills/`, `src/`, `scripts/`, `evals/`, `docs/experiments|reviews/`, `*.py`, `*.sh` (Skill front matter parsing, text bundled into the Worker and freeze hashes depend on it). It is not a repository-wide normalization and stores no new content. A checkout made before this file existed keeps CRLF until refreshed: with a clean tree run `git ls-files --eol skills src scripts evals docs/experiments docs/reviews | grep "w/crlf"`, then for each listed path delete and `git checkout -- <path>` (or re-clone).
- **Evidence:** the historical run evidence under `runs/` (including `runs/think-feasibility/`) has been tracked in Git since `80d225c` (2026-12-04); only `runs/sim-wren/` is git-ignored. `.gitattributes` marks the frozen evidence directories `-text`, so Git stores and checks them out byte-for-byte whatever `core.autocrlf` says ([recovery record](experiments/evidence-byte-recovery.md)). Copy untracked evidence byte-for-byte (zip, `robocopy`, `rsync`; never through a text-converting tool) and run `npm run verify:e1-evidence` (hashes in `docs/experiments/e1-evidence.sha256`), then `npm run test:e1-preservation`.

## Luna route development status and offline commands

The tested Responses API path is Cloudflare runtime verified and paid model verified. The owner accepted the three-request compatibility smoke as a CONDITIONAL PASS (ADR-23). The per-call Gateway pricing match and outstanding credential-source limitation are recorded in the [closure](experiments/luna-compat-results.md). Use the [E1-L protocol](experiments/e1l-proposed.md) for independent authoring and the freeze procedure. Until separately authorized, use public synthetic inputs for offline runner checks.

Independent E1-L closed as FAIL on lookup accuracy. Use `evals/think-routing/e1l-followup.dev.json` for public development and the [E1-L closure](experiments/e1l-results.md) for the fresh confirmation proposal. The separate [E2 conversion plan](experiments/e2-conversion-investigation.md) requires its own authorization.

`npm run test:think-responses` (usage fields, pricing, stream parsing, outbound-request check) · `npm run test:luna-compat` (the real `agents`/`@ai-sdk/openai` request shape with a fake binding) · `npm run test:think-rt` (real Think SDK in workerd; `luna.test.mjs` uses a fake gateway `fetch`, the older files a fake Workers AI `run`) · `npm run test:think-safety` (mode variables and post-deploy assertions, including `--model openai/gpt-6-luna --byok-alias <name>`). Owner-operated, NOT run here: `npm run mode:think -- --confirm --experiment <id> --cap-usd <n> --model openai/gpt-6-luna --byok-alias <name>`.

## Phase 2 first increment: commands
- `npm run test:utilities` (Document Timeline core, XLSX exporter, extraction validation, workbook mapping, ledger roles, contracts, routing scorer) and `npm run test:utility-shim` (Studio API + shared start function + real CaseLedger under stubs). No model, no network.
- Deployed echo: `npm run test:integration-utility` (needs `MIRA_BASE`, `IN_DIR`). The utility card in the Studio lists utilities from `/api/studio/utilities`; a run is recorded in the case ledger with role `utility`.
- Think v0 (billed Workers AI) is OFF by default: `npm run mode:think -- --confirm` enables only Think (needs the AI binding and an approved plan, `docs/phase2-experiment-plan.md`); `npm run mode:echo` restores. `node scripts/think-feasibility.mjs --dry` validates the 40-utterance development set without any call.

## Product Foundation slice 1 (local; not deployed)

- **Test:** `npm run test:product`: the real Worker entry, product API, Organization and Directory stores, CaseLedger and case engine under the shim, with `node:sqlite` for Durable Object SQL, a Map for R2, a real RS256 Access token signer and stubbed Think/Writer. No model, no network.
- **Configuration (per environment, none set yet):** `MIRA_ACCESS_TEAM_DOMAIN` (`<team>.cloudflareaccess.com`) and `MIRA_ACCESS_AUD` (the Access application's AUD tag). Unset: every `/api/app/*` request is refused with 503; there is no other sign-in path. `MIRA_EXECUTION_POLICY=per-role` switches from the legacy Think/Writer coexistence gate to independent gates; unset keeps the deployed behaviour.
- **Access application (owner action):** protect `/app` and `/api/app/*` on the Worker hostname with a Cloudflare Access application; Studio (`/`, `/api/studio/*`) and admin routes keep their own tokens and are not part of it.
- **Deploy note (not authorized yet):** the next deploy carries migration `v3` (`Directory`, `OrganizationStore`, new SQLite classes). It adds classes only; existing Durable Objects are untouched. The OrganizationStore's own SQLite schema is at v5 (v2 added `usage.recorded_version`, no longer written since `16e88bf`; v3 adds `invitations.expires_at`; v4 removes stale grants; v5 adds `conversations.exec_gen`, ADR-64) and migrates on first use. Full steps: [deployment checklist](deployment-checklist.md).
- **Full product workflow in a deployment** needs Think on (`mode:think --workspace`, optionally `--originals` for the product reader) and `MIRA_EXECUTION_POLICY=per-role`; under the legacy policy a Writer start is refused while Think is enabled. Both need separate authorization.
- **Bootstrap (operator, admin token; grants no content access):** `POST /api/admin/product/institutions {name,country}`, `POST /api/admin/product/orgs {name,ownerEmail}` → the owner accepts the invitation at `/app` after signing in with exactly that email.

## Product contract invariants (ADR-64)

Review checklist for any change to Product routes, agents, ledgers, the reader or deployment scripts ([architecture](architecture.md#product-foundation-approved-2026-12-04-slice-1-implemented-closure-corrections-adr-63-pending-targeted-verification), [report](research/product-foundation-slice-1-residual-corrections-2026-12-04.md)):

1. **Before the first irreversible step,** validate the target's ownership, identity, role and the input against the authoritative record. A wrong target or invalid input writes nothing (I-1).
2. **After every external I/O** (R2, RPC, container) and before crossing a boundary, re-decide authorization. An admitted Writer run carries its `execGen` (I-2).
3. **Bound every external call made by enforcement code** with `within()` and `LIFECYCLE_TIMING`. Never put a lookup in front of spending or deadline protection. State what happens when the call never answers (I-3).
4. **Merge guard and lifecycle state** into what is stored (`#patchGuard`). Never write back a snapshot read before an await (I-4).
5. **Canonicalize amounts once** (`ledger-core` `round`). Claim binding decisions after the last await, in one synchronous conditional write; a loser mutates nothing (I-5).
6. **Audit what happened,** using identities returned by the operation (I-6).
7. **Derive execution settings only through `writerSettings()`,** and refuse mismatches (I-7).
8. **Treat absent, unreadable or unbound evidence as unknown** (I-8).

**Proving a fix.** Write a test that fails on the old tree:
- extract it with `git archive <rev> src skills scripts | tar -x -C .wrangler/head-src`;
- copy the new test in and run it in the foreground (`MIRA_SRC_ROOT` for the shim);
- then remove the directory.

Use deterministic holds, not timing: test-only seams in `scripts/think-rt/entry.ts` (`view-hold`, `reconcile-fail`, `FakeOrganization`) and the shim's `__harness` gates.

## Fresh environment in another Cloudflare account (portability inventory)

ADR-60: a company-owned account gets a **fresh deployment**; historical Studio state is not migrated automatically, and existing development resources and evidence are preserved. Nothing below is authorized until separately approved. Application code and the product domain model contain no account, gateway, resource, domain or Access identifiers; everything account-specific is Wrangler configuration, variables or secrets.

| Resource | Where it is configured | Recreate in the new account |
| --- | --- | --- |
| Worker (`mira`, `mira-dev`; future staging/production as separate `env` blocks) | `wrangler.jsonc` `name`, `env.*` | Deploy the same code with a new `env` block per environment |
| Durable Object classes `ProjectAgent`, `DocumentAgent`, `CaseLedger`, `Directory`, `OrganizationStore` | `wrangler.jsonc` bindings and migrations `v1`–`v3` | Created by the first deploy (fresh namespaces, empty state) |
| R2 bucket (`mira-files`, `mira-files-dev`) | `r2_buckets` | Create a new bucket per environment; no public access |
| Containers: `DocumentAgent` with reader, writer, judge images | `containers[].images` (registry paths currently contain the **current account ID**) | Rebuild and push the digest-pinned images to the new account's registry (`npm run image:prepare` flow), then update the image references and `MIRA_AGENT_IMAGE_SKILLS` |
| Workers AI | `ai` binding | Same binding; billing follows the account |
| AI Gateway (BYOK) | secrets `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN`; `MIRA_BYOK_ALIAS`, `MIRA_THINK_BYOK_ALIAS` | Create the gateway, store provider keys in it, set the secrets per environment, re-attest ([standing attestation](#standing-mira-dev-ai-gateway-attestation) applies to `mira-dev` only) |
| Cloudflare Access application (product) | `MIRA_ACCESS_TEAM_DOMAIN`, `MIRA_ACCESS_AUD` | Create the Zero Trust team and an application for `/app` and `/api/app/*`; set the two variables |
| Tokens | secrets `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN` | Generate new values per environment (never reuse the current ones) |
| Version metadata, observability | `version_metadata`, `observability` | Same configuration |
| Think experiment envelope and budgets | `MIRA_THINK_*`, `MIRA_BUDGET_*` vars | Set per environment |

**Identity across the move.** Mira user and organization IDs are internal and survive any provider change. A directory identity binding records the Access issuer (`https://<team>.cloudflareaccess.com`) and subject; a new Access team means users bind again by accepting invitations (fresh deployment), or, if records are ever migrated, by an explicit, audited rebinding step (not built).

## Safe updates while users are active (operational requirements)

ADR-61. Platform facts reviewed in the Cloudflare documentation on 2026-12-04 ([Durable Objects code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/), [Durable Object lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/), [Container rollouts](https://developers.cloudflare.com/containers/configuration/rollouts/), [Container image management](https://developers.cloudflare.com/containers/guides/image-management/)):

- **Deferred Durable Object updates (default).** A deploy completes immediately. An active Durable Object may keep running its previous code until it hibernates or `max_delay` (default 300 s; configurable 0–86,400 s via `durable_objects.code_update_strategy`, or per deploy with `--durable-objects-code-update-mode`) expires, then resets. Deferral is best effort; runtime updates restart objects regardless. A new Worker version can therefore call a Durable Object still on the previous version: RPC and stored shapes must be forward and backward compatible.
- **On reset**, in-flight requests that touch storage are stopped; the constructor runs again. Mira's run lifecycle already persists its state in storage and resumes from guard jobs (F1 work), but a reset **during a running Writer/Judge/Revision run caused by a deploy** has not been exercised as a scenario. Until it is, treat a deploy during active runs as a possible interruption that the guard and settlement paths must resolve (runs can last up to `MIRA_RUN_DEADLINE_MIN`, 30 min, far beyond the 300 s deferral).
- **Containers.** `DocumentAgent` containers use the `durable_object` scheduling policy: there is no application-wide rollout; a running container keeps the image it started with, and a changed image map applies only when a container next starts. `--containers-rollout=none` skips registering a changed image map (verified 2026-12-03), so Worker-only deploys use it (`npm run mode:echo`) and image changes need the separate rollout deploy described in [Prebuilt agent images](#prebuilt-agent-images-owner-decision-2026-12-03-default-off).
- **`wrangler deploy` is not transactional**: the Worker is live before image and rollout steps run.

**Procedure for a runtime-affecting production deployment (when production exists; not authorized now):**
1. Confirm compatibility: the new code reads every stored record shape and RPC call of the running version, and the old code can read anything the new version writes during the overlap (additive schema changes only).
2. Drain: refuse new AI executions (Think turns and Writer, Judge, Revision starts) while existing runs finish and settle. **Not built yet** (ADR-61 §6): today the equivalent is an echo/off configuration deploy, which also changes the execution mode and is therefore not a true drain.
3. Wait until no run is active (run records terminal; ledgers settled or explicitly uncertain).
4. Deploy (Worker-only changes with `--containers-rollout=none`; image changes with the rollout deploy). Record the new version; runs record it themselves at start (`deployment.workerVersionId`, Think `config.deployment`) and at their end (`settledWorkerVersionId`, Think `settled_version`).
5. Verify with `mode:status` and a synthetic run, then reopen admissions.

**Rollback.** `wrangler rollback` restores Worker code only. Durable Object storage, applied migrations (for example `v3`'s new classes and each store's SQLite schema version), R2 objects and ledgers are not reverted. Before any migration that a previous version could not read, the rollback path must be decided in advance; a rollback across a class-adding migration such as `v3` leaves the new namespaces and their data in place.
