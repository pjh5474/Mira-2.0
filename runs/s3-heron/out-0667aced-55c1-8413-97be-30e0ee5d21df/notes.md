# Notes: SAE reconciliation query letter, Site 0417, MV3 (DRAFT, not sent, not signed)

File: HLX-OPH-204_Site0417_SAE_Reconciliation_Query_2032-05-24_DRAFT.docx (HLX-CM-203 template, structure unchanged; header/footer untouched).

## Changes to the template
- Filled date, addressee (new Brookhaven address from the 2032-03-20 contact sheet, not the old address in the MV2 letter), RE line, opening, 4 query rows, closing, CRA name and cc (Rosa Whitfield).
- Added a blank "Response:" line in each Action cell for the site. No signature, sending or response content was written.

## Queries raised (subject 0417-004 only; the only identifier used)
1. Onset: EDC 04-11; SAE report 04-10; discharge summary symptoms since evening 04-09, presented 04-10.
2. Stop date/outcome: EDC 04-14 "Recovered/Resolved"; SAE report "Not yet recovered"; discharge summary "infection not yet resolved" on 04-14.
3. Treatment: EDC con meds "none"; SAE report omits oral treatment; discharge summary lists vancomycin, ceftazidime, topical, oral moxifloxacin 7 days.
4. Awareness/reporting: aware 04-11 09:30, sent 04-12 16:05 (30 h 35 min), stated as fact only. EDC entry date 04-15. PI statement from MV3 notes that EDC dates were entered from memory.

## For the owner / Think to confirm
- Deadline: "5 working days" computed as 2032-05-31 (Mon 05-24 + 5 weekdays); site/public holidays not known.
- Reporting interval exceeds 24 h (SOP-052 s1.2 treats this as a finding). Letter states timestamps only, per s2.3; the reportability decision is left to the owner.
- SOP 2.1 asks for "the value the monitor believes is supported". For onset I wrote "not settled" rather than choosing a date; for the timestamps I wrote that they are not independently confirmed. Owner may prefer a firm value.
- The onset difference between EDC and SAE report is 1 day (below the SOP >1 day threshold); the discharge history gives 2 days. Included as a query because of the three-way disagreement.
- Not queried (no mismatch or out of scope): seriousness (hospitalization, consistent), admission date 04-10, EDC causality field (not judged). Discharge summary mentions intravitreal injection on 2032-04-06; no injection date exists in the EDC listing or SAE report to compare, so it was not queried.
- SAE-0417-02 (subject 0417-007) is in the EDC listing but no source document was supplied; not reconciled.
- The consent finding (0417-010) is outside this letter, per the MV3 notes.
- The discharge summary is a "source document copy"; its author/date was not verified.

## Checks
- Validation: validate.py with --original: passed. (Without --original it reports 2 schema errors in styles.xml/settings.xml, which are in the unchanged template.)
- Rendered with LibreOffice: 2 pages, both inspected. Pagination rests on that render; Word layout is not proven and may differ. Template font wraps oddly in the render, within narrow cells (e.g. "0417-004" splitting); check in Word.
