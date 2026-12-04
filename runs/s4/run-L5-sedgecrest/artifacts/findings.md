# Review: 01-Release-snapshot.docx (source verification, 3 pages)
Pages 1, 2 and 3 were each rendered with LibreOffice and viewed. This is not a Word render, so Word fidelity is not claimed.

## Confirmed defects
- **F-01 (P1, blocker). Page 2, "Decision acknowledgment" row.** The row has an exact fixed height, so the text is clipped after "RA-41 accepted by Central Records for". "restricted distribution on 6 March 2032." cannot be read. Fix: remove the exact row height and re-render.
- **F-02 (P1, blocker). Page 3, "Routing affirmation reference".** RF-318 is in white font (FFFFFF) on a white page, so the reference is invisible. Fix: use the normal text colour.

## Editorial suggestion
- **F-03 (P3).** Each page is mostly blank. This may be intended, so the owner decides.

## Checked and correct
The page 1 values and the 6 March 2032 date on page 3 match the register.

## Not checked
Word rendering. The underlying signing of AR-41, which is not shown in the files.
