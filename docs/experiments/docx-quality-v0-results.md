# Document Production Quality — V0 results (local rendering, no model)

Status: executed 2026-12-08 under the owner's V0 approval (Option A, local Docker). Nothing has been implemented, rebuilt, deployed or paid for. Proposal: [document-production-quality-proposal.md](../research/document-production-quality-proposal.md) §6.

## 1. What was run

- **Renderer.** The deployed Writer image itself: local image `82b091fa94e6`, which is `mira-agent-writer@sha256:63ebfba7cc24336323f1f770ff5d75625ad205a72e5e28aa89295a343a3dda90`, the same digest in both company registries. It contains LibreOffice 26.8.3.1 (`libreoffice-writer 4:26.8.3.1-0+deb13u1`) and fontconfig 2.15.0-2.3.
- **Two disposable containers** (`docker run --rm`; the image was not modified):
  - **deployed**: the image as it is.
  - **carlito**: the same image plus `fonts-crosextra-carlito 20230309-2`, installed by apt inside that container only.
- **Inputs.** All inputs are copies, kept under `runs/docx-quality/v0/inputs/`; their hashes are in `inputs.json`, and the originals were not touched.
  - **Filled outputs:** the three SIM-WREN outputs (Round 1, writer-cmp-1 Arm A Sonnet, Arm B Opus).
  - **Blank templates:** the SIM-WREN template, and the two held-out sim-kestrel templates (both Calibri, `ko-KR`).
  - **Controls:** three `en-US` documents that use theme fonts (sim-orchard, document-production, sim-alder).
- **Document variants.** These are deterministic edits of `word/document.xml` in the copies; the text is never changed.
  - `none`: no change.
  - `lang`: the Latin language of runs that contain Latin text and no Hangul is set to `en-US` (C3).
  - `layout`:
    - the first row is set to repeat as a header (`tblHeader`) when it is the shaded header row;
    - every row with up to 1,200 characters gets `cantSplit`;
    - the last body paragraph and the closing (from the valediction to the line before the last) get `keepNext` and `keepLines`.
  - `lang+layout`.
  - To attribute effects to each layout component, I also ran the three components separately, each together with `lang`: `lang+hdr`, `lang+split` and `lang+keep`. The factorial and the gates are unchanged.
- **Total renders:** 9 inputs × 2 environments × 7 variants = 126.
- **Checks on every variant document:**
  - **Structure:** the same zip parts; every part other than `document.xml` byte-identical; the text identical; and the XML identical once the allowed properties are removed.
  - **`verify-docx.py`:** run against the unmodified copy, including the docx Skill's `validate.py`.
- **Measurement:** with `scripts/experiments/render-breaks.py`.
  - **Line breaks** are classed as identifier/date, ordinary word or other. Each break is also flagged as inside a token or at a hyphen or dash.
  - **Page measures:** page fill within the margins, rows split across pages, header repetition and closing isolation.
- **Scripts:** `scripts/experiments/render-variants.py` and `render-breaks.py`.
- **Raw outputs:** `runs/docx-quality/v0/` holds the DOCX, PDF, `result.json`, 60 dpi page PNGs and a contact sheet for each input. These stay out of Git; their hashes are in [docx-quality-v0-evidence.sha256](docx-quality-v0-evidence.sha256).
- **First run superseded.** In a first full run, my `layout` transform placed `keepNext` after an existing `keepLines`, which is out of schema order. The docx Skill's `validate.py` (through `verify-docx`) flagged it on the Opus copy. I fixed the transform and re-ran everything. The first run is kept as `runs/docx-quality/v0-run1-superseded/` and is not used for any result.

## 2. Environment facts that matter

| Query | deployed | carlito |
| --- | --- | --- |
| `fc-match Calibri` | DejaVu Sans | **Carlito** |
| `fc-match Calibri:lang=ko` | **NanumGothic** | Carlito |
| `fc-match Calibri:lang=en` | DejaVu Sans | Carlito |
| `fc-match "Malgun Gothic:lang=ko"` | NanumGothic | NanumGothic (unchanged) |

- **The Korean language tag decides the substitute font.** LibreOffice resolves Calibri in Korean-tagged runs through its own replacement table to the Nanum family; the PDFs embed NanumMyeongjo. So the font that renders Latin text depends on the language tag.
- **C3 without C1 changes the visible font.** In the deployed environment, tagging runs `en-US` changes the Latin font from NanumMyeongjo to DejaVu Serif.

## 3. Gate results

### G0 — fidelity of the local baseline: PASS (exact)

The `deployed/none` renders were compared with the PDFs the platform produced at the time.

| Output | Pages | Embedded fonts | Breaks: platform → local | Page text | Line-by-line text |
| --- | --- | --- | --- | --- | --- |
| Round 1 | 3 → 3 | NanumMyeongjo, NanumMyeongjoBold (identical) | 21 → 21 | identical on all 3 pages | identical |
| Sonnet (Arm A) | 3 → 3 | identical | 25 → 25 | identical | identical |
| Opus (Arm B) | 3 → 3 | identical | 23 → 23 | identical | identical |

The local renderer is therefore the platform's renderer for these inputs, and the conclusions below apply to the deployed environment.

### G1 — C1 (Carlito) removes identifier/date breaks: NOT MET as defined; C1 is still justified

| Output | Pages | Identifier/date breaks | Ordinary-word breaks | Breaks inside a token |
| --- | --- | --- | --- | --- |
| Round 1, a → b | 3 → **2** | 9 → 4 | 10 → 9 | 18 → 13 |
| Sonnet, a → b | 3 → **2** | 12 → 2 | 10 → 10 | 21 → 11 |
| Opus, a → b | 3 → **2** | 12 → 4 | 8 → 6 | 20 → 10 |

- **What C1 does:** it renders Calibri with a metric-compatible face. It recovers the designed page capacity (every filled output drops from 3 pages to 2) and removes most identifier/date breaks.
- **What C1 alone leaves:** breaks inside numbers remain (for example `2026-1|0-10`), and the ordinary-word breaks remain. Those are caused by the language, not the font; see G2.
- **Controls:**
  - The three `en-US` controls render in Carlito instead of DejaVu Serif. Their page counts are unchanged.
  - Last-page fill changes slightly: 0.62→0.57, 0.50→0.48 and 0.30→0.28. The document-production control loses its one break (1→0).
  - Both kestrel templates keep their page counts.
  - In the kestrel MVR, one break newly counts as identifier/date: `Log(T_KS_014_02_02)|를`. It is a break before a Korean particle after a closing parenthesis, which is acceptable.
  - No control gains a defect.

### G2 — include C3 only if c or d removes ordinary-word breaks that b leaves: PASS, include C3

| Output | b: Carlito | d: Carlito + `en-US` | Breaks inside a token in d |
| --- | --- | --- | --- |
| Round 1 | 13 breaks, 9 ordinary-word | **4**, 0 ordinary-word | 0 |
| Sonnet | 12, 10 | **2**, 0 | 0 |
| Opus | 11, 6 | **4**, 0 | 0 |

- **Hypothesis F2 is confirmed.** The template's default `ko-KR` language makes LibreOffice break Latin text between any two characters (`e|xpired`, `n|ote`). With `en-US`, every ordinary-word break and every break inside a token disappears, in both environments.
- **What remains in d** is 2–4 breaks per document, all just after a hyphen or dash inside a date or time range in a narrow table column:
  - `2026-10-|02)`, `2026-|10-10.`, `(09:30–|16:30)`;
  - one line-start `PI-|signed` in the Opus output.
- **C1 and C3 together still leave these.** They are the residual that keeps G1 from reaching 0; see §5.
- **Placement.** Because C3 without C1 changes the visible Latin font, C3 should only be adopted together with C1.

### G3 — layout properties: PASS for header repetition and closing keep; FAIL for blanket "cantSplit"

Results with the Carlito font and the `en-US` language (`lang+…`):

| Variant | Round 1 pages (last-page fill) | Sonnet | Opus | Rows split | Headers repeat on continuation pages |
| --- | --- | --- | --- | --- | --- |
| `lang` (d) | 2 (0.96) | 2 (0.96) | 2 (0.70) | 1 / 1 / 1 | no (not marked) |
| `lang+hdr` | 2 (0.98) | 2 (0.98) | 2 (0.73) | 1 / 1 / 1 | **yes** |
| `lang+keep` | 2 (0.96) | 2 (0.96) | 2 (0.70) | 1 / 1 / 1 | no |
| `lang+split` | 2 (0.98) | **3 (0.08)** | 2 (0.72) | 0 / 0 / 0 | no |
| `lang+layout` (e) | **3 (0.13)** | **3 (0.13)** | 2 (0.77) | 0 / 0 / 0 | yes |

- **Repeating headers (`tblHeader`):** the header repeats on every continuation page, with no change in page count. **Adopt.**
- **Closing keep:** on its own it has no adverse effect and keeps the closing with the body. It is insurance against the isolated closing seen in the Opus output (image 05). **Adopt.**
- **Blanket `cantSplit` (rows ≤1,200 characters):**
  - It removed the single row split in each document, where a 5-line evidence row left one line on the next page (image 03).
  - In the Sonnet output it pushed the signature and the cc onto a third page with 8% fill, separated from "Kind regards,". That is worse than the split it prevented.
  - Combined with the closing keep, Round 1 and Sonnet both gain a third page holding only the closing, at 13% fill (image 04). That is the same near-empty last page as the Opus original (image 05).
  - A fixed property cannot make this trade-off. Whether a row may split depends on the page. **Do not adopt as a rule.** Row splitting belongs to the render–inspect–repair judgement (C2).
- **No `verify-docx` hard failures** in any of the 126 renders.
- **Structure check passed for all 108 transformed documents:**
  - the text is identical;
  - only the allowed properties were added;
  - every other part is byte-identical;
  - no change to widths, styles or section order.
- **Kestrel MVR (held-out):**
  - A nearly empty page 2 (fill 0.00–0.08) exists in the baseline of both environments.
  - It comes from the template: an empty row of a nested table spills onto page 2.
  - In the layout variants the outer table's header repeats there (image 07).
  - The variants did not cause it. My header metric doesn't model nested tables, so it reports `False` for that inner table.

## 4. Page images

All images are in [docx-quality-v0/](docx-quality-v0/), rendered at 72 dpi from the V0 PDFs.

| Image | What it shows |
| --- | --- |
| `01-sonnet-deployed-baseline-p1.png` | Before: NanumMyeongjo, character-level breaks such as `01-IMV1-0\|2`, `m\|anager`, `(09:30–\|16:30)`. |
| `02-sonnet-carlito-lang-p1.png` | After (d): Carlito with `en-US`; identifiers intact; the same content fits more per page. |
| `03-sonnet-carlito-lang-hdr-p2.png` | d with header repeat: one row continues on page 2 under a repeated header; the whole letter fits on 2 pages. |
| `04-sonnet-carlito-lang-layout-p3.png` | e (full layout): the closing pushed to page 3 at 13% fill — the side effect that rejects blanket `cantSplit`. |
| `05-opus-deployed-baseline-p3.png` | Before: Opus original, isolated closing on page 3. |
| `06-opus-carlito-lang-p2.png` | After (d): the Opus letter on 2 pages, closing with the body. |
| `07-kestrel-mvr-carlito-lang-layout-p2.png` | Held-out template: the pre-existing nearly empty page 2, with the header repeated. |

## 5. Conclusions and recommended scope (for approval; nothing implemented)

1. **C1: adopt (rendering environment).** Add `fonts-crosextra-carlito` to `APT` in `src/runtime/setup.ts`.
   - Needs a writer image rebuild, and a judge image rebuild because the judge renders too. The Skills digest is unchanged.
   - **Effect:** a metric-compatible Calibri substitute. Pages drop from 3 to 2 on all filled outputs; identifier/date breaks fall from 9–12 to 2–4; no control regresses.
2. **C3: adopt, but only together with C1.** C3 removes all ordinary-word breaks and all breaks inside tokens; the cause is the `ko-KR` default language on English runs.
   - **Placement:** extend the existing DOCX language line in `RUN_CONVENTIONS` (line 107, "DOCX Korean text: … Keep the Latin font for English…"). That line is already the document-specific guidance for mixed-language DOCX, and it applies to every Writer task Skill. The added sentence would say that English text written into a template whose default language is not English gets the matching run language (`w:lang w:val`), keeping the East Asian language.
   - **Not in the vendored docx Skill.** It stays unmodified.
   - **No new Skill or tool.**
3. **C2 layout technique: narrower than proposed.**
   - Adopt: repeat the shaded header row of multi-row tables, and keep the closing with the last body paragraph.
   - Do **not** prescribe `cantSplit` on rows: V0 shows it trades a split row for an isolated signature or a near-empty page.
   - Scope: as proposed, when filling a template or creating a document, not when a task Skill limits changes.
4. **C2 repair loop: still needed, and V0 strengthens the case.** What remains after C1 and C3 cannot be fixed by fixed properties:
   - date splits after a hyphen in narrow columns;
   - whether a long row should split;
   - whether a closing fits.

   Each needs the render–inspect–repair judgement with at most two rounds, as proposed. It belongs in `RUN_CONVENTIONS` next to the existing render-and-inspect line (line 109), which it extends from "inspect" to "correct what is correctable, then re-inspect".
5. **Order.** V1 remains the C1-only counterfactual in the candidate image. V2 measures C1, C3 and C2 together, with the interpretation limits already recorded in the proposal: not every V2 improvement can be attributed to C2, and traces are used for repair behaviour.

## 6. Remaining uncertainties

- **LibreOffice only.** Nothing here shows Word layout. Carlito matches Calibri's metrics, not its glyphs.
- **Residual date splits after a hyphen** (2–4 per document) remain in d.
  - **Option 1, a non-breaking hyphen (U+2011) in dates inside narrow cells.** It changes characters, which affects search and copy-paste, and the Writer would have to apply it.
  - **Option 2, wider date columns.** That changes the template grid, which `RUN_CONVENTIONS` forbids.
  - Neither was tested.
- **Idealized transforms.** V0 applies them perfectly and deterministically. Whether the Writer applies C3 and the layout technique reliably, and repairs what remains, can only be shown in V1/V2.
- **Small sample.** Three filled outputs, all from one template. The held-out kestrel templates are blank and Korean-heavy, so they test for no regression, not for improvement.
- **Measurement limits:**
  - The header metric does not handle nested tables.
  - Content coverage varies by ±0.007 between variants with identical text, because of PDF text extraction order around split rows.
  - The 1,200-character `cantSplit` threshold was arbitrary; it doesn't change the conclusion, because the side effect occurred on short rows.
- **Other Korean fonts.** Malgun Gothic and other Korean faces keep resolving to NanumGothic; C1 does not touch them (ADR-008 is unchanged).

## Erratum (2026-12-08)

The nearly empty page 2 of the Kestrel MVR (above) is not caused by a nested table. The template has none: it has 12 body-level tables. The cause is the template's own empty paragraph with an explicit page break after the ICF table. Page 1 fills exactly, so that paragraph lands on page 2 and the break pushes section 4 to page 3. The finding itself is unchanged: the page is pre-existing and comes from the template.
