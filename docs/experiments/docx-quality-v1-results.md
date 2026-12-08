# Document Production Quality — implementation and V1 results (local, no model)

Status: implemented and validated locally on 2026-12-08 under the owner's V1 approval.

- **Not done:** no registry push, no deployment, no change to the deployed image references, no paid model call.
- **Unchanged:** Production, and company-test (still in Echo).
- **Background:** [V0 results](docx-quality-v0-results.md) and the [proposal](../research/document-production-quality-proposal.md).

## 1. Source changes (commit `5dbaa8f`)

| File | Change | Responsibility |
| --- | --- | --- |
| `src/runtime/setup.ts`, `APT` | Adds `fonts-crosextra-carlito`, with a comment giving the reason and the V0 version (Debian trixie `20230309-2`). No other package or font configuration changed. | Runtime environment (C1) |
| `src/runtime/agent.Dockerfile` | The build-time toolchain probe now also requires `fc-match Calibri` to resolve to Carlito, so a missing font fails the build, not a run. | Runtime environment (C1) |
| `RUN_CONVENTIONS` line "DOCX Korean **and mixed-language** text" | Extended: newly written English text in runs whose language is not English gets `w:lang w:val="en-US"`. The East Asian language is kept, and existing text the Writer did not write is not retagged. | Document execution guidance (C3) |
| New `RUN_CONVENTIONS` line "DOCX tables and page flow" | Repeat genuine header rows (`w:tblHeader`) and keep the closing with the final body paragraph where practical (`w:keepNext`, `w:keepLines`). No blanket `cantSplit`: judge row splits and page breaks on the rendered pages. Never change column widths, styles or section order. Scoped to filling a template or creating a document, not when a task Skill limits the changes. | Document execution guidance (C2 layout) |
| `RUN_CONVENTIONS` render line | Now requires a complete render, inspection of every page, validation, repair of actionable defects when safe and within the task's limits, re-render and re-inspection, at most two repair rounds, and no shortening, deletion or rewording of clinical content for layout. A defect that cannot be safely corrected is kept and reported. The LibreOffice-is-not-Word statement is kept. | Writer completion policy (C2) |

- **What did not change:**
  - `JUDGE_CONVENTIONS`;
  - the vendored docx Skill, the task Skills and the clinical Skills;
  - Think prompts;
  - proposal contracts and approval mechanisms;
  - the default Writer model.
- **Scope of the guidance:** it is general, with no SIM-WREN-specific rule, and nothing applies non-breaking hyphens or changes column widths.
- **Repair-round limit:** the existing turn cap and budget bound the repair loop. Neither changed.

## 2. Candidate images (local only)

Both images were built with `npm run image:prepare` and `docker build --target writer|judge` from `runs/agent-image/context`.

| Image | Local image ID | Skills digest (manifest) | Deployed counterpart |
| --- | --- | --- | --- |
| `mira-agent-writer:5dbaa8f` | `sha256:4710b31fea01a67036d355f74e6bf8e4f56070d86f35e5bac689607164f5476d` | `7b9f1cfc926830a751f69bae6c49b0376973100f5c96df36c9197b2607c21806` (**unchanged**) | `82b091fa94e6` = `mira-agent-writer@sha256:63ebfba7…` |
| `mira-agent-judge:5dbaa8f` | `sha256:1b52b9c98901c7f11468fc3193f8a5a5b1d02a72f28506dfe896151ebfc4ea85` | `81a22b517b41e51b46a434cbb1ae90d66927886d5453630dd96f76b8b17c527f` (**unchanged**) | `17e2363b5a96` |

`MIRA_AGENT_IMAGE_SKILLS` in `wrangler.jsonc` stays valid. The registry digests will exist only after a push, which is not authorized.

**Full installed-package comparison** (`dpkg`, `pip` and global `npm` lists, candidate against deployed, for both roles):

- **Added:** `fonts-crosextra-carlito 20230309-2`.
- **Changed:** `openssl`, `openssl-provider-legacy` and `libssl3t64` went from 3.5.9 to 3.5.10. This is an unpinned Debian security update picked up by the rebuild; the setup route has always left Debian packages unpinned, and the pushed digest is the reproducible identity.
- **Everything else is identical:**
  - LibreOffice 26.8.3.1 (`4:26.8.3.1-0+deb13u1`), fontconfig 2.15.0-2.3, Nanum, Noto CJK and DejaVu;
  - poppler 25.03, pandoc 3.1.11.1, qpdf 12.2, Python 3.13.5;
  - all pinned Python libraries, `docx@9.16.1`, Node 24.22.1, Claude Code 2.1.289;
  - the daemon version `d45c6a8182ef9070` and the document Skills commit.

Font resolution: 51 → 55 fonts, the four Carlito faces.

| Query | deployed | candidate |
| --- | --- | --- |
| `fc-match Calibri` | DejaVu Sans | Carlito |
| `fc-match Calibri:lang=ko` | NanumGothic | Carlito |
| `fc-match "Malgun Gothic:lang=ko"` | NanumGothic | NanumGothic (unchanged) |
| `fc-match Cambria` | DejaVu Serif | DejaVu Serif (unchanged) |

**Judge capabilities after the shared change:**

- The same toolchain passes the probe: `soffice`, the Python document libraries, `docx` npm and the CLI.
- The baked manifest is `role: judge` with `document-review` only, and the build-time role-isolation check passed (no Writer task Skill present).
- It renders all nine documents **line for line identically** to the candidate Writer image.

Probe output: `runs/docx-quality/v1/image-probe.txt`; package lists: `runs/docx-quality/v1/pkgs-*.txt`.

## 3. Conventions delivery

The real Claude Code CLI 2.1.289 was run inside each candidate image with `src/runtime/diag-capture.py`, the existing Echo diagnostic. It points the CLI at a localhost stub, with `--network none`, no model and no credentials.

- **Writer image, given `RUN_CONVENTIONS` from the committed code:**
  - The 3,358-character text appears **verbatim, exactly once**, in the system prompt.
  - It contains each new element: the mixed-language rule, `w:lang w:val="en-US"`, the table and page-flow line, "At most two repair rounds", and "Never shorten, delete or reword clinical content".
  - All Writer Skills are listed.
- **Judge image, given `JUDGE_CONVENTIONS`:** the text appears verbatim, none of the new Writer rules appear, and only `docx`, `pdf` and `xlsx` (plus `document-review`) are available.
- **Which text each role gets:** `DocumentAgent` passes `RUN_CONVENTIONS` to Writer and Revision runs and `JUDGE_CONVENTIONS` to the Judge (`src/agents/document-agent.ts:179`). That code is unchanged.
- **What this does not show:** the deployed path still carries the conventions only after a Worker deploy. The Echo `/diag/capture` on company-test can confirm it after deployment.

## 4. V1 rendering

The same nine input copies as in V0 were used (their hashes are identical to V0's `inputs.json`), rendered in the candidate images as built, with nothing installed at run time. The script is `scripts/experiments/render-variants.py --v1`.

Variants:

- `none`: unedited.
- `lang`: C3.
- `final`: the adopted combination, which is `lang` plus a repeating header row and the closing keep, **without `cantSplit`**.

### 4.1 C1 alone (the saved documents re-rendered unedited)

- The candidate-image render of every input is line-for-line identical to V0's disposable Carlito container (`carlito/none`). So the built image reproduces the V0 C1 environment exactly.
- Against the deployed baseline, every input changes except the Korean-heavy kestrel letter: its line breaks are identical, and only the Latin font differs.

| Output | Deployed baseline | Candidate, unedited (C1) |
| --- | --- | --- |
| Sonnet (Arm A) | 3 pages (last 34%), 25 breaks, 12 identifier/date | **2 pages** (last 96%), 12 breaks, 2 identifier/date |
| Round 1 | 3 pages (last 39%), 21 breaks, 9 identifier/date | **2 pages** (last 94%), 13 breaks, 4 identifier/date |
| Opus (Arm B) | 3 pages (closing isolated on page 3), 23 breaks, 12 identifier/date | **2 pages** (last 70%), 11 breaks, 4 identifier/date |

### 4.2 Final adopted combination

| Output | Pages (fill) | Breaks | Inside a token | Ordinary word | Identifier/date | Row splits | Header repeated | Closing isolated |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Round 1 | 2 (0.99, 0.98) | 4 | 0 | 0 | 4 | 1 | **yes** | no |
| Sonnet | 2 (0.99, 0.98) | 2 | 0 | 0 | 2 | 1 | **yes** | no |
| Opus | 2 (0.99, 0.73) | 4 | 0 | 0 | 3 | 1 | **yes** | no |

- **The final combination behaves as V0 predicted:**
  - it stays at 2 pages, where V0's full layout with `cantSplit` went to 3;
  - the closing stays with the body;
  - the header repeats on continuation pages;
  - there are no breaks inside a word or token.
- **Remaining date breaks**, all just after a hyphen or dash in a narrow table column:
  - Round 1: `2026-|10-10.`, `2026-10-|02).`, `2026-09-|28)`, `2026-12-|14.`;
  - Sonnet: `(09:30–|16:30)`, `2026-10-|02).`;
  - Opus: `2026-09-|30`, `2026-|12-03.`, `2026-|10-02);`, plus a line break in `PI-|signed`.

  Per the exclusions, nothing applied non-breaking hyphens or changed widths. These are left to the Writer's repair judgement or remain as reported limitations.
- **Remaining row splits:** one per letter, each under a repeated header. In Round 1 and Sonnet, a multi-line evidence row continues for 2–3 lines. In Opus, the continuation is a single word ("visit)") in the target-date cell (image 03). That is exactly the kind of case left to the Writer's rendered-page judgement rather than a fixed rule.
- **Integrity**, for every transformed copy:
  - the text is identical;
  - only the allowed properties were added: 4 `tblHeader`, 3–4 `keepNext`, 4 `keepLines` and 90–92 `w:lang` per letter, with no `cantSplit`;
  - every other zip part is byte-identical;
  - `verify-docx` (including the docx Skill's `validate.py`) reports no hard failures.

### 4.3 Controls and held-out templates (candidate image)

| Input | Baseline | Candidate, unedited | Candidate, final |
| --- | --- | --- | --- |
| SIM-WREN blank template | 2 pages, 1 break | 2, 1 | 2, 1 (the keep moves the closing lines to page 2: fill 0.88/0.13) |
| Kestrel MVR (held-out) | 4 pages, 2 breaks | 4, 2 | 4, 2 (the nearly empty page 2 is pre-existing; see V0) |
| Kestrel letter (held-out) | 1 page, 0 | 1, 0 | 1, 0 |
| sim-orchard (`en-US`) | 1 page, fill 0.62, 0 | 1, 0.57, 0 | 1, 0.57, 0 |
| document-production (`en-US`) | 1 page, fill 0.50, 1 | 1, 0.48, **0** | 1, 0.48, 0 |
| sim-alder (`en-US`, filled) | 4 pages, 0 | 4, 0 | 4, 0 |

- No control regresses.
- Theme-font controls now render their Calibri text in Carlito instead of DejaVu Serif. Their Cambria text stays DejaVu Serif.

### 4.4 Page images

All images are in [docx-quality-v1/](docx-quality-v1/), from the candidate Writer image at 72 dpi.

| Image | What it shows |
| --- | --- |
| `01-sonnet-candidate-unedited-p1.png` | C1 only: the saved Sonnet letter, unedited, in the candidate image. |
| `02-sonnet-final-p2.png` | Final combination, page 2 of 2: repeated header, closing with the body. |
| `03-opus-final-p2.png` | Final combination: the Opus letter on 2 pages with the closing on page 2; the one-word row continuation "visit)". |
| `04-r1-final-p2.png` | Final combination: the Round 1 letter, page 2 of 2. |

## 5. Regression tests

- **Passed on the implementation tree:**
  - typecheck;
  - `test:unit`, `test:s3-contracts`, `test:dev-loop` (container-script contract and prebuilt-image evidence) and `test:utilities`;
  - `test:selftest-shim`, `test:think-safety`, `test:utility-shim` and `test:shim` (94/94 scenarios);
  - `test:studio-client`, `test:product`;
  - `test:accounting`, `test:e1r`, `test:think-responses`, `test:luna-compat`, `test:timeline-b` and `test:recover-reply`.
- **`test:e1-preservation` fails, and the failure is pre-existing and unrelated:**
  - It fails the same way on the unchanged tree.
  - The 40 local, git-ignored E1 raw files under `runs/think-feasibility/raw/` were rewritten with CRLF line endings on 2026-12-04, before this session.
  - With CR characters stripped, all 40 match their recorded hashes, so the content is intact.
  - The files were not modified here. Restoring LF line endings, or making the test tolerate line endings, is a separate owner decision.

## 6. Implications

- **Existing documents:**
  - Historical PDFs remain the evaluation record.
  - Re-previewing an old DOCX in the new image would paginate differently (for example 3 → 2 pages), because the renderer changed, not the document.
  - Any later comparison with writer-cmp-1 should therefore compare against the V1 C1-only re-render (§4.1) as well as the original PDFs.
  - Documents whose Calibri text was tagged with a Korean language now render that text in Carlito.
- **Rollout coupling:**
  - The C3 and C2 guidance (Worker code) and the C1 font (image) should be deployed together.
  - The guidance without the font would let the language tag change the visible Latin font to DejaVu Serif (V0 §2).
  - The Skills digest is unchanged, so `MIRA_AGENT_IMAGE_SKILLS` needs no change, but the new image digests must be pushed and bound with a rollout deploy.
- **Judge:**
  - The Judge now renders with the same fonts as the Writer, so it sees what the Writer saw.
  - Its conventions still contain no Writer rules, so the review stays blind to the Writer's guidance.
  - If the Judge is later asked to assess layout (split identifiers, isolated closings), that belongs in the `document-review` Skill or the review rubric as a separate decision, not in `JUDGE_CONVENTIONS` copied from the Writer.

## 7. Recommended V2 execution plan (for approval; not started)

1. **Push and bind** (company-test only):
   - push `mira-agent-writer:5dbaa8f` and `mira-agent-judge:5dbaa8f` to the company-test registry and record the digests;
   - bind them in `env.dev` with a rollout deploy, using the echo vars as before;
   - Production stays unchanged.
2. **Echo checks, no model:**
   - `/diag/skills` (Skills and role isolation);
   - `/diag/capture`, to show the deployed Writer receives the new conventions;
   - `/diag/render` of the SIM-WREN template, to show Carlito in the deployed container;
   - `npm run mode:status`, to confirm the version.
3. **One paid Sonnet 5.5 run** of the writer-cmp-1 case under the same fixed conditions as Arm A:
   - the same 8 sources and `request.md`, 30 turns, and the same deadline and $4 cap;
   - no retries, and no Think or Judge calls;
   - expected cost about $0.35–0.60.
   - A second run, to see run-to-run variation, is optional and the owner's call.
4. **Collect and measure:**
   - `writer-cmp-collect.mjs`;
   - `render-breaks.py` on the delivered DOCX and its preview, against both the Arm A original and Arm A re-rendered under C1 only (§4.1), so the environment effect is separated from the Writer's behaviour;
   - `writer-cmp-behaviour.mjs` for the repair loop (renders, edits after viewing, number of rounds ≤ 2);
   - a check that no clinical content was shortened, against the source facts.
5. **Interpretation:**
   - V2 measures the whole system; not every difference from Arm A is attributable to C2.
   - Traces establish repair behaviour.
   - Optional owner scoring on the 44-point rubric, with the sealed key kept outside the workspace.
6. **Restore:** company-test returns to Echo.

## 8. Evidence

- **Raw outputs** (untracked): `runs/docx-quality/v1/`, containing the renders, the image probe, the package lists and the conventions capture.
- **Hashes:** [docx-quality-v1-evidence.sha256](docx-quality-v1-evidence.sha256).
- **Build logs:** `runs/agent-image/build-{writer,judge}-5dbaa8f.log`.
- **V0 evidence** is unchanged, including `runs/docx-quality/v0-run1-superseded/`.
