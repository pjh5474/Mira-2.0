# Remediation integration acceptance (deployed echo, 2026-11-27)

## Deployment record
- Deployed commit: **d0b0754** (remediation d9b9fc6 plus test-support commit d0b0754: concurrency stress in the Worker selftest, guard/accounting visibility in echo state, `scripts/integration-echo.mjs`). Working tree had only the unrelated `CLAUDE.md`, `package-lock.json`, `skills-lock.json` changes.
- One deployment, `npm run mode:echo` (`wrangler deploy --env dev`, no variable overrides) to the existing `mira-dev`; Worker version `384d3c5c-2b1e-47c8-b262-f6404a00ec85`. No new resource, binding or service.
- Configuration verified before the tests: runtime echo, paid execution disabled, seeding off, budget $1 per run / $2 per case / $0.25 minimum, `MIRA_RUN_DEADLINE_MIN=30` from `wrangler.jsonc`. After the tests: unchanged (echo, paid disabled).
- No paid model call, no real clinical data. Protected case and evidence untouched (hashes re-verified: judge-eval 3/3, rev-eval 4/4, gate2-baseline 12/12; the protected blind case still shows its three succeeded runs and $0.7932 spent).

## Durable Object concurrency (re-examined)
The Node shim's blanket per-instance serialization was NOT used as proof. Reasoning from the code and the Cloudflare rules: every `CaseLedger` mutation is `await storage.get` -> pure logic -> `await storage.put`, with no external I/O between the read and the write, so input gates keep it atomic; the only external call, the best-effort R2 index write, runs after the state is persisted and nothing in memory is shared across requests. No `blockConcurrencyWhile` is used anywhere in `src`. Proof on the real runtime: the deployed selftest issues real concurrent RPC calls: 12 concurrent reservations (exactly 2 admitted), 8 concurrent identical settlements (exactly 1 applied), settlement interleaved with 6 reservations (committed + reserved <= case budget), 6 concurrent identical starts (exactly 1 admitted), 5 concurrent identical reconciliations (exactly 1 applied, one audit record). The deployed Worker also admitted exactly one of 4 simultaneous identical Studio start requests (Worker -> ledger RPC). All passed. Not covered: concurrency inside `DocumentAgent` (its `start()` has external awaits between the "exists" check and the first save; run ids are server-generated per request, so two starts of the same id do not occur through any route).

## Results (real runtime unless stated)
| Test | Result |
|---|---|
| `test:studio-auth` (deployed) | 30/30 (includes `/api/admin/reconcile` and `/api/admin/ledger/<case>`: Studio token and no token get 401) |
| Deployed Worker selftest (`/api/admin/selftest`, simulated usage, real DOs) | 26/26 (20 earlier + 6 concurrency checks) |
| `test:studio-e2e` (deployed, real echo containers) | 35/35 |
| `scripts/integration-echo.mjs` | 32/35 on the first run; the 3 failures are one defect, below. 32 passes cover: normal run end to end, duplicates, lineage, reconcile, guard termination, ledger consistency |

Real-container echo execution through classification, collection and settlement (I1 and e2e): writer, second writer, Judge and Revision all ended `succeeded`; the DO record, the Studio view and the ledger agree (outcome succeeded, artifacts usable, ledger settled with outcome `collected`, $0, not uncertain, no pending ledger intent); the guard job stopped ticking (tick counter constant across more than two guard periods, `endedAt` recorded). Verification presentation: the echo template has no content controls, so the Studio reported level `limited` with reasons and listed the PDF/PNG deliverables as not checked.

Other requested checks:
- **Duplicate starts / concurrent reservations:** 4 simultaneous identical starts -> one 202, three 409 `duplicate_active`; ledger stress above.
- **Repeated settlement:** 8 concurrent identical settlements, one applied (selftest on the real DO).
- **Guard termination after failed/aborted execution:** I3 (owner abort during container initialization) ended `aborted`, ledger settled at $0, Judge refused (409), guard ended (ticks constant, `endedAt` set). I2 (below) ended `not_started`, guard ended after that.
- **Partial artifact eligibility:** aborted run: `artifactsUsable=false`; Judge on it: 409. Revision base/judge lineage: mismatched Judge run 409, Judge run as base 409, unknown ids (`F-02` instead of `JF-02`) 400, apply+reject overlap 400, Judge of a Judge run 409, valid revision 202 and succeeded.
- **Operator reconciliation:** Studio token 401, unknown case 404, no reason/evidence 409, clean run `nothing_to_reconcile` 409; ledger read route works and omits instruction text.
- **Zero budget:** enforced in the real DO by the deployed selftest ("an explicitly zero budget refuses every start"). The HTTP-level zero budget (`MIRA_BUDGET_*=0`) was not tested on the deployment: it needs a second deployment with different variables, which was not authorized.

## New defect found (reported before any scope expansion; nothing was changed)
**Container stopped during initialization leaves the run in `staging` for the full 20-minute stage deadline.** Test I2 stopped the container 8 s after the start (echo; admin `/api/echo/<id>/stop`). The harness then reported the container running again with the operation still `queued`; the run stayed `staging` (reservation held, guard ticking, 45 ticks) until `STAGE_DEADLINE_MS` (20 min) and then ended correctly: outcome `not_started`, `container did not start in time`, ledger settled at $0, case budget freed, guard ended (verified at 1206 s). So the accounting and guard paths work, but the failure is detected only by the 20-minute deadline, not by loss detection (`onContainerLost: "fail"` did not settle the queued operation). Impact: a stuck-looking run and a held reservation for up to 20 minutes; bounded and self-resolving, not a spend or integrity defect; pre-existing harness behaviour, not introduced by the remediation. Not blocking in my assessment; options (not implemented): shorten the stage deadline for the init phase, or treat `container().running===false` with a queued operation as lost after a short grace. In the real-paid case this path settles as not started only because the container never ran; a lost RUNNING container would be `lost`/uncertain and block the case until reconciled.

## Not reproduced / not verified
- Container lost WHILE RUNNING (outcome `lost`, uncertain spend, operator reconciliation of a real lost run) was not reproduced safely: echo runs are seconds long once running and the only stop mechanism hit the init window instead. `lost` is verified only by unit/shim tests.
- Partial artifacts WITH collected deliverables (aborted/deadline after output exists) not reproduced: abort during init produced no artifacts. Eligibility is verified for the no-artifact aborted run on the deployment and for the artifacts-present case by unit/shim tests.
- Wall-clock deadline expiry and the forced container stop: not exercised on the deployment (30 min deadline applies only to paid/claude runtime runs in the plan).
- **Live provider cancellation, container stop of an in-flight provider request, and gateway-side spending limits remain explicitly UNVERIFIED.**
- UI rendering of the new labels was not checked in a browser.

## Cleanup and usage
- Left `mira-dev` in echo mode with paid execution disabled. All test containers stopped (idle containers were stopped through case purge; `wrangler containers list` shows 0 live instances). The four synthetic test cases were purged (none protected); the logs remain in git-ignored `runs/integration-*.log`.
- Incremental infrastructure: 10 echo runs (cold container setup each; seeding off) with about 34 minutes of summed run time across the e2e and integration cases (the stuck I2 run accounts for 20 of them), plus idle time until stopped; Durable Object and R2 operations for the tests. No paid model usage. Exact billing was not read from the Cloudflare dashboard.
