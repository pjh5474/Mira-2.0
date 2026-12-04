# Review of 01-Restricted-handover-assessment.docx

Basis: source verification. Pages visually inspected: 1 and 4 of 5 (LibreOffice render; other pages text/structure only).

## confirmed_defect

### F-01 (P1) Controlled basis, first paragraph
- Claim: States the handover was managed under RRS-DAT-118 revision 04.
- Problem: Authorization RA-624 was executed 20 Feb 2031 at 10:44, after 00:00 on 20 Feb, so rev 05 applies. Request opening on 18 Feb does not select the revision. Under rev 04 the missing detached checksum certificate would be a defect; under rev 05 it is optional, so the wrong revision also misframes the integrity section.
- Evidence: K02-DAT-118-rev05.pdf section 1; 02-Release-work-order.txt paragraph 2; K03-DAT-118-rev04.pdf section 2
- Recommendation: Cite revision 05 and keep the statement that the revision was selected by authorization date.

### F-02 (P1) Payload detail table, Accepted data rows
- Claim: 68 accepted participant-data rows for XQ-624.
- Problem: 68 is the preview total of candidate rows before the metadata split; 64 participant-data rows were accepted (EX-14) and four metadata rows excluded.
- Evidence: 03-Sender-transfer-log.txt paragraph 2; 03-Sender-transfer-log.txt paragraph 4
- Recommendation: Correct to 64 in both places.

### F-03 (P1) Payload detail table, Committed route
- Claim: Committed route ZR-A, record TX-21.
- Problem: TX-21 records delivery routed under ZR-C. ZR-A was only the proposed route in the worksheet, and the correspondence asked to consult TX-21.
- Evidence: 03-Sender-transfer-log.txt paragraph 3; 05-Transfer-desk-correspondence.txt 20 Feb 08:50
- Recommendation: Correct to ZR-C.

### F-04 (P1) Restore scope, first sentence
- Claim: The recovery exercise included verification of payload RB-217.
- Problem: In the register RB-217 is a Provenance header; RT-56 payload scope covers only Payload rows (RB-214, RB-215, RB-221).
- Evidence: 10-Restore-exercise-register.xlsx sheet Restore, row 7 and A11; 10-Restore-exercise-register.xlsx sheet Restore, A11
- Recommendation: Correct the record IDs and keep sandbox-only scope.

### F-05 (P1) Receipt status, second paragraph
- Claim: Independent sponsor analysts read the final snapshot at 14:22 site time.
- Problem: No source records the analyst read, sponsor analysts, or 14:22. The receiver log states it cannot establish access by any individual analyst. The statement also conflicts with the draft's own 'Scope of assurance' and the open receipt/tenant status, and it is a research-workspace access claim for a restricted release.
- Evidence: 04-Receiver-operations-log.txt last line; 02-Release-work-order.txt paragraph 2
- Recommendation: Remove unless a controlled access record is supplied.

### F-06 (P1) Open-actions table, row 1
- Claim: Mara Dain, Data Desk Coordinator, is accountable for authorizing the restricted acknowledgment.
- Problem: The role matrix assigns authorization to the Data Custodian; the desk coordinator only routes evidence and HD-624 delegates no authority.
- Evidence: K05-ACK-319-rev02.pdf section 2; 08-Directory-and-handover-notice.txt HD-624 paragraph; 08-Directory-and-handover-notice.txt roster
- Recommendation: Reassign to Devran Solt; state authorization remains open until recipient identity and a qualifying receipt are evidenced.

### F-07 (P1) Recovery disposition
- Claim: Describes disposition of a mismatched copy but names no owner.
- Problem: REC-226 requires the person who owns the recovery disposition to be named explicitly; the named export custodian alone is not an assignment. No source in the packet names that person, so the name must come from the owner; do not default to Devran Solt. Also the disposition routes WC-3 clone (described as disposable, excluded from archive) to recovery lane; confirm that is intended.
- Evidence: K04-REC-226-rev03.pdf section 1; 01-Restricted-handover-assessment.docx Recovery disposition
- Recommendation: Owner/Release Lead to name the recovery-disposition owner.

### F-08 (P1) Roster status
- Claim: Only lock LR-19 is cited.
- Problem: CTL-451 requires a reconciliation statement; the lock receipt is not the comparison record. The review queue contains no comparison record or reviewer statement, so the details cannot be supplied from the packet and must not be invented.
- Evidence: K06-CTL-451-rev01.pdf section 1; 09-Archive-lock-record.txt paragraph 2
- Recommendation: Request the controlled comparison record; record checker, date, outcome, or state that it is outstanding.
## verification_request

### F-09 (P2) Production recipient / Pending records
- Claim: Tenant realm and receipt open under VT-19.
- Problem: Supported by sources; CTL-451 says to keep annex applicability open. The draft does not say so explicitly, and the open item depends on the broker vault, which the limited overview cannot settle. Also 'Overview' says 'internal mirror is available' — acceptable.
- Evidence: K06-CTL-451-rev01.pdf section 2; 07-Partner-broker-overview.txt paragraph 2
- Recommendation: Add one sentence that the annex decision is open pending VT-19.

### F-10 (P2) Assessor feed
- Claim: Replay is paused on D4 and the held queue 'remains in service' and available for resume.
- Problem: Source shows HOLD DRAIN acknowledged 20 Feb 10:21 and no resume event in the extract; 'remains in service' and the present-tense state are not established. The no-deletion statement is supported.
- Evidence: 06-Lane-operations-guide.txt paragraph 2
- Recommendation: Date-stamp the state (as of the extract) and confirm queue status.

### F-11 (P3) Restore scope, second sentence
- Claim: The restore log was exported after the sandbox exercise.
- Problem: No source states when the restore log or register was exported.
- Evidence: 10-Restore-exercise-register.xlsx A2
- Recommendation: Remove or support with the export timestamp.

### F-12 (P3) Integrity record, fingerprint
- Claim: Fingerprint 8da06225…cf569.
- Problem: The draft copies the source exactly, but a SHA-256 value must have 64 hex characters; this one has 65, so either the source or the transcription is faulty.
- Evidence: 03-Sender-transfer-log.txt paragraph 3
- Recommendation: Confirm the value against the original VC-582 record.
