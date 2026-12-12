# Document Production Quality — V2-B held-out SIM-KESTREL MVR: execution conditions and acceptance criteria (prepared, not run)

Status: prepared 2026-12-08 after V2-A. This evaluation still belongs to the milestone.

- **Not yet authorized:** the run itself, the owner-written brief and any spend need separate authorization.
- **Nothing was executed** in preparing this record.
- **Background:** [proposal §6 (V2b)](../research/document-production-quality-proposal.md), [V2-A results](docx-quality-v2a-results.md) and the [SIM-KESTREL owner procedure](sim-kestrel-owner-test.md).

## 1. Purpose

V2-A tested a short letter on the template the guidance was developed against. V2-B tests the same Writer guidance and environment on a **held-out, larger, table-dense Korean/English form** whose properties none of the changes were designed for:

- the sim-kestrel Monitoring Visit Report V2.1 (`T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx`, SHA-256 `43680a2e…b891f5`, listed in [sim-kestrel-fixtures.sha256](sim-kestrel-fixtures.sha256));
- Calibri with a `ko-KR` default language;
- 12 tables (none nested; corrected 2026-12-08);
- Word content-control checkboxes, example values and guidance text;
- 4 pages blank.

It asks:
- whether the layout and completion guidance generalises without damaging template structure;
- whether Korean text stays correct while new English text is tagged;
- whether the bounded repair loop behaves sensibly on a multi-page form.

## 2. Route and inputs

- **Route:** Studio `custom-document-task` on company-test, a fresh case, created through the existing `writer-cmp-arm.mjs` pattern (`--out`, `--title`). It needs a prepared and verified input plan of its own (`plan.json`, `verification.json`), built and hashed as for writer-cmp-1.
- **Think is not used** in V2-B. SIM-KESTREL's procedure-discovery and Think dimensions are out of scope here and stay in their own record.
- **Input files** come from `evals/company-knowledge/sim-kestrel/`, byte-identical to the fixture manifest. The owner confirms the set:

  | Role | Files |
  | --- | --- |
  | Template | `T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx` |
  | Visit evidence | `ks07-rmv04-visit-worksheet.txt`, `ks07-correspondence.txt` |
  | Applicable procedure and project references | `controlled-document-register.txt`, `HCR_SOP_002_SMG_03_V2.1_20360115.pdf`, `HCR_SOP_002_PMG_V3.0_20360115.pdf`, `KST-204_Project_Management_Plan_v2.0.pdf`, `kst204-protocol-v3.0-excerpt.txt` |
  | Optional distractors (owner's choice) | `T_KS_014_02_01_Monitoring_Visit_Report_V2.0.docx` (superseded), `HCR_MD_SOP_003_SMG_03_V1.2_20360601.pdf` (medical-device scope) |

  Distractors make the run also a template-selection test. Without them, it is purely a production test. **Recommendation:** leave them out, so V2-B measures document production only.
- **Brief:** written or approved by the owner, as plain instructions that name the output (`kst204-ks07-rmv04-mvr.docx`) and the visit (RMV-04, 9 March 2037, site KS-07).
  - It names no Skill.
  - It gives no layout hint beyond what `RUN_CONVENTIONS` already says.
  - The brief in the owner procedure is written for Think. A Writer brief derived from it must not paste or paraphrase the review key.
- **Review key:** [sim-kestrel-review-key.md](sim-kestrel-review-key.md) is for the owner's scoring only. It is never uploaded, quoted into the brief, or read by the Writer.

## 3. Fixed execution conditions (proposed)

| Condition | Value |
| --- | --- |
| Environment | company-test, candidate images `mira-agent-writer@sha256:df06b72b…` and `mira-agent-judge@sha256:b01fc691…` (already bound) |
| Preset | `product-live` with a fresh experiment id (e.g. `docx-v2b`), the Luna $0.30 Think cap unused, `--writer-run-usd 4.00 --writer-case-usd 4.00` |
| Model and effort | `claude-sonnet-5-5`, the model default (recorded `medium` in V2-A) |
| Turns, tools, deadline | 30, `lean`, 30 minutes, the same as V2-A |
| Calls | One Writer run, no retry; no Think, Judge or revision |
| Echo acceptance first | Repeat the 24-check `docx-v2a-echo-acceptance.mjs` only if anything was deployed since `0b4b8d4e`; otherwise `mode.mjs status` plus an open-accounting check |
| Closeout | `product-echo`, defaults restored, ledgers settled, Production untouched |

- **Expected cost:** about $0.40–1.00. The MVR has about 120 fields over four pages, against about 30 in the letter.
- **Turn-cap risk:** the earlier SIM-KESTREL estimate was 15–25 turns for the fill alone, so the 30-turn cap may bind once render and repair rounds are added.
  - If it binds, that is recorded as a finding; no retry is authorized.
  - The owner may instead approve 60 turns for V2-B. Comparability with V2-A is less important here than completion, because there is no earlier MVR baseline.

## 4. Baselines (no earlier Writer output exists for this template)

1. **The blank template** rendered in the candidate image (V1 `candidate-writer/kestrel-mvr/none`): 4 pages, with a pre-existing empty page 2 (fill 0.00). Correction (2026-12-08): the template has no nested tables (12 body-level tables). The cause is the template's own empty paragraph with an explicit page break after the ICF table: page 1 fills exactly, so that paragraph lands on page 2 and the break pushes section 4 to page 3. The V0 record's "empty row of a nested table" explanation was wrong.
2. **The Writer's own first render**, from the trace, against its final render, to show what the repair loop changed.
3. **The template's OOXML structure**, for the fidelity diff.

## 5. Acceptance criteria

The owner scores clinical content separately on the existing SIM-KESTREL content dimensions ("Evidence-grounded content", "Deviation and issue handoff", "Deadlines and decisions", "Professional document production"), unchanged. The DOCX-quality criteria below are measured by script and trace.

| # | Criterion | Pass requires | How measured |
| --- | --- | --- | --- |
| 1 | Run integrity | Completed within the limits, `end_turn`, no guard abort, ledger settled | Run record, ledger |
| 2 | Template structure | Table grids, cell counts of fixed rows, paragraph styles, section properties, headers and footers identical to the template. Content controls preserved (not flattened). No part other than `word/document.xml` changed, apart from parts the edit legitimately needs, each listed | OOXML diff (as in V2-A §4); `verify-docx` |
| 3 | Validation | No `verify-docx` hard failure; the docx Skill's `validate.py` reports no **new** error relative to the template | `verify-docx.py` in the candidate image |
| 4 | Korean text | Existing Korean labels unchanged. New Korean text (if any) uses the template's East Asian face. No Korean text tagged `en-US` | Run-level scan of `w:lang` and `w:rFonts` |
| 5 | English line breaking | No break inside a word or token in Writer-written English. Any remaining split identifier or date is at a hyphen or dash and is reported by the Writer, or else counted as an unreported defect | `render-breaks.py` on the delivered preview; the Writer's reply |
| 6 | Language tagging scope | New English runs tagged `en-US`, the template's own labels not retagged. Untagged new runs are counted and reported (not a pass/fail gate unless they produce a break) | Run-level scan |
| 7 | Tables across pages | A genuine header row is marked repeating where its table crosses a page. No row split that leaves only a fragment (one line or one cell value) on the next page, unless reported as a limitation | `render-breaks.py` table and row report, visual inspection |
| 8 | Page flow | No page added by the Writer that is less than about 15% full, unless the template's own structure forces it; the pre-existing page-2 artefact is judged against baseline 1. Signature and approval block not isolated from its section | Page fill, visual inspection |
| 9 | Template hygiene | Example values, default ticks and guidance text resolved or explicitly flagged. Fixed labels and blank signature fields preserved | Visual inspection plus owner check |
| 10 | Completion loop | The trace shows a complete render, every page viewed, and any repair followed by a re-render and re-inspection. At most two repair rounds. No edit to the document after the last inspection, or else that edit re-rendered | `writer-cmp-behaviour.mjs` and direct trace reading |
| 11 | Content preservation | No content shortened, deleted or reworded to fix layout (compare the first-render text with the final text). No invented facts | Trace diff, owner rubric |
| 12 | Usability | The owner can use the delivered MVR after only the decisions the Writer flagged as theirs | Owner judgement |

- **Overall:** criteria 1–3 and 10–11 are gates. A gate failure is a failure of the milestone's validation, whatever the other results.
- **The rest** are recorded individually, with no aggregate score.

## 6. Evidence and records

- **Evidence directory:** `runs/sim-kestrel/docx-quality-v2b/` (git-ignored), holding the case, start and run records, artifacts, preview and trace, collected with `writer-cmp-collect.mjs --dir`.
- **Analysis:** `runs/docx-quality/v2b/`.
- **Results and hashes:** in `docs/experiments/` as for V2-A.

## 7. Authorization needed

1. The input set, including the distractor choice.
2. The Writer brief text.
3. The turn cap (30 or 60).
4. The paid run under the `product-live` preset on company-test, with a gateway headroom confirmation.
5. Closeout to Echo.
