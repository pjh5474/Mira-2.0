# Phase 1 execution log (shared by taska-direct-evidence-01 and taska-review-01)

## 2026-12-02: Phase 1 authorized by the owner

- The owner accepted the freeze-timestamp discrepancy as an observation. It is not to be speculated about, and nothing is to be altered or re-frozen.
- **Pre-deploy checks:**
  - the Word lock file is gone and no `~$` files remain in the packet folder;
  - templates A-16g and A-16h are unchanged, with the packet at 24/24 OK;
  - the code is unchanged since `37787f6` and the working tree is clean.
- **Deployment:** `npm run mode:live -- --confirm` produced version `43b2edf3-8cd6-4279-9d0d-0a3693bf801a`. Verified by `mode:status`:
  - runtime LIVE with paid execution enabled;
  - Writer model `claude-sonnet-5-5`;
  - turn cap 30 with lean tools;
  - $1 per run and $2 per case;
  - Think disabled.
- **Next:** the owner creates the Experiment 1 case and uploads the packet. A read-only check follows before Run 1.

## Experiment 1: case check before Run 1 (read-only GETs)

- **Case:** `case-60be9d7d-0a70-4e2e-a790-4c2519c70e88`, titled "Task A Direct Evidence 01" (the only case with that title).
- **Files:** 24 of 24 match their names, roles (22 `reference`, 2 `template`) and SHA-256. Each hash agrees three ways: the value Studio recorded, the downloaded bytes and `packet-expected.sha256`.
- **No extra files:** nothing outside the manifest, and no `~$` lock files.
- **Runs:** 0.
- **Budget:** $2.00 per case, $0 spent, $0 reserved.
- **Case view saved:** `pre-run1-case.json`.
- **Result:** ready for Run 1.

## Run 1 (letter) gate: PASS

- **Run:** `01bc64ea-015d-4a64-8ac2-383d6d1df654`, `custom-document-task`, model `claude-sonnet-5-5`.
  - Status: `collected`, outcome `succeeded`.
  - Time: 203.8 s elapsed, of which the agent took 108.7 s.
  - Size: 14 messages, 14,632 output tokens.
- **Ledger:** settled. $1.00 was reserved and $0.479553 spent (an estimate, not provider billing). The case total is $0.479553 spent, $0 reserved and $1.520447 remaining.
- **Instructions:** the brief recorded in the session trace (`BRIEF.md`, "Instructions from the CRA") holds 4,243 characters and is identical to `prepared/letter-instructions.txt`, SHA-256 `868b4286…`.
  - The admin ledger view leaves out instructions (case.ts:54), so the trace is the record: it is the text the Writer actually saw.
  - Trace: `run1-letter-trace.jsonl`, `da29f432…`.
- **Inputs:** 23 recorded inputs equal `prepared/letter-inputs.txt`, and every SHA-256 matches `packet-expected.sha256`. The ledger `inputNames` are identical.
- **Artifacts:** downloaded unchanged into `artifacts/run1-letter/`, with SHA-256 matching the record.
  - `NLX-441-202_Site104_Follow-up_DRAFT.docx`: 41,363 bytes, `59709fc8…`.
  - `notes.md`: 4,478 bytes, `bd92240b…`.
  - An intermediate PDF, `7e471633…`, is listed in the record but was not downloaded.
- **Verification report:** `ok: true`, level `limited`. The soft checks on the structure skeleton, counts and table grid (36 to 48 cells) failed. No hard check failed.
- **Container:** the run's instance is inactive, and no live instances remain.
- **Captured:** `run1-letter-{case-ledger,run-view,run-record,case-view,container-inventory,trace,brief}`.

## Run 2 (handoff) gate: PASS

- **Run:** `d53c9b1b-ff28-4391-96c8-8a006a78feef`, `custom-document-task`, model `claude-sonnet-5-5`.
  - Status: `collected`, outcome `succeeded`.
  - Time: 211.6 s elapsed, of which the agent took 130.0 s.
  - Size: 16 messages, 16,859 output tokens.
- **Ledger:** settled. $1.00 was reserved and $0.512836 spent (an estimate).
- **Case total after both runs:** $0.992389 spent, $0 reserved and $1.007611 remaining.
- **Instructions:** the brief recorded in the trace holds 5,645 characters and is identical to `prepared/handoff-instructions.txt`, SHA-256 `b47ad828…`.
  - The gate script's ledger-field check reports FAIL because the admin ledger view leaves out instructions. That is a known limitation of the view, not a deviation.
  - Trace: `run2-handoff-trace.jsonl`, `bbf62b42…`.
- **Inputs:** 23 recorded inputs equal `prepared/handoff-inputs.txt`, including `A-16h` and excluding `A-16g`. Every SHA-256 matches the packet.
- **Artifacts:** downloaded unchanged into `artifacts/run2-handoff/`.
  - `NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx`: 42,303 bytes, `29291e73…`.
  - `notes.md`: 4,463 bytes, `cd811163…`.
- **Verification report:** `ok: true`, level `limited`. Only soft checks on the structure skeleton, counts and grid failed.
- **Container:** the run's instance is inactive, and no live instances remain.
- **Experiment 1 is complete:** both gates passed.

## Experiment 2: case check before the review run (read-only GETs)

- **Case:** `case-f582a19f-4f91-41cd-973f-3bbb35b9836b`, titled "Document Review 01" (the only case with that title).
- **Files:** 26 of 26 match their names, the role `reference` and SHA-256. Each hash agrees three ways: the value Studio recorded, the downloaded bytes and `runs/taska-review-01/review-expected.sha256`, which is derived from `prepared/inputs.txt` with the upload-note suffixes removed.
  - The documents under review are the Sol originals, `746941a6…` and `055da296…`, not the Experiment 1 outputs.
- **Runs:** 0.
- **Budget:** $2.00 per case, $0 spent.
- **Case view saved:** `runs/taska-review-01/pre-run-case.json`.
- **Result:** ready for the review run.

## Review run gate: PASS

- **Case and run:** case `case-f582a19f-4f91-41cd-973f-3bbb35b9836b`, run `9867489c-f0fc-46a0-83e2-660341de67a3`.
  - `custom-document-task`, model `claude-sonnet-5-5`.
  - Status: `collected`, outcome `succeeded`.
- **Ledger:** settled. $1.00 was reserved and $0.48716 spent (an estimate). Nothing remains reserved.
- **Instructions:** the brief recorded in the trace holds 2,037 characters and is identical to `prepared/review-instructions.txt`, SHA-256 `05cfe068…`.
- **Inputs:** 26 recorded inputs equal `prepared/inputs.txt`, and every SHA-256 matches.
- **Outputs:**
  - `findings.json`: 18,831 bytes, `def894da…`.
  - `findings.md`: 16,753 bytes, `bbcd71be…`.
  - No document was produced; there are no other deliverables or intermediates.
- **Container:** the run's instance is inactive, and no live instances remain.
- **Trace:** `review-trace.jsonl`, `83e16f53…`.

## Echo restored

- `npm run mode:echo` produced version `c1aeb6f7-a008-4186-96d2-d17fd884c9b2`, verified as runtime echo with paid execution off and Think off.
- The final container inventory lists 77 instances, none of them live.

## Totals

| Run | Spend (estimate) |
| --- | --- |
| Letter | $0.479553 |
| Handoff | $0.512836 |
| Review | $0.48716 |
| **Total** | **$1.479549** |

- Each run reserved $1.00, sequentially; peak concurrent reservation was $1.00, against the $3.00 authorized.
- No retries and no pre-start refusals.

## Evidence frozen (before any assessment)

- `docs/experiments/taska-direct-evidence-01-evidence.sha256`: 22 files.
- `docs/experiments/taska-review-01-evidence.sha256`: 13 files.
- 35 of 35 verify OK.
- The execution log is excluded because it is still being appended.

## Trace boundary check (mechanical; `runs/taska-review-01/boundary-check-output.txt`)

- **Tools used:** Bash (12 calls), Skill (3), Read (2). No network tools, no `curl`, `wget` or URLs, and no `document-revision` reference.
- **Skills invoked:** `custom-document-task` (expected), `document-review` and `docx`. No other Skill.
- **Reads:**
  - the run's `input/` folder;
  - the run's `work/` folder, including two rendered page images, `work/r/*-2.jpg`, read with Read;
  - the docx Skill scripts under the harness session's `.claude/skills/docx/`.
- **Writes:** only `work/` and `output/`.
- **Paths flagged by the regex:** all are relative fragments inside the run folder or the Skill folder. None points outside the boundary.
- **Result:** no boundary flag.

## Phase 2 (offline, 2026-12-02)

- **Mechanical verification of Experiment 2:**
  - Report: `runs/taska-review-01/mechanical-verification-report.md`, `c9e223cc…`.
  - Frozen in `docs/experiments/taska-review-01-mechanical.sha256` (7 of 7 OK).
- **Blind bundle:** built in `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-blind\`, with `SHA256-BUNDLE.txt` at `57a8a9c3…`.
  - The mapping and blinding notes are owner-only (`d3e07702…` and `931ccd89…`).
  - The label-to-arm mapping is deliberately not recorded here.
- **Evaluation prompt:** pending from the owner.

## Experiment 1 assessments (2026-12-02)

- **Preserved** in `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-assessments\` at 13:57:32 +09:00. Manifest `SHA256-ASSESSMENTS.txt` is `0fed8f88…`, 4 of 4 OK, and each copy matches its original.
- **Mapping:** revealed only after preservation, and verified at `d3e07702…`. Arm-H is the Sol original; Arm-R is Direct Evidence 01.
- **Uploaded archives:** the owner-made `Arm-H.zip` and `Arm-R.zip` contain only byte-identical arm files.
- **Results:** recorded in `docs/experiments/taska-direct-evidence-review-01-results.md`.
