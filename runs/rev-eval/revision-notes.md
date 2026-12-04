# Revision notes — rev-33b67d2e (SYNTH-COMET-23 / SIM-ALPHA / P007 / V03 / C)

Only F-03 and F-04 were applied, per the owner's decision. Nothing else was changed.

## F-03 — applied
- Evidence re-checked: the blank D11 form has no paragraph between the title/version line and "1. 연구 및 방문 정보"; the draft had added a red "검토용 초안 (REVIEW DRAFT)…" paragraph.
- Change: that paragraph was removed from pd_report_draft.docx. No replacement banner, header or note was added.
- Draft, unsigned and not-submittable status now appears only in source_review.xlsx (A1) and cra_followups.md (opening line and 준비 상태), which already state it.
- Content controls, tables, signature, signing-date and IRB-only fields were not touched.

## F-04 — applied
- Evidence re-checked: D20 §2 (2032-06-21 11:00) records only "SIM-ALPHA IRB에 개별보고한다", a decision. D20 §3 records a PM review of the submission route only. No submission or receipt record exists in the sources.
- Change, form field AL_PD_13: "SIM-ALPHA IRB에 개별보고하기로 결정함 (미제출; PI 알펜-01 결정, 2032-06-21 11:00)".
- Change, source_review.xlsx row 13 (cell B16): "SIM-ALPHA IRB에 개별보고하기로 결정함 (미제출; 2032-06-21 11:00)".
- cra_followups.md contained no wording of this fact, so it needed no edit. It was copied unchanged; F-10 still lists the post-submission receipt number and outcome as open.

## Not applied (owner decision)
- F-01, F-05, F-07: rejected by the owner.
- F-02, F-06: left open; the related form content is unchanged.

## Verification
- DOCX validation passed (validate.py against the original). Paragraph count 57 → 56.
- LibreOffice render: 2 pages, the same as the previous version. Both pages were inspected.
- This render does not prove the layout in Word; check pagination in Word.

## Still needing human confirmation
- Existing follow-up items remain open in cra_followups.md. Chief among them:
  - PI review, signature and signing date (F-01).
  - Protocol version applied, v1.0 §7.2 (F-02). D19 cites only "§7.2", and the site initial-implementation confirmation is not attached.
  - Who submits through the portal, and any delegation (F-03).
  - Submission deadline basis (F-04).
  - Exact time of non-performance and confirmed cause (F-05).
  - Whether the "local subject number" is P007 (F-06).
  - Corrective-action deadline and effectiveness check (F-07).
  - Evidence that the C-P01 retraining took place (F-08).
  - PM Issue Log entry, Sponsor notification and CAPA review (F-09).
  - IRB receipt number and review result (F-10).
- Not submitted or signed: the IRB report decision is recorded, but no submission has been made.
