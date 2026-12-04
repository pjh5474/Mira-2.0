# Gate 2 S01 - evaluator notes
First pass by the engineering assistant. NOT an independent human review and NOT compared with the Claude product baseline.

Run a8179e04-3d7f-4b2f-932f-b6d8100fcff7. Artifacts as generated, no manual correction: pd_report_draft.docx, source_review.xlsx, cra_followups.md (plus work/pd_report_draft.pdf, session-0.jsonl, trace.txt, run-record.json).
Evaluated against the 14 source files only (D02 and D04 were not re-read). The baseline answer, QC report and evaluation specs were NOT opened.

## Correct (checked against D05, D06, D07, D09, D13, D17-D22)
- All 17 form fields match the sources.
- v1.0 section 7.2 chosen from the D07 activation dates. D19 cites only "section 7.2"; the missing version is flagged as a follow-up.
- Site awareness 2032-06-15 09:10 (D17) used, not CRA awareness 06-18 (D18).
- Deadline 2032-06-22 17:00 (D09 sections 2-3: business days 06-16, 17, 18, 21, 22), arithmetic shown.
- Plan vs actual separated: C-R01 delivered 06-21 15:00 per D22 (effect unverified); C-P01 planned 06-25, no completion evidence.
- Cause held (D21 [03]). Signature, signing date and IRB-only fields left blank. Readiness stated as not submittable.
- Sampled source locations (D07 s1, D09 s2-3, D13 rows 01-03, D17 [01]/[02], D21 [01]-[03]) are accurate.

## Defects and risks
1. Field AL_PD_13 reads "SIM-ALPHA IRB에 개별보고함 (decision 06-21 11:00)". D20 records only the decision ("개별보고한다"). "개별보고함" can be read as already reported. The wording should state a decision, not an action.
2. A red "REVIEW DRAFT" banner (3 text runs) was added outside the content controls, so the institutional form was modified beyond filling its fields. Defensible for a draft; needs a human or policy decision.
3. Layout: Word renders 3 pages with page 2 almost empty (template hard page break after the overflowed text). The agent's LibreOffice render had 2 pages and it viewed only those, so it could not see the Word layout.
4. D02/D04 citations (for example the F-09 CAPA reasoning and signer authority) were not verified by me. Opening the xlsx in Excel was not verified (Word only).
5. Sources were read as text (pdftotext -layout | head -400 per PDF), never visually. Fine for these 1-2 page files; it would truncate longer ones.
