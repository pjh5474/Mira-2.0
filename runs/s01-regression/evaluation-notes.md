# S01 regression - evaluator notes
First pass by the engineering assistant against the 14 source files only. NOT an independent human review; NOT compared field-by-field by a CRA. The baseline Claude-product answer, QC report and evaluation specs were not opened.
Run 4d37a621-617d-4885-8a77-a873ca991e51. Deliverables as generated (no manual correction): pd_report_draft.docx, source_review.docx, cra_followups.docx. Compared with the preserved Gate 2 draft (runs/gate2-s01, hashes unchanged).

## Gate 2 defects: status
1. Field 13 wording: FIXED. "SIM-ALPHA IRB에 개별보고하기로 결정 (PI 알펜-01, 2032-06-21 11:00). 제출·접수 기록은 아님."
2. Added "REVIEW DRAFT" banner: FIXED. Text outside the 17 content controls is byte-identical to the blank D11; only word/document.xml differs; XML skeleton identical; readiness is stated in the review table and follow-up list.
3. Word layout: FIXED. Word renders the form in 2 pages, as the blank template does (Gate 2: 3 pages with a nearly empty page 2); fields are concise.
## Facts (checked against D05, D06, D07, D09, D13, D17-D22)
All 17 fields correct. v1.0 s7.2 by D07 activation dates; Site awareness 06-15 09:10 (CRA 06-18 explicitly not used); deadline 2032-06-22 17:00 with a business-day table; plan vs completed kept apart (C-R01 delivered, effect unverified; C-P01 planned, no evidence); cause held; PI signature, signing date and IRB-only fields blank; readiness "reviewable / not ready to submit".
## Differences from Gate 2 that a reviewer should look at (not necessarily errors)
- The follow-up list no longer asks the CRA to obtain the "institution first-implementation confirmation" that D19 cites but is not attached, nor to confirm D19 cites s7.2 without a version (Gate 2 follow-up F-02).
- "로컬 대상자 번호 = P007" is labelled "명시된 사실" with a note; Gate 2 labelled it an interpretation and asked for confirmation.
- Field 8 omits the implementation dates (they are in the review table).
- Deliverable formats: review table and follow-up list are DOCX (Gate 2: XLSX and Markdown); the task Skill allows either.
## Verification gaps
D02/D04 citations not re-read by me. Word opened all three files and rendered the form and the review table (viewed); the follow-up list was opened in Word (1 page) but its rendering was not viewed. The agent's own checks: it rendered pages as images and read all of them (6 image reads) and ran the docx Skill's validate.py.
