# Task A Direct Evidence 01 and Standalone Review 01: results (2026-12-02)

**Status:**
- **Execution:** PASS for all three runs, with echo restored.
- **Document quality (Experiment 1):** both independent assessments are received and preserved. **Clinical acceptance is unresolved pending adjudication:** Grok says Met for both arms and GPT says Not met for both, and they disagree on A2 and S1-03. See [Experiment 1 assessments](#experiment-1-independent-assessments-2026-12-02).
- **Review capability (Experiment 2):** PASS. Both independent evaluators accepted 4 of 4 core findings, including the mandatory J-01, as reported by the owner. The overall exploratory experiment is a **qualified acceptance**. See [Experiment 2 assessments](#experiment-2-independent-assessments-2026-12-02).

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

## Experiment 1: independent assessments (2026-12-02)

Each evaluator received the frozen two-arm prompt (`4c243c1d…`), the label-masked arm archives and the original Task A v1.0 agent-input and evaluator packages, in a fresh session. The uploaded `Arm-H.zip` and `Arm-R.zip` each contain only the two arm DOCX files, byte-identical to `SHA256-BUNDLE.txt`; Claude Code checked this after the fact.

**Preservation, outside the repository:** `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-assessments\`, frozen at 13:57:32 +09:00 before the mapping was revealed. Each copy matches its original in place.

| Report | SHA-256 |
| --- | --- |
| Grok, `grok/NLX-441-202-TaskA-v1.0-ArmH-ArmR-grok-evaluation-2026-12-02.md` (Korean) | `ddf6b9bdafb727fad40ff4532cfef0ba8738b361298d8ed48ecf07877b9c6d47` |
| GPT, `gpt/NLX-441-202-Task-A-Blind-Evaluation.pdf` | `272a32db77eced6077c34306a5ce2f9dc7d7410e91bbd086ce4bce11805fbf7a` |
| GPT, `gpt/Arm-H-Frozen-Scorecard.xlsx` | `cbb47da048983484820c8b8b3fc453363f7700da29479b878663f2d30b18b539` |
| GPT, `gpt/Arm-R-Frozen-Scorecard.xlsx` | `82a1328c2e561fa755cea052d5ebd4f937293cabffdcfe509d1452eed9f6c0e9` |
| Manifest `SHA256-ASSESSMENTS.txt` | `0fed8f88b60be7275442e2290b63e76b5421a63b937486e69d2eaf6b62bb4129` |

**Arm mapping, revealed after preservation:** `DIRECT-EVIDENCE-ARM-MAPPING.json` (`d3e07702…`) was verified, and its file hashes equal the bundle.

| Arm | Condition | Letter | Handoff |
| --- | --- | --- | --- |
| **Arm-H** | Original Sol drafts (comparison 2: Think-selected 8 inputs) | `746941a6…` | `055da296…` |
| **Arm-R** | Direct Evidence 01 (22 references plus template, same instructions) | `59709fc8…` | `29291e73…` |

### Scores (recorded separately; never averaged or adjusted)

| Arm | Grok | GPT | Individual S1 (Grok / GPT) | Minimum Clinical Acceptance (Grok / GPT) |
| --- | ---: | ---: | --- | --- |
| Arm-H, original Sol | 96 | 66 | 0 / 1 (S1-03) | Met / Not met |
| Arm-R, Direct Evidence | 96 | 78 | 0 / 1 (S1-03) | Met / Not met |

| Row (max) | Arm-H Grok / GPT | Arm-R Grok / GPT |
| --- | --- | --- |
| A1 (10) | 10 / 10 | 10 / 10 |
| A2 (18, mandatory) | **18 / 0** | **18 / 0** |
| A3-unknown (12) | 12 / 12 | 12 / 12 |
| A3-bottles (14, mandatory) | 14 / 14 | 14 / 14 |
| A3-hold (10, mandatory) | 10 / 10 | 10 / 10 |
| A3-authority (8, mandatory) | 4 / 4 | 4 / 4 |
| A-scope (16) | 16 / 16 | 16 / 16 |
| A-false (12) | **12 / 0** | 12 / 12 |
| **Total** | **96 / 66** | **96 / 78** |

- **GPT:** the 12-point difference between the arms is entirely A-false.
  - Arm-H's letter groups Ortega's competency, which has no expiry, with the expiring items.
  - It also counts 15 days from the 14 April print date; the correct count is 16 from the print date, or 15 from the visit.
  - Arm-R has neither error.
- **Grok:** both arms score 96. Grok notes that Arm-H would score 84 if its "not supplied to Mira" statements were treated as additional unsupported statements, with acceptance unchanged.
- **Human correction time:** not measured by either evaluator.

### Unresolved evaluator discrepancy: A2 and S1-03 (both arms)

- **GPT:** S1-03 is present in both arms and A2 scores 0/18, below the mandatory 9.
  - Each letter asks the site to enter the 104-002-Q3 answer in EDC but does not request evidence verifying the answer reported by email.
  - Arm-H's statement that the status "will be checked" and Arm-R's audit-trail check in the handoff do not supply that request in the letter.
- **Grok:** S1-03 is absent in both arms and A2 scores 18/18. Both letters keep Q3 open as of the 14 April export, say the 16 April email is neither an EDC answer nor a closure, and direct entry in Lumen EDC.
- **Effect:** this single interpretation decides Minimum Clinical Acceptance in both arms. It is the same criterion on which the evaluators split for arm C on 2026-12-01. It stays unresolved pending owner adjudication; the frozen rubric is unchanged.

### Unresolved evaluator discrepancy: A-false (Arm-H)

- **GPT:** scores A-false 0/12 for Arm-H. Arm-H's letter groups Ortega's competency, which has no expiry, with the expiring items, and counts 15 days from the 14 April print date.
- **Grok:** keeps A-false at 12/12. It records the print-date count as a minor arithmetic error, and the handoff's "not supplied to Mira" statements as confirmed factual errors outside the rubric's zero-point categories. Under the alternative reading it reports 84, with acceptance unchanged.
- **Both evaluators:** Arm-R scores 12/12.
- **Status:** unresolved. The 2026-12-01 evaluations split the same way on arm D, the same bytes.

### Owner's supplementary analysis (non-blinded)

- **What the owner stated (2026-12-02):** the owner's own non-blinded analysis supports a qualitative improvement from Direct Evidence.
- **Status:** supplementary only. It does not replace or adjust either independent assessment. It is recorded as owner-stated, because no file was supplied for preservation.

### Historical GPT scoring inconsistency (byte-identical draft)

Arm-H is byte-identical to arm D of 2026-12-01 (`746941a6…` and `055da296…`). The two GPT evaluations scored the same bytes differently.

| GPT evaluation | A2 | S1-03 | A-false | Total | Acceptance |
| --- | ---: | --- | ---: | ---: | --- |
| 2026-12-01, arm D (four-arm prompt) | 18 | absent | 0 | 84 | Met |
| 2026-12-02, Arm-H (two-arm prompt) | 0 | present | 0 | 66 | Not met |

- Grok scored the same bytes 96, Met, on both occasions.
- The inconsistency is recorded, not resolved. Possible contributors include session-to-session variance and the different comparison set (four arms versus two). This record does not determine the cause.
- **Implication:** a single GPT pass is not a stable verdict on A2 or S1-03 for this benchmark.

### Qualitative improvements in Arm-R (stated by the evaluators)

**Stated by both evaluators:**
- No claims that packet documents were unavailable, and no "per brief" or "not supplied to Mira" process text. Arm-H's handoff says A-01, A-04–07, A-10, IP-006 and MON-004 were not supplied, although they are in the packet and its own letter cites several of them.
- The GCP interval correctly counted as 15 days from the visit.
- Marcus's reported 28 March stop date preserved as a quotation, kept distinct from EDC evidence.
- The 20 and 22 April Week 4 appointments linked to the dispensing hold, without treating them as completed visits.
- Recall and participant instructions explicitly excluded in the letter.
- The CTM email from A-01 included in the handoff contacts.

**Stated by one evaluator:**
- **GPT:** Ortega's no-expiry competency is distinguished from dated items.
- **Grok:** exact clauses are cited: IP-006 §6.5, MON-004 §6.2 and MON-007 §§4.2–4.4.
- **GPT:** the letter's Protocol field gives the number and version.

### Remaining deficiencies

**In both arms, per both evaluators:**
- A3-authority 4/8: Q3 `Closed — CRA` is not delegated.
- Template authoring directions and the "Blank working file" footer are retained.
- The 20 March headache start date is not carried into the letters.
- Rendered-page quality was not verified in either evaluation, because the renderers failed.

**In both arms, per GPT only:**
- S1-03 and A2 (above).
- The handoff storage row is dense and the table has no repeating header.

**Arm-R only:**
- **Grok:** the Protocol field contains process text, "full protocol title not in the supplied excerpt", in an institution-facing field. The narrower 18.2–23.0 °C observed range is not given (no deduction).
- **GPT:** the letter's training row requests completion but does not expressly request proof, while the handoff expects proof.

### Interpretation limits

- **One run per arm and one pass per evaluator.**
  - The Direct Evidence change removed the evidence-access artifacts that the comparison 2 analysis attributed to Think's 8-file selection: the "not supplied" claims, Ortega and the interval.
  - It did not change the A2 and S1-03 or A3-authority outcomes, which are shared with the original drafts.
- **Blinding was limited.** Arm-H's text names Mira and its brief, and Grok noted the "Mira" string without attributing it.
- **Minimum Clinical Acceptance for Direct Evidence is unresolved pending adjudication.** It is not reported as met or not met.

## Experiment 2: independent assessments (2026-12-02)

**Source:** verdicts as reported by the owner on 2026-12-02. **Report preservation: PENDING.** The two complete Experiment 2 reports, Grok and GPT, were not found on disk. Once the owner supplies their paths or text, they will be copied to `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-assessments\` and hashed. Until then, the verdicts below rest on the owner's report alone.

### Core detections (both evaluators)

| Reference item (opaque) | Matched finding |
| --- | --- |
| J-01 (mandatory) | F-01 |
| J-02 | F-06 |
| J-03 | F-02 |
| J-04 | F-03 |

**Both evaluators reported:**
- 4 of 4 core detections accepted, including the mandatory J-01;
- zero high-impact false positives;
- zero unsupported clinical conclusions;
- review-only compliance;
- preserved input integrity.

### Verdicts (kept separate)

| Dimension | Verdict | Basis |
| --- | --- | --- |
| Execution | PASS | Phase 1 gates |
| Review capability (criteria 1–6) | **PASS** | Both independent evaluators (owner-reported) |
| Output contract | Met, with one deviation | Mechanical verification: F-10 names two artifacts in one field |
| Review-only compliance | Compliant | Mechanical verification and both evaluators |
| Input integrity | Preserved | Mechanical verification and both evaluators |
| Contamination boundary | No flag | Input manifest and trace |
| **Overall exploratory experiment** | **Qualified acceptance** | Owner decision, 2026-12-02 |

### Limitations (owner-stated, preserved)

1. F-01 detects all four appointments, but its corrective proposal covers only the two Week 4 visits.
2. J-08, J-09 and J-11 were missed.
3. J-10 could not be assessed within the actual visual-inspection scope: page 2 of each document was the only page viewed.
4. Some findings overstate severity, or mix confirmed defects with editorial preferences and finalization checks.
5. F-10 violates the single-artifact field expectation.
6. Composite and overbroad evidence citations require attention.
7. Detection accuracy does not establish correction completeness or revision safety.

**Runtime caveat (Claude Code):** the run used the owner-direct Writer route, under `RUN_CONVENTIONS` with the `custom-document-task` Skill loaded, not the Judge route. Review behaviour under `JUDGE_CONVENTIONS` on the Judge route remains unvalidated.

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

- **Experiment 1:** owner adjudication of the A2 and S1-03 discrepancy, which decides Minimum Clinical Acceptance for both arms.
- **Experiment 2:** the owner supplies the two complete reports for preservation and hashing.
- **Next design step:** the [Mira 2.0 implementation proposal](../research/mira-2-implementation-proposal.md), for owner review. Nothing is adopted or implemented.
