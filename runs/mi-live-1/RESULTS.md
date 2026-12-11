# mi-live-1: Monitoring Intelligence end to end (company-test, 2026-12-11)

Deployments `7a780f3d` (schema 15) and `76717419` (project-wide Q&A in the visit workspace). Synthetic project KST-204; one Writer run (cap $2).

- **Rules:** "MP에서 찾기" cited SOP v2.1 §4.4 and PMP §3: MVR written within 10 working days, review and approval within 15, follow-up letter within 15; the visit day is not counted; holidays are the PMP's (2037 only). No separate draft-submission or sponsor-delivery deadline. Entered as the project rules with the source cited.
- **Deadlines:** for the site-01 SIV (visit 2026-12-22): MVR by 2027-01-05, final and FUL by 2027-01-12. The PMP lists 2037 holidays only, so 2026-12-25 and 2027-01-01 count as working days; the holiday list must be kept current per year.
- **Preparation (MV1, site 01):** failed twice with a generic "request failed" (one trace showed an invalid tool input), then succeeded. The checklist covered the revised MV1 date, open matters ranked by urgency, the published Q&A with its stated limits, the site note from its own text, refused out-of-period document versions, and kept another study's records (SYN-101) out. **Open:** the cause of the intermittent failures.
- **MVR (SIV):** Think proposed a document; production was approved and the Writer finished in 165 s. The draft appears on the visit page with its purpose and review status.
- **Fixed:** the visit workspace now includes project-wide published Q&A (it showed 0, now 1).

Screenshots: `monitoring.png`, `visit-siv.png`.

## Follow-up (2026-12-11, later): the preparation failures, post-visit step and follow-up letter

- **Cause found.** Failed turns had recorded no reason (the SDK's status "error" arrived without a note). Mira now records the SDK's error, the provider call count and the last call's state (`f67ef5e8`, `89323fd5`). Reproduction then showed `inference refused: input too large (about 129,784 / 133,274 tokens; limit 128,000)` after 6 to 10 steps: long reading turns (SOP and PMP pages, extracted text) outgrew the per-call input limit, and Mira's own admission refused the next call.
- **Fixed (`268a3387`).** Near the limit, older large tool outputs become short stubs that keep their citation, name and location (the reading stays recorded and can be read again); the latest four results stay whole. Three concurrent preparations then all answered, each with about 40 tool calls (before: 3 of 6 attempts failed).
- **Post-visit (SIV, site 01):** with the site's transcript attached, Mira proposed nothing duplicate (the SIV was already done; the 12/23 call already logged), kept the delegation-log and calibration actions open (only promised), did not present a later phone call as site observations, proposed one decision (MV1 date change agreed) with a duplicate warning, and listed the evidence needed to close the actions.
- **Follow-up letter (SIV):** proposed with the two open actions (owners and due dates as stated), the company FUL template used for structure only; production approved, Writer finished in 83 s. The visit page lists both drafts (MVR, follow-up letter) with their review status.
