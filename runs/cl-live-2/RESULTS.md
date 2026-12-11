# cl-live-2: Notes, automatic organization and Project Q&A (company-test, 2026-12-11)

Deployments `071ad020` (schema 14 applied on first request) and `59eb8a36` (organization tuning). Synthetic notes and Q&A only. Production unchanged.

**Notes and organization.** Four notes (Korean and mixed Korean/English; site, project and personal) saved in about 0.2 s each; all four organized within 8 s of saving, concurrently, in the background.
- Titles, one-line summaries and tags were useful in each note's language; site suggestions were right (Hanbit for the pharmacy note, Gaon for the personal reminder); information types "site practical" and "reminder" were right. Visibility never changed.
- Accounting: 8 utility runs (Clef-flash and `mistral-small-3.1`), all settled from reported tokens, none unreconciled, $0.000435 in total (Clef-flash about $0.00003 a call).
- Found: categories were left empty below the 0.4 confidence threshold, and one summary dropped "확정 아님". Changed: threshold 0.25 for this editable metadata, decision confidences kept with the note, summaries told to keep uncertainty words. Rerun on three notes: IRB and site-visit categories applied, "확정 아님" and "미확인" kept; still imperfect (the IP note got no category, and its summary added "예정").
- A user correction (title and category) was kept.

**Q&A.** A Q&A recorded from an email (respondent Sponsor Medical Monitor, dates and channel kept), confirmed as "recorded" (the CRA's record, not the monitor's own confirmation), published to the project with "Protocol v2.0 기준; 개정 시 재확인". A Think turn asking for the SAE follow-up deadline used `findProjectQa` and `findNotes`: it reported the published answer with its basis, noticed that the protocol history shows v3.0 superseding v2.0 and said the 7 days is unconfirmed for v3.0 cases, and found nothing relevant in the notes. Sharing that reply for review built the snapshot on the server: question, Mira's answer with its two pinned sources (both available), review request; the conversation link is shown only to its author.

Not exercised live: recipients other than the user (the test project has one member); covered by Product tests. Minor: a shared Mira answer shows its markdown markers as text.

Screenshots: `notes.png`, `qa-review.png`.
