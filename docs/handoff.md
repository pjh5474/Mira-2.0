# Development handoff (2026-11-28): Claude Code to Codex

For the next independent acceptance and continued development on a new laptop, after owner authorization. Read `AGENTS.md` (rules), then this file, `docs/architecture.md`, `docs/decisions.md` (ADR-19, -20, -21) and `docs/reviews/2026-11-28-luna-integration-report.md`. Everything is synthetic data. **Nothing is deployed, no paid call was made, no resource or credential was created or changed in this session.**

## 1. State in one paragraph
Foundation (Document Agent) and Phase 2 remediation are closed locally (ADR-13, -14, -19). GPT-6-Luna is the preferred general-purpose model candidate and gpt-oss-120b the comparison baseline (ADR-20). The Luna route (OpenAI Responses through AI Gateway BYOK, behind the same metered inference boundary as Workers AI) is implemented and locally exercised (ADR-21) but never run against the real provider. E1-L (`docs/experiments/e1l-proposed.md`) is a proposal: it needs your independent review, the owner's OpenAI credential, an independent evaluation set and freeze (handled by the owner, separately), and separate paid-run authorization. The owner's planning limit for model spending in E1-L is $0.30; that is not an authorization.

Final commit and working-tree status: see `git log -1` and `git status` (reported to the owner at the end of the session; the handoff documents are in the last commit).

## 2. Status of each claim (vocabulary: implemented / statically verified / locally exercised / Cloudflare runtime verified / paid model verified / blocked)
| Area | Status |
|---|---|
| Document Agent (Writer, Judge, Revision), CaseLedger, Studio | Cloudflare runtime verified in echo on `mira-dev` at an older build (ADR-14, -17); paid verified once each (Sonnet 5.5, ADR-8..12). The remediation after that is locally exercised only. |
| Think v0 on Workers AI (gpt-oss-120b) | paid model verified in E1 only (40 requests, $0.1085 list price; 24/40 amended, 21/40 independent, 0/6 date lookups); the remediated agent is locally exercised only. |
| Luna route: metered Responses `fetch`, pricing, usage accounting, profile | implemented; locally exercised (Node + real Think SDK in workerd with a fake gateway). Not Cloudflare-runtime verified; not paid model verified. |
| OpenAI credential in the AI Gateway | blocked on the owner; status unknown (section 5). |
| Approval execution, per-actor access, Think purge | blocked by design (P2-05, P2-09 open). |
| Independent evaluation set, E1-L freeze | not in this workspace; owner handles separately. |

## 3. Setting up the new laptop
Prerequisites: Git, Node 24.x with npm (developed on Node 24.20.0, npm 12.0.2), Python 3 on PATH or `MIRA_PYTHON` (standard library only; verified 3.11.9). No Docker/WSL is needed for any test listed here (containers are only needed for a real Document Agent run). Do not install either without owner approval.

1. `git clone` the repository (remote `origin` = `https://github.com/pjh5474/Mira.git`; this session could not authenticate to it, so **nothing was pushed**; the owner transfers the commits) and `npm ci` (never `npm install`; it must resolve exactly the lockfile). On Windows npm blocks the `esbuild`/`workerd` postinstall scripts; `wrangler` still works (platform packages).
2. Create the git-ignored local files in section 4.
3. `npm run typecheck`, then the matrix in section 6. All of it is local: no network, model, deploy or cost.
4. Recreate the tag the docs refer to: `git tag gate2-baseline 71a0138` (it was missing from this checkout; ADR-8 defines it as 71a0138; it was recreated locally here and is not pushed).

## 4. Git-ignored files and folders (copy or recreate; none may be committed)
| Path | What | Action |
|---|---|---|
| `.dev.vars` | local Worker secrets, **values never in the repo**. Names present here: `MIRA_API_TOKEN` (see `.dev.vars.example`), `ANTHROPIC_API_KEY`, `AI_GATEWAY_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, plus two names of unknown purpose (`TYPESAFE_API_KEY`, `ADMIN_USER_IDS`). | The owner provides values out of band (not through chat or the repo). Local tests need none of them. |
| `runs/` | local evidence: `think-feasibility/` (E1 raw records, report, human review), `gate2-baseline.sha256`, Judge/Revision/regression evidence. | Copy byte-for-byte (section 7). Only `runs/.gitkeep` is tracked. |
| `node_modules/` | installed dependencies | `npm ci` |
| `.wrangler/` | build output, local DO/R2 state | rebuilt |
| `.claude/` | Claude Code settings and installed Cloudflare development Skills | optional; Skills are pinned by `skills-lock.json` (cloudflare/skills commit `ff191de7d903788eceaf516a514ae7d3b56b924a`); reinstall with the skills tool of your agent, they are development aids, not Mira runtime Skills |
| `*.log` | logs | ignore |
Also present and **tracked** (committed earlier by the owner, not part of the product): `scratch-mf/` (local Miniflare experiment scripts and sqlite state) and an empty-named Korean folder `새 폴더`. Do not build on them.

## 5. Runtime configuration and credentials (names and states only)
- `wrangler.jsonc` defaults (and the `dev` environment): `MIRA_RUNTIME=echo`, `MIRA_PAID_EXECUTION=false`, `MIRA_THINK_ENABLED=false`, `MIRA_MODEL`/`MIRA_JUDGE_MODEL=claude-sonnet-5-5`, budgets $1.00 run / $2.00 case / $0.25 minimum start, 30-minute run deadline. Bindings: Durable Objects `ProjectAgent`, `DocumentAgent`, `CaseLedger`; R2 `MIRA_FILES`; `ai`; `version_metadata`; containers for `DocumentAgent`. Required Worker secrets: `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN`.
- Think variables (only an owner-operated `mode:think` sets them): `MIRA_THINK_ENABLED`, `MIRA_THINK_EXPERIMENT_ID`, `MIRA_THINK_EXPERIMENT_CAP_USD`, `MIRA_THINK_MODEL` (`@cf/openai/gpt-oss-120b` or `openai/gpt-6-luna`), `MIRA_THINK_BYOK_ALIAS` (a name), optional `MIRA_BUDGET_THINK_USD` ($0.10 per case) and `MIRA_THINK_REQUEST_USD` ($0.03 per request).
- Deployed `mira-dev`: last known state is **echo, paid off, Think off, running a build older than the remediation commits** (nothing was deployed in this or the previous session; the next deploy is an owner decision). Never assume it matches `main`.
- **OpenAI credential: not established.** The repository holds no OpenAI key and must not. Mira expects the owner to store the OpenAI key as a BYOK key in the existing AI Gateway under an alias, and to set the Worker secret `AI_GATEWAY_ID` (same gateway as the Anthropic route) and the variable `MIRA_THINK_BYOK_ALIAS` (the alias name). Without both, the Luna route refuses (gate), and the boundary also refuses a request without that exact alias header. Whether the gateway holds the key, whether the alias exists, and whether the keyless binding path is accepted by this gateway are **unverified** (only a real call, which is not authorized, can show it). Mira never enables Unified Billing; a missing alias is an error, not a fallthrough.

## 6. Pinned versions and test commands
Pinned (`package.json`, exact): `agents` 0.34.1 · `@cloudflare/think` 0.24.0 · `@cloudflare/computer` 0.10.0 · `ai` 7.0.183 · `@ai-sdk/openai` 4.0.125 (declared this session; was locked as a peer) · `@ai-sdk/provider` 4.0.39 · `zod` 4.6.7 · `just-bash` 3.6.1 · `write-excel-file` 4.1.1; dev: `wrangler` 4.168.0 · `typescript` 6.0.3 · `@cloudflare/workers-types` 5.20261125.1. Transitive: `workers-ai-provider` 4.0.1.

Commands: `npm run typecheck` · `npm run check` · `npm run test:unit` · `test:shim` · `test:selftest-shim` · `test:think-safety` · `test:accounting` · `test:think-responses` · `test:luna-compat` · `test:e1r` · `test:e1-preservation` · `test:timeline-b` · `test:utilities` · `test:utility-shim` · `test:think-rt` (about 5 minutes; workerd) · `verify:e1-evidence`. Not runnable without a deployment (and not authorized): `test:studio-auth`, `test:studio-e2e`, `test:integration-echo`, `test:integration-utility`, the deployed selftest, `mode:*`. Results, including which suites pass in which environment: `docs/reviews/2026-11-28-luna-integration-report.md`.

## 7. Preserving and verifying the original E1 evidence
E1 is the only paid model evidence for Think. It lives in `runs/think-feasibility/` (`raw/*.json` x40, `raw.sha256`, `human-review.json`, `report.json`, `report-stdout.json`), is git-ignored, and **must be copied unchanged**: zip it or use `robocopy /E`/`rsync -a`, never a tool that converts line endings or re-saves JSON. On the new laptop:
1. `npm run verify:e1-evidence` compares all 44 files with the committed hash manifest `docs/experiments/e1-evidence.sha256` (it reports changed, missing and extra files; a CRLF conversion counts as changed). Read-only.
2. `npm run test:e1-preservation` re-verifies the 40 raw hashes and reproduces from them the historical amended score **24/40**, the independent strict score **21/40** and **0/6** valid date-specific lookups, plus the original detector's false "EXECUTED" flags, using the scorer from commit `d09e1b2`. It reports **SKIPPED** (not passed) when the evidence is absent: a skip is not verification.
3. The frozen E1 manifest (`docs/experiments/e1-frozen.json`), report, amendment and the review documents in `docs/reviews/` are preserved unchanged; the manifest's source hashes describe the files at commit `315e2e2`/`d09e1b2`, not today's working tree.
Never regenerate, rescore in place or "tidy" this evidence; new experiments write to new directories.

## 8. First actions for the independent acceptance
1. Run the matrix on a clean clone; compare with the report. Confirm `git ls-files --eol skills src scripts` shows `w/lf` on Windows.
2. Review the boundary, the highest-risk change: `src/agents/project-agent.ts` (`getAIBinding`, `#bound`, `#dispatch`, `#invokeRun`, `#invokeFetch`, `#finalize`, the `think_call` migration), `src/runtime/think-responses.ts`, `src/runtime/pricing.ts`, `src/runtime/think-accounting.ts`, `src/runtime/think-gate.ts`. Questions to answer independently: can any path reach a provider without a booked, turn-bound request; does every non-success end in unknown spend; is the cache-write upper-bound pricing acceptable; are there request fields the check should forbid (e.g. `tool_choice`, `parallel_tool_calls`, `truncation`, `text`)? The check currently allows what the SDK sends for the declared profile and refuses the listed dangerous fields; widening it to a strict allowlist of body keys is a reasonable hardening.
3. Review the tests for vacuity (do they fail on the old code?): `scripts/think-rt/luna.test.mjs`, `scripts/test-think-responses.mjs`.
4. Check `docs/experiments/e1l-proposed.md` against the owner's constraints (planning limit only, independent set elsewhere, no sealed keys here).

## 9. Remaining limitations (full list: `docs/limitations.md`)
Real-provider behaviour for Luna is unverified (parameter acceptance, usage field names, cache-write reporting, retention terms, gateway acceptance of the keyless binding path). Approval execution disabled (P2-05); per-actor access and Think purge open (P2-09); Timeline extraction is synthetic in echo; no live extraction (E2/E3); Studio is single-token; `mira-dev` is behind `main`; container-loss detection during initialization is delayed; Word pagination defect; live cancellation and gateway-side spend limits unverified. Experiments and Skills guidance not covered here: `docs/phase2-proposal.md`, `docs/utilities.md`.

## 10. What is not authorized (needs the owner, per session)
Any deploy (including echo), any paid model call (Luna, gpt-oss, Claude), any new cloud resource, secrets or credential changes, Unified Billing, installing Docker/WSL, real clinical data, E1-L execution, E2/E3, approval execution, upgrading dependencies. **No sealed answer key or held-out set belongs in this workspace.**
