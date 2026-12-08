# writer-cmp-1: Sonnet 5.5 versus Opus 5.5 Writer comparison, execution results (2026-12-08)

> **Owner, before reading on:** score the blind documents first. Sections 3–5 describe each arm's behaviour and could let you work out which model wrote which document. The blind copies are byte-identical to the per-arm artifacts, so comparing them with the per-arm evidence or with [`writer-cmp-1-evidence.sha256`](writer-cmp-1-evidence.sha256) would also unblind them.

**Formal evaluation and unblinding (2026-12-08):** final; see [writer-cmp-1-formal-evaluation.md](writer-cmp-1-formal-evaluation.md). Document-X = Opus 5.5 and Document-Y = Sonnet 5.5, both 38/44. Sonnet 5.5 stays the default Writer.

**Owner preliminary evaluation (2026-12-08):** recorded separately in [writer-cmp-1-preliminary-evaluation.md](writer-cmp-1-preliminary-evaluation.md). It is blind and qualitative; the formal 44-point score is pending and the mapping stays sealed.

**Status.**
- **Execution:** both arms ran once, completed normally, and were collected. company-test is back in Echo with its original configuration, and Production was not touched. Formal scoring is the owner's: the sealed answer key was not accessed and no rubric score is assigned here.
- **Authorization:** owner message of 2026-12-08, "Sonnet vs Opus Writer Comparison Execution Approval".
- **Preparation and verified inputs:** [readiness report](writer-model-comparison-preparation.md#87-final-readiness-report-2026-12-08).

## 1. Owner evaluation package (git-ignored, read-only)

| Path | Contents |
| --- | --- |
| `runs/sim-wren/writer-cmp-1/blind/` | `Document-X.docx`, `Document-X.pdf`, `Document-Y.docx`, `Document-Y.pdf`, and `MANIFEST.sha256` (digests of these four files only). The PDFs are Studio's own LibreOffice previews of each DOCX |
| `runs/sim-wren/writer-cmp-1/mapping/blind-mapping.json` | The X/Y to arm and model mapping, assigned with `crypto.randomInt(2)`. **Kept separate; open only after scoring** |
| `runs/sim-wren/writer-cmp-1/reference-round1/` | `Round1-Sonnet-reference.docx` and `.pdf`: the historical Round 1 document, **labelled, not a blinded arm** |

Blind hygiene:
- Neither DOCX nor PDF contains a model name, a run ID or an authorship field. Both keep the template's own core properties ("Synthetic fixture").
- The notes and required-content ledgers are kept only in the per-arm evidence, not in the blind set.
- The file sizes differ (about 7.0 KB and 7.2 KB) and match the per-arm artifacts.

## 2. Execution summary

| | Round 1 (reference) | Arm A | Arm B |
| --- | --- | --- | --- |
| Model (every message, from the trace) | `claude-sonnet-5-5` | `claude-sonnet-5-5` | `claude-opus-5-5` |
| Effort recorded by Claude Code | `medium` | `medium` | `medium` |
| Route and environment | Product, company-dev | Studio, company-test | Studio, company-test |
| Run ID | `55b71459-…` | `86bb4375-8ac6-40b0-8e24-06a3b82a1290` | `6642f624-0885-45c7-aa3a-9ae284fbbee2` |
| Outcome and termination | Completed, `end_turn` | `succeeded`, `end_turn` | `succeeded`, `end_turn` |
| Guard triggered | None | None (last guard reading $0.319 of $4.00) | None (last guard reading $0.874 of $4.00) |
| Model messages (turn cap 30) | 11 | 10 | 18 |
| Wall time, whole run | not recorded | 118.0 s | 206.7 s |
| Agent time (CLI session) | 103.7 s | 90.4 s | 183.9 s |
| Settled cost (ledger estimate) | $0.370294 | **$0.348213** | **$1.015433** |
| Claude Code's own cost figure | $0.3252681 | $0.2999261 | $0.8228956 |
| Output tokens (thinking) | 13,536 (3,551) | 12,228 (3,165) | 18,122 (4,653) |
| Cache read / cache write tokens | 313,138 / 50,893 | 264,893 / 49,851 | 697,003 / 64,179 |
| Platform document checks | n/a (Product) | No hard failure | No hard failure |
| Pages in the PDF preview | 3 | 3 | 3 |

**Combined settled cost of the experiment: $1.363646** ($1.122822 by Claude Code's own figures), against the $8.00 reservation. Provider billing is not visible here; the owner can confirm it on the gateway dashboard.

**No Think or Judge call was made.** The arms used only the Studio Writer route. No Product conversation was opened and Judge was never started. Think was enabled only by the deployment preset.

**Conditions were verified at run time from each arm's own audit record:**
- The instructions digest was `eaac82ee…c1411`, the reconstructed instructions, for both arms.
- Both arms received the same 9 inputs with the prepared digests: the 8 approved sources plus `request.md`.
- Before each start, the arm client confirmed:
  - the deployed Writer model;
  - $4.00 per run and per case;
  - 30 turns and the `lean` tool profile.
- The image and Skills were unchanged (the Writer image is pinned by digest), and Claude Code was 2.1.289 in all three traces.

## 3. Effort

The traces settle the question I left open in the readiness report. That report said effort was "not observed" and assumed the API default (`high` for Sonnet). **That was wrong:**
- **Recorded value:** every assistant message in all three traces carries `"effort":"medium"` and `"perTurnEffort":"medium"`.
- **Same for both models:** Claude Code 2.1.289, given no effort flag, applied `medium` to Sonnet 5.5 and to Opus 5.5 alike.
- **Consequence:** the documented API defaults (Sonnet `high`, Opus `medium`) did **not** produce an effort difference in this comparison. The arms differ in model only.

## 4. Execution behaviour

Source: `scripts/experiments/writer-cmp-behaviour.mjs` applied to each session trace. Output is in `runs/sim-wren/writer-cmp-1/analysis/` (git-ignored); hashes are in the evidence manifest.

### 4.1 Skills and `monitoring-follow-up`

| | Round 1 | Arm A | Arm B |
| --- | --- | --- | --- |
| Skills invoked | `custom-document-task`, `docx` | `custom-document-task`, `docx` | `custom-document-task`, `docx`, `pdf` |
| `monitoring-follow-up` offered | **No** | **No** | **No** |

**`monitoring-follow-up` is not available to the Writer role, by design**, so neither arm could invoke it. This corrects the preparation record (§2), which wrongly said it is "in the image".
- **Writer image Skills:** the task Skills in `src/tasks/skills.ts` (`custom-document-task`, `document-edit-smoke`, `document-review`, `document-revision`, `protocol-deviation-report`), plus the vendored `docx`, `pdf` and `xlsx` (`DOCUMENT_SKILLS_COMMIT`).
- **Clinical Skills** (`clinical-core`, `monitoring-follow-up`, `issue-deviation-capa`, `site-readiness`) are registered only for Think (`src/utilities/skill-files.ts`).
- **The traces agree:** the Skill list Claude Code offered in each session contains no clinical Skill.

Whether the Writer should carry it is a product decision, not a finding of this experiment; Skill availability was not changed.

### 4.2 Source inspection and content extraction

| | Round 1 | Arm A | Arm B |
| --- | --- | --- | --- |
| Approved inputs touched (of 9) | 9 | 9 | 9 |
| Extraction | `cat` for `request.md`, then `pandoc` (DOCX), `pdftotext` (PDF) and `openpyxl` (XLSX) | Same tools, two passes over the PDFs, the second targeted at the protocols | Same tools, every PDF and DOCX in two batches. It also inspected the template's header, footer and styles XML before writing |
| Template handling | Unzip, then Python edits to `document.xml` | Same | Same; additionally checked the styles' fonts and sizes |

### 4.3 Writing, rendering and visual inspection

| | Round 1 | Arm A | Arm B |
| --- | --- | --- | --- |
| Writing method | Python build script on the template XML | Python fill script on the template XML | Python build script on the template XML |
| Renders (LibreOffice to PDF to JPG) | 3 | 2 (both in the build step, before viewing) | 3 |
| Page images viewed | 3 (p. 1–3, once) | 3 (p. 1–3, once) | 6 (p. 1–3, then p. 1–3 again) |
| Defect reported | Item-number column wraps IDs such as "01-IMV1-02"; asks for a pagination check in Word | Mid-word breaks in the narrow item-number column | Mid-word breaks; traced to font substitution (Calibri not installed; `pdffonts` showed `NanumMyeongjo`) |
| Correction after viewing | Yes: two name references changed with `sed`, then re-validated and re-converted | **None.** The defect was reported to the reviewer and left as found | Yes: shortened four long cell texts to reduce breaking |
| Re-render and look again after the last correction | **No** | n/a (no correction) | **Yes**, all 3 pages |
| Final caveat | LibreOffice render does not prove Word layout | Same, and asks for a check in Word | Same; says Word may fit the letter on 2 pages and asks for a pagination check |

### 4.4 Ledger and notes

| | Arm A | Arm B |
| --- | --- | --- |
| `required-content.json` items | 9 (6 `included`, 3 `placeholder`) | 9 (6 `included`, 3 `placeholder`) |
| `required-content.json` size | 5,045 bytes | 9,168 bytes |
| `notes.md` size | 4,261 bytes | 5,276 bytes |
| Output order | Document, then ledger and notes | Same |

Comparing the documents themselves is the owner's blind evaluation and is not done here.

## 5. Material differences from Round 1

Both arms share the five differences recorded in the [readiness report](writer-model-comparison-preparation.md#87-final-readiness-report-2026-12-08):
- Studio's `BRIEF.md` role suffixes; the instruction section is byte-identical.
- The Studio route: no Product approval contract, draft publication or Content Assessment.
- New run IDs.
- A $4/$4 budget instead of $1/$6.
- company-test instead of company-dev.

No other condition differed. Effort was `medium` in all three runs.

**Run-to-run variation.** Arm A is the same model, inputs and instructions as Round 1, yet it behaved differently:
- one render pass fewer, and no post-view correction (both reported the same column-wrapping defect);
- the same 3-page output size;
- cost within about 6% of Round 1.

A single run per arm cannot separate model effect from run-to-run variation; this is a limitation of a one-run comparison.

## 6. Closeout verification

- **company-test:**
  - `MIRA_MODEL` restored to `claude-sonnet-5-5` (`wrangler.jsonc` unchanged from Git).
  - Returned to Echo with `product-echo`: version `335b5679-4697-424f-985c-633c69a0d5b4`, runtime `echo`, paid execution off, Think off.
  - Writer defaults are back to before the experiment: turn cap 60, `full` tools, $1 per run, $2 per case.
- **No active or unreconciled execution:** both arm cases show one Writer run, state `collected`, ledger `settled: true`, `unreconciled: false`, `uncertain: false`, reserved $0.
- **Production (`mira-company-dev`):** still version `b2d6e17e-de37-4b52-a666-cfb6ce1cbbf0`, `product-pilot`, Writer `claude-sonnet-5-5`. No deployment or write was made to it during this experiment.
- **Deployments to company-test, in order:**
  - `61c13824-f834-4ad7-9955-7151049786e5` (Arm A);
  - `5d06b33c-7925-4fa2-89bf-b61c87dad805` (Arm B, Writer `claude-opus-5-5`);
  - `335b5679-4697-424f-985c-633c69a0d5b4` (Echo).
- **Evidence:** per-arm case, start, run and case-view records, artifacts, previews and traces under `runs/sim-wren/writer-cmp-1/arm-{A,B}/` (read-only, git-ignored), hashed in [`writer-cmp-1-evidence.sha256`](writer-cmp-1-evidence.sha256). The Round 1 evidence is unchanged, verified against its manifests before the experiment.

## 7. Limitations

- **One run per arm.** Variation between runs of the same model is visible (Round 1 against Arm A) and is not controlled.
- **Costs are Mira's estimates and Claude Code's figures**, not provider billing.
- **The PDF previews and both Writers' visual checks used LibreOffice without Calibri.** Pagination and line breaks in Word may differ, as both Writers said.
- **Studio route, not Product.** No Content Assessment or draft publication was exercised for either arm.
- **The X/Y mapping can be recovered** by anyone comparing the blind files with the per-arm evidence; the blind set itself does not reveal it.
