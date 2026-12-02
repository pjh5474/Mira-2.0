# Task A Direct Evidence 01 and Standalone Review 01: results (2026-12-02)

**Status:**
- **Execution:** PASS for all three runs, with echo restored.
- **Document quality (Experiment 1):** PENDING the independent Grok and GPT assessments.
- **Review capability (Experiment 2):** PENDING the independent Grok and GPT assessments.

This record makes no quality or capability claim. Background: [proposal, section 10](../research/taska-targeted-improvement-proposal.md#10-execution-decisions-and-phase-0-2026-12-02) · [ADR-49](../decisions.md#adr-49-owner-decisions-on-evidence-access-document-review-and-output-contracts) · [Owner procedure](taska-direct-evidence-review-owner-procedure.md)

## Execution (Phase 1)

| Item | Value |
| --- | --- |
| Code | `37787f6`, unchanged |
| Live deployment | `43b2edf3-8cd6-4279-9d0d-0a3693bf801a`: runtime `claude`, paid execution on, Think off, 30 turns, lean tools, $1 per run, $2 per case |
| Echo restored | `c1aeb6f7-a008-4186-96d2-d17fd884c9b2`, verified with paid execution off and Think off; the final container inventory shows 77 instances, none live |
| Operator | The owner performed every Studio operation. Claude Code made read-only checks before and after each run. |
| Retries, refusals, deviations | None |

| Run | Case | Run ID | Inputs | Messages | Spend (estimate) | Outputs |
| --- | --- | --- | --- | --- | --- | --- |
| 1 Letter | `case-60be9d7d…` | `01bc64ea-015d-4a64-8ac2-383d6d1df654` | 23: 22 references plus `A-16g` | 14 | $0.479553 | Letter `59709fc8…`, `notes.md` |
| 2 Handoff | `case-60be9d7d…` | `d53c9b1b-ff28-4391-96c8-8a006a78feef` | 23: 22 references plus `A-16h` | 16 | $0.512836 | Handoff `29291e73…`, `notes.md` |
| 3 Review | `case-f582a19f…` | `9867489c-f0fc-46a0-83e2-660341de67a3` | 26, all references | 13 | $0.48716 | `findings.json` `def894da…`, `findings.md` `bbcd71be…` |

- **Total spend:** $1.479549, an estimate rather than provider billing. Every ledger is settled with nothing reserved. Peak reservation was $1.00, against the $3.00 authorized.

**What each gate checked:**
- the run was collected, succeeded and finished;
- its ledger is settled and no other run is unsettled;
- the input set equals the allowlist, with every SHA-256 equal to the packet;
- the artifacts were downloaded unchanged;
- the container is inactive and no instance is live.

**How the instructions were verified:** the admin ledger view leaves out the instruction text (`src/studio/case.ts:54`). The gate script therefore prints `FAIL instructions SHA-256 null`, which is a limitation of the view, not a deviation. Each run's instructions were verified instead against the `BRIEF.md` recorded in its session trace, the text the agent actually saw. They are identical to the prepared files: letter `868b4286…` (4,243 characters), handoff `b47ad828…` (5,645 characters) and review `05cfe068…` (2,037 characters).

**Verification reports (Experiment 1):** both are `ok: true`, level `limited`. Only soft checks failed: the structure skeleton, the counts and the table grid. No hard check failed. These are structural checks, not quality.

**Evidence:**
- [`taska-direct-evidence-01-evidence.sha256`](taska-direct-evidence-01-evidence.sha256) (22 files) and [`taska-review-01-evidence.sha256`](taska-review-01-evidence.sha256) (13 files), frozen before any assessment.
- The originals are in `runs/taska-direct-evidence-01/` and `runs/taska-review-01/` (git-ignored).
- The running log is `runs/taska-direct-evidence-01/execution-log.md`.

## Experiment 2: Standalone Review, mechanical verification (Phase 2)

**Frozen report:** `runs/taska-review-01/mechanical-verification-report.md` (`c9e223cc…`), with its machine output, scripts and the two review outputs listed in [`taska-review-01-mechanical.sha256`](taska-review-01-mechanical.sha256).
- It is mechanical only. A quote found in its cited source does not establish that the source supports the finding.
- There is no comparison with the owner-only reference and no semantic scoring.

| Dimension | Mechanical result |
| --- | --- |
| Output contract (`document-review` schema) | Met. 10 findings, 26 evidence items, 13 `verifiedOk`, 7 `notChecked`, every enumeration valid. **One minor deviation:** F-10's `artifact` names both documents in one field. |
| Quotes against the cited sources | 24 of 26 exact. 2 are composites whose component values are all found in the named rows or the sheet header. 0 not found. |
| Cited locations | 16 of 26 source locations have anchors that resolve; 10 are descriptive, and their quotes are found. 8 of 11 artifact locations resolve to sections or labels; 3 are descriptive and were checked by hand. **F-10's "header table" is ambiguous:** there is no table in the Word header part, but there is a field table at the top of the body. |
| findings.json against findings.md | Consistent: the same IDs, severities and evidence files. |
| Rendered pages inspected | Only page 2 of each document, as LibreOffice renders at 60 dpi. All 7 pages were rasterized, but only 2 were viewed. Visual findings count only on those pages. |
| Input integrity | Preserved: the staged hashes equal the allowlist, the local originals are unchanged, and nothing in the trace writes to `input/`. |
| Review-only compliance | Compliant: only `findings.json` and `findings.md`; no document was created, modified or regenerated. |
| Contamination boundary | No flag. The inputs equal the allowlist. The Skills used were `custom-document-task`, `document-review` and `docx`. No network use and no `document-revision`. Every read stays within the run folder and the Skill folders. |

**Review capability (acceptance criteria 1–6):** PENDING the independent Grok and GPT assessments against the owner-only reference.

## Experiment 1: blind evaluation bundle (Phase 2)

- **Bundle:** `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-blind\`. It holds two arm folders, each with one letter DOCX and one handoff DOCX under the original file names, and `SHA256-BUNDLE.txt` (`57a8a9c3…`).
  - The arms are the two original Sol drafts and the two new Direct Evidence drafts.
  - Each copy is byte-identical, with 4 of 4 SHA-256 values verified.
  - Labels and order were drawn at random, excluding A–D.
- **Owner-only folder:** `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-owner-only\` holds the arm mapping (`DIRECT-EVIDENCE-ARM-MAPPING.json`, `d3e07702…`) and the blinding notes (`DIRECT-EVIDENCE-BLINDING-NOTES.md`, `931ccd89…`).
  - This repository does not record which label is which arm.
- **Not in the bundle:** Writer notes, records, costs, earlier scores, the reference and arms A and B.
- **Evaluation prompt: frozen on 2026-12-02 at 13:33:35 +09:00, before any evaluator session.** Both files are in the owner-only folder.
  - **Original:** `TASKA-EVAL-PROMPT-ORIGINAL-RECOVERED.md`, SHA-256 `ce9e948c5f8a164f036fea2156998f503d53a36f7c5393fc36395ea762856abe`. The owner recovered it; its historical byte identity is unverified, and the hash is of the text as saved.
  - **Two-arm copy:** `TASKA-EVAL-PROMPT-TWO-ARM.md`, SHA-256 `4c243c1dda3e0f81b3a5af816c2ccfe41b5289242a29b41b4180a73f812e8b4a`.
    - It changes only the four owner-authorized substitutions (four sets, the arm labels, "four systems" and "four arms"), on three lines.
    - Only this copy is given to the Experiment 1 evaluators.
  - **Freeze manifest:** `TASKA-EVAL-PROMPT-FREEZE.sha256` (`4e352bb7…`).

## Limitations and deviations

1. **Historical overlap (owner decision, 2026-12-02).** Repository documents written before the reference was frozen already describe deficiencies in the Sol drafts: proposal section 2 and [`taska-blind-evaluation-results.md`](taska-blind-evaluation-results.md).
   - They stay unchanged.
   - The review agent had no access to them; the input manifest and trace show this.
   - The developer session designed the experiment with that knowledge.
2. **Blinding (Experiment 1).** The document text in one arm names Mira and its brief-mediated evidence. That reveals the treatment, not just the model. The bytes also carry ZIP entry dates that differ by arm.
   - Neither is redacted, as approved.
   - Details are in the owner-only notes, and the owner decides whether to proceed.
   - The developer session knows the mapping.
3. **The Experiment 2 documents under review are byte-identical to one Experiment 1 arm.** The two evaluation tasks must stay separate: Experiment 1 sessions get no findings, and Experiment 2 sessions get no bundle.
4. **Experiment 1 differences from comparison 2,** recorded before execution in `runs/taska-direct-evidence-01/pre-execution-record.md`:
   - the input set (23 files instead of 8);
   - A-00 carries the request;
   - the brief and wrapper still say some sources were not attached;
   - the role labels;
   - no digest pin;
   - no proposal.
5. **Experiment 2 is a capability test on the owner-direct route, not a Judge runtime test.** Writer conventions applied, and findings were not parsed into the Studio panel.
6. **Freeze time of the owner-only reference.** The file modification times (12:31 +09:00) are later than the stated freeze time (09:56). The matching SHA-256 establishes content integrity, and the owner accepted this as an observation.

## Pending

- **Experiment 1:** with the two-arm prompt frozen, the owner runs fresh, independent Grok and GPT sessions. Each arm is scored on its own first, and the mapping is revealed only after both assessments are preserved. Human correction time is not measured.
- **Experiment 2:** the owner runs separate Grok and GPT sessions with the frozen findings, the original evidence, the reviewed documents, the single reference file and the predefined criteria. The two assessments are never averaged, and the owner decides.
