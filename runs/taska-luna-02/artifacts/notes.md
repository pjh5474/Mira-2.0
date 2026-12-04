# Notes – Site 104 follow-up letter and internal handoff (review drafts, not sent or signed)

## Files
- `Site104_Followup_Letter_DRAFT.docx` – HCP-WF-LET-01 (3 pages).
- `Site104_Internal_Handoff_DRAFT.docx` – HCP-WF-HO-02 (3 pages).
- `Site104_Followup_Letter_and_Internal_Handoff_DRAFT.docx` – the filename the brief asked for. The brief also asks for TWO separate drafts, so this file is the two forms joined by a page break (6 pages, no other change). Use whichever form the owner prefers; delete the other.

## Changes
Templates filled in place (placeholders replaced, headings/tables/decision-limit text kept, rows added to tables). Signature and signature-date lines left blank. Keep-with-next set on section headings and the Open-items header row to avoid stranded headings. Both documents dated 17 April 2026; handoff coverage 20–24 April 2026.

## Verification against sources (all 8 inputs opened)
- Visit sample, attendance times and roles: match A-01 and A-03. The PI attended close-out only (15:20–15:50). Owen Briggs 08:40–10:10.
- Temperature (A-09): 11 Apr min/max blank, comment "see data logger". The other 45 days are 18.2–23.0°C, inside the labelled 15.0–25.0°C. The letter reports only that and does not call 11 April an excursion.
- Dispensing (A-12): two rows on or after 11 Apr, both 13 Apr, lot NX26A: 104-002 bottle 441-104-142 (11:05) and 104-006 bottle 441-104-155 (14:20). The excerpt does not show whether those bottles were in storage on 11 April, so this is stated as unknown and the site is asked to verify. The hold on remaining stored product is requested pending the Northline Clinical Supplies (Nadia Feldman) decision. The letter gives no participant or dose instruction.
- EDC (A-13): 104-002-Q1 closed 18 Mar, Q2 closed 25 Mar, Q3 Open (opened 02 Apr, no answer) at the 14 Apr 17:42 export. A-03 records only Marcus Hale's statement of intent, not a closure.
- No finding beyond the confirmed sample was made. 104-006 appears only as a dispensing row, not as a consent review.

## Unresolved / for Jordan, CTM, owner
1. Consent 104-005/008/009, delegation log, training/licence index: A-03 says they were reviewed, but the records and results are not in this file set. Marked PENDING SOURCE VERIFICATION in both documents; no "no issue" is stated.
2. Protocol title is not in the sources (number only in the letter).
3. Due dates are "[Not set]" in the letter: no supported deadlines.
4. Contacts missing from sources: Owen Briggs, Dr. Voss, Nadia Feldman, Marcus Hale's phone, Jordan's availability. Flagged in the handoff.
5. Status vocabulary (HCP-SOP-MON-007 §4.1) is not supplied, so no status was assigned beyond "open"/"pending". MON-004 category is not assigned for any item. MON-004 6.2 lists "a dispensation after an unreviewed storage gap" as Major; whether it applies is for Jordan/CTM after the logger review. Closure of any Major/Critical is CTM only. No Minor closure is delegated.
6. Whether Northline has been contacted, and whether anything was said to the site after 15 April, is not in the sources.
7. The item 2 request (site verifies bottle storage on 11 April) is my reading of "require verification"; Jordan to confirm it should stay in the letter.
8. The 22 April 2026 letter-due date in the handoff is my calculation from SOP-MON-004 5.1 (five business days after 15 April, no holiday in that span); not stated in any source. Next activity: only the May visit (consent-version review) is in the records, with no date.
9. The letter's section 4 reports the temperature entries as manual and not compared with the logger. Jordan may prefer to drop that line.
10. The letter carries no severity label or SOP number. The only hits for "Major/Critical" are the template's fixed decision-limits sentence.
11. The letter header block cites file names (A-xx) as source references. Jordan may want site-facing record names instead.

## Rendering and validation
- LibreOffice render to PDF; every page of all three files viewed (3 + 3 + 6 pages). Tables fit within margins; no overflow seen. Action-item tables run to about 1.5 pages because of the long observation cells; the letter grew from the blank template.
- `validate.py` reports one settings.xml error (`w:zoom` missing `w:percent`). The same error occurs on the untouched original templates, and the letter passes when compared against its original. I did not change it.
- This is a LibreOffice render. Layout in Microsoft Word is NOT verified.
