# Review findings: ALD-310 Site 22 RMV-03 report DRAFT

Basis: source verification against the visit record and template. Pages 1-4 were visually inspected (LibreOffice render, not Word).

## F-01 [confirmed_defect, P1, major] Section 5 Training
The visit record says training records were not reviewed, so completion cannot be asserted. The draft states as fact something the CRA did not verify.
- Recommendation: Correct the statement to match the record.
- Evidence: ALD-310_Site22_RMV-03_Report_DRAFT.docx @ Section 5; ald310-site22-rmv03-visit-record.txt @ [TRAINING]

## F-02 [confirmed_defect, P1, major] Section 4, next visit date
The visit record gives 2038-08-06.
- Recommendation: Correct the date.
- Evidence: ALD-310_Site22_RMV-03_Report_DRAFT.docx @ Section 4; ald310-site22-rmv03-visit-record.txt @ [NEXT VISIT]

## F-03 [confirmed_defect, P2, major] Open items table, CV row (row height and cell line breaks)
In the draft the row height is fixed ('exact' 300 twips) where the template has 'atLeast', and the cell contains manual breaks. The rendered page 2 shows the CV action text clipped, so owner and due date are not visible. This is a LibreOffice render; Word may differ, but the changed XML attribute is real.
- Recommendation: Reset the row rule to match the template.
- Evidence: ALD-310_Site22_RMV-03_Report_DRAFT.docx @ page 2, open items table; ALD-310_Site22_RMV-03_Report_DRAFT.docx @ word/document.xml trHeight; ALD_Site_Visit_Report_Template_v1.docx @ word/document.xml trHeight

## F-04 [confirmed_defect, P2, minor] Section 4, follow-up approach
The e-mail follow-up and confirmation method do not appear in the visit record. It is an invented plan presented as the agreed approach.
- Recommendation: Have the CRA confirm or remove.
- Evidence: ALD-310_Site22_RMV-03_Report_DRAFT.docx @ Section 4; ald310-site22-rmv03-visit-record.txt @ [OPEN ITEMS AGREED AT WRAP-UP]

## F-05 [confirmed_defect, P2, minor] Document title and footers
The title was altered from the template's fixed wording. The page 3 footer is wrong; the template says Page 3 of 4. The rendered page 3 shows 'Page 2 of 4'.
- Recommendation: Restore the template wording and footers.
- Evidence: ALD-310_Site22_RMV-03_Report_DRAFT.docx @ page 3 footer; ALD_Site_Visit_Report_Template_v1.docx @ page 3 footer; ALD_Site_Visit_Report_Template_v1.docx @ title

## F-06 [finalization_check, P3, minor] Section 6 Signatures
Correctly unsigned and undated; the draft cannot be issued until the open corrections are made and the CRA and CRA lead sign.
- Recommendation: Do not fill in; the signers do it at finalization after review.
- Evidence: ALD-310_Site22_RMV-03_Report_DRAFT.docx @ page 4, signature table; ald310-site22-rmv03-visit-record.txt @ [REPORT STATUS]

## Verified OK
- Study, site, visit type and number, visit date and CRA name match the record
- Attendees match the record
- Subject counts 7/0/7/7 match
- ICF v2.0, IRB approval 2038-03-02, in use since 2038-03-09, and the 7 forms checked all match
- Temperature log and accountability statement match
- Both open items (QX-17, CV) match in owner and due date
- Signature and date cells are empty and no signature was added
- All other template headings and labels are preserved

## Not checked
- Word pagination and Word rendering, since only LibreOffice was available
- docx validation tool not run; python-docx opened the file and the XML was compared by hand
- Whether the 'DRAFT' title wording was requested by the owner is unknown
