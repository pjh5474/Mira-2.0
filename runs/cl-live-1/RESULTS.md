# cl-live-1: Contact Log live check (company-test, 2026-12-11)

Deployment `c6433a2e` (product-pilot, pilot-2026-12, Sol). Project KST-204 (synthetic). Sites 01 Hanbit and 02 Gaon were created for this check. The input is the synthetic SYN-101 call note `call-note-syn101-site01.txt`, registered at site 01 scope.

## Conversation 1 (note connected): "write a Contact Log"
- 6 `citeText` citations, all resolved (line ranges); one proposal: `rec-a2db0526…`. Content in `log-records.json`; screenshots `proposal-card.png` and `proposal-controls.png`.
- Distinctions checked:
  - **The cross-check against the earlier visit, which the note marks as not checked against the original, became an `interpretation`, not `verified`.** No item was marked verified.
  - The headache is `reported` with a safety flag and occurred 12-06; whether it was recorded as an AE is `unresolved`, also safety-flagged.
  - The deviation is `reported` by the CRC (occurred 12-02); the PI's view is `reported` as an opinion; the final reporting decision is `unresolved`; the CRC's action is due 12-17.
    - Mira did not classify the PI's statement as a `decision`, which is defensible because the note also says the decision was not yet made.
  - The pharmacy temperature log is an `action` owned by the CRC with no due date, and its text says the cause is unresolved. The note listed it under unresolved.
  - Contact date 2026-12-10, recorded date 2026-12-10 (18:20), kept apart from the occurrence dates.
  - Mira noticed that the note's "2026-12-18 (목)" does not match: 12-18 is a Friday. This was an unintended error in the synthetic note.
- Suggested scope: site 01, correct. The suggested associations included site 02, which the note mentions only for scheduling. The CRA unticks it in the card.

## Approval
- **Bug found and fixed:** the decision route dropped `siteIds`, so a CRA's unticked sites would have been ignored. The store test called the store directly and did not catch it. Fixed in `api.ts` and redeployed as `c6433a2e`.
- Approved with scope site 01 and sites [01]. Result: `sites: [site 01]`.
- The evidence excerpt for `ev-0003` re-reads the verified bytes: `matchesCitation: true`.
- List filters behaved correctly:

| Filter | Records returned |
|---|---|
| site 02 | 0 |
| method email | 0 |
| from 12-11 | 0 |
| q=두통 | 1 |
| unknown word | 0 |
| proposed | 0 |

- Screenshot: `communications.png`.

## Conversation 2 (note not connected): "what is open before the next site 01 visit"
- Tool sequence: `findRecords`, then `findDocuments` and `openDocument` (the note, mid-turn), then 5 `citeText` citations, all resolved. This is the mid-turn path that was fixed today.
- The reply says what was reported versus what was independently checked, prioritizes the safety item, separates "12/17 is the CRC's own drafting commitment, not a submission deadline", and flags the weekday mismatch.
- Audit: `record.proposed`, `record.approved` (sites [01]) and `record.agent_read` (records [rec-a2db0526…]).
