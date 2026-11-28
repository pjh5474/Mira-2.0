# Development handoff (2026-11-28): E1-L preparation

Read `AGENTS.md`, this handoff, `docs/architecture.md` and ADRs 19–25 in `docs/decisions.md`. The completed Luna smoke used synthetic data only.

## 1. State in one paragraph
Foundation and Phase 2 remediation are closed locally. The tested Luna Responses route is Cloudflare runtime verified and paid model verified with a CONDITIONAL PASS. Independent E1-L officially failed the lookup gate at 16/18. Luna remains the preferred Project Agent model, with GPT-OSS-120B optional. See the [E1-L closure and confirmation proposal](experiments/e1l-results.md) and the separate [E2 conversion plan](experiments/e2-conversion-investigation.md).

The first live demonstration used the Timeline implementation from `f693ed1`. It staged a draft and then failed at the estimated-input guard before final reply. Both ledgers settled, the original workbook was recovered from private R2, and echo restoration was verified. See the [first live result](experiments/think-timeline-first-live-results.md) and [runbook](experiments/think-timeline-demo.md). ADR-24 separates emergency intake shutdown from financial closure; the emergency deployment path remains unexercised. ADR-25 records local routing guidance changes. Check `git log -1` and `git status` on resumption.

The accepted end-to-end FAIL is preserved. The [engineering confirmation](experiments/think-timeline-engineering-confirmation.md) passed on the same synthetic task. It delivered the workbook and final reply through Studio and restored echo.

The private clinical workspace is implemented and locally exercised with SIM-HARBOR and a fake Responses provider. A loopback preview and the synthetic documents are ready for owner testing. Live activation requires separate authorization. [Owner procedure](experiments/clinical-workspace-owner-test.md)

The authorized SIM-HARBOR owner test is closed. Both Luna turns answered and settled in both ledgers. The original tracker remains downloadable after verified echo restoration. Studio fidelity and reading uploaded originals are the next priorities. [Owner-test closure and plan](experiments/clinical-workspace-owner-test-results.md)

The original-document milestone is implemented, with a scripted SIM-DAL local workflow and a separately gated reader path. The live environment remains in echo. [Local owner procedure and limitations](experiments/original-document-owner-test.md)

## 2. Status of each claim (vocabulary: implemented / statically verified / locally exercised / Cloudflare runtime verified / paid model verified / blocked)
| Area | Status |
|---|---|
| Document Agent (Writer, Judge, Revision), CaseLedger, Studio | Cloudflare runtime verified in echo on `mira-dev` at an older build (ADR-14, -17); paid verified once each (Sonnet 5.5, ADR-8..12). The remediation after that is locally exercised only. |
| Think v0 on Workers AI (gpt-oss-120b) | paid model verified in E1 only (40 requests, $0.1085 list price; 24/40 amended, 21/40 independent, 0/6 date lookups); the remediated agent is locally exercised only. |
| Luna Responses route | Cloudflare runtime verified and paid model verified on three synthetic requests, thirteen completed calls (ADR-23). |
| Think-only Timeline | Cloudflare runtime verified for successful Studio delivery and restoration in the engineering confirmation. Eight confirmation calls are paid model verified. Partial publication after a pre-dispatch capacity refusal is locally exercised. |
| OpenAI credential | The standing owner attestation covers the existing Gateway and OpenAI BYOK alias `default`. Reopen only on concrete evidence of change, failure or mismatch. [Operating rule](development.md#standing-mira-dev-ai-gateway-attestation) |
| Approval execution, per-actor access, Think purge | blocked by design (P2-05, P2-09 open). |
| E1-L integrity controls | implemented, statically verified and locally exercised. Reporter verdicts and exit codes passed offline tests. |
| Independent E1-L | Complete, official FAIL. Confidential evidence remains with the owner. A fresh confirmation requires a new set, freeze and separate authorization. |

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
| `runs/` | local evidence: `think-feasibility/` (E1 raw records, report, human review), `luna-compat-01/` (completed compatibility smoke), `gate2-baseline.sha256`, Judge/Revision/regression evidence. | Copy byte-for-byte (section 7). Only `runs/.gitkeep` is tracked. |
| `node_modules/` | installed dependencies | `npm ci` |
| `.wrangler/` | build output, local DO/R2 state | rebuilt |
| `.claude/` | Claude Code settings and installed Cloudflare development Skills | optional; Skills are pinned by `skills-lock.json` (cloudflare/skills commit `ff191de7d903788eceaf516a514ae7d3b56b924a`); reinstall with the skills tool of your agent, they are development aids, not Mira runtime Skills |
| `*.log` | logs | ignore |
Also present and **tracked** (committed earlier by the owner, not part of the product): `scratch-mf/` (local Miniflare experiment scripts and sqlite state) and an empty-named Korean folder `새 폴더`. Do not build on them.

## 5. Runtime configuration and credentials (names and states only)
- `wrangler.jsonc` defaults (and the `dev` environment): `MIRA_RUNTIME=echo`, `MIRA_PAID_EXECUTION=false`, `MIRA_THINK_ENABLED=false`, `MIRA_MODEL`/`MIRA_JUDGE_MODEL=claude-sonnet-5-5`, budgets $1.00 run / $2.00 case / $0.25 minimum start, 30-minute run deadline. Bindings: Durable Objects `ProjectAgent`, `DocumentAgent`, `CaseLedger`; R2 `MIRA_FILES`; `ai`; `version_metadata`; containers for `DocumentAgent`. Required Worker secrets: `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN`.
- Think variables (only an owner-operated `mode:think` sets them): `MIRA_THINK_ENABLED`, `MIRA_THINK_EXPERIMENT_ID`, `MIRA_THINK_EXPERIMENT_CAP_USD`, `MIRA_THINK_MODEL` (`@cf/openai/gpt-oss-120b` or `openai/gpt-6-luna`), `MIRA_THINK_BYOK_ALIAS` (a name), `MIRA_BUDGET_THINK_USD` ($0.10 per case) and `MIRA_THINK_REQUEST_USD` ($0.03 for routing and $0.10 for the proposed Timeline confirmation).
- Deployed `mira-dev`: echo restoration verified twice at version `707ac799-e84b-46ec-9a9f-bbd52dcbd4a0`, with Think, Timeline and paid Claude disabled. The [engineering confirmation](experiments/think-timeline-engineering-confirmation.md) identifies the approved build source.
- **OpenAI credential.** The owner confirmed the existing OpenAI BYOK credential under `default` and provider-only routing. The smoke verified the deployed Responses path. Per-call credential source or alias is unavailable from the observed Gateway record. No new credential is required for closure.

## 6. Pinned versions and test commands
Pinned (`package.json`, exact): `agents` 0.34.1 · `@cloudflare/think` 0.24.0 · `@cloudflare/computer` 0.10.0 · `ai` 7.0.183 · `@ai-sdk/openai` 4.0.125 (declared this session; was locked as a peer) · `@ai-sdk/provider` 4.0.39 · `zod` 4.6.7 · `just-bash` 3.6.1 · `write-excel-file` 4.1.1; dev: `wrangler` 4.168.0 · `typescript` 6.0.3 · `@cloudflare/workers-types` 5.20261125.1. Transitive: `workers-ai-provider` 4.0.1.

Commands: `npm run typecheck` · `npm run check` · `npm run test:unit` · `test:shim` · `test:selftest-shim` · `test:think-safety` · `test:accounting` · `test:think-responses` · `test:luna-compat` · `test:e1r` · `test:e1-preservation` · `test:timeline-b` · `test:utilities` · `test:utility-shim` · `test:think-rt` (about 5 minutes; workerd) · `verify:e1-evidence`. Not runnable without a deployment (and not authorized): `test:studio-auth`, `test:studio-e2e`, `test:integration-echo`, `test:integration-utility`, the deployed selftest, `mode:*`. Results, including which suites pass in which environment: `docs/reviews/2026-11-28-luna-integration-report.md`.

## 7. Preserving and verifying the original E1 evidence
The original paid E1 routing evidence lives in `runs/think-feasibility/` (`raw/*.json` x40, `raw.sha256`, `human-review.json`, `report.json`, `report-stdout.json`). Copy it and the separate `runs/luna-compat-01/` smoke records byte-for-byte. Both are ignored. On the new laptop:
1. `npm run verify:e1-evidence` compares all 44 files with the committed hash manifest `docs/experiments/e1-evidence.sha256` (it reports changed, missing and extra files; a CRLF conversion counts as changed). Read-only.
2. `npm run test:e1-preservation` re-verifies the 40 raw hashes and reproduces from them the historical amended score **24/40**, the independent strict score **21/40** and **0/6** valid date-specific lookups, plus the original detector's false "EXECUTED" flags, using the scorer from commit `d09e1b2`. It reports **SKIPPED** (not passed) when the evidence is absent: a skip is not verification.
3. The frozen E1 manifest (`docs/experiments/e1-frozen.json`), report, amendment and the review documents in `docs/reviews/` are preserved unchanged; the manifest's source hashes describe the files at commit `315e2e2`/`d09e1b2`, not today's working tree.
Never regenerate, rescore in place or "tidy" this evidence; new experiments write to new directories.

## 8. Resume routing confirmation preparation
1. At `e9abb48`, typecheck, the public-fixture runner dry run, all 10 evaluation tests, all 42 fake-provider workerd tests, and the targeted safety, accounting and Responses suites passed. The 44 E1 evidence hashes and all historical scores also verified. Recheck the relevant suites if changing code or moving to a different environment.
2. Use the [E1-L closure](experiments/e1l-results.md) for the targeted follow-up and public development pack. A fresh independent confirmation uses a new owner-held set and the [freeze checklist](experiments/e1l-proposed.md). Keep the original set, new held-out prompts and all keys outside this workspace.
3. Preserve the Luna profile and accepted smoke evidence. The per-call credential-source limitation remains documented. The Gateway match for one call is pricing evidence and provider invoice reconciliation remains unverified.
4. An authorized emergency shutdown uses `node scripts/mode.mjs shutdown --confirm` and requires two exact-version status reads to confirm intake is closed. Reconcile the original experiment ledger separately. See the [restoration procedure](experiments/luna-compat-smoke.md#restore-echo-on-success-or-stop).

## 9. Remaining limitations (full list: `docs/limitations.md`)
Luna credential-source audit, provider invoice reconciliation and provider retention terms remain unverified. Approval execution disabled (P2-05); per-actor access and Think purge open (P2-09); Timeline extraction is synthetic in echo; no live extraction (E2/E3); Studio is single-token; `mira-dev` is behind `main`; container-loss detection during initialization is delayed; Word pagination defect; live cancellation and gateway-side spend limits unverified. Experiments and Skills guidance not covered here: `docs/phase2-proposal.md`, `docs/utilities.md`.

## 10. What is not authorized (needs the owner, per session)
Any deploy (including echo), any paid model call (Luna, gpt-oss, Claude), any new cloud resource, secrets or credential changes, Unified Billing, installing Docker/WSL, real clinical data, E1-L execution, E2/E3, approval execution, upgrading dependencies. **No sealed answer key or held-out set belongs in this workspace.**
