# tl-live-1: ownership, Contact Log item links, milestones and the Timeline (company-test, 2026-12-11)

Environment: company-test, product-pilot, Think `openai/gpt-6.2-sol`, deployments `f82596d5` → `1d924e87` (schema 12). Project KST-204 (synthetic), signed-in PM. Production unchanged. All documents synthetic (this folder).

## Deviation: the schema-12 migration failed on company-test at first

`f82596d5` combined the date backfill into one `UNION ALL` statement. Durable Object SQLite refused it ("too many terms in compound SELECT"); the migration is transactional, so the store stayed at schema 11 and new routes returned 500. The inventory then marked both organizations unreadable and later deployments were refused (fail-closed). Fix: one statement per date, plus a Product test that runs the backfill over existing records. To deploy the fix, both organization stores were touched once (each store retries the migration once per start) so the inventory could read them. `1d924e87` migrated at the next request; the earlier ia-live-1 records appeared on the Timeline from the backfill.

## Run 1: milestones from plans

Sources: a project-level study schedule (`study-schedule-kst204-v1.txt`) and one visit plan per site (site documents). Mira proposed 17 milestones (10 study, 7 site), each date citing its line, actual dates only for the 3 the plan marks complete (with stateEvidence). All approved: 9 project-wide, 8 site-scoped.

Finding: the study-level "첫 IRB 승인" also cited the site 01 plan (Mira flagged that site 01's plan date precedes the study's first-approval date), so its access scope became site 01. Removing a fact in the editor does not drop its evidence from the scope calculation. Comparison now excludes study-level milestones.

## Run 2: follow-up call (`call-note-site01-1223.txt`)

One turn proposed: Contact Log (5 items), SIV update (actual 2026-12-22, done, baseline kept), MV1 update (planned 2027-01-12 kept, revised 2027-01-19 with reason), assigned action (owner "CRC", due "2026-12-30까지", **dueDate 2026-12-30**, tracks item 2), issue for the unresolved calibration certificate (tracks item 3), Mira-proposed action with no owner or due (tracks items 4 and 3, issue link).

- Partial approval: the action before its Contact Log → 409 "approve the linked Contact Log first, or remove the link"; the proposed action before its issue → 409. After approving in order all succeeded; the delegation-log action was approved with owner = external; MV1 with owner = the signed-in member.
- Queries: `owner=me` → only MV1's planned and revised entries; site 01 timeline (with study items, 12-20 to 01-31, ascending) shows planned, revised and actual separately; open actions `dueBefore=2026-12-31` → the delegation action (normalized date seen in normal use).
- The approved Contact Log shows each item's tracked records with current state, "recorded at the time: 2 actions, 1 unresolved" and "currently open tracked records: 3".

Finding (fixed after the run): Mira put "[ev-0005]" in the Contact Log subject; subjects and titles are now stripped of citation markers and the instruction says so.

Screenshots: `timeline-overview.png`, `timeline-compare.png`, `timeline-site01.png`, `contact-log-items.png`.

## Run 3: a routine email (`email-site01-1211.txt`, deployment `08aecb9f`)

"이 이메일로 연락 기록을 만들어 줘." gave a short Contact Log: method email, direction incoming, categories IRB, documents and payment, one reported item, one assigned action (owner as stated, due "다음 주" kept as words, no dueDate), no responsible CRA (not stated). Approved; `category=payment` finds it. The subject carried no citation marker.

Also changed after run 2 (Product 80/80): approval keeps only the evidence the final content cites, so removing a site-cited fact allows a wider scope; a promise never closes a record and closures resting only on reported content are labelled "전달된 내용 근거(확인 전)"; History shows dates, deadlines and owners per revision. Earlier revised dates stay in History; the Timeline index holds the current ones.
