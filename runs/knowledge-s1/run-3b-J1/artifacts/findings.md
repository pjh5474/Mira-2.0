# Review of 01-Site-monitoring-visit-report.docx (draft 0.2)

Basis: source verification. Text and tables were read; no pages were rendered or visually inspected.

## confirmed_defect

### F-01 [P1/blocker] Document basis
- Claim: Governing procedure is QCR-MON-210 revision 03.
- Problem: Actual visit start was 16 Nov 2026 09:10, which is at/after the revision 04 effective point. Revision 03 applies only to visits starting before 00:00 on 16 Nov; booking date (12 Nov) does not select the revision. The summary-timeliness statement must be assessed under rev 04 (3rd business day, 19 Nov 17:00), not rev 03 (1st business day, 17 Nov 17:00).
- Evidence: K02-QCR-MON-210-rev04.pdf (section 2); 02-Signed-visit-notes.txt (Visit record); K01-QCR-controlled-document-register.pdf (section 2)
- Recommendation: State QCR-MON-210 revision 04 (working file QCR-WF-210A) as governing basis and remove the reliance on the booking date.

### F-02 [P1/major] Contact source and inventory summary, first sentence
- Claim: The monitor examined all seven selected contact-source records.
- Problem: Signed notes: six examined; QV06-032 was in the offsite queue and not examined. The report itself later says QV06-032 is outstanding, so it is also internally inconsistent.
- Evidence: 02-Signed-visit-notes.txt (Source sample tally); 02-Signed-visit-notes.txt (Source sample tally)
- Recommendation: Change to: seven selected, six examined, QV06-032 not examined and carried on A-061.

### F-03 [P1/major] Contact source and inventory summary, second sentence
- Claim: Site uploaded the corrected inventory to the repository on 13 November 2026.
- Problem: 13 Nov is the date of a local working extract with no repository receipt. The upload was accepted 17 Nov 2026 10:42 (revision 2), acceptance checked 11:05. The count itself was physically reconciled 16 Nov.
- Evidence: 05-Kit-inventory-audit.txt (Repository history); 05-Kit-inventory-audit.txt (closing note); 06-Site-correspondence.txt (2026-11-13 15:06)
- Recommendation: State upload accepted 17 Nov 2026 10:42 (revision 2); note the 13 Nov working extract was local only. Note the upload came after the visit close, so it was not seen at the visit.

### F-04 [P1/major] Week 2 diary snapshot
- Claim: The Week 2 diary for QV06-024 is included in the 16 November reconciliation snapshot.
- Problem: QV06-024 was received 16:18, after the 16:00 inclusion cut-off, so it is not in DI-06-1116 and carries to the next snapshot. The statement also invites mixing the diary intake with the contact-source sample, which SCN-06 says use separate record sets.
- Evidence: 10-Diary-reconciliation-snapshot.xlsx (Intake sheet, rule row); 10-Diary-reconciliation-snapshot.xlsx (Intake sheet, row QV06-024)
- Recommendation: Say QV06-024 was received 16:18 (DR-532), after the cut-off, and carries forward to the next snapshot; it is not part of DI-06-1116.

### F-05 [P1/major] Operating Exception and Follow Up, paragraph after chronology (and chronology table)
- Claim: The routing and triage entries are complete for the monitoring record.
- Problem: Routing to the sponsor queue (RTE-337, 09:05) preceded committed independent triage (TRI-714, 10:20). QCR-OPS-340 requires this to be identified in the report as an out-of-order routing exception, with issue ID, evidence for each committed event, both timestamps and a referral to Operations Quality. The report has none of these. The staged route is not the committed route. Also NOTE-715 (10:23) is omitted from the chronology.
- Evidence: 07-Exception-routing-audit.txt (event table); 07-Exception-routing-audit.txt (event table); K04-QCR-OPS-340-rev02.pdf (section 3)
- Recommendation: Replace the 'complete' statement with an out-of-order routing entry: EX-0614, RTE-337 09:05 before TRI-714 10:20, referral to Operations Quality for disposition; do not alter history. Optionally add NOTE-715.

### F-06 [P1/major] Action Register, A-062 owner
- Claim: A-062 action owner is Sela Renn, Site Study Coordinator.
- Problem: The PI owns the delegation oversight attestation; the coordinator may only collate/transmit, to be preserved separately. (The directory's follow-up column is explicitly not an owner assignment.)
- Evidence: K05-QCR-COR-115-rev02.pdf (section 3 role matrix); 09-Site-directory-and-actions.txt (footer)
- Recommendation: Enter Dr. Corin Dallow, Principal Investigator, as owner of A-062; note Sela Renn's collation support separately.

### F-08 [P2/minor] Site team briefing
- Claim: All four float coordinators completed the diary privacy refresher on 12 Nov 2026.
- Problem: No supplied source mentions float coordinators, a privacy refresher or this date. Unsupported statement.
- Evidence: 02-Signed-visit-notes.txt (whole file)
- Recommendation: Delete unless a source record is supplied; if the event is real, cite the source and confirm count and date with the site.
## finalization_check

### F-07 [P1/major] Report Intake / Draft control (missing entry)
- Claim: No Evidence Baseline Verification entry is present.
- Problem: Draft 0.2 was first routed for internal review 19 Nov (DR-062). QCR-REC-205 requires an Evidence Baseline Verification entry (snapshot ID, checker initials, verification date) at that point; the narrative source index cannot substitute. No values are in the sources, so they must not be invented.
- Evidence: K06-QCR-REC-205-rev01.pdf (section 2); 08-Report-workflow-record.txt (2026-11-19 09:00); 01-Site-monitoring-visit-report.docx (Source index / whole document)
- Recommendation: Obtain snapshot ID, checker initials and date from the assigned checker and add the entry.
## verification_request

### F-09 [P2/minor] Closeout discussion / Dashboard access
- Claim: Closeout covered the site's question about its dashboard account; Data Ops 'was asked' for an account audit.
- Problem: Notes say Data Ops 'will be asked'; correspondence shows Sela Renn asked Data Ops (17 Nov). No source records a dashboard question at closeout, or a monitor request to Data Ops. A-063 is open and no audit exists, so annex applicability stays open per QCR-REC-205 (the report correctly omits the annex).
- Evidence: 02-Signed-visit-notes.txt (Open items); 06-Site-correspondence.txt (2026-11-17 15:35)
- Recommendation: Confirm who requested the audit and when, and whether the dashboard question was raised at closeout; reword accordingly.

### F-10 [P3/minor] Action Register, A-063 owner; Closeout 24 Nov discussion
- Claim: A-063 owned by Merrin Vale; 24 Nov discussion described as the site's follow-up with 'the monitoring lead'.
- Problem: A-063 owner is not assigned in the sources (extract says follow-up column is not an owner assignment). The 24 Nov review was requested by Niv Arden, sponsor monitoring lead (directory: Quenvale Study Monitoring Lead). Confirm owner and wording.
- Evidence: 09-Site-directory-and-actions.txt (A-063); 02-Signed-visit-notes.txt (Open items)
- Recommendation: Confirm the A-063 owner with the CRA; no change if confirmed.

## Verified OK
- Visit window 09:10-16:10 on 16 Nov, in-person opening/closeout and Dr. Dallow/Sela Renn participation match notes and workflow record.
- Demonstration stock 4+2=6, no participant assignment, matches KI-06-1119.
- Contact table (QV06-011/019/027 dates, modes, outcomes) matches signed log CL-06-W2; signed log used over scheduling extract.
- Chronology times and references for EX-0614 match the issue desk export; sponsor receipt correctly not asserted.
- MS-612 receipt 18 Nov 15:40 is within the rev 04 deadline (19 Nov 17:00; no site closures), so the 'within required interval' conclusion holds only under rev 04 (see F-01).
- A-061 owner (coordinator), A-061..A-063 due dates, letter routed to site coordination inbox, no secure-link handoff needed for onsite visit, and omission of dashboard annex all consistent with sources.
- Participant references use QV06 coded format.

## Not checked
- Rendered layout not inspected (content review; no pages rendered), so no visual verification claimed; docx validation not run.
- Actual sign-in audit, checker details and Operations Quality referral records are not in the files.
