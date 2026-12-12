# Document production quality: focused DOCX and completion-criteria proposal (2026-12-08)

**Status: proposal, not implemented.** It awaits owner approval. Production is unchanged and company-test is in Echo. No deployment, paid call or evidence change was made in preparing it.
- **Scope:** the existing Writer only. This is not an architecture review and not a new framework.
- **Basis:** the [writer-cmp-1 formal evaluation](../experiments/writer-cmp-1-formal-evaluation.md) and its common deficiencies, the three preserved SIM-WREN Writer runs (Round 1, Sonnet, Opus) with their traces, DOCX outputs and PDFs, and a read of the current implementation.
- **Measurements:** offline, from the preserved evidence (PyMuPDF on the PDFs, OOXML inspection of the DOCX files, glyph metrics from the Windows Calibri and Carlito fonts and from the font embedded in the PDF).

## 1. Root cause findings

### F1. Every SIM-WREN render used a Korean serif face for Latin text (renderer environment)

| Evidence | Value |
| --- | --- |
| Fonts declared by the template | Latin `Calibri`, East Asian `Malgun Gothic`, 10 pt (`docDefaults`) |
| Fonts embedded in **all** PDFs (Round 1, Sonnet, Opus, Studio previews) | `NanumMyeongjo` and `NanumMyeongjoBold` only |
| Writer image fonts (`src/runtime/setup.ts` `APT`) | `fonts-nanum`, `fonts-noto-cjk`, `fontconfig` (`--no-install-recommends`): no Calibri and no metric-compatible substitute |
| Rendered advance at 10 pt: `0`, `-`, `M` | NanumMyeongjo 5.37 / 6.38 / 10.19 pt; Calibri 5.07 / 3.06 / 8.55 pt |
| `01-IMV1-02` in the "Item no." column (1300 DXA cell, about 57 pt of text width) | About 60 pt rendered in NanumMyeongjo; **48.2 pt in Calibri, and identical in Carlito** |

The identifier fits with room to spare in Calibri and in its metric-compatible substitute Carlito, but overflows in the substitute fontconfig chose. Unicode line-breaking rules give no break opportunity between a hyphen and a digit, so the renderer had to break inside the number ("01-IMV1-0 | 2"). The same applies to dates ("2026-09-3 | 0").

**This is a renderer limitation, not a document defect.** In Word with Calibri, these identifiers fit. It explains the owner's "differences between the supplied PDF and independent DOCX rendering". It also means the Writer's visual check and Studio's preview (rendered in the same container) were inspecting a layout no user would see in Word.

ADR-008 found that no installed font reproduces Word's layout for a **Malgun Gothic** template; there is no metric clone of Malgun Gothic. That conclusion stands. Calibri is different: Carlito (`fonts-crosextra-carlito`, Debian) is metric-compatible by design, and the standard fontconfig metric aliases map Calibri to it.

### F2. English words break mid-word (hypothesis to confirm: template language plus renderer)

- **Breaks found:** in the three PDFs, 21 (Round 1), 25 (Sonnet) and 23 (Opus) tokens are split across lines without a hyphen. Some are identifiers or dates (F1), but many are ordinary English words: "note to f | ile", "t | he", "o | n", "S | tudy".
- **Why width can't explain them:** each split word would fit on the next line. This is character-level wrapping.
- **Language setting:** the template's `docDefaults` set `<w:lang w:val="ko-KR" w:eastAsia="ko-KR"/>`. The Latin-text language is Korean, and every English run the Writer adds inherits it.
- **Hypothesis:** LibreOffice applies Korean line-breaking to that "Korean" Latin text, and the CJK serif fallback in F1 adds to it.
- **Not verified:** no local renderer was available (Docker was not running), so the effect is unconfirmed (validation V0).
- **In Word:** Latin text wraps at word boundaries unless the paragraph disables it (`w:wordWrap`, not present), so Word is not expected to show this.

### F3. No repeating headers, unsplittable rows or kept-together closing (template and generation)

| Property | Template | Round 1 | Sonnet | Opus |
| --- | --- | --- | --- | --- |
| `w:tblHeader` (repeat header row) | 0 | 0 | 0 | 0 |
| `w:cantSplit` (row must not split) | 0 | 0 | 0 | 0 |
| `w:keepNext` on headings (`Heading1`/`Heading2` styles) | Yes | Yes | Yes | Yes |
| `keepNext`/`keepLines` on the closing and signature block | 0 | 0 | 0 | 1 |
| Rows that split across the page 1/2 boundary | — | Yes | Yes | Yes |
| Final page | — | Section 6 and closing | Sections 5–6 and closing | **Closing and signature only** (8 lines) |

The template's tables use a fixed layout with fixed column widths. Nothing in the template or in the Writer's method sets header repetition, row integrity or keep-together for the closing block, so neither Word nor LibreOffice applies them.

**This is mainly a generation gap, because the template is silent on these properties.** They live in row and paragraph properties (`w:trPr`, `w:pPr`) and don't change the template's tables, cells, widths, styles, headers, footers or section order. Platform check `verify-docx.py` already treats any `document.xml` skeleton change in a template without content controls as informational, not a failure.

### F4. Repair after rendering is optional in practice (completion criteria)

| | Round 1 | Sonnet (Arm A) | Opus (Arm B) |
| --- | --- | --- | --- |
| Pages viewed | 3 | 3 | 3, then 3 again |
| Defect seen | ID wrapping | Mid-word breaks | Mid-word breaks, font substitution |
| Action | Content edit (names) after viewing, **not re-viewed** | **Reported, not repaired** | Shortened four cells' text, re-rendered, re-viewed |

No Writer used a layout property. The one repair (Opus) changed **content** wording to fit a renderer that substitutes a wider font. That is the wrong lever: it risks dropping qualifiers from clinical text, and it doesn't fix the cause.

## 2. What already addresses these

| Mechanism | Covers | Gap |
| --- | --- | --- |
| `RUN_CONVENTIONS`, last line: "Render and inspect EVERY page … validate … LibreOffice does not prove Word layout" | Render and inspect once | No repair step, no re-render after a change, nothing saying a fixable defect must be fixed, no bound |
| `RUN_CONVENTIONS` "fixed page capacity" line | Keep fields concise when writing | Doesn't cover tables continuing across pages |
| `RUN_CONVENTIONS` "DOCX Korean text" line | East Asian fonts for Korean runs | Silent on the language of English runs in a Korean-default template |
| `custom-document-task` step 4; `protocol-deviation-report` step 6 ("Fix what is wrong"); `document-edit-smoke` step 4 ("Fix problems and re-render") | Render and inspect; two Skills already imply a repair loop | Not general; no technique |
| Product wrapper instructions ("render and visually inspect every page"; notes list "layout or structural issues") | Inspection and reporting | Reporting is the only required outcome |
| Vendored `docx` Skill (`anthropics/skills@e4bb5d9`) | Unpack, edit, validate and render commands; `keepNext` for headings created with docx-js | Nothing on `tblHeader`, `cantSplit` or keep-together when editing a template. It's vendored, so changing it isn't proposed |
| `verify-docx.py` (platform, deterministic) | Package parts, headers and footers, validation, cell grid (soft) | No layout check (by design) |
| `diag-render.py` (Echo-only, model-free) | `fc-match`, page summary and embedded fonts for a staged DOCX | Useful for V0 as it stands |

## 3. Proposed changes (minimal; three files)

### C1. Install the metric-compatible Calibri substitute in the agent image

**File:** `src/runtime/setup.ts`, `APT`: add `fonts-crosextra-carlito`.
- **No other font change.** No global replacement, no Caladea, no Liberation, no alias for Malgun Gothic; none is supported by evidence here.
- **Effect:** wherever a document declares Calibri (Office's default Latin face since 2007, used by every SIM-WREN and sim-kestrel DOCX), LibreOffice measures text with Calibri's metrics. This changes the Writer's renders, Studio and Product previews (rendered in the same container) and the Judge's renders.
- **Unaffected:** Korean text (still Nanum or Noto), and documents declaring other fonts.
- **No Word parity claim:** this gives Word-equivalent **glyph widths** for Calibri text, not Word pagination. The existing "a LibreOffice render does not prove the layout in Word" rule stays.

### C2. A bounded render, repair and re-render loop, plus layout technique

**File:** `src/runtime/setup.ts`, `RUN_CONVENTIONS`: replace the last line with two lines.

Proposed text (general, no case content):

> DOCX tables and pagination, when you fill a template or create a document (not when a task Skill limits you to specified changes): give a table that can run onto another page a repeating header row (w:tblHeader in the header row's w:trPr) and keep rows that are short compared with a page from splitting (w:cantSplit). Keep the closing and signature block together, and together with the last paragraph of body text (w:keepNext and w:keepLines). Fix layout with these properties. Do not use blank paragraphs or manual page breaks. Do not change column widths, fonts, styles, borders, headers, footers or section order. Never drop facts or qualifiers to make text fit: if content still cannot fit a fixed column, leave it and report it.
>
> Finish every document deliverable with at most two repair rounds:
> - render the whole document and look at every page;
> - repair each defect you can fix safely within these rules;
> - re-render after any change and look at every page again.
>
> Report only what remains, and why it was not fixed. Reporting a defect you could have corrected is not a substitute for correcting it. Validate the real format (the docx Skill's validation for DOCX). A LibreOffice render does not prove the layout in Word; say so.

**Why `RUN_CONVENTIONS` and not a Skill:**
- It already holds the general DOCX conventions (Korean fonts, page capacity, render and inspect).
- It applies to every Writer and Revision task and is runtime-only, so it needs no image rebuild and leaves the Skills digest unchanged.
- The vendored `docx` Skill stays pristine, and no task Skill gains case-specific content.
- The Judge is unaffected: `JUDGE_CONVENTIONS` deliberately excludes Writer conventions.

### C3 (conditional on V0 confirming F2). Tag the language of English text in Korean-default templates

**File:** `src/runtime/setup.ts`, `RUN_CONVENTIONS`: extend the existing "DOCX Korean text" line with one clause:

> When the template's default language is Korean, set the Latin language of runs you write in English to English (w:lang w:val="en-US"), leaving the East Asian language and the template's styles unchanged.

- **Why it's correct anyway:** the change is semantically right (English text tagged as English), document-local and template-preserving.
- **If V0 doesn't confirm F2:** drop C3, and record the mid-word breaks as a LibreOffice limitation.

### Not proposed

- Changes to the vendored `docx` Skill, `custom-document-task`, `protocol-deviation-report`, `document-edit-smoke` or `document-revision`.
- New platform checks or a new layout verifier.
- Changes to the model, effort, turn cap, budget, deadline or wrapper instructions version.
- Anything specific to SIM-WREN: no identifiers, wording or column patches.

## 4. Effect on other task types

| Task | C1 (font) | C2 (loop and technique) | C3 (language) |
| --- | --- | --- | --- |
| `custom-document-task` | More faithful render and preview | Applies fully | Applies to Korean-default templates |
| `protocol-deviation-report` | Same | Applies; consistent with its "Fix what is wrong" | Same |
| `document-revision` | Same | **The technique doesn't apply**: the "task Skill limits you to specified changes" clause keeps its "preserve formatting" rule. The loop applies to changed pages | Only for text it is approved to change |
| `document-edit-smoke` | Same | Technique excluded as above; loop consistent with its step 4 | Same |
| Judge (`document-review`) | Its renders use the same metrics (consistency) | No change | No change |
| Studio and Product previews | **More faithful for Calibri documents** | — | Possibly fewer breaks |
| XLSX and PDF deliverables | Renders of Calibri-based XLSX files use Calibri metrics | The loop applies to every deliverable that renders | — |

**Pagination baselines will move** for Calibri documents: earlier PDFs and page counts aren't comparable after C1. Historical evidence stays as recorded.

## 5. Image rebuild and deployment impact

- **C1 needs a new Writer and Judge image.** `APT` feeds both `src/runtime/agent.Dockerfile` targets through `npm run image:prepare`; `docker build` produces new digests, which are pinned in `wrangler.jsonc` for each environment.
- **The Skills digest is unchanged** (`7b9f1cfc…` for writer, `81a22b51…` for judge), because no task Skill changes.
- **The managed-setup fallback** (`DOCUMENT_SETUP`) picks up the package automatically.
- **C2 and C3 are code-only** (runtime `--append-system-prompt`) and need a Worker deploy, not an image rebuild.
- **Deployment order (each step owner-authorized):** company-test first (Echo diagnostics, then paid validation), Production only after acceptance.

## 6. Validation plan

**V0, before implementing: renderer only, no model, no cost** (detailed 2026-12-08).
- **What it tests:** the rendering hypotheses, and the ceiling of what the C2 layout technique can achieve when applied deterministically. **It cannot test Writer behaviour**; only a model run (V2) can.
- **Changes needed:** no Skill change, no product code change, no image rebuild, no deployment.

**Option A (recommended): local Docker.**
- **Renderer:** the locally built `mira-agent-writer:3ef18f2` image, or one rebuilt from the pinned context. Its digest and `soffice --version` are compared with the deployed `63ebfba7…` before use.
- **Carlito variants:** installed in a **throwaway container** derived from that image. The image itself is unchanged.
- **Tooling:** two experiment scripts under `scripts/experiments/`. These are measurement tools, not product code:
  - `render-breaks.py` counts mid-token breaks, classified as identifier/date or ordinary word, from the rendered PDF against the DOCX;
  - `render-variants.py` makes copies, sets English run language, applies the C2 layout properties, then renders and measures each copy.
- **Requirement:** Docker Desktop running.

**Option B (fallback): the existing Echo-only `render` diagnostic on company-test.**
- No model and no deployment, but it writes test data on company-test.
- It can't test Carlito, because the deployed image doesn't have it. It can only confirm the baseline (`fc-match Calibri`, fonts) and the language variant on staged copies.

**Factorial design.** Each variant is applied to copies, never to evidence, and one factor changes at a time:

| Variant | Carlito | English run language | C2 layout properties (`tblHeader`, `cantSplit`, keep-together closing) | Isolates |
| --- | --- | --- | --- | --- |
| a | — | — | — | Fidelity baseline: must reproduce the preserved PDFs |
| b | ✓ | — | — | C1 alone |
| c | — | ✓ | — | C3 alone (F2) |
| d | ✓ | ✓ | — | C1 + C3 |
| e | best of b/d | best of b/d | ✓ | C2 technique ceiling on page boundaries |

**Inputs** (copies; hashes recorded):
1. The preserved Round 1, Sonnet (Arm A) and Opus (Arm B) DOCX outputs.
2. The blank SIM-WREN template.
3. Held-out blank templates: sim-kestrel Monitoring Visit Report V2.1 (12 tables) and Follow-up Letter V2.1 (Calibri, `ko-KR`).
4. `en-US` regression controls: the sim-orchard template, `evals/document-production/site-visit-follow-up-template.docx`, and the filled sim-alder `ALD-310_Site22_RMV-03_Report_DRAFT.docx`.

**Measures:**
- `fc-match Calibri` and the embedded fonts;
- page count;
- mid-token breaks by class;
- rows split across pages;
- header row repeated on continuation pages;
- final-page contents (closing isolated or not);
- `verify-docx.py` hard checks on variant e.

**Decision gates:**
- **G0, fidelity.** Variant a reproduces NanumMyeongjo and the preserved break counts (21/25/23, ±2). If not, the local renderer isn't representative: stop and use option B or a candidate-image build.
- **G1, C1.** Variant b leaves 0 identifier and date breaks in the three outputs. The `en-US` controls show no layout change beyond Calibri-metric effects, each explained.
- **G2, C3.** C3 is included only if c or d removes the ordinary-word breaks that b leaves. If b alone removes them, or nothing does, drop C3 and record the remainder as a LibreOffice limitation.
- **G3, C2 technique.** In variant e:
  - headers repeat on continuation pages;
  - no short row splits;
  - the closing stays with body text;
  - no `verify-docx` hard failure;
  - no change to widths, styles or section order (OOXML diff).

**Cost:** $0 in model spend, no company-test use with option A, and local compute only. It needs network access for the font package.

**V1, after implementing; no model.** No paid run until this passes:
- `npm run test:unit` and the existing Writer and setup tests, plus a test pinning the new `RUN_CONVENTIONS` lines.
- `npm run image:prepare`: Skills digests unchanged, `apt.txt` contains the new package.
- Local render of the preserved Round 1, Sonnet and Opus DOCX files with the new image: break counts and page counts against the current 21/25/23 breaks and 3 pages.
- **C1-only counterfactual:** the Arm A DOCX re-rendered with the candidate image. That is the render improvement with **no** Writer change, so in V2 the Writer's further gain beyond it is attributable to C2 behaviour. This avoids a separate paid "C1 only" run.
- `verify-docx.py` on a copy given `tblHeader` and `cantSplit`: no new hard failure.

**V2, paid, Sonnet only, company-test.** Two Writer runs, each authorized separately, under the existing temporary `product-live` preset, $4.00 per run, 30 turns, no retries:

| Run | Inputs | Baseline | Measures |
| --- | --- | --- | --- |
| V2a, SIM-WREN | The verified `writer-cmp-1` prepared inputs and instructions, unchanged | Arm A (Sonnet): $0.348, 10 messages, 25 mid-token breaks, no repair, 38/44 | Breaks and pages (render-breaks); `tblHeader`, `cantSplit` and `keepNext` present (OOXML scan); loop compliance from the trace (`writer-cmp-behaviour.mjs`: views after the last change, rounds ≤ 2); cost, turns, time; `verify-docx` hard checks; owner score on the 44-point rubric, with the four dimensions recorded separately |
| V2b, held-out | sim-kestrel `T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx` (12 tables, Calibri and `ko-KR` default) with its existing sources and an owner-written brief; inputs prepared and hashed as for SIM-WREN | No previous Writer baseline for this template: the comparison is against its own first render in the trace, and its `verify-docx` results | Same, plus no change to fixed widths, styles or section order (OOXML diff against the template) |

**Isolating C2 in V2.** Compare V2a with the C1-only counterfactual (V1), not only with Arm A. From the trace (`writer-cmp-behaviour.mjs`):
- the repair rounds (≤ 2);
- pages viewed after the last change;
- the layout properties present in the output;
- no content shortened to fit (owner check).

**Expected V2 cost:** about $0.35–0.60 per run. The baseline is $0.348, and re-render rounds add turns. The reservation is $4.00 per run and $8.00 for both runs.

**Regression control, no model:** a local render of the sim-orchard template (theme fonts, `en-US`) before and after C1 should be unchanged, apart from Calibri metrics if its theme resolves to Calibri.

**Acceptance:**
- The identifier and date breaks are gone.
- The loop's re-inspection is observed in the trace.
- No `verify-docx` hard failure.
- Cost within the existing $4.00 run budget.
- No clinical content removed to fit the layout (owner check).
- The owner's score is not lower than the baseline on draft quality and on clinical and evidence integrity.

## 7. Kept separate

Not part of this change; listed in the [formal evaluation](../experiments/writer-cmp-1-formal-evaluation.md#5-what-happens-next):
- the deterministic Content Assessment false-negative investigation;
- Think-side `monitoring-follow-up` and brief quality;
- internal follow-up tracking;
- the Product Judge and revision;
- specialist consultation;
- interactive clarification and pre-production readiness ([architectural intent](interactive-clarification-pre-production-readiness.md)). Compatible with this proposal, which changes neither the Production Proposal nor the approval contract.
