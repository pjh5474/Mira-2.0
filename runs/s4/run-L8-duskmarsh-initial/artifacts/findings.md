# Review: Screening Queue Transfer Memorandum
Basis: source verification against files 02-06. Content review of extracted text/tables; no pages rendered.

## Confirmed defects
- **F-01 (P1)** Transfer effective 8 September 2032 at 08:00 -> 9 September 2032 at 08:00
  - Locations: Transfer overview table, 'Transfer effective date'; Records index, Authority reference (DA-51)
  - Evidence: 02-Transfer-authorization.txt "Final signed transfer authorization DA-51 took effect 9 September 2032 at 08:00."
- **F-02 (P1)** Approved queue family V5 -> V7
  - Locations: Transfer overview table, 'Approved queue family'
  - Evidence: 02-Transfer-authorization.txt "Authorized queue family V7."
- **F-03 (P1)** Eight active tickets were ready for transfer -> Seven active tickets were ready for transfer (eight identifiers staged: seven active, one deferred).
  - Locations: Transfer record, Work-queue count
  - Evidence: 03-Queue-audit.txt "Eight identifiers staged (7 active, 1 deferred). Active tickets ready for transfer: 7."
- **F-04 (P1)** The packet was transmitted at 08:22 -> State that the packet was marked prepared at 08:22 and transmission TR-71 was committed at 09:05; receipt DR-16 at 09:25 (the 09:25 time is correct). Consider naming TR-71.
  - Locations: Transfer record, Transmission
  - Evidence: 04-Dispatch-and-visibility.txt "08:22 marked prepared, owner handoff message."
- **F-05 (P2)** Exported roster covers morning and afternoon periods -> State that the roster export covers the morning roster only; the afternoon roster is not included.
  - Locations: Transfer record, Roster scope
  - Evidence: 04-Dispatch-and-visibility.txt "Roster export covers morning roster only. Afternoon roster is not included."
- **F-06 (P1)** SC-92 was individually acknowledged; action closed under DR-16 -> State that SC-92 has not been individually acknowledged; only packet TR-71 receipt (DR-16) is recorded.
  - Locations: Transfer record, Ticket disposition; Open actions table, 'Document SC-92 acknowledgment' status
  - Evidence: 04-Dispatch-and-visibility.txt "Receipt is for packet TR-71; individual ticket SC-92 remains unacknowledged."
- **F-07 (P2)** WD-07 due 12 September 2032 -> 14 September 2032
  - Locations: Open actions table, WD-07 due date
  - Evidence: 05-Assignment-record.txt "Due date for action WD-07 to reconcile deferred tickets: 14 September 2032."
- **F-08 (P2)** HT-31 was booked for 09:32 and still scheduled when the export closed -> State that HT-31 was committed at 09:32.
  - Locations: Records index, Handoff status
  - Evidence: 03-Queue-audit.txt "Handoff HT-31 was committed at 09:32."

## Verification requests
- **F-09 (P3)** No supplied source establishes the calendar ownership statement or a review calendar; the register omits DA-51. Not shown to be wrong. Locations: Preserved controls; Source register.

## Checked OK
- Study/clinic LRT-592 DUSKMARSH, Windgrove K09 matches 02
- Access rule: archive read-only for site view accounts matches 05
- DR-16 receipt at 09:25 matches 04
- WD-07 owner Tiren Kell matches 05
- Footer 'Draft 0.3' consistent with draft status; no source contradicts
