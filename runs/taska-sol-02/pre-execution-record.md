# Task A comparison 2, Sol arm: pre-execution record (2026-12-01)

Written before deployment. Owner decisions in force:
1. **Template association:** the defect is confirmed but deferred. The association algorithm is not implemented.
2. **Templates per proposal:** no one-template-per-proposal restriction.
3. **Run order:** run Sol on the same baseline before any implementation change.

## Implementation baseline

- **Code:** commit `37787f6`, the same as the Luna arm (`taska-luna-02`). `src/` and `scripts/` have no uncommitted changes.
- **Configuration:** the only working-tree difference is the approved temporary `env.dev` `MIRA_BUDGET_TASK_USD` override in `wrangler.jsonc`. It is 2.20 for Luna and 6.00 for Sol, and it is reverted to 2.00 at closure.
- **Known defect, not fixed:** the run-level template selection in `DocumentAgent.#postprocess` is unchanged. If it recurs, the original verification report is preserved and a separate offline revalidation is run.

## Sol configuration

- **Model:** `openai/gpt-6.2-sol`, vendor model `gpt-6.2-sol`, OpenAI Responses through AI Gateway `mira-gateway`, BYOK alias `default`. Payload logging, response caching and Gateway retries stay disabled (standing attestation).
- **Mode command:** `npm run mode:think -- --confirm --experiment taska-sol-02 --cap-usd 4 --model openai/gpt-6.2-sol --byok-alias default --workspace --originals --document-production --extended-profile`.
- **Profile (identical to Luna's):** extended; 24 steps; 16 original reads; 4,096 output tokens; 80,000 estimated input tokens per call; 240 s; reasoning effort `low`; no retries; the same tool set.
- **Writer (identical):** `claude-sonnet-5-5` in `mode:live` (30-turn lean profile, $1.00 per run, 30-minute deadline). The 8-file proposal limit and the answered-turn requirement for Writer approval apply.

## Budget (within the existing owner approval; no increase)

| Item | Sol | Luna (for comparison) |
| --- | --- | --- |
| Think request reservation | $2.00 | $0.10 |
| Think case cap | $4.00 | $0.30 |
| Experiment cap | $4.00 (`taska-sol-02`) | $0.30 (`taska-luna-02`) |
| Case budget (`MIRA_BUDGET_TASK_USD`) | $6.00 | $2.20 |
| Writer runs | up to 2 × $1.00 | up to 2 × $1.00 (one run used, $0.507242) |

Approved totals for the comparison: up to $6.10 in model reservations, and a $1.10 compute planning allowance (16,200 planned `standard-3` instance-seconds).

## Unavoidable differences from the Luna arm

- **The model**, which is the intended variable.
- **The model-specific reservations and caps** above, which ADR-46 requires for the Sol price level.
- **Deployment version IDs**, which are new on every deploy.

## Inputs (owner-operated, identical to Luna)

- **Case:** a fresh one.
- **Packet:** the same 24 files with the same roles: `A-16g-wf-let-01.docx` and `A-16h-wf-ho-02.docx` as `template`, the other 22 as `reference`.
- **Request:** the exact Task A request, submitted once.
- **Withheld from Sol:** Luna's outputs, the template-association finding and any prompt change.

## Scope

- One Think submission and up to two initial Writer runs, each for an eligible proposal approved by the owner by exact ID and digest.
- No reviews, revisions, retries, replacements or Luna rerun.
