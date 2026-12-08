# Writer-only comparison, Claude Sonnet 5.5 versus Claude Opus 5.5: preparation (2026-12-08)

**Update (2026-12-08): executed.** Both arms ran once and completed; see [writer-cmp-1 results](writer-cmp-1-results.md). Two statements below are corrected there: `monitoring-follow-up` is **not** in the Writer image (it is Think-only), and effort **is** recorded in the trace (`medium` for both models). The original text is kept.

**Status (as prepared): prepared, not run.** No arm has run, no paid call has been made, and nothing has been deployed or changed in either environment. Skills, prompts, rendering tools and completion criteria are unchanged. The sealed answer key was not accessed. Each owner action in §6 is a separate authorization.

**Update (owner, 2026-12-08): preparation accepted; offline reconstruction authorized; awaiting the owner's export.** The decisions, the recovery procedure and the tooling are in [§8](#8-input-recovery-and-final-preparation-owner-decisions-2026-12-08). They supersede §3, §4 and §6 where they differ.

**Question.** Holding Mira's existing Writer path and the original SIM-WREN production inputs fixed, how does the Writer model change the delivered Follow-up Letter? This is one controlled synthetic comparison, not a benchmark. It does not re-test Think or discovery. [Round 1 record](sim-wren-eval-1-results.md) · [comparison procedure](follow-up-letter-comparison-procedure.md)

**Basis.** The owner states that Grok's architecture and model-compatibility investigations are complete; they were not repeated. They are not in this workspace (no file under `docs/reviews/` or `docs/research/`). If the owner wants them cited, save them unchanged under `docs/reviews/` per AGENTS.md. Everything below was established from the repository at `develop` `b903c45` and the installed SDK sources.

## 1. Reproducibility verdict

**The Writer's inputs are reproducible exactly through an owner export, and the run conditions can be reproduced closely, with one recorded deviation in `BRIEF.md`.** An identical re-execution through the Product approval route is not possible without rerunning Think (excluded) or adding a replay path (excluded). The closest controlled alternative is the existing Studio `custom-document-task` route on `company-test` (§2). It gives both arms identical conditions. It does not give byte-identical conditions to Round 1.

| Element | State | Evidence |
| --- | --- | --- |
| 12 SIM-WREN source files | **Recovered.** The committed bytes match `evals/sim-wren/sources.sha256` (12 of 12 `OK`, checked 2026-12-08). The 11 Writer-eligible files must still be matched against the proposal's recorded digests. | `sha256sum -c` in `evals/sim-wren/sources/` |
| Approved proposal (brief `instructions`, `requiredContent`, `requiredContentRationale`, `output`, ordered `files` with digests, roles and origins, `binding`, `request` key, size and digest, proposal `sha256`) | **Not in the workspace.** It is stored in the `company-dev` case ledger (`document-proposals`) and recoverable read-only by the owner (§6.1). | `src/studio/case.ts` `proposeDocument`; Product `GET` conversation route returns proposals unredacted (`src/product/api.ts`) |
| `request.md` | **Reconstructable.** It is the user's first message verbatim (`#workspaceRequestText`, truncated at 4,000 characters). Verify it against the proposal's `request.sha256` and `request.size`. | `src/agents/project-agent.ts` |
| Writer wrapper instructions (`WRITER_INSTRUCTIONS_VERSION` `2026-12-04.2`) | **Reconstructable deterministically** from the proposal with the unchanged code. Check it against the Round 1 run record's `writerInstructions.sha256` if the owner can export it. | `src/studio/api.ts` document-production start; `src/studio/required-content.ts` |
| Writer system prompt additions (`RUN_CONVENTIONS`, including the ADR-76 Korean-font line) | **Unchanged** between Round 1 (`f4b7598`) and `b903c45`. | `git diff f4b7598 HEAD` touches no Writer path: only pilot-envelope, indicator and accounting lines |
| Writer image, task Skills, document Skills | **Unchanged and pinned.** `mira-agent-writer@sha256:63ebfba7…3dda90` in both `env.company-dev` and `env.company-test`. Document Skills from `anthropics/skills` `e4bb5d96…`. Claude Code CLI `2.1.289`. | `wrangler.jsonc`, `src/runtime/setup.ts` |
| Template binding | Recorded in the proposal (`binding`: output name, `TPL-MON-007-02_Follow-up-letter-template.docx`, its digest, basis). Studio infers the same binding from the single staged template. | `src/studio/output-binding.ts` `resolveOutputPlan` |
| Round 1 execution evidence (Writer run record, execution contract and digest, turn count, duration, Writer cost, session trace `runs/<runId>/trace/session-*.jsonl`) | **Not in the workspace.** It is in `company-dev` (Durable Object storage and R2). The operator API does not expose it by design (PF-06). The owner can supply the Product-view parts; the raw trace needs an operator R2 read of Production, which is separately authorizable and read-only. | [Round 1 §1.2](sim-wren-eval-1-results.md#12-owner-provided-product-evidence-still-to-be-recorded) |

**Recorded deviation of the proposed route from Round 1.**
- `BRIEF.md` input list: Product annotates every file with its case role and origin. Studio annotates only the template. The authoritative inventory JSON inside the wrapper text is reproduced verbatim either way, so the Writer still receives every role and origin.
- `request.md` is staged as an ordinary uploaded file, not a platform-generated input. Its role and origin appear in the wrapper's inventory exactly as in Round 1.
- The run ID, and therefore the `# Run …` line and the paths, differ. This holds for any re-execution, including a Product retry.
- The Studio route records no Product draft, approval audit or automatic Content Assessment. The Content Assessment is excluded from this comparison anyway (§5).

The deviation is identical for both arms. It matters only when the Round 1 letter is compared with the new ones.

## 2. Proposed execution route

The existing Studio Writer route on **`company-test`**, with no new code: `POST /api/studio/cases/<case>/runs`, task `custom-document-task`, Studio token.

1. Create one Studio case per arm on `company-test` (synthetic, test-only).
2. Upload the Writer's files to each case in the proposal's order, with the proposal's names: the 11 eligible files the proposal lists (expected to be a subset; Round 1 does not record which) and the reconstructed `request.md`. Mark the template's case role as `template`. Each digest must equal the proposal's.
3. Start the run with:
   - `instructions` set to the exact Product wrapper text rebuilt from the proposal;
   - `files` in the proposal's order;
   - no `outputs`, so the single template is inferred and nothing is appended to the instructions.

   Kept in `runs/writer-cmp-1/prepared/` (git-ignored) with SHA-256 digests before either arm runs.
4. Run Arm A, then Arm B, on the same Worker build. Only `MIRA_MODEL` differs, set by a temporary `env.company-test` override and one deploy per arm. Both arms run on the same day, and neither is retried.

**Why not the alternatives.**
- **Product approval route.** It needs a proposal in the ledger, and only Think creates one. This is excluded.
- **Production (`company-dev`).** This is excluded: Production keeps the Sonnet Writer, and the brief rules out Production changes.
- **A replay endpoint.** This is excluded as a new subsystem.
- **Reusing the Round 1 Sonnet letter as Arm A.** It ran on a different route, so Arm A must be rerun. Round 1 remains a reference.

## 3. Conditions per arm

| | Arm A | Arm B |
| --- | --- | --- |
| Writer model (`MIRA_MODEL`) | `claude-sonnet-5-5` | `claude-opus-5-5` |
| Effort | Model default. Mira passes no effort setting: the harness runs `claude -p --model … --append-system-prompt … --disallowedTools … --max-turns …` with `DISABLE_AUTOUPDATER=1` and `CLAUDE_CODE_MAX_RETRIES=0` only (`agents/harness/container`). Documented API defaults: **Sonnet 5.5 `high`**, **Opus 5.5 `medium`**. Whether Claude Code 2.1.289 applies its own default in `-p` mode is **not verified**. Record the effort from the trace where it appears; otherwise record it as "model default, value not observed". | same |
| Thinking | Adaptive (both models' only on-mode); no budget sent | same |
| Pricing in Mira's guard | $2 / $10 per MTok; cache write (1 h) $4, cache read $0.10 | $4 / $20; cache write $8, cache read $0.20 |
| Image, CLI, Skills, `RUN_CONVENTIONS`, wrapper, inputs, binding | Identical (§1) | Identical |
| Tool profile, turn cap, deadline | `lean`, **30 turns**, 30 min (Round 1 values from `product-live`) | same |
| Budget | §4 | same |

**Turn cap rule (decide before the run).** Read the Round 1 Writer's turn count from the owner's export (§6.1). If Round 1 used more than 20 of its 30 turns, raise the cap to **60** (the repository default) for both arms; otherwise keep 30. In either case, an arm that ends on the turn cap, the deadline or the cost guard is recorded as that outcome and not retried.

## 4. Budget

The Round 1 Writer completed under a $1.00 per-run guard. Its exact cost is visible only to the owner. Opus 5.5 costs twice as much per token as Sonnet 5.5, so the same token usage costs at most about $2.00. Mira's guard estimates at the 1-hour cache-write rate, so it errs high.

| | Per run | Per arm (own case) | Total |
| --- | --- | --- | --- |
| Writer hard guard | **$4.00** (both arms: `--writer-run-usd 4.00 --writer-case-usd 4.00`) | $4.00 | **$8.00** |
| Think | Not used by the Studio route. `product-live` needs an experiment cap: set the minimum the preset accepts on a dedicated id, e.g. `writer-cmp-1`; it should stay at $0 | | ≈ $0 |
| Expected | Sonnet ≈ $0.3–1.0; Opus ≈ $0.6–2.0 | | ≈ $1–3 |

`company-test` gateway: the monthly limit is $15. It holds $0.036641 of Think acceptance and an unmeasured acceptance Writer run. Spend limits are eventually consistent. **Recommendation: raise the test gateway limit to $25 for the window and confirm the Unified Billing balance covers $8.** Restore the defaults afterwards: per-run $1.00 and case $2.00 per AGENTS.md.

## 5. Evaluation and evidence collection

**Evidence per arm** goes in `runs/writer-cmp-1/<arm>/`, git-ignored and read-only once copied, with digests in `docs/experiments/writer-cmp-1-evidence.sha256`:
- `mode.mjs status` before and after: Worker version, `writerModel`, turn cap, tool profile, limits, image;
- the prepared instructions and the input digests;
- the Studio run view: `runId`, outcome, `elapsedMs`, timings (`initMs`, `agentMs`), usage (`cliCostUsd`, the guard estimate, tokens), guard limit and abort reason, ledger, artifacts with digests, structural verification;
- the deliverables: the DOCX, `notes.md` and the required-content ledger, plus any `blocking-conflicts` file;
- the raw session trace from the test R2 bucket `runs/<runId>/trace/session-*.jsonl` and its summary. These give the turn count, tool calls, **which Skills were actually invoked** (expected: `custom-document-task`, then `docx`; the `monitoring-follow-up` Skill is in the image but not named in the prompt), render and inspection steps, and the stop reason;
- the gateway log entry per arm: model, tokens, cost (owner dashboard, or AI Gateway MCP read-only);
- the owner's PDF rendering of each DOCX in Microsoft Word, made the same way for both.

**Scoring (owner).** Strip system and model labels from both letters. Score them in random order against the sealed rubric: the 44-point checks and K2–K5. K1 (Site 02 isolation) and the discovery logs do not apply to a Writer-only comparison. The Round 1 letter may be scored in the same blinded set as a reference, labelled afterwards as "Product route". Score quality first. Only then open the traces, costs and timings. Record the remaining correction minutes per letter.

**Comparison sheet additions** (to the existing [sheet](../../evals/sim-wren/comparison-sheet.md)): model; effort as observed; turns used; agent time; tokens and cost (guard estimate, CLI, gateway); Skills invoked; whether every page was rendered and inspected; the [Round 1 §8](sim-wren-eval-1-results.md#8-confirmed-improvement-opportunities-recorded-not-implemented) B and C items (content completeness; table pagination, repeated headers, identifier and date breaks).

**Attribution.** The difference reflects the model *and* its default effort (`high` versus `medium`, if confirmed), not the model alone. One run per arm cannot separate model quality from run-to-run variance. If the result decides the Production Writer, a second pair of runs under the same conditions is the minimum follow-up.

## 6. Owner actions required

1. **Export the Round 1 production record (read-only, Production unchanged).** Signed in as identity B on `company-dev`, open the WRN-204 evaluation conversation and save the JSON from the Product conversation endpoint (the `proposals` array, unmodified). Add from the Product view the Writer run ID, the turn count if shown, the duration, the Writer cost and the notes. Optionally authorize one operator read of `runs/<Round 1 runId>/trace/` from the Production bucket.
2. **Authorize the preparation step (no model call):** rebuild the wrapper instructions and `request.md` offline from item 1 and verify every digest. A mismatch stops the experiment and is reported.
3. **Decide the turn cap** (rule in §3) and **the budget** (§4); raise the test gateway limit if you accept the recommendation.
4. **Authorize the `company-test` window:** `product-live` with `--writer-run-usd 4.00 --writer-case-usd 4.00`, a temporary `MIRA_MODEL` override per arm (two deploys), case creation and uploads, Arm A, Arm B, and the return to Echo with the defaults restored.
5. **Score blind** (§5) with the sealed key, outside the workspace.

## 7. Remaining limitations

- Not byte-identical to Round 1: see the deviation in §1. The two arms are equivalent to each other.
- The effective effort under Claude Code 2.1.289 is unverified. The documented defaults differ between the models, which is part of what is being compared.
- One run per arm, on one synthetic scenario. Scoring is by the owner, against one rubric.
- No Content Assessment, Judge or revision. Product preview rendering is not used; the owner renders the DOCX in Word.
- The Opus 5.5 Writer has not yet run in Mira. A refusal (`stop_reason: refusal`) or a gateway rejection is recorded as the arm's outcome, not retried.
- Gateway spend limits are not hard caps. The Mira guard is an estimate that lags in-flight requests.
- Grok's investigations are referenced, not recorded in the repository.

## 8. Input recovery and final preparation (owner decisions, 2026-12-08)

**Decisions.**
- Arm A is Claude Sonnet 5.5 and Arm B is Claude Opus 5.5.
- Route: the existing Studio `custom-document-task` route, on the pinned Writer image, with prompts and Skills unchanged.
- Budget: a $4.00 reservation per arm, $8.00 combined.
- Turn cap: the default of 30. If the recovered Round 1 trace shows more than 20 turns, a cap of 60 for both arms is *proposed* before execution.
- Both arms get the identical deadline, tools and rendering environment.
- No automatic retries, no Think calls and no Judge calls.
- The test gateway limit stays at $15 if there is headroom, and is not raised automatically. Payload logging is not enabled.
- **Inputs: only the original eight approved staged sources, plus the platform-generated `request.md` and the instructions.** The 12 verified SIM-WREN originals are the source inventory, not the input set.

### 8.1 What exists, and where

| Record | Location | Owner-accessible route |
| --- | --- | --- |
| Approved proposal: brief, required content, staged files with digests and roles, binding, request digest, proposal digest, Writer run ID | `company-dev` case ledger | **Yes:** identity B, `GET /api/app/orgs/<orgId>/conversations/<conversationId>`, field `proposals[]` (unredacted; the conversation owner only) |
| Writer settled cost (ledger estimate) | Case ledger | **Yes:** same response, `usage.writer`, and the Usage screen |
| Registry labels the Writer was told for each file | Organization store | **Yes:** `GET …/projects/<projectId>/documents`, `GET …/knowledge`, and `GET …/projects/<projectId>` (sites) |
| Execution contract digest (`contractSha256`) | Project audit, `execution.approve` | **No.** It is shown only to a viewer who owns the conversation *and* holds `audit.read`. A CRA has no `audit.read`, and the PM's view redacts another user's conversation detail. The contract is reconstructed and its digest recorded, but it cannot be compared. |
| Writer run record: turn count, timings, outcome, token usage, Writer instructions digest | `company-dev` Durable Object storage | **No.** Operator routes refuse tenant runs by design (PF-02, PF-06), and Durable Object storage has no read-only CLI. |
| Session trace (`runs/<runId>/trace/session-<n>.jsonl`, the Writer's own Claude Code log) | `company-dev` R2 bucket `mira-files-company-dev` | **No Product route.** It needs the read in §8.3. |

### 8.2 Owner export (identity B; browser Developer Tools; read-only)

1. Sign in to `https://mira-company-dev.miraculuscs.workers.dev/app/` as identity B. Open the WRN-204 evaluation conversation, so the address is `/app/p/<projectId>/conversations/<conversationId>`.
2. Open Developer Tools (F12), then **Console**. If Chrome asks, type `allow pasting`. Paste the following and press Enter:

```js
(async () => {
  const m = location.pathname.match(/\/p\/([^/]+)\/conversations\/([^/]+)/);
  if (!m) throw new Error("open the evaluation conversation first");
  const [, projectId, conversationId] = m;
  const me = await (await fetch("/api/app/me")).json();
  const org = me.organizations.find((o) => o.name === "Miraculus") ?? me.organizations[0];
  const get = async (p) => { const r = await fetch(`/api/app/orgs/${org.id}${p}`); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  const conversation = await get(`/conversations/${conversationId}`);
  const staged = new Set(conversation.proposals.flatMap((p) => p.files.map((f) => f.sha256)));
  const documents = (await get(`/projects/${projectId}/documents`)).documents.filter((d) => staged.has(d.version?.sha256));
  const knowledge = (await get(`/knowledge`)).documents
    .map((d) => ({ ...d, versions: d.versions.filter((v) => staged.has(v.sha256)) })).filter((d) => d.versions.length);
  const { sites } = await get(`/projects/${projectId}`);
  const bundle = { schema: "writer-cmp-1/export-1", exportedAt: new Date().toISOString(), orgId: org.id, projectId, conversationId,
    conversation, documents, knowledge, sites: sites.map(({ id, site_number }) => ({ id, site_number })) };
  const a = Object.assign(document.createElement("a"), { download: "wren-eval-1-export.json",
    href: URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" })) });
  a.click();
  console.log("saved", conversation.proposals.map((p) => ({ proposalId: p.proposalId ?? p.runId, state: p.state, files: p.files.length, writerRun: p.productionRunId })));
})();
```

3. Save the downloaded `wren-eval-1-export.json` to `runs/sim-wren/eval-1/owner/`. That directory is git-ignored; do not edit the file. Report the console line: proposal ID, state, file count (expected 8) and Writer run ID.

**What the snippet reads:** only this conversation, the staged files' registry entries, and site numbers. It reads no cookies, tokens or headers. The browser attaches the existing sign-in to these same-origin requests, so nothing about it is copied. It reads no other conversation, and no Site 02 document beyond what the proposal staged. The export includes this conversation's Think turns, which are part of the same record.

From the Product view, also note the Writer's duration and the notes, if shown. These are optional; the trace is the authoritative source.

### 8.3 Production session trace: the one read requested

**Why it is necessary.** Without the trace there is no turn count, so the 20-turn rule cannot be applied. Nor is there a duration, a termination reason, or evidence of the Skills invoked, the tools used or the rendering performed. Most importantly, the trace holds the **`BRIEF.md` the Writer actually read**. That is the only authorized record of the role labels and instructions the Round 1 Writer received, because the contract digest is not exportable (§8.1).

**The exact operation (read-only, after authorization).** For `n` = 0, 1, 2… until the first "not found" (at most 6 files):

```powershell
npx wrangler r2 object get "mira-files-company-dev/runs/<writerRunId>/trace/session-<n>.jsonl" --remote --file "runs/sim-wren/eval-1/trace/session-<n>.jsonl" --env company-dev --profile company
```

- It reads one object prefix of the Production bucket. It writes, lists or deletes nothing in the cloud, and it changes no Worker, secret, configuration or mode.
- It is an operator read of tenant content, on synthetic data. That is a deliberate one-time exception to the PF-06 operator boundary, which is why it needs explicit authorization.
- The files are preserved read-only beside the Round 1 evidence, hashed into a new `sim-wren-eval-1-trace.sha256`, and never edited.

### 8.4 Offline reconstruction (authorized; runs once the export exists)

```powershell
node --import ./scripts/shim/register.mjs scripts/experiments/writer-cmp-reconstruct.mjs --bundle runs/sim-wren/eval-1/owner/wren-eval-1-export.json --trace runs/sim-wren/eval-1/trace/session-0.jsonl
```

`scripts/experiments/writer-cmp-reconstruct.mjs` makes no network calls and no model calls, and it reuses Mira's own modules. It writes to `runs/sim-wren/writer-cmp-1/prepared/` (git-ignored). If any check fails, it exits non-zero with `ready: false`, and the arm client refuses to run. It checks:

- **Proposal integrity:** the proposal digest recomputes from the export, so the export is unmodified.
- **Sources:** exactly eight staged sources, each byte-identical to a committed SIM-WREN original, and none restricted (Site 02).
- **Request:** `request.md` reconstructs to the recorded digest and size.
- **Labels:** each file's role label is derived from the registry export and checked against the trace `BRIEF.md`.
- **Template binding:** the recorded template and its digest; Studio infers the same binding.
- **Wrapper:** reconstructed from the unchanged code. The wrapper source block hashes to `cc1c0deb…77ff44`, identical at `f4b7598` (Round 1) and `b903c45`; the script refuses to run if it drifts. The version is `2026-12-04.2`.
- **Instructions:** checked line by line against the trace `BRIEF.md`. The approved brief appears exactly once, verbatim and last. The length must be within Studio's 20,000-character limit, and the text must be unchanged by Studio's trim.
- **Writer image and Skills:** the image is identical in `company-dev` and `company-test` (`…63ebfba7…3dda90`). The Writer Skills digest recomputed from the code (`7b9f1cfc…21806`) equals the digest declared in both environments.
- **Round 1 run metadata from the trace:** model messages (turns), model, span, final stop reason, Skills invoked, tool calls, rendered-image results, and tokens. It prints the turn-cap rule outcome.
- **Contract:** the Round 1 execution contract is reconstructed and its digest recorded. It is compared only if a recorded digest is ever supplied.

**Tested** on a synthetic bundle and synthetic traces, not Round 1 data: the clean trace passes, a single altered word in the instructions fails, and missing labels or a missing request fail.

**Known Studio versus Product difference (both arms).**
- **Role labels:** Product's `BRIEF.md` lists every staged file with its role label, `<case role>; <registry label>`, and `request.md` with its platform role. Studio's lists a role only for the template.
- **Unchanged:** the authoritative inventory inside the instructions, which carries every label and origin. It is byte-identical, because it is part of the instruction text Studio passes through unchanged.
- **Also different:** run IDs and paths, and the absence of Product approval, publication and Content Assessment. Studio verifies the output by an inferred single-template plan, not the Product's declared binding; the instructions name the same output file.

### 8.5 Execution commands (proposed; none run or authorized)

For each arm, in order A then B:

1. **Configuration (deployment authorization).** Arm A needs no change (`MIRA_MODEL` is already `claude-sonnet-5-5` in `env.company-test`). For Arm B, temporarily set `MIRA_MODEL` to `claude-opus-5-5` in `env.company-test`, uncommitted. If 60 turns is approved, also set `MIRA_MAX_TURNS` to 60 for both arms. Then:
   ```powershell
   node scripts/mode.mjs product-live --confirm --experiment writer-cmp-1 --cap-usd 0.30 --model openai/gpt-6-luna --unified-billing --writer-run-usd 4.00 --writer-case-usd 4.00 --env company-test --profile company
   ```
   Luna's minimum experiment cap bounds the unused Think allowance at $0.30. With Sol, `product-live` would require $4.00. No Think request is made; the procedure is that nobody sends a Product message during the window.
2. **Arm (paid-execution authorization).** Run `node scripts/experiments/writer-cmp-arm.mjs --arm A` first: it creates the case, uploads, verifies and stops. Then run it again with `--confirm-paid`.
   - The client refuses unless the deployed Writer model matches the arm, the budget is $4.00 per run and per case, and the turn cap and `lean` tools are as approved.
   - It uploads only the nine verified files and checks each stored digest.
   - It starts once, with no retry.
3. **Return.** After Arm B settles, restore `MIRA_MODEL` and `MIRA_MAX_TURNS`, then return to Echo: `node scripts/mode.mjs product-echo --env company-test --profile company`. Confirm the ledgers show no open run.

**Budget headroom.** The gateway limit is $15. Known `company-test` spend is $0.036641 (Think) plus the unmeasured acceptance Writer run. If that run cost less than about $6.9, the $8.00 maximum fits under $15. The owner confirms the gateway spend so far and the Unified Billing balance on the dashboard; no increase is requested.

**Evidence per arm** goes in `runs/sim-wren/writer-cmp-1/arm-<A|B>/`, as listed in §5, using existing records only:
- the Studio run view: usage (CLI cost, guard estimate, tokens), timings, outcome, guard reason;
- the session trace from the test bucket, summarised by `src/runtime/trace.py`, for source inspection (Read calls), Skill activation, tools, render-and-inspect images, repair edits, model, stop reasons and turns;
- the deliverables: the DOCX, `notes.md`, and the required-content ledger;
- the owner's Word-rendered PDF;
- the gateway log totals.

Effort is recorded as observed in the trace, or as "model default; not observed" (Sonnet 5.5 `high`, Opus 5.5 `medium` per the API documentation).

### 8.6 Readiness (interim)

| Item | Status |
| --- | --- |
| Writer image, Skills digest, wrapper code, Writer conventions | **Verified** (offline, 2026-12-08) |
| 12 SIM-WREN originals | **Verified** (12 of 12) |
| Reconstruction and arm tooling | **Implemented and tested on synthetic data** |
| Owner export (§8.2) | Received; see §8.7 |
| Production trace read (§8.3) | Authorized and done; see §8.7 |
| Eight-source, request, binding and instruction verification | Pending the export |
| Turn cap | 30 unless the trace shows more than 20 turns |
| Gateway headroom | The owner confirms on the dashboard |
| Deployment and paid execution | Not authorized |

The final readiness report follows the reconstruction run.

### 8.7 Final readiness report (2026-12-08)

**The inputs are verified; the comparison is ready to run, pending the owner's gateway headroom confirmation and the deployment and paid-execution authorizations.** Nothing has been deployed, no model setting was changed, and no paid call or Think or Judge call was made. Production was not changed: the only Production access was the authorized read of one trace object. The sealed key was not accessed.

**Evidence recovered.** Both files are git-ignored and read-only; hashes are in [`sim-wren-eval-1-trace.sha256`](sim-wren-eval-1-trace.sha256).
- **Owner export** (identity B, 2026-12-08 05:03 UTC): `runs/sim-wren/eval-1/owner/wren-eval-1-export.json`, SHA-256 `838f7fd0…81c53f`.
- **Production trace read** (authorized): exactly `mira-files-company-dev/runs/55b71459-55fa-453b-a3f7-8a705c9186ce/trace/session-0.jsonl`, 749,929 bytes, SHA-256 `561c4e52…9f35`. `session-1` does not exist, so the read stopped there. Nothing else was listed, read, written or deleted.

**Digest verification.** `writer-cmp-reconstruct.mjs`: **58 of 58 checks passed**, `ready: true`. Prepared files are hashed in [`writer-cmp-1-prepared.sha256`](writer-cmp-1-prepared.sha256).

| Item | Result | Independent evidence |
| --- | --- | --- |
| Proposal `think-55b71459-55fa-453b-a3f7-8a705c9186ce` | Its digest `27fb0b56…a7f26d` recomputes from the exported content, so the export is unmodified | Stored proposal digest |
| Original user request (`request.md`, 108 bytes) | Reconstructs to `0ed64c21…129223` | Proposal's pinned request digest |
| Approved production instructions (965 characters) and required-content contract (7 items, no rationale) | Covered by the proposal digest | Proposal digest |
| Eight staged sources: names, versions, roles, digests | Each byte-identical to a committed original. None is restricted; Site 02 and the unrelated documents are excluded | Proposal digests; trace `BRIEF.md` digest prefixes |
| Role labels | All 8 reconstructed from the registry export equal the labels in the trace `BRIEF.md` | Trace |
| Template binding | `TPL-MON-007-02_Follow-up-letter-template.docx` (`9fc165fe…`) bound to `WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx`, declared | Proposal digest |
| Wrapper instructions (version `2026-12-04.2`, 9,250 characters, SHA-256 `eaac82ee…c1411`) | **Byte-exact** match with the instruction section of the `BRIEF.md` the Round 1 Writer read (`cat` in its first Bash call): 19 of 19 lines | Trace |
| Writer image and Skills | Image `…63ebfba7…3dda90` is identical for company-dev and company-test. The Writer Skills digest `7b9f1cfc…21806` recomputed from the code equals the digest declared in both. The trace shows CLI `2.1.289` | Code, `wrangler.jsonc`, trace |

**Round 1 Writer run** (from the trace, the ledger and the CLI's own cost record):

| | Value |
| --- | --- |
| Run ID | `55b71459-55fa-453b-a3f7-8a705c9186ce`. This confirms the deterministic publication rule: the Writer run shares the Think run's UUID |
| Model | `claude-sonnet-5-5` (every message). Effort: stated here as not observed; **corrected**: the trace records `"effort":"medium"` on every message ([results §3](writer-cmp-1-results.md#3-effort)) |
| Turns | **11 model messages**; the cap was 30 |
| Duration | 103.7 s session (`cost-state.totalDuration`): 97.6 s API time, 5.1 s tool time. Trace span 10:01:02.8 to 10:02:45.8 UTC |
| Settled cost | **$0.370294** (case ledger; Mira's estimate at the 1-hour cache-write rate). Claude Code's own estimate is $0.3252681. Provider billing is not visible here |
| Tokens | 24 input, 13,536 output (3,551 of them thinking), 313,138 cache read, 50,893 cache write |
| Termination | `end_turn`; the run completed and the draft was published (`d-6c4197c0…`, version `v-4f53c641…`) |
| Skill activation | `custom-document-task`, then `docx` (both at 10:01:06). `monitoring-follow-up` was not invoked |
| Tools | 8 Bash, 2 Skill, 3 Read (all 3 were rendered page images) |
| Source inspection | Bash: `request.md`, the template, the IMV 3 and IMV 2 DOCX files, and the other inputs; both protocols via `pdftotext` |
| Rendering history | The Writer filled the template by editing its XML with Python, validated it, rendered it with LibreOffice to 3 pages and viewed all three (10:02:07–08). It then repaired two name references with `sed`, re-validated and re-converted, **but did not view the pages again**. Its final note says the LibreOffice render does not prove the Word layout |

**Execution contract: what cannot be independently recovered.** The approval record's `contractSha256` is not accessible through any authorized route (§8.1). The reconstructed contract digest `1609d8b0…6ef2f7` is therefore **not verified**, and **exact reproduction of the whole historical contract is not claimed**. Field by field:
- **Verified independently:**
  - proposal ID and digest, output, retry (none: the run ID is the deterministic first attempt);
  - inputs, roles, origins and template;
  - required content;
  - instructions version and digest (byte-exact against the trace);
  - model (trace).
- **Recorded at the time, not observed in the run:** runtime, paid execution, policy, turn cap 30, `lean` tools, limits ($1.00 per run, $6.00 per case), prebuilt images. These come from the deployment status read during Round 1 (Round 1 §1.1).
- **Derived from configuration and code, not verifiable:**
  - `disallowedTools` (from `LEAN_DISALLOWED_TOOLS`);
  - `reservationUsd` 1.00 (inferred: min(per-run, remaining case budget));
  - `runDeadlineMs` 1,800,000;
  - the exact `image` reference string (its digest matches; the registry prefix comes from `wrangler.jsonc`).

**Exact input inventory for both arms.** Nine files, staged in this order, and nothing else:
1. `TPL-MON-007-02_Follow-up-letter-template.docx` (template)
2. `CS-MON-007_v4.0_Monitoring-visit-follow-up.pdf`
3. `WRN-204_Monitoring-Plan_v1.1.pdf`
4. `WRN-204_Site01_IMV3_CRA-visit-notes_2026-12-03.docx`
5. `WRN-204_Site01_IMV2_Follow-up-letter_2026-09-04.docx`
6. `WRN-204_Site01_Action-item-tracker.xlsx`
7. `WRN-204_Protocol_v2.0_Amendment1_2025-09-20.pdf`
8. `WRN-204_Protocol_v3.0_Amendment2_2026-08-28.pdf`
9. `request.md`

The instructions are `instructions.txt`. Digests are in [`writer-cmp-1-prepared.sha256`](writer-cmp-1-prepared.sha256).

**Material differences from Round 1** (the same for both arms):
1. **`BRIEF.md` role suffixes.** Product listed every file with its label; Studio labels only the template. The instruction section, including the authoritative inventory with every label and origin, is byte-identical.
2. **Route.** Studio, not Product. There is no Product approval contract, draft publication or Content Assessment. The output is checked by Studio's inferred single-template plan, and the instructions name the same output file.
3. **Run ID and paths** differ.
4. **Budget.** $4.00 per run and per case, against Round 1's $1.00 per run and $6.00 per case. Round 1 used about $0.37, well inside both.
5. **Environment.** `company-test` instead of `company-dev`: the same image, Skills, CLI and Writer code, but a different gateway.

**Identical conditions for both arms.**
- Same as each other: the image, Skills, wrapper instructions and inputs.
- Same as Round 1: CLI `2.1.289`, `lean` tools (the same disallowed list), 30-minute deadline, LibreOffice rendering inside the image, `CLAUDE_CODE_MAX_RETRIES=0`, and no automatic retry.
- Only `MIRA_MODEL` differs between the arms, and with it each model's default effort.

**Final recommended turn cap: 30.** Round 1 used 11 turns, so the 60-turn proposal does not apply.

**Budget and commands** (proposed; §8.5, unchanged):
- **Writer:** $4.00 per arm, $8.00 combined.
- **Think:** the temporary Luna preset (`--cap-usd 0.30`) exists only because `product-live` requires a Think configuration. No Think inference: the arms use the Studio route, and no Product message is sent during the window.
- **Gateway:** the $15 test limit holds the $8.00 maximum if the unmeasured acceptance Writer run cost less than about $6.9. Round 1's comparable run cost about $0.37, so an acceptance run should be far below that.

**Remaining blockers.**
1. The owner confirms on the dashboard the test gateway spend so far and the Unified Billing balance (at least $8.00 free).
2. Authorization of the `company-test` `product-live` deployment and of the temporary `MIRA_MODEL` change for Arm B.
3. Authorization of paid execution for Arm A, then Arm B (`writer-cmp-arm.mjs --confirm-paid`).
4. Authorization of the return to Echo and the configuration restore.

Production stays in `product-pilot` throughout.
