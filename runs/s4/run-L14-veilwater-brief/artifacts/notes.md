# Notes: V12-Asset-Reconciliation-Brief.docx (owner-review draft)

## Changes
- Completed 17-Operations-brief-template.docx in place. Headings, table, header and footer are unchanged. Only placeholders were filled, and the added text is body paragraphs.
- Template table kept at its 3 columns and 3 rows (Depot accepted, At site, Pending inspection). Per-unit detail is in the cells:
  - T-401, T-402, T-404, T-405: depot accepted and pending inspection.
  - T-403, T-406: at site.
- Nothing was signed, sent or issued. No issue or shipping action was taken.

## Per-unit reconciliation (evidence, line 1 of each file)
| Unit | Dispatch / site receipt | Return forecast (RP-2) | Depot physical receipt (DR-18) | Courier custody (WS-883) | Site custody (CB-12) | Inspection |
|---|---|---|---|---|---|---|
| T-401, 402, 404, 405 | Dispatched DM-302; site receipt recorded 11 Jun 09:21 | Part of the forecast (five nominated for courier). RP-2 does not say which five. | Accepted, segregated | No courier event in the sources | Not in the cabinet | DP-87 planned 17 Jun; no signed results; racked, unavailable |
| T-403 | Same | Not stated per unit | Not received at 14 Jun 13:06 | Label scan at site desk only; tote held at site; no custody event | Present in cabinet 14 Jun 12:15 | Not applicable; no depot receipt |
| T-406 | Same | Presumed to be the "one in cabinet" (RP-2 does not name it) | Not received | Label assigned to a later collection; not occurred | Present in cabinet | Not applicable |

## Pages rendered and checked
- 2 pages. Both were rendered to images via LibreOffice and viewed. The text fits; no clipping was seen.
- DOCX validation (docx Skill validate.py against the original template): PASSED.
- A LibreOffice render does not prove the layout in Word. Pagination in Word may differ and should be checked there.

## Layout and structural issues
- The brief asks for a per-unit reconciliation, but the template table is organised by custody state. I kept the template structure, so a separate per-unit table was not added to the form. The per-unit view is above.
- The body now runs to two pages. The template had no stated page capacity.

## Unresolved items and discrepancies for Think and the owner
1. **Sources 09 to 15.** The brief calls them unreadable and unreviewed. I could read them in this run and used them only for conflict checking. The form says they are unreviewed and not relied on, as the brief instructs. The owner should reconcile them. Items to look at:
   - 09: the "5 returned" display is a planning value taken from expected delivery. Actual depot receipt is 4.
   - 10 (MW-14): follow-up transport is approved for the two remaining units. No executed courier handoff is documented.
   - 12: a draft site communication is requested. The owner decides on issuance. This was not produced here.
   - 13: scope covers all six units. Participant or treatment details are excluded, and none are included.
   - 15: a release, collection or delivery requires its own executed record.
2. **Handoff register (16).** It names no unit numbers. Applying the 18 Jun 09:30 to 11:30 slot (equipment receiving desk) to T-403 and T-406 is an inference for the owner to confirm. The slot is Planned only, and the custody check is Open. No courier execution record exists.
3. **Forecast versus record.** RP-2 forecast five for the courier and one in the cabinet. Signed records show four accepted and two at site. The forecast does not identify which units were meant.
4. **Inspection ownership.** The sources name no owner for DP-87 results or inspection decisions. No role was assigned.
5. **Timezone.** CR-91 says site records use local time (UTC+02:00). The depot record clocks (DR-18, DP-87) are not stated to be site local, so the "as of" time of 14 Jun 14:10 is given without a timezone conversion.
6. **Due dates.** None were invented. The only dates are the source dates: DP-87 inspection on 17 Jun and the planned collection on 18 Jun.
7. **Template 18 (site equipment letter)** was not requested or used in this output.
