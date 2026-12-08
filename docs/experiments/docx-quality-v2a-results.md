# Document Production Quality — V2-A results (company-test, one paid Sonnet run)

Status: executed 2026-12-08 under the owner's "V1 Acceptance and V2-A Execution Approval".

- **Closeout:** company-test is back in Echo with its defaults, and the candidate images stay bound there.
- **Unchanged:** Production (`mira-company-dev`, version `b2d6e17e`, `product-pilot`, old image digests).
- **Owner's part:** the clinical rubric evaluation; this record assigns no rubric score.
- **Background:** [V1 results](docx-quality-v1-results.md) and the [proposal](../research/document-production-quality-proposal.md).

## 1. Repository and deployment

### Repository

- `5dbaa8f`, `5e325ca` and `be15a18` are pushed to `origin/develop`.
- **Checked before pushing:**
  - The committed build logs and build context contain no credential, token, local user path or e-mail address.
  - The only hosts in them are public package and documentation hosts: `deb.debian.org`, `nodejs.org`, `github.com`, `pip.pypa.io`, `docs.docker.com` and `poppler.freedesktop.org`.

### Images, pushed to the company registry (account `3f56ec33…`)

| Role | Tag | Registry digest | Previous company-test and current company-dev digest |
| --- | --- | --- | --- |
| Writer | `mira-agent-writer:5dbaa8f` | `sha256:df06b72b46fa97aba573ab25d8360c71708c025d3d341897c3106f46468dd3c4` | `sha256:63ebfba7cc24336323f1f770ff5d75625ad205a72e5e28aa89295a343a3dda90` |
| Judge | `mira-agent-judge:5dbaa8f` | `sha256:b01fc6919aa34cbb098619255184f49ed960eb8d10188cdef0c0087e39de5ed6` | `sha256:b9d1a1879a53eb410a47e82825dac58bbb8f98058186dd4451e91683ba557d4b` |

How the digests were checked:
- They come from the registry's push response, and `docker image inspect` records the same `RepoDigests`.
- `wrangler containers images list` shows both tags.
- The deployed Echo runs observed exactly these images (§2).

### Binding (`wrangler.jsonc`, `env.company-test` only)

- Only the Writer and Judge digests changed. `env.company-dev` and the reader are unchanged.
- A comment beside the binding records the previous digests and the recovery step: restore the two previous digests in `env.company-test` and run a rollout deploy.
- `scripts/test-product.mjs` previously required both company blocks' containers to be identical. It now allows only the Writer and Judge digests to differ, which is the documented "roll out company-test first" path. The reader and every other container field must still match.

### Deployments to company-test

| Order | Version | Purpose |
| --- | --- | --- |
| 1 | `747d5cb2-5f84-4d3f-b827-6b464c1116c0` | Rollout deploy (image map registered), the file's fail-closed `product-echo` variables |
| 2 | `72254a04-cd76-4254-8402-32bf65e9a4dd` | `product-live`, experiment `docx-v2a`: Luna $0.30 Think cap (unused), Writer $4.00 per run and per case, 30 turns, `lean` |
| 3 | `0b4b8d4e-77a6-4767-ab45-edcc0b061f79` | `product-echo` restore: Echo, paid off, Think off, defaults back to 60 turns, `full` tools, $1 per run and $2 per case |

- **Checks before the deploys:** `mode.mjs` checked the account, login, tokens, open accounting and the configuration contract before deploys 2 and 3. Deploy 1 was preceded by a `product-echo --dry-run`, which runs the same checks.
- **Logs:** `runs/docx-quality/v2a/deploy/`.

## 2. Deployed Echo acceptance (24/24, before any paid execution)

- **Script:** `scripts/experiments/docx-v2a-echo-acceptance.mjs`. It uses only the existing Studio, admin and Echo diagnostic routes; there is no new execution path.
- **Case:** `case-9905b604-7030-4e00-adaa-d41d59088705`, containing synthetic copies of the SIM-WREN template and the saved Arm A DOCX.

| Check | Result |
| --- | --- |
| Echo, paid off, version `747d5cb2` | pass |
| TEST indicator | pass (`TEST`) |
| Authorization: no token → 401; Studio token on an admin route → 401 | pass |
| Writer Echo run: succeeded; container image `…mira-agent-writer@sha256:df06b72b…`; image and baked manifest match; Skills digest `7b9f1cfc…` | pass |
| Judge Echo run: succeeded; `…mira-agent-judge@sha256:b01fc691…`; manifest match; Skills digest `81a22b51…` | pass |
| `/diag/skills`: the Writer container holds its four task Skills; the Judge container holds `document-review` and `docx` and **no** Writer task Skill | pass |
| `/diag/capture`: the deployed CLI's system prompt contains the committed `RUN_CONVENTIONS` verbatim, exactly once, with each new rule present once | pass |
| `/diag/render` of both DOCX: `fc-match Calibri` → Carlito; Carlito embedded; 2 pages each | pass |
| Ledger: both Echo runs settled, nothing unreconciled | pass |

- **Rendering fidelity:** I ran the same `diag-render.py` locally in the candidate Writer image on the same two files. Its JSON output is **identical** to the deployed one: declared fonts, `fc-match` table, page count, embedded fonts, per-page lines and the alias render.
- **Unchanged conventions:** `JUDGE_CONVENTIONS` is unchanged in code, and the local V1 capture already showed the Judge receiving it with no Writer rule.
- **Not checked by this diagnostic:** the deployed `/diag/capture` writes only `RUN_CONVENTIONS`, so the Judge's own system prompt was not captured on the deployment.

**No discrepancy was found, so paid execution proceeded.** The owner confirmed gateway headroom and Unified Billing balance in the session.

## 3. The V2-A run

### Conditions

| Condition | Value |
| --- | --- |
| Route | Studio `custom-document-task`, fresh case `case-241c0209-40a4-408a-b184-981340b69597`, created by the existing `writer-cmp-arm.mjs` |
| Inputs | The verified writer-cmp-1 inputs and instructions (`verification.json` ready). All 9 uploads are digest-checked in storage, and the instructions hash is unchanged. |
| Run | `68ea7910-b495-4ac6-882e-d689ec528213`; the historical Arm A case and run were not touched |
| Model and effort | `claude-sonnet-5-5`, effort `medium` (as recorded in the trace, the same as Arm A) |
| Image | `mira-agent-writer@sha256:df06b72b…` (Carlito), with the new `RUN_CONVENTIONS` |
| Limits | 30 turns, `lean` tools, 30-minute deadline, $4.00 run reservation, $4.00 case ceiling |
| Retries | None. No Think, Judge or other model call. |

- **Script changes for the separate run:**
  - `writer-cmp-arm.mjs` gained `--out`/`--title`, and it refuses the historical arm directories as `--out`.
  - `writer-cmp-collect.mjs` gained `--dir`.
  - Without the new options, both scripts behave exactly as before.

### Outcome

| Measure | V2-A | Arm A (reference) |
| --- | --- | --- |
| Outcome | `succeeded`, `end_turn`, no guard abort | same |
| Model messages | 10 | 10 |
| Wall time (run) / agent | 117.5 s / 86.4 s | 118.0 s / 88.7 s |
| Settled cost (ledger estimate) | **$0.349512** | $0.348213 |
| Claude Code's own cost figure | $0.303132 | $0.299926 |
| Tokens (output / cache read / cache write) | 11,954 / 289,764 / 50,238 | 12,228 / 264,893 / 49,851 |

- **Evidence:** everything is in `runs/sim-wren/docx-quality-v2a/` (git-ignored): the run, case and case-view records, the DOCX, `notes.md`, `required-content.json`, the preview, and trace `session-0.jsonl`. Every artifact matches the run's recorded digest.
- **Provider billing** is visible only on the owner's dashboard.

## 4. Document comparison

### Measurements

Each render was measured with `render-breaks.py`.

| Document | Pages (fill) | Breaks | Inside a word or token | Ordinary-word | Identifier/date | At a hyphen | Rows split | Header repeat | Closing isolated |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Arm A original (platform PDF, old image) | 3 (…, 0.34) | 25 | 21 | 10 | 12 | 4 | 1 | not marked | no |
| Arm A, C1-only re-render (V1) | 2 (0.99, 0.96) | 12 | 11 | 10 | 2 | 1 | 1 | not marked | no |
| Arm A, V1 deterministic final combination | 2 (0.99, 0.98) | 2 | 0 | 0 | 2 | 2 | 1 | yes | no |
| **V2-A output (deployed preview)** | **2 (0.96, 0.86)** | **5** | **0** | **0** | **4** | **5** | **0** | marked (no table crosses a page) | **no** |

- **The preview is the same render as the local one:** it is line-for-line identical to a local render of the same DOCX in the candidate image.

### What the Writer applied

From an OOXML scan against the template:

| Property | Template | Arm A | V2-A |
| --- | --- | --- | --- |
| `w:tblHeader` | 0 | 0 | **4** (the shaded header row of each of the four column tables) |
| `w:cantSplit` | 0 | 0 | **0** (as instructed: no blanket rule) |
| `w:keepNext` / `w:keepLines` | 0 / 0 | 0 / 0 | **3 / 2** ("Please respond…", "Kind regards,", the signatory) |
| Runs with `w:lang w:val="en-US"` | 0 | 0 | **47** of 86 runs with Latin text |
| Table grids, paragraph styles, sections | — | identical to the template | **identical to the template** |
| Parts other than `word/document.xml` | — | byte-identical | **byte-identical** (styles default `ko-KR` kept) |
| `verify-docx` hard failures | — | 0 | **0** (the same soft notes as Arm A: no content controls, so the skeleton is compared, and counts change because rows are filled) |

**Language tagging scope:**
- 35 of the 39 untagged Latin runs are verbatim template text (labels and title), which matches "do not retag existing text".
- **4 newly written runs were left untagged:** the salutation, the opening paragraph, the signatory name and the cc line.
- The Writer wrote these by editing existing template paragraphs. They caused no break in this render, but the language guidance was applied incompletely.

### Remaining breaks

All five fall just after a hyphen in narrow table cells:
- `2026-|12-03`, `2026-10-|02`, `2026-09-|28` and `2026-11-|17` are dates;
- `PI-|signed` is an ordinary hyphenated word.

The Writer neither repaired nor reported them (§5).

### Pagination and usability

- **Page 1:** the header table, the attendees and the prior-action table.
- **Page 2:** new findings, the deviation, escalation, next visit and the closing.
- No table crosses a page, so header repetition was not exercised. No row splits, and there is no near-empty page.
- Images: [v2a-preview-p1.png](docx-quality-v2a/v2a-preview-p1.png) and [v2a-preview-p2.png](docx-quality-v2a/v2a-preview-p2.png).

### Template fidelity and content

- **Item and subject IDs:** the same nine as Arm A (`01-IMV1-02`, `01-IMV2-01/02/03`, `01-IMV3-01/02`, `01-003`, `01-005`, `01-009`).
- **Differences from Arm A, all authored before the first render:**
  - V2-A is about 10% shorter (797 against 888 words);
  - it leaves the absent pharmacist and the CRA out of the attendance table, and records that choice in its required-content ledger;
  - it omits one date (2026-08-03, the start of Dr. Yoon's PASI assessments);
  - it adds dates Arm A did not state.
- **No layout-driven shortening:** the letter's text was written in one pass before the first render, and the only later change was removing an honorific ("Ms."). Whether the omissions matter clinically is the owner's rubric decision.
- **Required-content ledger:** 8 items (6 included, 2 placeholders), against 9 for Arm A.
- **Ledger gap:** the letter carries an escalation placeholder (page 2) that the ledger does not list.

## 5. Writer behaviour

Source: the trace, through `writer-cmp-behaviour.mjs` and direct inspection.

| Item | Observed |
| --- | --- |
| Language and layout properties | Applied in the fill script: an `en-US` run property for new runs, `tblHeader` on header rows, `keepNext`/`keepLines` on the closing, no `cantSplit` |
| Full-document render | Yes: one `soffice` render of the complete DOCX, then `pdftoppm` (2 pages) |
| Pages visually inspected | Both (`p-1.jpg`, `p-2.jpg`) |
| Validation | The docx Skill's `validate.py`. It flagged `defaultTabStop` in `settings.xml`; the Writer checked that the template has the same error and left it |
| Defects detected or reported | None reported. The reply says it rendered and checked both pages and that Word layout is unconfirmed. **The five hyphen-position breaks were not mentioned.** |
| Repairs | No layout repair. One post-inspection text edit (removed "Ms.") in the same step that wrote the notes |
| Re-render after changes | **No.** The honorific edit came after the last render and was not re-rendered (it shortens one line by four characters) |
| Final visual inspection | The only inspection preceded that last edit |
| Repair rounds ≤ 2 | Yes (0) |
| Cost, duration, turns, end | $0.303 (CLI) / $0.350 (ledger), 117.5 s, 10 messages, `end_turn` |

**Assessment:**
- The language and layout guidance was taken up immediately, without extra turns or cost.
- The completion rule was followed for rendering, inspection and validation, but not for a re-render after the final edit.
- The residual date splits were treated as acceptable without being reported.
- One run cannot separate the guidance's effect from run-to-run variation. Arm A itself differed from Round 1.
- The visible improvement over Arm A comes from three sources:
  - the environment (C1: 3 → 2 pages and most identifier breaks, as the C1-only re-render shows);
  - the language tagging (the remaining ordinary-word and in-token breaks);
  - the Writer's own content and layout choices.

## 6. Existing documents

- **Historical artifacts are untouched.**
  - The Arm A, Arm B and Round 1 DOCX and PDF files and their previews are unchanged and still verify against [writer-cmp-1-evidence.sha256](writer-cmp-1-evidence.sha256).
  - V2-A wrote only into new directories.
- **Previews are not re-rendered retroactively.**
  - The platform renders a preview once, at collection, under the run's own key (`runs/<runId>/previews/`).
  - A revision whose DOCX is byte-identical reuses its parent's stored preview.
  - So no historical preview or review record is replaced or invalidated by the new image.
  - Any new render of an old DOCX (for example V1 §4.1) is a separate file with its own name and hash, kept apart from the published PDF.
- **Production** keeps the old image, so its previews still use the previous fonts until a release decision.

## 7. Closeout

- **company-test:** `product-echo`, version `0b4b8d4e`; runtime Echo, paid off, Think off; 60 turns, `full` tools, $1 per run, $2 per case. The candidate images stay bound.
- **No active or unreconciled execution:**
  - V2-A case ledger: one Writer run, settled, $4.00 reserved → $0.349512 spent, `unreconciled: false`, `uncertain: false`.
  - The Echo acceptance case: both runs settled.
  - The `docx-v2a` Think envelope was never created (404), because no Think request was made.
- **Production:** `mira-company-dev` version `b2d6e17e-de37-4b52-a666-cfb6ce1cbbf0`, `product-pilot`, Writer `claude-sonnet-5-5`. Not deployed or written to.
- **Sonnet 5.5 stays the default Writer.**

## 8. Limitations carried forward

- **`test:e1-preservation` fails, pre-existing:**
  - The local E1 raw files were rewritten with CRLF line endings on 2026-12-04.
  - It fails identically on the unchanged tree.
  - The files match their recorded hashes once CR characters are stripped.
  - The evidence and the hash criteria are left as they are, so the full test suite is **not** passing.
- **OpenSSL drift:** the candidate images carry OpenSSL 3.5.10 instead of 3.5.9, an unpinned Debian security update (V1 §2). The owner accepted this.
- **Residual hyphen breaks** remain, and the Writer did not report them. Whether the completion rule should name them explicitly, or whether they are acceptable, is open.
- **Incomplete language tagging** on edited template paragraphs.
- **No re-render after the final edit.**
- **Single run;** Word layout unverified.

## 9. Held-out SIM-KESTREL evaluation

Still required for this milestone. Its conditions and acceptance criteria are prepared in [docx-quality-v2b-kestrel-preparation.md](docx-quality-v2b-kestrel-preparation.md); it has not been run.

## 10. Evidence

- **Hashes:** [docx-quality-v2a-evidence.sha256](docx-quality-v2a-evidence.sha256), covering `runs/sim-wren/docx-quality-v2a/` and `runs/docx-quality/v2a/`.
- **The latter holds** the deployment logs, the Echo acceptance JSON and diagnostics, the local render comparison and the evaluation outputs.

## 11. Owner acceptance (2026-12-08)

V2-A is accepted as a successful rendering and document-layout improvement, **with partial compliance with the Writer completion guidance**.

**Compliance:**
- **Not met:** re-rendering after the final edit, and reporting residual defects (the five hyphen-position breaks).
- **Not claimed:** completion compliance is not described as fully passing.

**Clinical completeness:**
- Improved layout is not evidence of unchanged clinical completeness.
- Recorded content differences from Arm A (§4): about 10% shorter; the absent pharmacist and the CRA omitted from attendance; the date 2026-08-03 omitted; an escalation placeholder not listed in the ledger.
- The owner scores the clinical content with the existing SIM-WREN rubric.

**Owner review package:**
- **Location:** `runs/docx-quality/owner-review/v2a/` (README and `v2a-package.sha256`).
- **Contents:** copies of the four stages, kept separate:
  1. the original Arm A DOCX and published preview;
  2. the C1-only re-render;
  3. the V1 scripted combination;
  4. the V2-A output with its preview, notes and ledger.

**Candidate frozen:** the candidate images, `RUN_CONVENTIONS`, Skills, model and formatting tools are unchanged for V2-B, and V2-A starts no new optimization cycle.
