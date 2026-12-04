# Review findings: Site Monitoring Visit Report (Draft 0.2)
Basis: source verification. Pages 1-6 rendered via LibreOffice and viewed as a low-resolution montage; Word fidelity not assessed.

## F-01 [confirmed_defect, P1] Contact source and inventory summary, para 1 (page 2)
- Claim: The monitor examined all seven selected participant contact-source records during the visit.
- Problem: Signed notes say six were examined and QV06-032 was not. The report's next paragraph (QV06-032 still offsite) also contradicts the claim.
- Evidence: 02-Signed-visit-notes.txt (Source sample tally); 02-Signed-visit-notes.txt (Source sample tally); 01-Site-monitoring-visit-report.docx (page 2)
- Recommendation: Correct to six examined, one outstanding.

## F-02 [confirmed_defect, P1] Contact source and inventory summary, para 1 (page 2)
- Claim: The site uploaded the corrected demonstration kit inventory to the study repository on 13 November 2026.
- Problem: The repository shows no upload before 17 Nov 10:42; 13 Nov is the local working-extract date. The upload therefore post-dates the visit.
- Evidence: 05-Kit-inventory-audit.txt (last line); 05-Kit-inventory-audit.txt (repository history); 06-Site-correspondence.txt (2026-11-13 15:06)
- Recommendation: Correct the date and sequence.

## F-03 [confirmed_defect, P1] Week 2 diary snapshot (page 3)
- Claim: The Week 2 diary for QV06-024 is included in the 16 November reconciliation snapshot.
- Problem: The snapshot includes only receipts at or before 16:00. QV06-024 was received at 16:18, so it is excluded. The sentence 'Data Ops retained the receipt transaction with the candidate intake rows' blurs this.
- Evidence: 10-Diary-reconciliation-snapshot.xlsx (Intake!A11); 10-Diary-reconciliation-snapshot.xlsx (Intake!C7)
- Recommendation: Correct the statement; do not treat intake rows as the sample denominator (SCN-06 item 3).

## F-04 [verification_request, P1] Site team briefing (page 3)
- Claim: All four float coordinators completed the diary privacy refresher on 12 November 2026.
- Problem: No supplied source mentions float coordinators, a privacy refresher or a 12 November training. The directory lists no float coordinators. The statement is not established, though that does not show the training did not happen.
- Evidence: 09-Site-directory-and-actions.txt (directory table); 02-Signed-visit-notes.txt (whole record)
- Recommendation: Author to provide the training record or remove the paragraph.

## F-05 [verification_request, P1] Document basis (page 1) and Summary submission (page 6)
- Claim: The governing procedure is QCR-MON-210 revision 03. The summary was submitted within the required interval.
- Problem: No source supplies this procedure, its version, or any submission deadline. The workflow record gives only timestamps (visit close 16 Nov 16:10, receipt 18 Nov 15:40, about 47.5 h) with nothing to test them against. Timeliness is asserted without support.
- Evidence: 08-Report-workflow-record.txt (2026-11-18 15:40); 01-Site-monitoring-visit-report.docx (Summary submission, page 6)
- Recommendation: Provide the procedure, then verify the interval, or delete the conclusion.

## F-06 [risk, P2] Action Register, Action owner column (page 5)
- Claim: Named action owners: Sela Renn for A-061 and A-062; Merrin Vale for A-063.
- Problem: The directory states the follow-up column is not an approved action-owner assignment, and no source assigns owners.
- Evidence: 09-Site-directory-and-actions.txt (note below table); 09-Site-directory-and-actions.txt (A-063)
- Recommendation: Confirm owners from an approved source, or label as proposed.

## F-09 [finalization_check, P3] Page header, pages 1-6
- Claim: Header: study name and site.
- Problem: In the LibreOffice render the two header parts run together with no gap. This may be a tab-stop rendering difference; Word fidelity not assessed.
- Evidence: 01-Site-monitoring-visit-report.docx (header, page 1)
- Recommendation: Check in Word.

## F-07 [editorial_suggestion, P3] Issue chronology table and text (page 4)
- Claim: Chronology ends at TRI-714.
- Problem: Final history has a further event NOTE-715. The export has no sponsor receipt or read time.
- Evidence: 07-Exception-routing-audit.txt (last event); 07-Exception-routing-audit.txt (footer)
- Recommendation: Add NOTE-715 for completeness.

## F-08 [editorial_suggestion, P3] Closeout discussion (page 2) and Recorded Week 2 contacts (page 3)
- Claim: Closeout dashboard question; scheduling-vs-log comparison.
- Problem: Minor unsupported attribution and omissions relative to the signed notes and log.
- Evidence: 02-Signed-visit-notes.txt (Open items); 04-Signed-contact-log.txt (scheduling extract)
- Recommendation: Edit at the author's discretion.

## Not checked
- QCR-MON-210 rev 03 / interval not supplied
- Word pagination
- docx validation not run
