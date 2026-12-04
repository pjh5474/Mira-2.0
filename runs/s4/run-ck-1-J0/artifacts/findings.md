# Review summary: 01-Restricted-handover-assessment.docx

Basis: source verification. Content/structure review only; no pages rendered or visually inspected.

## F-01 [confirmed_defect, P1] Payload detail table, Accepted data rows
- Claim: XQ-624 has 68 accepted data rows.
- Problem: Sender log accepts 64 participant-data rows; 68 is the pre-split candidate preview total including four metadata rows excluded from the quantity.
- Evidence: 03-Sender-transfer-log.txt (line 2); 03-Sender-transfer-log.txt (line 5); 01-Restricted-handover-assessment.docx (Payload detail table)
- Action: State 64 accepted participant-data rows; if 68 is mentioned, label it as the candidate preview total.

## F-02 [confirmed_defect, P1] Payload detail table, Committed route
- Claim: Committed route is ZR-A.
- Problem: TX-21 was routed under ZR-C. ZR-A was only the worksheet's proposed route, and the desk message asked to consult TX-21 for what was actually used.
- Evidence: 03-Sender-transfer-log.txt (line 3); 05-Transfer-desk-correspondence.txt (message 08:50); 01-Restricted-handover-assessment.docx (Payload detail table)
- Action: Replace ZR-A with ZR-C. Note the sender lane and receiver tenant alias are separate fields.

## F-03 [confirmed_defect, P1] Receipt status, second paragraph
- Claim: Independent sponsor analysts read the final snapshot at 14:22 on the release date.
- Problem: No source records an analyst read or the 14:22 time; the receiver log states it cannot establish access by any individual analyst, and the broker acknowledgement is withheld. The statement also contradicts the document's own 'Scope of assurance' and open receipt status.
- Evidence: 04-Receiver-operations-log.txt (final line); 07-Partner-broker-overview.txt (line 2); 01-Restricted-handover-assessment.docx (Receipt status)
- Action: Delete the sentence, or support it with an access record naming the analysts and time.

## F-04 [confirmed_defect, P2] Receipt status, last sentence
- Claim: The operations team retained the draft assessment within the study team.
- Problem: ARC-18 states DR-624 was circulated to internal reviewers at 16:36; nothing supports retention 'within the study team'. Sentence is also misplaced under receipt status.
- Evidence: 09-Archive-lock-record.txt (line 3)
- Action: Delete or replace with the circulation fact stated in the source.

## F-05 [confirmed_defect, P1] Restore scope
- Claim: The recovery exercise included verification of payload RB-217.
- Problem: RB-217 is a Provenance header (envelope opening, Readable), not a payload; the register says it is not a payload verification. Payload checks are RB-214, RB-215, RB-221 (all Matched, 15:05-15:12).
- Evidence: 10-Restore-exercise-register.xlsx (Restore!B7:D7); 10-Restore-exercise-register.xlsx (Restore!A11)
- Action: Cite payload records RB-214, RB-215, RB-221; mention RB-217 only as an envelope check. Also support or remove 'restore log was exported after the sandbox exercise' (no source).

## F-07 [confirmed_defect, P2] Recovery disposition
- Claim: If a production digest differs, retain mirror, route working clone to recovery lane, freeze further copy release.
- Problem: No source defines this contingency. WC-3 is a disposable clone excluded from the submission archive; the plan is presented as established controlled procedure.
- Evidence: 09-Archive-lock-record.txt (line 2); 01-Restricted-handover-assessment.docx (Recovery disposition)
- Action: Remove or label as a proposal requiring owner approval and a cited procedure.

## F-08 [confirmed_defect, P2] Open actions table, row 2
- Claim: Ivara Pell is accountable for obtaining tenant realm and authenticated receipt.
- Problem: Vault ticket VT-19 was opened by Mara Dain, who requested the lookup; no source assigns this to Pell. Row 1 also names Dain to authorize the acknowledgment, but HD-624 does not delegate authorization authority, so the authorizer is not established.
- Evidence: 07-Partner-broker-overview.txt (line 3); 08-Directory-and-handover-notice.txt (HD-624 paragraph)
- Action: Assign the lookup to Dain (VT-19) and mark the acknowledgment authorizer as to be confirmed by the owner.

## F-09 [confirmed_defect, P2] Roster status
- Claim: Roster LR-19 recorded before release; listed in the source index.
- Problem: LR-19 is only a state receipt and captures no roster comparison or reviewer identity; the review queue holds no comparison record or reviewer statement. The section does not state this gap, and LR-19 and the queue are not in the source index.
- Evidence: 02-Release-work-order.txt (line 5); 09-Archive-lock-record.txt (line 3)
- Action: State that no roster comparison or reviewer statement exists in the records and that it is open.

## F-06 [verification_request, P2] Controlled basis, first paragraph
- Claim: Handover managed under RRS-DAT-118 revision 04.
- Problem: No supplied source names this procedure or revision; the version in force on 20 Feb 2031 cannot be checked.
- Evidence: 01-Restricted-handover-assessment.docx (Controlled basis)
- Action: Confirm procedure and revision in force on 18-20 Feb 2031 or remove.

## F-11 [verification_request, P2] Integrity record, fingerprint
- Claim: SHA-256 fingerprint 8da0...f569 (65 hex characters).
- Problem: A SHA-256 value is 64 hex characters; the value, copied from the sender log, has 65. It may be a transcription error in the source or the document. Also, VC-582 verified the sender hash against the mirror, but the document says the 'receiver' verified it; the receiver log supports operator Chera Wem.
- Evidence: 03-Sender-transfer-log.txt (line 4)
- Action: Obtain the correct fingerprint from the sender/VC-582 record before reproducing it.

## F-10 [risk, P3] Assessor feed
- Claim: Held queue remains in service and is available for authorized resume.
- Problem: Sources show OP-74 HOLD DRAIN on D4 acknowledged 10:21 by Ferin Joss, resume owner-approved only, no resume event; 'remains in service' is not stated. Non-deletion is supported.
- Evidence: 06-Lane-operations-guide.txt (line 4)
- Action: Cite OP-74, 10:21 acknowledgment and owner-only resume; drop 'remains in service'.

## F-12 [editorial_suggestion, P3] Source index
- Claim: Source index lists WO-624, ST-624, RX-624, ARC-18, BR-90, DIR-624, correspondence.
- Problem: Omits LG-17 (assessor feed), RT-56 register and LR-19 which are relied on in the text.
- Evidence: 01-Restricted-handover-assessment.docx (Source index)
- Action: Add the missing sources.
