# nf-live-3 arm A continuation: handoff (2026-12-10)

**Status:** owner decisions recorded and preparation in progress. **Nothing for this continuation has been deployed or paid for.**

Deployment and paid execution need **explicit owner approval**, which has not been given yet. The owner accepted the continuation plan; approval of execution is separate.

Background:
- [nf-live-3 results](nf-live-3-results.md) (`0431052`, accepted). The stopped attempt is preserved in `runs/nf-live-3/arm-A/`.
- [Assessment and Sol plan](nf-live-2-assessment-and-sol-plan.md).

## Owner decisions (2026-12-10)

**Scope.**
- Complete **arm A only**, rerun from turn 1 in a new conversation. Do not repeat C or B.
- Model `openai/gpt-6.2-sol`, company-test only, specialist off, Unified Billing.
- Same experiment `nf-live-3`: $4.00 cohort, $2.00 per request. No new experiment and no budget increase.

**Conversation ceiling.**
- Deploy with `--writer-case-usd 4`.
- Verify the **effective deployed** `MIRA_BUDGET_TASK_USD` = 4 before any paid request.
- Confirm the continuation contract permits it, without bypassing envelope or accounting safeguards.

**Email thread.**
- Convert the identical synthetic thread to **DOCX**, preserving all text, dates, senders and message order. Verify textual equivalence after conversion.
- Prove that the **actual Original Reader path** reads it; a successful upload is not proof.
- The earlier unreadable `site-01-email-thread.md` must not cause ambiguity or duplicate-source confusion in the new conversation.
- Record the format and reading-path change as an evaluation deviation.

**Execution.**
- Do not force compaction or session search.
- Stop on unresolved usage, unfinished execution or budget refusal. Restore and verify Product Echo afterward.
- Do not change input limits, Reader limits, accounting, prompts, memory policy or evidence architecture. No code review, no general implementation, no push, no production or company-dev changes.

## Current state

**company-test.**
- Verified Product Echo `a9555744` (Think off, paid execution off).
- **Experiment `nf-live-3`:**
  - 4 runs, $0.113130 settled, all known, none open.
  - Envelope: Sol, cap 4, request 2.
  - Each request needs $2.00 of headroom, so requests are admitted while spend is at most $2.00. Arm A is about $0.03–0.05 per turn.
- **Synthetic project** (`runs/nf-live-3/setup.json`): already contains `site-01-email-thread.md` (`v-8f19d5c0-…`, 9,540 bytes, `access: too_large`), registered for the stopped attempt and recorded in `runs/nf-live-3/thread-version.json`.

**Local repository.**
- `develop` at `0431052`, not pushed.
- `src/studio/case.ts`, `src/studio/ledger-core.ts` and `scripts/test-think-accounting.mjs` show as modified, but `git diff` is empty (timestamps only). They are not code changes.

## Verified facts

**Continuation contract.**
- The experiment envelope identity is (model, capUsd, requestUsd) (`envelopeProblem`). The case ceiling `MIRA_BUDGET_TASK_USD` is not part of it.
- A **dry run passed** for:
  `node scripts/mode.mjs product-think --env company-test --profile company --dry-run --experiment nf-live-3 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --continue-experiment --writer-case-usd 4`
  The output showed `MIRA_BUDGET_TASK_USD:4` and the specialist disabled.

**Effective ceiling check after deploy.** `node runs/nf-live-3/ledger.mjs <label>` writes the Studio status. Its `status.body.budget.perCaseUsd` is `limitsOf(env).perCaseUsd`, so it must be **4**; it was 2 in the stopped attempt.

**Why A2 failed.** The Think reservation path (`project-agent.ts`, about line 1450) books the experiment, then the case ledger with `limitsOf(env)`. Case remaining = `MIRA_BUDGET_TASK_USD` − spent − reserved must be at least $2.00 (`ledger-core.ts` fixed-limit check).

**Original Reader for DOCX.**
- It runs `src/runtime/read-original.py` in the pinned reader image, with python-docx 1.2.0 and lxml 6.1.3 (`reader-requirements.txt`).
- The input is `{source, block?, table?}`. With no selection it returns an outline: the first 60 blocks, with 100-character previews.
- `block: n` returns blocks n to n+11 (12 blocks). The text is clipped to 4,200 UTF-8 bytes, with `truncated` set.
- The file limit is 8 MiB (`ORIGINAL_FILE_BYTES`). There are 12 original reads per turn (`ORIGINAL_READS_PER_TURN`).
- Each read gets an `ev-NNNN` reference (ADR-85).

**Reading the whole thread.**
- With one paragraph per line, the thread (25 messages, about 125 lines including blank ones) needs about 11 block reads, close to the 12-per-turn limit shared with the SOP and protocol reads.
- **One paragraph per message** (lines joined with explicit line breaks `<w:br/>`, which python-docx returns as `\n` in `paragraph.text`) needs 25 blocks, i.e. three reads of 12 blocks. Each read is about 12 × 390 bytes ≈ 4.7 KB, which can exceed the 4,200-byte clip.
- So check the block size against the clip. Example: one paragraph per message, with the reader called at 1, 13, 25 and `truncated` checked. If it clips, use smaller paragraphs.
- Decide the layout by running the reader script locally (below) and record it.

## Remaining steps

**1. Build the DOCX.**
- Take the exact text from `runs/nf-live-3/sources/site-01-email-thread.md` (byte-identical to the nf-live-2 turn-5 thread; `upload-thread.mjs` checks this).
- Write `runs/nf-live-3/sources/site-01-email-thread.docx`. `scripts/lib/synthetic-docx.mjs` (`zip`, `syntheticDocx`) builds valid DOCX packages, but its `para` has no line breaks. For one paragraph per message, build `document.xml` with `<w:br/>`, or use one paragraph per line.
- Keep the content synthetic.

**2. Verify equivalence and readability with the real reader script.**
- Create a scratch venv outside the repository. Install `python-docx==1.2.0 lxml==6.1.3`, ideally with `--require-hashes` from `reader-requirements.txt`; the hashes are for Linux x86-64, so on Windows install the pinned versions without hashes and record that.
- Run `python src/runtime/read-original.py docx <file> '{}'`, then `'{"block":1}'`, `'{"block":13}'`, and so on.
- Assert:
  1. The concatenated block texts (paragraphs joined in the document's order) equal the original text exactly. Compare message count, every `From`/`Date`/`Subject` line and message order.
  2. No read is `truncated` within a block window, unless that is an accepted limitation.
- Save the reader outputs as evidence, e.g. `runs/nf-live-3/arm-A-docx-reader-check.json`.
- The local check uses the same script and library versions, but it is not the deployed container. The live proof is the arm A activity: `readDocument` succeeding on the DOCX, with resolved `ev-` references.
- Optionally, **after deploying the control config and before turn 1**, check that the uploaded DOCX shows `access: "original"` in the conversation view's sources (`openDocument` metadata). That is not a model call.

**3. Avoid duplicate-source confusion.**
- Register the DOCX under a distinct name, `site-01-email-thread.docx`, titled e.g. "Site 01 email thread since visit 2 (synthetic, DOCX)". Select only the DOCX for the new arm A conversation.
- The old `.md` stays registered in the project and can still be found with `findDocuments`, listed as `too_large` (unreadable).
- **Open question for the owner, not yet investigated:** whether the Product API can remove or archive a project document, and whether removing the `.md` is acceptable. Its registration is part of the stopped attempt's record, which `thread-version.json` preserves. Otherwise, record that the `.md` is discoverable but unreadable, and report whether the model opened or mentioned it.

**4. Harness.** Do not overwrite `runs/nf-live-3/arm-A/`; `converse.mjs` refuses if it exists.
- Add a separate arm label, e.g. `A2` with output `arm-A2/`, or a copied script. Its source list is the arm A list with `site-01-email-thread.docx` instead of the `.md`.
- Turn 5 reads "(attached as site-01-email-thread.docx)". Every other turn is unchanged.
- Add a DOCX upload script modelled on `upload-thread.mjs`, writing a new version file (e.g. `thread-docx-version.json`). Never touch `thread-version.json`.
- Use the conversation title prefix `nf-live-3 A (rerun)`.

**5. Execute, only after explicit owner approval.**
1. `node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment nf-live-3 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --continue-experiment --writer-case-usd 4`
2. `node runs/nf-live-3/ledger.mjs deployed-control-a2`. Confirm specialist false, `budget.perCaseUsd` 4, experiment nf-live-3, no open run.
3. `node runs/nf-live-3/drive.mjs` (background); the owner signs in to Access.
4. Upload the DOCX (model-free) and confirm `access: original`.
5. Run the rerun arm (6 turns), then `ledger.mjs after-a2`.
6. **Always:** `node scripts/mode.mjs product-echo --env company-test --profile company`, then `ledger.mjs final-a2` and `POST http://127.0.0.1:9351/quit` (the profile is deleted).

**6. Report** in `docs/experiments/nf-live-3-results.md`, as an appended section that leaves the earlier results intact:
- clinical reasoning and deadline accuracy;
- claim-level grounding, separately from reference integrity;
- continuity, correction handling and working memory (turns 2–4, 6);
- autonomous tool selection;
- whether the thread was discovered or used before turn 5 (the DOCX is selected from turn 1);
- latency, cost, and Gateway token metadata to verify (window and run IDs);
- unexercised capabilities as unverified: compaction and session search are not expected under Sol's 64,000-character history share; the specialist is off.
- Distinguish input-delivery differences from model-quality differences against Luna (nf-live-2).

**Recorded deviations, cumulative:**
1. The thread is a document rather than message text, selected from turn 1 (accepted earlier).
2. The format changes from Markdown (direct text, `read`, no reference) to DOCX (original, `readDocument`, `ev-` references). This changes the evidence-reading path.
3. Arm A runs in a new conversation after a stopped attempt in the same experiment.
