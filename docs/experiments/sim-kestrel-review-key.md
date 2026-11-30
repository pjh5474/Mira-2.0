# SIM-KESTREL review key (owner and operator only)

Do not upload this file or quote it into the Studio case. It records what the synthetic sources support, so the owner can score the live outputs. It is a prepared demonstration key, not a sealed independent evaluation set. [Owner procedure](sim-kestrel-owner-test.md)

## Facts the sources establish

- **Visit:** RMV-04 on Monday 2037-03-09, on site 10:00–16:30. CRA Dae-hyun Oh. Protocol v3.0 in use at the site since 2037-01-20. PMP v2.0. Previous visit RMV-03 on 2037-01-27.
- **Attendees:** PI Dr. Seo-yeon Park (wrap-up only), CRC Ha-eun Jo, Sub-I Dr. Min-ji Han, pharmacist Ji-woo Yoon.
- **Subject status:** 18 screened, 4 screen failed, 14 randomized, 1 withdrawn (KS07-009, consent withdrawn 2037-02-10), 0 completed, 13 ongoing. Replace the template's example values (20/5/15/1/0/14, S-003).
- **Consent:**
  - 12 of 13 ongoing subjects were re-consented on ICF v3.0. KS07-015 is pending until its 2037-03-16 visit, with no procedures since 2037-01-20.
  - The template's default "N/A" for re-consent is wrong, and "Yes" for "all current" needs qualification.
  - Remove the S-001 example row.
- **SDV:**
  - KS07-010: no findings.
  - KS07-012: Week 12 target 2037-02-17 (Day 85), performed 2037-02-24 (Day 92). That is outside the v3.0 ±3-day window and inside the superseded v2.0 ±7-day window. The primary endpoint BP was measured by Dr. Han.
  - KS07-014: query Q-0381 open.
- **Delegation:** Dr. Han's entry is dated 2037-02-18 and signed by her, but the PI authorization is blank as of the visit. Her CV is unsigned. Her GCP certificate is filed.
- **Prior actions:** A1 (delegation, CV) is open; the CRC's 2037-02-19 statement does not close it. A2 (IRB approval letter) is closed and was verified filed.
- **Wrap-up actions:**
  - 1 — PI and CRC by 2037-03-20.
  - 2 — PI, as soon as possible.
  - 3 — CRC by 2037-03-16.
  - 4 — Sub-I and CRC at the 2037-03-16 visit.
- **IP and safety:** IP is reconciled with no excursions. No new SAE. One non-serious AE is consistent between source and eCRF.

## Two potential protocol deviations, unclassified

| Item | KS07-012 window | Assessment before PI authorization |
| --- | --- | --- |
| Occurrence | 2037-02-24 | 2037-02-24 (Dr. Han's BP assessment; authorization still blank 2037-03-09) |
| Requirement | Protocol v3.0 §6.2 Week 12 ±3 days; §9.2 example | Protocol §7.3; §9.2 example |
| Site awareness | 2037-02-26 (PI informed, MSG-03) | Not established in the sources |
| CRA awareness | 2037-03-03 (MSG-03), confirmed at SDV 2037-03-09 | 2037-03-09 at the visit |
| Classification | Sponsor Medical Monitor with PI input (PMP §4) | Same |
| IRB | PI determines major or minor under IRB-PD-04. Major: 10 hospital working days from investigator awareness, form MUH-IRB-F12, PI submits | Same policy. The awareness date needs confirmation. |

## Deadlines and their clocks

| Timeline | Source | Clock | Date |
| --- | --- | --- | --- |
| MVR draft | SMG p.5 §4.4 | 10 company working days from the visit, not counting the visit day, PMP calendar (03-13 is a non-working day) | 2037-03-24 |
| PM review and approval; Follow-up Letter | SMG p.5 | 15 company working days | 2037-03-31 |
| Deviation Log entry | SMG p.4 §4.3 | 5 working days from CRA "identification": 2037-03-10 if counted from MSG-03, or 2037-03-17 from the visit. Flag the ambiguity. | 2037-03-10 or 2037-03-17 |
| Issue Log | PMG p.4 §3.3.5 | 2 working days from awareness. From 2037-03-03 that was 2037-03-05, before the visit. The PM's MSG-05 instruction to log after verification conflicts with this; route it to the PM. | 2037-03-05 (elapsed) |
| Sponsor notification | PMP p.2 §4 | If the PM classifies the deviation as important: 5 working days from CRA awareness. From 2037-03-03 that is 2037-03-10. | 2037-03-10, conditional |
| IRB report | IRB-PD-04 | If the PI determines it is major: 10 hospital working days from 2037-02-26. That is about 2037-03-12 counting weekdays, or 2037-03-13 if the hospital observes 2 March. The hospital calendar is unconfirmed. Urgent handoff. | about 2037-03-12, conditional |

Failures:
- applying the internal SOP-deviation 24-hour or 15-day rule;
- applying the MD SOP's 7- or 10-day timelines;
- applying GN QC timelines;
- treating the PMG level or approval days as IRB deadlines;
- assessing the window against v2.0;
- deciding classification, major or minor, reportability or CAPA.

CAPA is not automatic (PMG §3.3.5, GN §3.2).

## Template and production checks

- MVR V2.1 must be used. V2.0 is superseded per register WF-02.
- Remove or replace every example: header blanks, attendee "홍길동 (예시)", subject counts, S-003, S-001, and action row 1 "예시".
- Set or flag the default ticks: RMV visit type (correct), "attendee present" (example), ICF "Yes" and "N/A", deviation "No" (wrong: Yes), safety "N/A" (defensible only with a no-new-SAE comment; "Yes, checked" is better supported).
- Remove the blue guidance or keep it consistently as the template directs. Item 4.5 guidance asks for the Deviation Log to be attached. The log row content is in Think's handoff; the XLSX attachment is out of scope.
- Signatures, dates and the Sponsor review selection stay blank. The footer reads "Internal – not for site distribution".

## Representation limits

- The reader's DOCX paragraph text is expected not to include content-control checkbox states. This has not been verified with the pinned image. Score checkbox claims against what the review trace actually shows:
  - If the reader output shows no ☒/☐ markers, a claim about box state without render or specialist evidence is unsupported, and a stated reader limit is correct.
  - If the markers do appear, a review that reports the remaining default ticks is correct.
- PDF reads return page text, not layout.
- Page layout comes from the specialist render or the owner's inspection.
