# Review: Screening Queue Transfer Memorandum

Basis: source verification against files 02-06. Pages 1 and 3 were visually inspected (LibreOffice render). Pages 2 and 4 were checked as text and structure only.

## confirmed_defect
### F-01 (P1) Transfer overview table, 'Approved queue family' (page 1)
- Claim: Approved queue family V5
- Problem: The signed authorization approves V7; V5 was only proposed in the prior unsigned planning memo.
- Evidence: 02-Transfer-authorization.txt (body): "Authorized queue family V7."; 02-Transfer-authorization.txt (body): "Prior unsigned planning memo proposed queue V5"
- Recommendation: Replace V5 with V7.

### F-02 (P1) Transfer record > Transmission
- Claim: Packet was transmitted at 08:22
- Problem: Console shows 08:22 was only 'prepared'. Transmission TR-71 was committed at 09:05.
- Evidence: 04-Dispatch-and-visibility.txt (body): "08:22 marked prepared, owner handoff message. 09:05 committed transmission TR-71."
- Recommendation: State transmission at 09:05 (08:22 = prepared). Keep DR-16 at 09:25.

### F-03 (P1) Transfer record > Roster scope
- Claim: Exported roster covers both morning and afternoon periods
- Problem: The source says the export covers the morning roster only and the afternoon roster is not included.
- Evidence: 04-Dispatch-and-visibility.txt (body): "Roster export covers morning roster only. Afternoon roster is not included."
- Recommendation: State morning only; note the afternoon roster is not covered, which matters because authorization says to check staffing changes against the audit state.

### F-04 (P2) Open actions table, WD-07 due date
- Claim: WD-07 due 12 September 2032
- Problem: The assignment record gives 14 September 2032.
- Evidence: 05-Assignment-record.txt (body): "Due date for action WD-07 to reconcile deferred tickets: 14 September 2032."
- Recommendation: Change to 14 September 2032.

## risk
### F-05 (P2) Overview 'sponsor queue'; Preserved controls; Access control second paragraph; Source register last sentence
- Claim: 'Sponsor queue', 'Sponsor operations owns any change to the review calendar', 'internal draft until approved', 'No instruction here authorizes a change of access'
- Problem: No supplied source mentions a sponsor queue, a review calendar, sponsor operations ownership or draft/approval status. Sources give only 'destination queue' and the read-only archive rule.
- Evidence: 04-Dispatch-and-visibility.txt (body): "09:25 destination queue receipt DR-16."; 05-Assignment-record.txt (body): "archive access is read-only for site view accounts."
- Recommendation: Author to cite a source or remove these statements. 'Sponsor' should read 'destination' unless a record confirms it.

### F-06 (P3) Work-queue count; Handoff status
- Claim: Seven active tickets were ready 'in the morning handoff'; HT-31 committed 09:32
- Problem: The audit gives the counts and the 09:32 handoff, but not 'morning'. The audit was signed at 12:10. The 09:32 handoff is later than the 09:05 transmission and the 09:25 receipt, and the memo does not explain how HT-31 relates to TR-71.
- Evidence: 03-Queue-audit.txt (body): "Handoff HT-31 was committed at 09:32."; 03-Queue-audit.txt (body): "Active tickets ready for transfer: 7."
- Recommendation: Author to confirm the relationship between HT-31 and TR-71 and to drop 'morning' or support it.

## editorial_suggestion
### F-07 (P3) Records index > Source register
- Claim: QA-79, HX-40, AR-9, and WA-09 are referenced in the study case
- Problem: The register gives no dates, content or locations. It omits the signed authorization DA-51 as a source, and the 'study case' is not defined. The memo does not say the unsigned V5/8 September memo is superseded.
- Evidence: 02-Transfer-authorization.txt (body): "Where the schedule differs, use this signed approval and the audit state"
- Recommendation: List each source with its document, date and what it supports, including DA-51.

## finalization_check
### F-08 (P3) Footer 'Draft 0.3'; whole document
- Claim: Document is marked Draft 0.3
- Problem: The memo carries no approval or signature and has the errors above. The SC-92 acknowledgment is correctly shown as open and should stay open.
- Evidence: 01-Queue-transfer-memo.docx (page 1 footer): "Footer reads 'Windgrove Clinic K09 / Draft 0.3'"
- Recommendation: Do not issue until F-01 to F-04 are resolved and the owner approves.

## Verified OK
- Study/clinic LRT-592 DUSKMARSH | Windgrove K09 matches 02
- Effective date 9 September 2032 at 08:00 matches 02 (overview and authority reference)
- Eight identifiers staged, 7 active, 1 deferred matches 03
- DR-16 at 09:25 for packet TR-71 matches 04
- SC-92 not individually acknowledged; packet receipt does not cover it; open pending receipt or accepted exception matches 03, 04, 06
- Tiren Kell as owner matches 05
- Archive read-only rule matches 05
- HT-31 at 09:32 matches 03

## Not checked
- Word pagination and fidelity
- Pages 2 and 4 were not viewed as images
- No template was supplied, so template preservation was not checked
