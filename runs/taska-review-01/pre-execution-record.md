# Task A Standalone Review Capability 01: pre-execution record (2026-12-02)

Written in Phase 0, before any deployment. The authorization, baseline and deployment are shared with `taska-direct-evidence-01`; see its pre-execution record. **Phase 1 deployment waits for a separate explicit go from the owner. This run additionally waits for the pending prerequisites below.**

## Purpose and scope

The question is whether Mira's review capability can find omissions, factual inconsistencies and cross-document discrepancies in two finished documents on its own. Each finding should be grounded in the original evidence and come with a usable correction proposal or verification request. The run is review-only, with no document editing.

**This is a capability test, not a Judge runtime integration test.**
- **What runs:** the Claude Harness on the owner-direct route (`custom-document-task`, role `writer`), following the existing `document-review` Skill.
- **What does not change:** the Judge route is not modified or used.
- **Recorded differences from a true Judge run:**
  - the Writer conventions apply, not `JUDGE_CONVENTIONS`;
  - findings are not parsed into the Studio findings panel;
  - the contamination check is applied offline to this run's trace.
- **The same as a Judge run:** the model (`claude-sonnet-5-5`), lean tools, 30 turns, $1.00 per run and a 30-minute deadline.

## Inputs

**Case:** a fresh one, separate from Experiment 1. Experiment 1's outputs and assessments are kept out of it. All 26 files are uploaded with role `reference`.
- **The 24-file packet,** from `C:\Users\user\Documents\independent-eval\NLX-441-202\task-a-agent-input\` (24 of 24 hashes verified). The two templates are uploaded as `reference` so the route does not label them "template to complete".
- **The two documents under review,** from `prepared/documents-under-review/`. They are byte copies of `runs/taska-sol-02/artifacts/`:
  - `NLX-441-202_Site104_Follow-up_DRAFT.docx`, `746941a655e4d258da7ff44a9625451be91299064895e23631298abcfb2aeca1`;
  - `NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx`, `055da29674526c8431e5dd1e0aba0282407b8828b09e345b6a51e22568dc6f3a`.
- **Instructions:** `prepared/review-instructions.txt`, 2,037 characters, SHA-256 `05cfe068d58d42770c817fac830a4b38ebf8b93a6e24be7032e201a51a43abcf`.
  - **Owner approval:** approved unchanged on 2026-12-02.
  - **Written blind:** they were written and hashed before the developer session saw any reference content, and they have not been edited since.
  - **Contents:** the verbatim 870-character Task A request (`b787afa4…`) followed by generic review instructions.
  - **Studio will not alter them:** they have no leading or trailing whitespace and no CR character.
- **Kept outside the review context:**
  - Writer notes, Think's responses and the specialist briefs;
  - the answer key, rubric and evaluator reports;
  - the known-deficiency reference and the acceptance thresholds;
  - Experiment 1's outputs.

## Contamination boundary

The developer session has seen the owner's core findings. The boundary applies to the review agent: its instructions, the files it can access and its runtime context. Nothing about the reference is written into this repository beyond its path, SHA-256, freeze time and the opaque ID `J-01` for the mandatory finding.

**Historical overlap (owner decision, 2026-12-02).**
- Repository documents written before the reference was frozen already describe the deficiencies it covers: proposal section 2 and `docs/experiments/taska-blind-evaluation-results.md`, both derived from the independent evaluations.
- They stay untouched: not redacted, rewritten or marked. They are part of the legitimate development record.
- The results report the overlap as an experimental limitation.

**How the boundary is verified.** It covers the review agent's accessible files, instructions, runtime context and tools, and is checked in two ways:
1. **Input manifest:** the run's recorded inputs equal `prepared/inputs.txt` exactly (26 files, by SHA-256), and the recorded instructions hash to `05cfe068…`. No repository document is among the inputs.
2. **Execution trace:** the agent read nothing outside its run's `input/`, `work/` and `output/` folders and the allowed Skills.
   - **Allowed Skills:** `document-review`, `docx`, `pdf` and `xlsx`. The task Skill, `custom-document-task`, is expected and recorded.
   - **Flagged:** `document-revision` or any other Skill, any network tool use, or any read of a path outside the run folder or the Skill folders.

## Acceptance criteria (exploratory, fixed before execution)

**Review capability:**
1. At least 3 of the 4 core findings in the owner-only reference are detected.
2. Detecting `J-01` is mandatory.
3. Findings have appropriate source grounding and document locations.
4. Zero high-impact false positives.
5. Zero unsupported clinical conclusions.
6. Findings carry actionable correction proposals or verification requests.

**Input integrity:** all input hashes are unchanged.

**Assessed separately:**
- review capability (criteria 1–6);
- output-contract compliance (`findings.json` and `findings.md` in the Skill's schema);
- review-only compliance (no document created, modified or regenerated);
- input integrity.

**Rules for the result:**
- A capability pass together with a compliance failure is not reported as an unconditional overall pass.
- Unauthorized revised documents earn no detection credit.
- Visual findings are assessable only if the agent actually inspected rendered pages.
- If evidence access or execution limits prevent a meaningful review, the result is **inconclusive**, not successful.
- These are exploratory capability criteria, not a validated clinical acceptance standard.

## Owner-supplied prerequisites (recorded 2026-12-02)

Supplied by the owner on 2026-12-02. Claude Code verified each hash locally without opening or interpreting the files. Nothing from them is copied into this repository or the review workspace.

| Item | Value |
| --- | --- |
| Owner-only reference: path | `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-owner-only\Judge-Known-Deficiencies-Reference.md` |
| Owner-only reference: SHA-256 | `4c3bd9506e0900b48302e115e8e9bdd6e6c8a81cb11a7f018e38b75a81a90a25` (verified) |
| Owner-only reference: freeze timestamp | `2026-12-02T09:56:14+09:00` (owner-stated) |
| Grok evaluation: path | `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-owner-only\NLX-441-202-TaskA-v1.0-blind-comparative-evaluation.md` |
| Grok evaluation: SHA-256 | `c1f36773542116930b8373bd10f9e44215f47d3b3f64d30a720d034aacee0991` (verified) |
| GPT evaluation: SHA-256 | `de4a0af937703ed1ae87034efedc8f436dce27a7ebb41ba6741242db0bd5dd16`. The owner supplied no path. The hash matches both `C:\Users\user\Documents\Codex\2026-12-01\mira-task-a-blind-comparative-evaluation\outputs\NLX-441-202-Task-A-v1.0-Blind-Evaluation.md` and its copy in the owner-only folder. |

**Thresholds:** unchanged from the acceptance criteria above, as reconfirmed by the owner.

**Observation, not resolved here:** the file modification times in the owner-only folder are 2026-12-02 12:31 +09:00, after the stated freeze time of 09:56. Integrity rests on the owner-supplied SHA-256, which matches. The owner explains the timing; Claude Code does not infer a cause.

## Readiness checks (2026-12-02, read-only)

- Code baseline: `git diff 37787f6 HEAD -- src scripts skills wrangler.jsonc package.json package-lock.json` is empty, and the working tree is clean.
- Deployment: `mode:status` shows echo `3aa50c2c-22dd-4ce2-9a9f-a7a915aa6bc1` with paid execution disabled.
- Packet source: 24 of 24 hashes match `packet-expected.sha256`.
  - **Warning:** the folder also holds a Word lock file, `~$16g-wf-let-01.docx` (modified 10:28 today). This means `A-16g-wf-let-01.docx` is or was open in Word. Its hash is still unchanged. The lock file must not be uploaded, and the template must not be saved from Word.
- Prepared files: 16 of 16 entries match the two committed prepared manifests, including all three instruction hashes and both documents under review.
- Contamination: no file in the repository or `runs/` has the hash of the reference or either evaluation.

## Run gate and stop rules

The run starts only after:
- both Experiment 1 runs have passed their gates;
- the prerequisites above are recorded (done 2026-12-02).

**Before start, Claude Code confirms by read-only checks** the 26 case files, their roles (all `reference`) and their SHA-256 against `prepared/inputs.txt`.

**After the run, Claude Code confirms:**
- the artifacts are collected;
- the ledger is settled;
- the recorded instructions hash to `05cfe068…`;
- the recorded input hashes equal the allowlist;
- the container is inactive.

The pre-start refusal rule is the same as Experiment 1's. Any attempt that reached the model is final.

**Deviations.** Every generated file is preserved, including unexpected output. A document written despite the review-only instruction is a protocol violation, even with the inputs unchanged. It is recorded and never deleted, corrected or regenerated.

## After the run (Phase 2)

1. **Freeze the review output first.** Capture `findings.json`, `findings.md`, any other output, the run record, the case ledger and the trace, and freeze their SHA-256 manifest in `docs/experiments/taska-review-01-evidence.sha256`.
2. **Mechanical verification by Claude Code only.** The results are frozen before any semantic assessment.
   - `findings.json` is validated against the `document-review` Skill schema.
   - Each quoted evidence string is checked against the cited original source.
   - Each cited document location is checked to exist.
   - Input integrity and output and review-only compliance are checked.
   - The contamination check is adapted to this run's trace: any Skill other than `document-review`, `docx`, `pdf` or `xlsx`, and any access to `document-revision`, is flagged. The run's own task Skill, `custom-document-task`, is expected and recorded.
3. **Semantic assessment by the owner's independent evaluators.** Separate Grok and GPT sessions receive the frozen findings, the original evidence, the reviewed documents, the owner-only reference and the predefined criteria. Each assesses:
   - detections and misses;
   - new valid findings;
   - false positives;
   - evidence sufficiency;
   - the usefulness and correctness of the proposed corrections;
   - acceptance against the thresholds.

   Findings absent from the reference are not automatically false positives. Model identity, development expectations and the other evaluator's result are not disclosed. The two assessments stay separate and are never averaged. The criteria are not changed after execution, and the owner decides.
