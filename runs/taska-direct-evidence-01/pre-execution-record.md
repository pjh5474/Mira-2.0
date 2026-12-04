# Task A Direct Evidence 01: pre-execution record (2026-12-02)

Written in Phase 0, before any deployment. The owner authorized the scope below on 2026-12-02 ([ADR-49](../../docs/decisions.md#adr-49-owner-decisions-on-evidence-access-document-review-and-output-contracts), proposal section 10). **Phase 1 deployment waits for a separate explicit go from the owner.**

## Purpose

A diagnostic test of expanded evidence access. It is not an estimate of the Writer's maximum capability.

**Question:** with the original Sol production instructions unchanged, do the two drafts change when each Writer receives every packet reference instead of Think's eight-file selection?

**Owner objective:**
- quality parity with direct AI;
- zero S1 errors;
- minimum clinical acceptance;
- measurable resolution of the earlier evidence-related omissions.

## Authorization (shared with `taska-review-01`)

- **Deployment:** one `mode:live` deployment of the unchanged code. Afterwards, restoration to echo and verification.
- **Runs:** two Direct Evidence Writer runs (this experiment) and one Standalone Review run (`taska-review-01`).
- **Spend:** at most $3.00 in model reservations across the three runs. About 11,700 planned compute instance-seconds.
- **Budgets:** default $2.00 case budgets, with no `wrangler.jsonc` override.
- **Not authorized:**
  - the optional addendum arm;
  - other arms, retries or revisions;
  - budget increases;
  - code changes;
  - further deployments.
- **Who operates what:** the owner performs every Studio operation. Claude Code never starts a run.

## Baseline

- **Code:** `37787f6`. `git diff 37787f6 HEAD -- src scripts skills wrangler.jsonc package.json package-lock.json` is empty, and the working tree is clean (verified 2026-12-02).
- **Current deployment:** echo `3aa50c2c-22dd-4ce2-9a9f-a7a915aa6bc1`.
  - Paid execution: disabled.
  - Writer and Judge model: `claude-sonnet-5-5`.
  - Budgets: $1 per run, $2 per case.
  - Read by `mode:status`, 2026-12-02.
- **Deployment for the runs:** `npm run mode:live -- --confirm`, which sets `MIRA_RUNTIME=claude`, `MIRA_PAID_EXECUTION=true`, Think disabled, `MIRA_MAX_TURNS=30` and `MIRA_TOOL_PROFILE=lean`. The settings from `wrangler.jsonc` are unchanged: `MIRA_MODEL=claude-sonnet-5-5`, `MIRA_BUDGET_RUN_USD=1.00` and `MIRA_RUN_DEADLINE_MIN=30`. These are the same Writer conditions as comparison 2.
- **Gateway:** the standing attestation applies.

## Inputs

**Packet:**
- **Expected hashes:** the 24 files in `prepared/packet-expected.sha256`, taken from the comparison 2 Sol case record.
- **Upload source:** `C:\Users\user\Documents\independent-eval\NLX-441-202\task-a-agent-input\`. Its 24 files match those hashes, 24 of 24 (verified 2026-12-02; only that folder was hashed).
- **Roles:** as in comparison 2. `A-16g-wf-let-01.docx` and `A-16h-wf-ho-02.docx` as `template`, the other 22 as `reference`.

**Runs:**

| Run | Instructions (paste exactly) | SHA-256 | Inputs (checked in Studio) |
| --- | --- | --- | --- |
| 1 Letter | `prepared/letter-instructions.txt`, 4,243 characters | `868b42867197d9d45c5cedef6ffb96a6e311ffe07cc8dd66df979cdca2ea83f4` | `prepared/letter-inputs.txt`: 22 references plus `A-16g-wf-let-01.docx` |
| 2 Handoff | `prepared/handoff-instructions.txt`, 5,645 characters | `b47ad828b6eeb3300bf04eb924fcf65112879f6520175c19c0afe88d8375c882` | `prepared/handoff-inputs.txt`: 22 references plus `A-16h-wf-ho-02.docx` |

**About the instructions:**
- **They are byte-identical to the comparison 2 production instructions.** They were rebuilt from `runs/taska-sol-02/think-proposals.json` by `prepared/rebuild-instructions.py`, and the result matches the `writerInstructions.sha256` values recorded in `runs/taska-sol-02/final-case-ledger.json`.
- **Studio will not alter them.** The server applies `trim()`, and neither file has leading or trailing whitespace or a CR character.

## Recorded differences from comparison 2 (unchanged; reported with the results)

1. **The input set is the intended variable:** 23 inputs instead of 8. The 22 references include `A-00-task-request.docx` and `A-MANIFEST.xlsx`.
2. **A-00 holds the task request,** so evidence access and request delivery change together.
3. **The brief and wrapper contradict the expanded input set.** They are preserved and not modified:
   - **Letter:**
     - "sources not attached to this proposal (likewise A-01 and A-04–07) are available to owner only; use evidence summaries above";
     - "A-08–10 and A-12–14 original contents not inspected by Mira beyond inventories".
   - **Handoff:**
     - "Contacts A-16b p1 §5.5 (inspected; not attached)";
     - "Sample A-01 p1 (inspected not attached)";
     - "Calibration cert and other packet originals not provided to specialist; do not assert unverified details".
   - **Wrapper (both):** "Think inspection status for the selected inputs" lists only the original eight files.
4. **Role labels:** on the direct route, non-template inputs carry no role label; production used `reference`. The template label is identical.
5. **No approved digest pin.** The route passes no `expectedSha256`. The Writer records each staged input's SHA-256, which is checked after the run against the allowlist.
6. **No proposal, digest, approval card or `productionInputs`.** The task is `custom-document-task`, as in production.
7. **New deployment and version IDs.**

## Run gates and stop rules

**Order:** letter, then handoff. The review in `taska-review-01` comes after both runs pass the gates.

**Before each start, Claude Code confirms by read-only checks:**
- the case files and roles;
- the SHA-256 of each file against `prepared/packet-expected.sha256`.

**After each run, before the next starts:**
- the artifacts are collected;
- the ledger is settled;
- the recorded instructions hash to the prepared SHA-256 (a mismatch is recorded as a paste deviation and not rerun);
- the recorded input hashes equal the allowlist;
- the container is inactive.

**Stop and report:** any failure or unexpected lifecycle state. There are no automatic retries.

**Pre-start refusal.** One owner resubmission is allowed only if all of the following hold:
- the execution records show no model invocation;
- the confirmed spend is $0;
- the reservation is fully released;
- no active run or container remains;
- the cause is identified;
- the instructions, inputs, hashes, model configuration and budgets are unchanged.

Both attempts are recorded. A second refusal, or any uncertain state, stops the experiment. Any attempt that reached the model is final.

## Evidence capture (after each run)

Capture into `runs/taska-direct-evidence-01/`:
- the run view and run record;
- the case view and case ledger;
- every artifact, downloaded unchanged, including `notes.md`;
- the verification report;
- the container state;
- the final echo status.

The manifest goes in `docs/experiments/taska-direct-evidence-01-evidence.sha256`. Original artifacts and verification reports are never modified.

## Scoring (Phase 2; prepared by Claude Code, run by the owner)

**Blind bundle:** `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-blind\`.
- **Contents:** the two new DOCX drafts and the two original Sol drafts (`746941a6…`, `055da296…`). Arms A and B are excluded.
- **Labels:** random arm labels; only the file names change.
- **Integrity:** contents and metadata byte-identical, verified by SHA-256.
- **Excluded:** notes, records, costs, scores and references.
- **Blinding limitation:** model-identifying text inside the documents is recorded as a limitation and not redacted.

**Arm mapping:** an owner-only file in `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-owner-only\`.

**Evaluator sessions:**
- the original evaluation prompt, with only the arm identifiers, count and file references changed;
- frozen and hashed before use;
- fresh, independent Grok and GPT sessions;
- each arm scored on its own first;
- recorded as new evaluations, with the 2026-12-01 results left unchanged and the evaluations never averaged;
- human correction time recorded as not measured;
- the mapping revealed only after both assessments are preserved.
