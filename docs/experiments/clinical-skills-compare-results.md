# Shared clinical writing Skills: before/after comparison (2026-12-12, company-test)

The owner's brief asked for representative document quality to be compared before and after the shared clinical writing Skills were integrated. Driver: `scripts/experiments/clinical-skills-compare.mjs`. Outputs, run records and extracted text: `runs/clinical-skills-compare/{baseline,skill}/{mvr,ful,pd,capa}/`.

## Setup
- **Case:** synthetic SIM-KESTREL KS-07 RMV-04. Inputs: visit worksheet, correspondence, protocol excerpt and PMP, plus the monitoring SOP, IRB policy or QM SOP and the current template for each document.
- **Briefs:** one short Korean CRA request per document, the same in both arms. No evaluation key was used in the briefs or in the Skill text.
- **Runs:** Studio Writer, `custom-document-task`, Sonnet, one paid run per document and arm.
- **Baseline:** company-test `d0a3d4bc`, with images that contain no document Skills.
- **Skill arm:** company-test `5c0c3b03`, with Writer image `d2977077` and the same briefs plus `documentType`.
- **Scoring:** a single reader (Claude) applied the same checklist to both arms. The checklist covers document scope and extent, earlier items with their original dates, action owner, date and completion evidence, separation of events, impact stated without overreach, cause stated as a hypothesis, human decisions left open, and internal content kept out of site letters. No Judge was used, because the Judge configuration itself changed between the arms.

## Results

| Document | Outcome (B / S) | Cost, est. USD (B / S) | Text chars (B / S) | Main differences, skill arm vs baseline |
| --- | --- | --- | --- | --- |
| Follow-up Letter | ok / ok | 0.20 / 0.25 | 1,295 / 2,409 | **Clearly better.** Adds a review-scope paragraph; earlier items keep their **original** due dates (A1 2037-02-20, A2 2037-02-06), and the baseline lost the A1 original date; every action gets **completion evidence**; protocol section cited; one item per finding instead of two deviations merged into one row. |
| Protocol Deviation Report | ok / ok | 0.22 / 0.30 | 3,929 / 5,004 | **Somewhat better.** Both separate the two deviations and leave classification to the PI. The skill arm adds an explicit impact section split into *observed* and *unknown* ("does not conclude no impact"), and labels CAPA content as proposals for PI review. The baseline was already strong on dates, the deadline basis and the open decisions. |
| CAPA plan | ok / ok | 0.19 / 0.26 | 2,796 / 4,017 | **Somewhat better.** Explicit scope (one confirmed instance; other procedures unverified) and an action to establish the full scope; root cause stated as **not performed**, with hypotheses H1–H3 that the preventive actions map to; a consolidated completion-evidence line. The baseline already separated correction, corrective and preventive actions and had an effectiveness check. |
| Monitoring Visit Report | ok / ok | 0.43 / 0.41 | 6,545 / 5,678 | **About equal.** The baseline already stated the extent of each check, kept the A1 original date and split the potential deviations. The skill arm states the SDV scope slightly more explicitly; no material regression was seen. |

- **Totals (estimates, not provider billing):** baseline $1.05, skill arm $1.22; 8 runs, all succeeded.
- **Integration checks passed live:** the four skill-arm runs started on the new images. The deployed `MIRA_AGENT_IMAGE_SKILLS` matched the code, so the image check admitted them. Every run records `documentSkill`.

## Reading
- The Skills help most where the generic Writer conventions say least: site letters (closure evidence, original dates, review scope) and CAPA structure (scope, the root-cause status). On the MVR the baseline Writer was already at the level the Skill describes.
- **No regressions** were seen. Cost rose by about 15% (longer, more complete documents).

## Limits
- One run per arm and document, scored by a single non-blind reader, so these are indications, not measurements.
- The Skill text draws on generic lessons from earlier SIM-KESTREL analyses (for example keeping original due dates and stating the extent of a check). Same-case improvement may therefore overstate the effect on other cases.
- **Not exercised live:** the Planner choosing `documentType` in a Product conversation (it needs the owner's signed-in session), and a Judge or Revision run using the new lines. Both are covered by the focused test.
