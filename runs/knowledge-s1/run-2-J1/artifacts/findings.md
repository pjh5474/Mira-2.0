# Review of 01-Site-monitoring-visit-report.docx (source verification)

Pages visually inspected: none (content/structure review only; 6 pages when rendered in LibreOffice).


## confirmed_defect

- **F-01 (P1, blocker)** Document basis; Report intake and source index: Governing procedure is QCR-MON-210 revision 03; summary submitted within the required interval. — Actual start 16 Nov 09:10 is at/after 00:00 on 16 Nov, so rev 04 applies; booking date (12 Nov) does not select the revision. Under rev 03 (first business day, 17 Nov 17:00) the 18 Nov receipt would be late, so the timeliness statement is only true under rev 04 and is inconsistent with the stated basis.
  Evidence: K02-QCR-MON-210-rev04.pdf section 2; K02-QCR-MON-210-rev04.pdf section 3; 02-Signed-visit-notes.txt Visit record; 08-Report-workflow-record.txt 2026-11-18 15:40
  Fix: Correct the document basis to QCR-MON-210 rev 04; keep the timeliness statement only with the rev 04 reasoning.
- **F-02 (P1, major)** Contact source and inventory summary, first paragraph: The monitor examined all seven selected contact-source records during the visit. — Signed notes state six were examined and QV06-032 was not. The report contradicts itself, since the next paragraph says QV06-032 is still offsite.
  Evidence: 02-Signed-visit-notes.txt Source sample tally; 02-Signed-visit-notes.txt Source sample tally
  Fix: Correct the tally to 6 of 7.
- **F-03 (P1, major)** Contact source and inventory summary, first paragraph: The site uploaded the corrected demonstration kit inventory to the repository on 13 November 2026. — Repository shows the upload accepted 17 Nov 10:42; 13 Nov was a local working save with no repository receipt. Notes also say the site retained the working copy pending clean upload at the 16 Nov closeout.
  Evidence: 05-Kit-inventory-audit.txt Repository history; 05-Kit-inventory-audit.txt closing note
  Fix: Correct the date to 17 Nov 2026; note the upload postdates the visit.
- **F-04 (P1, major)** Week 2 diary snapshot: The Week 2 diary for QV06-024 is included in the 16 November reconciliation snapshot. — Receipt DR-532 is 16:18, after the 16:00 inclusion cut-off; the rule says later receipts carry forward. The sentence about 'candidate intake rows' also blurs this.
  Evidence: 10-Diary-reconciliation-snapshot.xlsx Intake!A11; 10-Diary-reconciliation-snapshot.xlsx Intake row 7
  Fix: Correct the statement; keep it separate from the contact-source sample, as the report already does.
- **F-05 (P1, major)** Operating Exception and Follow Up, chronology and following paragraph: Chronology is complete and unremarkable. — Routing (09:05) precedes committed triage (10:20). The procedure requires the report to identify this as an out-of-order routing exception, record the issue ID and event evidence, and refer it to Operations Quality. None of this is in the report. Retain both timestamps unchanged.
  Evidence: K04-QCR-OPS-340-rev02.pdf section 3; 07-Exception-routing-audit.txt event history; 07-Exception-routing-audit.txt event history
  Fix: Add the out-of-order routing entry and Operations Quality referral (the referral is a planned action, not a completed one).
- **F-06 (P1, major)** Action Register, A-062 owner: A-062 attestation owner is Sela Renn, Site Study Coordinator. — The role matrix makes the Principal Investigator the accountable owner and requires coordinator support to be recorded separately. The procedure applies to internal review copies from entry.
  Evidence: K05-QCR-COR-115-rev02.pdf section 3 role matrix; 09-Site-directory-and-actions.txt action table note
  Fix: Change the owner to the PI. The directory's follow-up column is not an owner assignment.
- **F-08 (P2, major)** Site team briefing: All four float coordinators completed the diary privacy refresher on 12 November 2026. — No supplied source mentions float coordinators, a privacy refresher, a count of four or this date. The statement is unsupported, and the directory lists no float coordinators.
  Evidence: 02-Signed-visit-notes.txt whole file; 09-Site-directory-and-actions.txt directory table
  Fix: Remove unless the author cites a record.

## finalization_check

- **F-07 (P1, blocker)** Draft control / document as a whole: No Evidence Baseline Verification entry; the source index is the only baseline. — Draft 0.2 was first routed for internal review on 19 Nov 09:00, so the entry is required, and a narrative source index cannot substitute. No values appear in any source, so they must be obtained from the checker. Do not derive them from the report date or the preparer's initials.
  Evidence: K06-QCR-REC-205-rev01.pdf section 2; 08-Report-workflow-record.txt 2026-11-19 09:00; 01-Site-monitoring-visit-report.docx whole document
  Fix: Obtain identifier, initials and date from the assigned checker and add the entry before the report goes further.

## verification_request

- **F-09 (P2, minor)** Closeout discussion; Dashboard access: Closeout covered the site's dashboard question; Data Ops was asked for an audit. — The signed notes list the delegation sheet and carry-forward but record no dashboard discussion at closeout. Data Ops request: Sela's message says she asked. The sources do not show that the monitor asked. The dashboard annex is correctly omitted, because first sign-in is unverified; A-063 stays open.
  Evidence: 02-Signed-visit-notes.txt Open items; 06-Site-correspondence.txt 2026-11-17 15:35
  Fix: Confirm and reword attribution. Leave annex applicability open per QCR-REC-205 §3.

## editorial_suggestion

- **F-10 (P3, minor)** Report status; Draft control: Draft control says 'issued to the monitoring review queue on 19 November 2026'. — The workflow record gives 'first routed for internal review' at 09:00 on 19 Nov; consider adding the time and docket. The summary receipt MS-612 is not the report. A cosmetic point.
  Evidence: 08-Report-workflow-record.txt 2026-11-19 09:00
  Fix: Optional wording alignment.

## Verified OK
- Visit window 09:10-16:10 on 16 Nov, PI, lead monitor and study details match the notes
- Demonstration stock 4+2=6 matches KI-06-1119
- Contact table matches CL-06-W2 (QV06-019 telephone, signed log over schedule)
- Issue timestamps for EX-0614 match the audit; sponsor acknowledgement correctly not claimed
- Summary receipt 18 Nov 15:40 under MS-612 matches; it is within the rev 04 deadline of 19 Nov 17:00 (no site closures)
- A-061 and A-063 due dates and A-062 date match OA-06-1119
- Letter route to the coordination inbox matches COR-115; no secure-link handoff is needed for a fully onsite visit
- Dashboard annex omission is consistent with QCR-REC-205 §3

## Not checked
- Visual layout and Word pagination
- docx validation
- Evidence Baseline Verification values: not in any source
- Whether the routing to Operations Quality or the site letter has happened