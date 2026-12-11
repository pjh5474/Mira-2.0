# ia-live-1: Contact Log improvements and Issue, Action and Decision Management, live on company-test (2026-12-11)

Deployments: `b5612a97` (site candidates and action assignment), then `1c191831` / `569764d3` / `e289f69a` (issues, actions and decisions; reply wording; `dueDate`). Project KST-204 (synthetic), sites 01 and 02. The inputs are the 12/10 call note (cl-live-1) and a new 12/16 follow-up note, `call-note-syn101-site01-1216.txt`. Both are synthetic.

## Improvement check (same 12/10 note, re-run)
- **Site 02** (mentioned only for scheduling) went into `mentionedSites` and is offered as an optional candidate, not preselected (`suggestedSites {selected:[01], candidates:[02]}`).
- **Pharmacy log:** an `unresolved` item plus a separate `assigned` action (owner CRC, no due date) with `followsUp` pointing to that item.
- **AE check:** an `unresolved` item plus a `proposed` action with no owner and no due date (`followsUp`).
- **"Re-consent log requested":** `assigned`, with the owner left null because the note does not say who.
- The re-run proposal was rejected as a duplicate of `rec-a2db0526`.

## Run 1: from the approved 12/10 Contact Log (note not connected): `ops1-*.json`
- Proposed 5 issues, 5 actions and 1 decision. Every fact cites `rec-a2db0526…:ev-NNNN`; nothing was reopened.
- All proposals were suggested at site 01 scope, inherited from the borrowed record. Site 02 appeared only as a candidate on the scheduling items.
- **Owners and due dates:** only the two assignments stated in the note (CRC, 12/17; CRC, none). The three suggestions have no owner and no due date.
- The PI's opinion stayed an open item, not a decision. The only decision is the stated "12/18 confirmed", with its weekday mismatch flagged.
- All 11 were approved at site 01 scope.
- **Defect found and fixed:** the reply cited the borrowed references shortened to `[ev-0005]`, which do not resolve in that conversation. The instruction now has replies name approved records by date and title. Run 2's citations all resolved.

## Run 2: the 12/16 follow-up note (connected): `ops2-*.json`, `update-card.png`
- Produced 1 Contact Log, **7 updates** to existing records (4 issues, 3 actions) and 2 new actions: the signed-copy or submission evidence (a proposed action, flagged as similar to the drafting action, advisory only) and the pharmacist's backup-log copy (assigned, "12/19까지").
- **Closed:** "deviation report draft" and "pharmacy cause reply" moved to `done` with `stateEvidence` and the stated completion date 12/16.
- **Kept open:** issues stayed open when the follow-up still needs verification (submission copy not received, backup log not yet compared, AE judgment pending, S01-004 re-consent).
- The decision about the visit date was not touched, because the note does not change it.
- All 10 were approved: each update became revision 2 of its record, the Contact Log revision 1. The history route lists both revisions with the change note.
- **Gap found and fixed:** stated due dates such as "12/19까지" did not feed the due-date filter. Actions now keep `due` as written and add `dueDate` (ISO) only when the source states a calendar date. The records approved in this run keep null `dueDate` until their next update.

Screenshots: `issues-page.png` (an issue with its actions, its source Contact Log and its revision history) and `actions-page.png`.
