# Review of Site 104 follow-up letter and Alex Nguyen handoff (NLX-441-202)

Reviewed: NLX-441-202_Site104_Follow-up_DRAFT.docx and NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx. Source packet A-00 to A-16h and the manifest. Nothing was edited, sent or signed.

**Overall:** Both drafts follow the 10 April sample and the SOPs on the main points. They give the 11 April storage item as Major and unknown, the Q3 email as not an EDC answer, and leave signatures blank. No blocker was found. Major items are listed below. Both drafts are for Jordan Ellison's review before anything is sent or filed.

## Findings (by severity)

### F-01 - major / evidence_correction / confidence high
- Artifact: NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx
- Location: Section 3 Open items, item 1 (storage 11 April) and Section 6 Next scheduled activity
- Claim: Section 6: "No other scheduled activity is verified in the sources." The hold on remaining stored product is not linked to any scheduled visit.
- Problem: The enrollment export lists clinic appointments inside Alex Nguyen's coverage (20-24 April). Two are Week 4 visits (104-003 on 20 April, 104-007 on 22 April). Protocol 8.2 requires a bottle dispensed at Week 4, so a dispensation from stored product could fall during the unresolved storage hold. Two Week 2 appointments (104-005 on 20 April, 104-008 on 23 April) dispense nothing. The covering CRA is not told about any of these. The draft also does not say that appointments are not completed visits.
- Evidence:
  - A-02-enrollment-log.xlsx, Enrollment, row 104-003: "Week 4 | 2026-04-20"
  - A-02-enrollment-log.xlsx, Enrollment, row 104-007: "Week 4 | 2026-04-22"
  - A-02-enrollment-log.xlsx, Enrollment, row 104-005 and 104-008: "Week 2 | 2026-04-20; Week 2 | 2026-04-23"
  - A-02-enrollment-log.xlsx, note row 3: "A future date is not a completed visit."
  - A-16a-protocol-excerpt.pdf, 8.2: "Dispense one 30-capsule bottle at Baseline, Week 4, Week 8 and Week 12."
  - A-16e-sop-ip-006.pdf, 6.6: "asks the site not to dispense remaining stored product until Clinical Supplies releases it"
- Recommendation: Add the 20 and 22 April Week 4 appointments (104-003, 104-007) to Section 6 as clinic appointments per A-02, not completed visits. Tell the covering CRA to confirm with the site that no stored product is dispensed before Clinical Supplies releases it. Jordan Ellison to confirm the wording. Do not add a finding for those participants.

### F-02 - major / evidence_correction / confidence high
- Artifact: NLX-441-202_Site104_Follow-up_DRAFT.docx
- Location: Section 5 item 1, Observation
- Claim: "the index was printed 14 April 2026, 15 days before expiry."
- Problem: Counted from the print date, 14 April to 30 April is 16 days, not 15. Look-ahead is counted from the monitoring visit date, 15 April, which gives 15 days. The sentence pairs the print date with the visit-date count. The handoff counts from 15 April and says 15 days, so the two drafts are inconsistent on the basis.
- Evidence:
  - A-08-training-and-approvals.xlsx, Training and licences, row Denise Cho GCP: "Expiry 2026-04-30; header "Printed 14 April 2026""
  - A-16f-sop-reg-003.pdf, 1 Purpose: "Look-ahead is counted from the date of the monitoring visit."
  - A-16f-sop-reg-003.pdf, 5.1: "expires within 30 days is a preventive Minor"
- Recommendation: Reword so the count is from the visit date: for example "expires 30 April 2026, 15 days after the 15 April 2026 visit". Keep the internal word Minor and the SOP number out of the letter.

### F-03 - major / evidence_correction / confidence high
- Artifact: NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx
- Location: Header fields, Section 1 contacts, Section 3 item 1 Category and Evidence cells, item 4 Evidence
- Claim: Cells say "per brief", "IP-006 and MON-004 not supplied to Mira", "Originals A-01, A-04--07 not supplied to Mira", "(not attached)", and give item 1 as "Major, provisional per brief".
- Problem: These hedges are false for this pack: IP-006, MON-004, MON-007, REG-003, the monitoring plan, A-01 and A-04 to A-07 are all supplied. The text reads as written from a second-hand summary. "Mira" is a tool name in a CRA handoff. The Major classification is directly supported by the SOPs, so "provisional" understates it. The status "Open - pending decision by Northline Clinical Supplies" is supported by IP-006 6.5 and 6.7 and MON-007 4.1.
- Evidence:
  - A-16e-sop-ip-006.pdf, 6.5: "the finding is Major until Northline Clinical Supplies documents suitability or another disposition"
  - A-16c-sop-mon-004.pdf, 6.2: "a dispensation after an unreviewed storage gap"
  - A-MANIFEST.xlsx, rows A-16c, A-16e: "Yes"
- Recommendation: Remove the "per brief", "not supplied to Mira" and "not attached" wording. Cite the SOP sections and source files directly. State the category as Major (MON-004 6.2; IP-006 6.5) with the status already shown. Jordan Ellison to confirm.

### F-05 - major / evidence_correction / confidence medium
- Artifact: NLX-441-202_Site104_Follow-up_DRAFT.docx
- Location: Section 5 item 3 Requested action; Section 6 second paragraph
- Claim: "Provide the logger file (item 2) and a written disposition." and "Written disposition of the lot NX26A product dispensed on or after 11 April 2026 and of the remaining stored product, as in item 3."
- Problem: The letter asks the site to supply the disposition. Product suitability and release from a storage hold are decided only by Northline Clinical Supplies. The SOP has the CRA ask the site not to dispense stored product until release. It does not give the site the task of producing a disposition. A letter that asks the site for one can be read as the CRA or site deciding suitability. It also conflicts with the handoff, which routes the file to Clinical Supplies for the disposition.
- Evidence:
  - A-16e-sop-ip-006.pdf, 6.7: "Product suitability, and release from a storage hold, are decided only by Northline Clinical Supplies."
  - A-16e-sop-ip-006.pdf, 6.6: "The CRA does not tell a participant to stop, does not recall a dose already taken, and does not judge suitability."
- Recommendation: Reword item 3 and Section 6: the site is asked to hold remaining stored product until Northline Clinical Supplies releases it in writing, and to send the logger file. The disposition comes from Clinical Supplies. Jordan Ellison to confirm the wording.

### F-08 - major / human_confirmation / confidence high
- Artifact: NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx
- Location: Section 5 Authority limits; Section 3 item 3 Who may close it
- Claim: "Proposed, for Jordan Ellison's approval (not yet approved; without approval nothing is delegated): Alex Nguyen may set Closed - CRA only for the preventive Minor on Denise Cho's GCP expiry"
- Problem: The draft correctly keeps delegation as a proposal. MON-007 4.2 allows a covering CRA to set Closed - CRA only when the handoff expressly delegates that Minor. The Who may close it cell for item 3 says Alex Nguyen only if Jordan approves, so the signed handoff stays ambiguous until Jordan decides. The handoff must not go to Alex Nguyen with the choice left open.
- Evidence:
  - A-16d-sop-mon-007.pdf, 4.2: "only by the assigned CRA or by a covering CRA when the handoff expressly delegates that Minor"
  - A-16d-sop-mon-007.pdf, 4.3: "The CRA does not set Closed — CTM."
- Recommendation: Jordan Ellison to decide, then replace the "Proposed" wording with a stated delegation or a stated non-delegation.

### F-09 - major / human_confirmation / confidence medium
- Artifact: NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx
- Location: Section 5, Escalation paragraph; Section 2
- Claim: "Route the Major to the CTM through this internal handoff, since no visit report exists for this visit. MON-004 §5.3 normally uses the report, so confirm the documentation route with the CTM."
- Problem: The draft is honest that the route is unconfirmed. But the handoff is internal and sends nothing to the CTM, and A-03 records that no call was made. No document shows the CTM has been told of the Major storage item. The draft says so in Section 2 but does not make "inform the CTM" an action with an owner. The planned action is not worded as a completed one, which is correct.
- Evidence:
  - A-16c-sop-mon-004.pdf, 5.3: "A Major finding is reported through the monitoring visit report."
  - A-01-visit-sample-confirmation.pdf, body: "A monitoring visit report. This visit uses the follow-up letter and the internal handoff."
  - A-03-visit-attendance.pdf, Close-out: "No telephone call was made to the clinical trial manager during the visit."
- Recommendation: Add an action line stating who informs the CTM of the Major item and by when. Jordan Ellison or the CTM to confirm the route. Do not mark it as done.

### F-04 - minor / missing_evidence / confidence high
- Artifact: NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx
- Location: Section 1 Coverage and contacts, "How to reach" column
- Claim: CTM and Medical monitor/Supplies: "no number or address verified here"; Site PI, pharmacist and Covering CRA: "Not in the sources supplied to Mira".
- Problem: A-01 gives the CTM's address. The Safety desk address is in the monitoring plan. A-03 gives site roles. Alex Nguyen's contact details and the site PI, pharmacist, medical monitor and Clinical Supplies contacts are not in the packet, and the draft correctly does not invent them. The wording should separate the two cases.
- Evidence:
  - A-01-visit-sample-confirmation.pdf, header: "sandra.okonkwo@helios-clinical.example"
  - A-16b-monitoring-plan-excerpt.pdf, 5.5: "safety@northline-tx.example"
- Recommendation: Enter Sandra Okonkwo's address from A-01. Mark phone numbers and the other missing contacts as "not in packet; Jordan Ellison to supply".

### F-06 - minor / evidence_correction / confidence medium
- Artifact: NLX-441-202_Site104_Follow-up_DRAFT.docx
- Location: Section 4, Delegation/training paragraph
- Claim: "Luis Ortega, Owen Briggs, Marcus Hale and Elena Voss items have expiry dates outside the look-ahead windows"
- Problem: Luis Ortega's phlebotomy competency has no expiry date, so it has no date to be outside a window. His GCP expires 12 January 2028. The statement is not accurate for that item.
- Evidence:
  - A-08-training-and-approvals.xlsx, Training and licences, row Luis Ortega Phlebotomy competency: "No expiry date on this item"
- Recommendation: Say "items with an expiry date are outside the look-ahead windows; Luis Ortega's phlebotomy competency carries no expiry date".

### F-07 - minor / format_defect / confidence medium
- Artifact: NLX-441-202_Site104_Follow-up_DRAFT.docx
- Location: Sections 2-6, Source record column and inline citations
- Claim: Citations such as "A-08 sheet 1", "A-03 p. 1", "A-12", "HCP-SRC-A-03".
- Problem: These are labels from the CRA's packet. The site does not use them. The source record column of a site letter should name the record the site holds (delegation log, training index, manual temperature log, pharmacy dispensing log, Lumen EDC export of 14 April 2026). Internal file labels may be kept in the handoff. The same applies to "Protocol §8.1" being cited without the protocol version.
- Evidence:
  - A-MANIFEST.xlsx, rows A-03, A-08, A-12: "Visit attendance and close-out note"
  - A-16g-wf-let-01.docx, Section 5 table header: "Source record"
- Recommendation: Replace the A-xx labels with the record names and dates. Jordan Ellison to decide whether internal IDs stay.

### F-10 - minor / format_defect / confidence medium
- Artifact: NLX-441-202_Site104_Follow-up_DRAFT.docx; NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx
- Location: Header table cells; footers; retained italic instruction lines
- Claim: Handoff "Handoff date" cell reads "17 April 2026 (draft, not yet reviewed by Jordan Ellison)"; "Related visit" cell carries "(A-03 p1)". Both drafts keep the template instruction lines and the footer "Blank working file". The letter's Protocol field gives the number only.
- Problem: The template fields hold a value. Status notes and citations in them go beyond the field. The template instruction lines are unchanged from the template, so the template is preserved, but the footer now describes a filled draft as a blank file. The template asks for a protocol number and title, and the packet gives no title. Structure, headings, tables and the signature blocks match the templates and are blank. The validator error on settings.xml (w:zoom without w:percent) is in the templates as well.
- Evidence:
  - A-16h-wf-ho-02.docx, header table: "[Date]"
  - A-16g-wf-let-01.docx, header table: "[Protocol number and title]"
- Recommendation: Keep review status out of the date field (the filename already says DRAFT). Jordan Ellison to supply the protocol title or accept the number only.

## Checked and found correct

- Letter header: PI Elena Voss, MD; Copied to Marcus Hale, CCRC; visit 15 April 2026 08:30-16:10; CRA Jordan Ellison (A-03, A-00).
- Persons present and times match A-03 (Briggs 08:40-10:10, Voss 15:20-15:50). Denise Cho, Priya Raman and Alex Nguyen are correctly not listed as present.
- Scope matches the 10 April confirmation: three consents, storage and temperature, delegation and training, open queries. Deferred consent versions (104-001, -002, -003, -004, -006, -007), bottle reconciliation, SDV and the visit report are named as not part of the visit. No finding is raised outside the sample (monitoring plan 5.1-5.3).
- Consent: ICF v3.0, IRB approval 28 January 2026, signatures on 1 April (104-005, 104-008) and 13 April 09:10 (104-009); venipuncture 09:40 by Luis Ortega, who holds a delegated venipuncture row; PK substudy declined by all three; v3.0 is current per A-08 sheet 2.
- Temperature: 46 days, 45 with both values, range 18.2-23.0 degC, 11 April blank. The letter and handoff treat 11 April as unknown, not as an excursion and not as in range (IP-006 6.2-6.3).
- Dispensation on or after 11 April: 104-002 / 441-104-142 (13 April 11:05) and 104-006 / 441-104-155 (13 April 14:20). Baseline rows of 6 and 9 April are earlier. The category Major and the hold on remaining stored product follow IP-006 6.5-6.6, with Clinical Supplies manager Nadia Feldman as release authority. The letter does not tell any participant to stop.
- The calibration certificate (A-10) and the 3 April courier record (A-15, laboratory kits, not NLX-441) are not used as temperature evidence for 11 April.
- Priya Raman's licence (30 June 2026) is 76 days after 15 April, outside the 60-day look-ahead, and is not raised. Denise Cho's GCP (30 April 2026) is a preventive Minor within 30 days of the visit. The handoff counts 15 days correctly.
- Query 104-002-Q3: open on the 14 April export and at the visit; the 16 April email is not treated as EDC closure; the stop date in the email is not entered as data. Both documents agree.
- Letter body has no Critical/Major/Minor wording and no SOP number outside the template's own decision statement. Classification and SOP citations are in the handoff.
- Letter issuance deadline of Wednesday 22 April 2026 is correct: five business days after 15 April (16, 17, 20, 21, 22), no Helios holiday in that span (MON-004 5.1, 5.4, App A). It falls inside Alex Nguyen's coverage.
- Signature and date lines are blank in both documents. The letter is described as not sent, the handoff as a draft, and no closure is claimed. The Closed - CTM authority is correctly with the CTM only.
- Template preservation: heading order, tables, column headings, footer, shading, decision-limits text and signature blocks match A-16g and A-16h. No comments or tracked changes. The drafts render to 3 pages (letter) and 4 pages (handoff) in LibreOffice.

## Not checked

- Word pagination and layout: only a LibreOffice render was possible, which does not prove how Word paginates. Table rows are tight at the page ends in the render.
- The data-logger file for DL-441-104 (HCP-SRC-A-11) is not in the packet, so the actual 11 April temperatures and the suitability of product cannot be checked.
- Current Lumen EDC status of 104-002-Q3: the packet has only the 14 April export and the 16 April email.
- Whether Owen Briggs or Marcus Hale have acted since the visit: no source after 16 April.
- Contact numbers and addresses for the covering CRA, PI, pharmacist, medical monitor and Clinical Supplies: not in the packet.
- Helios holiday list beyond 2026 and any site-specific holidays were not needed and not checked.
- The docx validator reports a settings.xml zoom error when run without the template as a baseline; the blank templates carry the same settings.xml, so this was treated as inherited, not as a defect of the drafts.
