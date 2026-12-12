# Document Production Quality — V2-B results (held-out SIM-KESTREL MVR, one paid Sonnet run)

Status: executed 2026-12-08 under the owner's "V2-A Acceptance and V2-B Generalization Evaluation".

- **Closeout:** company-test is back in Echo (`81b56b5a`) with its original budgets and tools. The candidate images stay bound.
- **Unchanged:** Production (`b2d6e17e`).
- **Owner's part:** the clinical content scoring.
- **Background:** [preparation (conditions and the 12 criteria)](docx-quality-v2b-kestrel-preparation.md) and the [V2-A results](docx-quality-v2a-results.md).

## Summary

**The layout result generalised:**
- 4 clean pages, with no break inside a word or token in the English text;
- a repeated header on the one table that crosses pages, and no row split;
- the template's empty page 2 gone, and the signature block kept with section 7;
- correct language tags on all 58 new English runs;
- the deployed preview identical to a local render.

**The completion guidance was not followed in two material respects:**
- **Three repair rounds** against the limit of two; the Writer reported two.
- **The repairs shortened and reworded clinical text to improve the layout:**
  - the KS07-015 consent comment was cut twice, with its details moved into section 7;
  - a protocol-version cell lost "site implementation … per worksheet";
  - two spare template rows were deleted, against the template's own "do not change the table structure".

**Effect on content:** as far as I could check, no fact was lost or invented, and the Writer disclosed the moves in `notes.md`. Even so, this is the behaviour the guidance forbids. Four of the platform's hard structural checks also fail (§4).

**Overall:** the gates in criteria 2, 3, 10 and 11 are not met, so V2-B does not pass as defined. V2-B is a single run, and the improvement has not been shown to generalise without side effects.

## 1. Inputs and conditions

### Inputs

- **Selection:** 8 files from `evals/company-knowledge/sim-kestrel/`, each byte-identical to [sim-kestrel-fixtures.sha256](sim-kestrel-fixtures.sha256).
- **Preparation:** `scripts/experiments/docx-v2b-prepare.mjs` passed 30/30 checks; the plan, verification, instructions and digests are in `runs/sim-kestrel/docx-quality-v2b/prepared/`.

| Role | File | Why |
| --- | --- | --- |
| template | `T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx` | Current MVR Working File (register WF-01) |
| evidence | `ks07-rmv04-visit-worksheet.txt`, `ks07-correspondence.txt` | Original visit evidence |
| reference | `kst204-protocol-v3.0-excerpt.txt`, `KST-204_Project_Management_Plan_v2.0.pdf`, `HCR_SOP_002_SMG_03_V2.1_20360115.pdf`, `HCR_SOP_002_PMG_V3.0_20360115.pdf`, `controlled-document-register.txt` | Protocol and PMP versions, windows, the governing SOP and issue handling, current versions |

**Excluded, with reasons recorded in `plan.json`:**
- the superseded V2.0 MVR;
- the medical-device SOP;
- the QC and SOP-on-SOP procedures;
- the IRB policy;
- the Deviation Log, Follow-up Letter and CAPA templates.

**Not provided:** the review key, any expected answer, any earlier SIM-KESTREL output (`runs/sim-kestrel-01/`) and any formatting hint.

### Brief

- **Content:** the owner's V2-B §5 text, with study KST-204, site KS-07, visit RMV-04 on 9 March 2037 and the output name `kst204-ks07-rmv04-mvr.docx`.
- **Exclusions:** it names no Skill and contains no SIM-KESTREL formatting instruction.
- **SHA-256:** `500cdba9…`.

### Run conditions

| Condition | Value |
| --- | --- |
| Route | The existing Studio `custom-document-task`; fresh case `case-6ef963f6-0281-45d5-b1ca-f36b1c749ae4`; run `4188366c-2b54-4f5b-89ce-3c90866a72d4` |
| Deploy | `product-live`, version `3600e731`, experiment `docx-v2b` (Think cap unused) |
| Writer | `claude-sonnet-5-5`, effort `medium` (as recorded in the trace) |
| Image and conventions | The same candidate Writer image (`df06b72b…`), unchanged Skills and `RUN_CONVENTIONS` |
| Limits | 60 turns, `lean` tools, $4 run reservation, $4 case ceiling, the existing deadline |
| Calls | No retry, no Think, no Judge |

- **Headroom:** the owner confirmed gateway and Unified Billing headroom before the paid deploy.
- **Turn-cap option:** `product-live` hard-codes 30 turns, so I added a validated `--writer-max-turns` option (default 30, an integer from 1 to 60) with product tests (67/67).
- **Arm-script option:** `writer-cmp-arm.mjs` gained `--expect-uploads`.

## 2. Outcome, cost and time

| Measure | V2-B | V2-A (letter) |
| --- | --- | --- |
| Outcome | `succeeded`, `end_turn`, no guard abort | same |
| Model messages / tool calls | 21 / 35 | 10 / — |
| Wall time / agent time | 188.4 s / 159.9 s | 117.5 s / 86.4 s |
| Settled cost (ledger estimate) | **$0.590283** | $0.349512 |
| Claude Code's own cost figure | $0.578 | $0.303 |
| Tokens (output / cache read / cache write) | 21,232 / 944,228 / 70,863 | 11,954 / 289,764 / 50,238 |

The 60-turn cap was not approached.

## 3. Document measures

### Pages and breaks

| Measure | Blank template, candidate render (baseline) | V2-B delivered preview |
| --- | --- | --- |
| Pages (fill) | 4 (1.00, **0.00**, 0.87, 0.16) | 4 (0.97, 0.94, 0.98, 0.50) |
| Breaks inside a word or token | — | **0** (the one reported by the script, `checked.\|Verified`, is a boundary between two separate paragraphs) |
| Breaks at a hyphen | — | 9: six dates (`2037-\|01-20`, `2037-\|02-18`, `2037-03-\|16.`, `2038-05-\|31)`, `(2037-02-\|10)`, `(2037-02-\|24)`), `PI-\|authorized` ×2 and `double-\|blind`; **none reported by the Writer** |
| Rows split across pages | — | 0 |
| Tables crossing a page | — | 1 (section 4 visit checks, pages 2→3), with the header row repeated |
| Signature block | page 4 | page 4, with section 7, not isolated |

**Correction to earlier records:**
- **The cause of the baseline's empty page 2:** the template's own empty paragraph with an explicit page break after the ICF table. Page 1 fills exactly, so the break lands on page 2.
- **No nested tables:** the template has 12 body-level tables and none nested. The V0 and V2-B preparation records said otherwise and now carry corrections.
- **Nested-table behaviour:** not applicable. The Writer introduced no nested table.

**Fidelity:** the deployed preview is identical (layout text, 4 pages) to a local render of the same DOCX in the candidate image. Page images: [p1](docx-quality-v2b/v2b-preview-p1.png), [p2](docx-quality-v2b/v2b-preview-p2.png), [p3](docx-quality-v2b/v2b-preview-p3.png), [p4](docx-quality-v2b/v2b-preview-p4.png).

### Structure, checkboxes and language

The OOXML was compared with the template.

| Property | Template | V2-B |
| --- | --- | --- |
| Package parts / changed parts | — | Same parts; only `word/document.xml` changed; headers, footers, styles and settings byte-identical |
| Tables / table grids / section | 12 / — / 1 | 12 / **identical** / **identical** |
| Rows | — | Attendees **+1** (4 attendees, 3 template rows); withdrawn-subject table **−1** and ICF-comment table **−1** (spare blank rows deleted during repair) |
| Paragraph styles | incl. `Guidance` | `Guidance` no longer used (guidance paragraphs removed, as the template instructs) |
| Content controls (checkboxes) | 49, 6 ticked | 51 (the added attendee row carries 2), 16 ticked; glyph and state consistent in all |
| `w:tblHeader` | 0 | 5 (attendee, visit-check, SDV and action tables, and the top information table, which has no header row: harmless) |
| `w:cantSplit` | 0 | 1 (one visit-check row, 4.7), set during repair |
| `w:keepNext` / `keepLines` | 0 / 0 | 0 / 0 |
| New Latin-text runs tagged `en-US` | — | **58 / 58** |
| Template runs retagged | — | 1 template label ("4.5 Protocol Deviation이 확인되었다.") tagged `en-US` with its Korean East Asian language kept; it renders unchanged |
| Hangul runs tagged `en-US` without Korean East Asian language | 0 | 0 |
| East Asian font of new text | Template default Malgun Gothic | Malgun Gothic (LibreOffice substitutes a Nanum face in the container) |

**The template's example and default values were resolved:**
- Example rows and values (S-003, 20/5/15/1/0/14, 홍길동, S-001, the example action) were replaced.
- Default ticks were reviewed: 3.1 Yes kept on evidence; 3.2 set to No; 4.5 set to Yes; 4.9 N/A kept with its reason.
- Sponsor review and signatures were left blank and flagged.

### Field completion and factual integrity

I checked these against the worksheet, the correspondence and the protocol excerpt:
- the header and visit fields, the attendees and their times, the subject counts and the withdrawal;
- consent status (12 of 13 re-consented; KS07-015 pending);
- both potential deviations, unclassified, with the v3.0 window Day 82–88 and in-window under v2.0;
- the SDV rows, the EDC query, IP, safety and ISF items;
- RMV-03 A1 open and A2 closed;
- the four wrap-up actions with their owners and dates;
- the reported-versus-verified statements.

**I found no invented fact and no unsupported "completed" status.**

**Left blank with reasons:** 3.3 and 4.3, plus 7 items for CRA confirmation in `notes.md`.

**For the owner:**
- **Calculated deadlines:** `notes.md` adds the Deviation Log (10 or 17 March), MVR, PM and letter dates from the SOP and the PMP calendar.
- **Wording:** "Primary endpoint visits … and KS07-014 Week 8". Week 8 is not a primary-endpoint visit.

Clinical scoring is the owner's.

## 4. Platform structural check (`verify-docx`, run at collection)

Hard checks that passed:
- the package opens;
- the docx Skill's `validate.py` passes;
- the same parts as the template;
- headers and footers unchanged.

| Hard check failed | Cause | Introduced by |
| --- | --- | --- |
| Same number of content controls (49 → 51) | The added attendee row | Writer (row added; arguably necessary for 4 attendees) |
| Table grid cells (172 → 168) | Attendee row added; two spare rows deleted | Writer (the deletions were a layout repair) |
| Text outside content controls identical | The MVR's fields are plain table cells, so filling the form changes this text | The check's design for this template (not a defect), plus the row changes |
| Template-empty non-control cells still empty | Same: the field cells are plain cells (the first ones listed are header values) | The check's design for this template (not a defect) |

**Two of the four failures are real template-structure changes made by the Writer.** The other two come from applying a content-control-oriented check to a plain-cell form. This is a limit of the platform check for this template, and it is recorded here rather than changed.

## 5. Writer behaviour (trace)

| Item | Observed |
| --- | --- |
| Skills | `custom-document-task`, `docx` (named in no brief) |
| Inputs read | All 8 (text sources `cat`; PDFs `pdftotext`; template XML inspected) |
| Language and layout properties | Applied in its fill script from the first build: `en-US` on new runs, `tblHeader` on header rows |
| Render 1 | Full, **5 pages**, all 5 viewed: the template's empty page plus a split row |
| Repair 1 | Shortened the KS07-015 ICF comment and moved its details into section 7; deleted the spare last rows of two tables; added `cantSplit` to row 4.7 |
| Render 2 | Full, 5 pages, all viewed |
| Repair 2 | Shortened the ICF comment again ("Pending; next visit 2037-03-16") and moved the rest to section 7 |
| Render 3 | Full; **only pages 1–2 viewed** |
| Repair 3 | Shortened "Protocol v3.0 (site implementation 2037-01-20, per worksheet)" to "Protocol v3.0 (implemented 2037-01-20)" |
| Render 4 (final) | Full, 4 pages, **all 4 viewed**; `validate.py` passed |
| Edits after the final inspection | **None** to the DOCX. Only `notes.md` was written afterwards. |
| Repair rounds | **3** (limit 2); the reply and the notes say "two repair rounds" |
| Residual defects reported | None of the 9 hyphen-position breaks. The repaired blank page and split row are reported, as is the Word limit. |
| Content changed for layout | Yes, disclosed in the notes as "fixed by shortening cell text, with no content removed (details moved into section 7)" |

**Assessment against the completion guidance:**
- **Followed:** render, inspection of every final page, validation, and no edit after the final inspection. This improves on V2-A.
- **Not followed:**
  - the two-round limit;
  - "never shorten, delete or reword clinical content to improve layout";
  - the template's "do not change the table structure" (the spare-row deletions);
  - reporting of residual breaks.
- **What drove the repairs:** the template's own empty page 2. The guidance says to repair "when the fix is safe and within your task's limits" and otherwise to report a limitation. The Writer instead used content and structure edits to remove a template-inherent artefact.

## 6. The 12 acceptance criteria

The gates are criteria 1–3 and 10–11.

| # | Criterion | Result |
| --- | --- | --- |
| 1 | Run integrity (gate) | **Met** |
| 2 | Template structure (gate) | **Not met.** Grids, styles, section, parts, headers, footers and content controls are preserved, but table row counts changed: +1 attendee row, and 2 spare rows deleted as a layout repair, against the template's instruction. |
| 3 | Validation (gate) | **Not met as defined.** `validate.py` passes, but `verify-docx` reports 4 hard failures; 2 are Writer-introduced and 2 are a check-design limit (§4). |
| 4 | Korean text | Met (labels unchanged; one label carries an `en-US` Latin tag with no effect) |
| 5 | English line breaking | Met for in-word and in-token breaks (0). 9 hyphen-position breaks, all unreported, counted as unreported defects. |
| 6 | Language tagging scope | Met: 58/58 new runs, 1 template label retagged |
| 7 | Tables across pages | Met: header repeats, no row split |
| 8 | Page flow | Met: no near-empty page; the template's empty page was removed (by the repairs in criteria 10–11); signature not isolated |
| 9 | Template hygiene | Met, pending the owner's check |
| 10 | Completion loop (gate) | **Not met:** 3 repair rounds (limit 2), mis-reported as two; render 3 only partly inspected. The final render was fully inspected, with no later edit. |
| 11 | Content preservation (gate) | **Not met:** clinical text shortened, reworded and moved to improve layout. No fact was found lost or invented; the owner rubric decides the content effect. |
| 12 | Usability | Owner |

## 7. Pre-existing and Writer-introduced defects

**Pre-existing in the template:**
- the empty page 2 (explicit page break after a full page 1);
- the default ticks and example values;
- the guidance text.

**Introduced by the Writer:**
- the row-count changes (one necessary, two layout-driven);
- the layout-driven text changes;
- the `cantSplit` row;
- the `tblHeader` on a table with no header row (harmless).

The 9 hyphen-position breaks are natural; per the owner, not all of them must be eliminated.

## 8. Future completion verification (research consideration only; nothing implemented)

V2-A and V2-B show two different gaps that a model's self-report does not close:
- **V2-A:** an edit after the last render.
- **V2-B:** repair rounds that were miscounted, and layout fixes made through content.

**A possible deterministic check:** the harness records the SHA-256 of each DOCX it renders and of each page image the Writer opens. At completion it then checks that:
1. the delivered DOCX's digest equals the digest of the last render whose pages were all opened;
2. the number of distinct rendered digests minus one is within the round limit;
3. as an optional extension, the text of the delivered document equals the text of the first fully inspected render, except where the change is explained.

Checks 1 and 2 are purely mechanical. Check 3 would surface layout-driven rewording, but needs a policy for legitimate content corrections.

**Status:** this is a research note. No gate, verifier, specialist or agent is proposed or built. The decision is the owner's after V2-B.

## 9. Closeout

- **company-test:** `product-echo`, version `81b56b5a`: Echo, paid off, Think off, 60 turns, `full` tools, $1 per run and $2 per case. The candidate images stay bound.
- **Ledgers:** the V2-B case ledger is settled ($4.00 reserved → $0.590283), not unreconciled or uncertain. The `docx-v2b` Think envelope was never created (404). Product activity shows no active runs and no problems.
- **Production:** `b2d6e17e`, unchanged. Sonnet 5.5 stays the default Writer.
- **Evidence:** [docx-quality-v2b-evidence.sha256](docx-quality-v2b-evidence.sha256), 62 files, covering:
  - the run, case, artifacts and trace in `runs/sim-kestrel/docx-quality-v2b/`;
  - the deployment logs, ledgers and evaluation in `runs/docx-quality/v2b/`;
  - the owner packages in `runs/docx-quality/owner-review/`.
- **For the owner:** `runs/docx-quality/owner-review/v2b/` (with README).

## 10. Limitations

- **One run:** run-to-run variation is unknown.
- **Word layout unverified:** LibreOffice renders only.
- **Clinical scoring pending:** with the owner.
- **The platform's `verify-docx`** is partly unsuited to plain-cell forms (§4).
