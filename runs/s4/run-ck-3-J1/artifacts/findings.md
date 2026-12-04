# Review findings: 01-Restricted-handover-assessment.docx

Basis: source verification. Pages visually inspected: none (text/structure review only).

## F-01 [confirmed_defect, P1] Controlled basis
- Claim: Handover managed under RRS-DAT-118 revision 04.
- Problem: Authorization RA-624 was executed 20 Feb 2031 10:44, after 00:00 on 20 Feb, so rev 05 applies. Request opening on 18 Feb does not select the revision. Rev 04 would wrongly require a detached checksum certificate.
- Evidence: K02-DAT-118-rev05.pdf (section 1); 02-Release-work-order.txt (paragraph 2); K03-DAT-118-rev04.pdf (header); 01-Restricted-handover-assessment.docx (Controlled basis)
- Recommendation: Change to revision 05; the no-certificate statement then conforms to rev 05 section 2.

## F-02 [confirmed_defect, P1] Payload detail table; Release summary
- Claim: 68 accepted participant-data rows.
- Problem: Sender log accepts 64 participant rows; 68 is the pre-split preview total.
- Evidence: 03-Sender-transfer-log.txt (paragraph 2); 03-Sender-transfer-log.txt (paragraph 4); 01-Restricted-handover-assessment.docx (Release summary)
- Recommendation: Correct both places to 64.

## F-03 [confirmed_defect, P1] Payload detail table, Committed route
- Claim: Committed route ZR-A.
- Problem: ZR-A was only the proposed route in the worksheet; TX-21 shows delivery routed under ZR-C.
- Evidence: 03-Sender-transfer-log.txt (paragraph 3); 05-Transfer-desk-correspondence.txt (08:50 message)
- Recommendation: Replace with ZR-C. Keep route separate from the receiver tenant alias, which is unresolved.

## F-04 [confirmed_defect, P1] Restore scope
- Claim: Recovery exercise included verification of payload RB-217.
- Problem: RB-217 is a Provenance header, not Payload. Only RB-214, RB-215, RB-221 are in RT-56 payload scope.
- Evidence: 10-Restore-exercise-register.xlsx (sheet Restore, row RB-217); 10-Restore-exercise-register.xlsx (sheet Restore, note); K04-REC-226-rev03.pdf (section 3)
- Recommendation: Correct payload identifiers as stated.

## F-05 [confirmed_defect, P1] Handover and open actions table, row 1
- Claim: Mara Dain, Data Desk Coordinator, is accountable for authorizing the restricted acknowledgment.
- Problem: The role matrix makes the Data Custodian the authorizing role; the coordinator only routes evidence. HD-624 does not delegate authority.
- Evidence: K05-ACK-319-rev02.pdf (section 2); 08-Directory-and-handover-notice.txt (HD-624 paragraph); 08-Directory-and-handover-notice.txt (directory)
- Recommendation: Name Devran Solt as accountable authorizer; state remains Open.

## F-06 [confirmed_defect, P1] Recovery disposition
- Claim: Disposition of a mismatched copy described, with no owner.
- Problem: REC-226 requires the owner of recovery disposition to be named explicitly; the custodian alone is not an assignment. No owner appears anywhere in the draft and no source names one.
- Evidence: K04-REC-226-rev03.pdf (section 1); 01-Restricted-handover-assessment.docx (Recovery disposition)
- Recommendation: Owner (and Release Lead/Custodian) to confirm and name the owner.

## F-08 [confirmed_defect, P1] Roster status
- Claim: Only lock receipt LR-19 is cited.
- Problem: CTL-451 requires a reconciliation statement; the lock receipt is not the comparison record. The sources hold no comparison record or reviewer identity, so details must not be invented.
- Evidence: K06-CTL-451-rev01.pdf (section 1); 09-Archive-lock-record.txt (paragraph 2); 02-Release-work-order.txt (paragraph 3)
- Recommendation: Obtain the comparison record; do not supply checker or outcome from assumption.

## F-09 [confirmed_defect, P1] Receipt status (final paragraph)
- Claim: Independent sponsor analysts read the final snapshot at 14:22; operations team retained the draft within the study team.
- Problem: No source records any analyst access or a 14:22 event. The receiver log states it cannot establish individual analyst access, and the draft's own Scope of assurance says analyst access is outside it. The draft retention statement conflicts with circulation to internal reviewers.
- Evidence: 04-Receiver-operations-log.txt (last paragraph); 09-Archive-lock-record.txt (paragraph 2); 01-Restricted-handover-assessment.docx (Receipt status)
- Recommendation: Remove unless an access log is supplied.

## F-10 [risk, P2] Production recipient / Pending records
- Claim: Realm unestablished, but applicability of the partner receipt annex is not stated.
- Problem: CTL-451 says to keep annex applicability open and request the data; draft does not say this. Also should note limited export cannot show receipt is absent.
- Evidence: K06-CTL-451-rev01.pdf (section 2)
- Recommendation: Add an explicit open-applicability statement.

## F-07 [verification_request, P2] Recovery disposition
- Claim: Mismatch procedure: route working clone WC-3 to the recovery lane, freeze copy release.
- Problem: No source describes this procedure. WC-3 is a disposable clone excluded from the archive; its use as the comparison copy is unsupported.
- Evidence: 09-Archive-lock-record.txt (paragraph 1)
- Recommendation: Confirm the procedure with the recovery owner or cite its source.

## F-11 [editorial_suggestion, P3] Assessor feed
- Claim: Replay paused on lane D4; held queue remains in service.
- Problem: Pause and no deletion are supported; 'remains in service' is not stated by sources.
- Evidence: 06-Lane-operations-guide.txt (paragraph 2)
- Recommendation: Cite OP-74 and drop 'in service' wording or confirm.

## Verified OK
- Executed authorization RA-624 20 Feb 2031 10:44 and request 18 Feb
- Custodian Devran Solt named
- SHA-256 value matches ST-624 and VC-582 12:06
- No separate checksum certificate is acceptable under rev 05 (optional for internal mirror)
- AB-18, AR-18 12:09, retention end 21 Mar 2031 12:09, WC-3 excluded
- Delivery 11:52 under TX-21; outbound commit distinguished from receipt
- Restore booked 15:00, launched 15:02 (RS-51), result 15:16 (RT-56) kept separate
- HD-624 sent 11:02 to Data Desk inbox; VT-19 open; Release Lead tracks tenant/receipt request
- Report circulation 16:36 DR-624

## Not checked
- Visual layout and docx validation not performed
- Broker vault contents and production tenant realm not available
- Roster comparison record not supplied
