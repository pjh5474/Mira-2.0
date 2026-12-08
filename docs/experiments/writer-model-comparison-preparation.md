# Writer-only comparison, Claude Sonnet 5.5 versus Claude Opus 5.5: preparation (2026-12-08)

**Status: prepared, not run.** No arm has run, no paid call has been made, and nothing has been deployed or changed in either environment. Skills, prompts, rendering tools and completion criteria are unchanged. The sealed answer key was not accessed. Each owner action in §6 is a separate authorization.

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
