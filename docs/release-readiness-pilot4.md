# Release readiness: changes since v2.0.0-pilot.3 (prepared 2026-12-11)

Scope: `develop` after `v2.0.0-pilot.3` (25 commits, 95 files). company-test runs the latest `develop`; **Production is unchanged** (pilot.3 is not deployed there either). A Production deployment needs owner approval and would migrate OrganizationStore from schema 12 to **16** in one start (all additive; one-way).

## Capabilities

| Area | What is built | Verification |
|---|---|---|
| Audio | Recordings from Communications (project or site view) and conversation attachments; background transcription (Grok STT, per-minute booking); one paid transcription per recording; display titles (user titles kept, Mira's when none); confirmed vs suggested sites; access chosen separately (private until confirmed); transcript review and per-segment speaker correction as versions; timestamp evidence and playback; proposals in a linked conversation | Product tests; live au-live-1, au-live-2 |
| My Actions | Cross-project linked open records (overdue first), pending proposals, unlinked records at my sites, Q&A waiting on me | Product tests; not browser-checked (owner: next integrated test) |
| Project Q&A | Direct questions (no model call), recorded Q&A from other channels with optional confirmation, Mira answers shared for review as server-built snapshots with pinned evidence, confirmation kinds (direct, recorded, reviewed), explicit publication within the evidence's scope, supersession; Think discovery (`findProjectQa`) with applicability checks | Product tests; live cl-live-2 (single-user project: multi-user flows only in tests) |
| Notes | Personal, project and site notes saved at once; revisions; snapshot documents for evidence; Think retrieval (`findNotes`) from the note's own text, never the generated summary | Product tests; live cl-live-2 |
| Lightweight AI | Clef-flash decisions and `mistral-small-3.1` titles/summaries/tags as booked utility runs, applied without approval, user edits kept, failures harmless | Product tests; live cl-live-2: about $0.00005 per note, all settled from reported tokens |
| Monitoring Intelligence | Visits from site visit milestones; visit workspace; preparation, post-visit, MVR and follow-up letter conversations with registry facts; report deadlines from the project's own rules | Product tests; live mi-live-1 end to end (rules found in the SOP, checklist, post-visit proposals, MVR and FUL drafts) |
| Working-day calendars | Shared country-year public holidays loaded from a public source with source and time; project and site non-working days; working exceptions; incomplete coverage flagged; deadline basis kept with recorded steps; rules history | Product tests; live dv-live-1: KR 2026/2027 loaded, dated synthetic visit (2026-11-24) with correct due dates and done/overdue states, future step refused, SIV deadlines skip 25 Dec and 1 Jan |
| Think robustness | Failed turns record the SDK error; long reading turns compact older document readings into citation-keeping stubs near the input limit (findings, user text and latest results never compacted) | Product test of the compaction rules; live: 3 of 3 long preparations completed after the fix (3 of 6 failed before) |
| Rendering | One safe Markdown view for conversation replies and Q&A (citations interactive with exact references; tables, lists, code blocks; no HTML) | Focused render test (9 checks) |
| Ops | Container billing reconciled read-only: delayed billing of pre-fix orphans, none since 12-11 01:00 UTC | Live analytics |

## Tests at release preparation
Product 88/88 · think-rt Product subset 48/48 · accounting 14/14 · Markdown render 9/9 · backend and frontend type checks · app build. The full think-rt suite was last run at pilot.3 (142/143, one pre-existing failure); not re-run for this summary.

## Candidate freeze and full regression (2026-12-11)

**Candidate:** `9dfeb6fd0055d6e888294257a6fdc694d33a4a40` (`develop`, equal to `origin/develop`). It is frozen for the independent Codex review, with no features or refactoring during the review. Later commits change only docs. Paid live evaluations were not repeated. The release commit and tag follow the review findings. Production is unchanged.

The full local regression ran once at the candidate, all offline:
- **Passed (25 of 27):**
  - backend and frontend type checks, the app build and the wrangler dry-run `check`;
  - Product 88/88, unit 52/52, accounting 14/14, Markdown 9/9 and knowledge-eval 16/16;
  - s3-contracts, dev-loop, utilities, selftest-shim, think-safety, utility-shim, shim, e1-preservation, verify:e1-evidence, think-responses, luna-compat, timeline-b, recover-reply and studio-client.
- **think-rt 142/143:** the one failure is the pre-existing `zero-dispatch … request_limit` test. It is identical to the pilot.2 and pilot.3 baseline, so there is no regression.
- **test:e1r 5/9:** "stop conditions", "emergency shutdown", "complete … run can pass" and "offline CLI report" fail. The same four fail at the `v2.0.0-pilot.3` tag, so this is also pre-existing and not a regression. It belongs to the historical E1-R evaluation tooling, which is not on the Product path, and is deferred.
- **Not run:** the suites that need a deployment or the network (`studio-auth`, `studio-e2e`, `integration-echo`, `integration-utility`, `app:browser-check`).

## Independent review remediation (2026-12-11)

The Codex review of `9dfeb6f` returned **Not ready** with nine findings: F1–F4 blocking and F5–F9 important. All nine are corrected on `develop`, each with a Product regression that fails on the old code. Production unchanged. These remediation commits made no schema change; the closure corrections below add schema 17 (additive).

| Finding | Fix | Commit |
|---|---|---|
| F1 Q&A snapshots survive source revocation | Each snapshot stores its full information scope: cited pins, every version connected to its conversation (uncited dependencies) and, in site-restricted or blinded projects, the author's coverage. Sharing is refused, naming the person or source that blocks it, when a reader could not read all of it, or when Think was given personal notes in that conversation (now audited). One live check covers the thread, My Work, lists, Think retrieval, confirmation and publication, so participation alone grants nothing. Publication is limited to the coverage. | `ea81099` |
| F2 Monitoring rules expose restricted quotations | A pinned source must be a version of this project (or Company Knowledge) that the setter and every project member can read. The name comes from the registry. On read, a source the reader cannot open is withheld (name, location, quotation). | `0342d67` |
| F3 Transcript delivery races revocation | The final issuance check and audit (`org.issue`) runs after the storage read and digest check. Playback already used it, and correction returns no text. | `0161579` |
| F4 Utility settlement and audio admission | Measured cost is settled in full, even above the reservation. Missing billable output tokens are unknown, not zero. Documented refusals before inference (3040, 3036, 3042, 3006, 5028, 5035), matched only as the leading error code, are released at $0; other failures after dispatch stay unknown, and an unknown cost is never reported as the reservation. Audio duration is read from the file's own headers, and the 180-minute limit is enforced before booking or dispatch. A file over 7.7 MB with no readable length is refused. | `c9f2140`, `b8424ce`, `dc0a6ec` |
| F5 Confirmation replaces a published answer | On a published thread, confirmation and re-publication are both refused; a replacement goes through a new Q&A and supersession. The publish audit records the post and its applicability. | `9843cd3`, `dc0a6ec` |
| F6 Note snapshot under the wrong revision | Registration requires the revision and the exact bytes it was prepared from. A concurrent edit returns 409 and the stored bytes are removed. | `1942d45` |
| F7 Stuck recording, duplicate analysis | The alarm schedules a check at the expiry of any running transcription. A lost transcription fails, and its reservation is flagged uncertain, so a retry cannot quietly pay again. The analysis conversation is recorded before its turn is submitted. | `83e87c6` |
| F8 Visit prompt and calendar | Deadlines that reach an unloaded calendar year are marked provisional. Completion is never stated without an actual visit date. Holiday feeds with null or impossible dates are refused whole, and impossible dates are refused in rules. | `c528b5e` |
| F9 Compaction drops discovery metadata | Only readings that can be re-read are compacted (`readDocument`, `extractDocument`, `read`, `grep`); `findDocuments`, `knowledgeSearch` and `openDocument` results stay. | `c528b5e` |
| think-rt `zero-dispatch … request_limit` | The test was wrong: its 12-10 rewrite put an unknown-usage run before the count check, so the envelope's `unreconciled_usage` safeguard answered first. The test now checks the per-conversation limit and the safeguard separately. No change to the runtime or the safeguard. | `ba8aa42` |
| `test:e1r` 4 failures | Stale fixtures that predate ADR-84's specialist state; the tooling was correct. 10/10. | `b3b2772` |

**Access policy (owner clarification, 2026-12-11).** No migration is needed. The site boundary is already an explicit opt-in per project (`restrict_by_site`, off by default in the API and the admin UI). In a default project, site assignment is responsibility only, and reassignment keeps access. A regression shows a reassigned CRA keeping the Q&A thread and the site-01 document once the restriction is off. F1–F3 go through the same document-access check, so they restrict only where a restriction is explicit: site-restricted projects, personal scope, blinding, and removal from the project or organization.
- **Separate policy item, not changed here:** record visibility and Q&A publication derive from document scope (`#accessConstraint`, `promotionScope`) whatever the flag. Whether existing company-test projects should keep the restriction on is the owner's decision.

**Consolidated regression (once, at `ba8aa42`):**
- **Passed (26 of 27):**
  - backend and frontend type checks, the app build and the dry-run `check`;
  - **think-rt 143/143**, Product 88/88, unit 52/52, accounting 14/14, Markdown 9/9 and knowledge-eval 16/16;
  - the other offline suites.
- **Fixed after the run:** `test:e1r` failed only on its stale fixtures, fixed in `b3b2772` (test fixtures only) and confirmed at 10/10.
- **Not run:** suites that need a deployment, the network or a browser, and paid evaluations.

**After the run:** `dc0a6ec` closes three gaps in F4 and F5 (re-publication, anchored refusal codes, unknown cost returned as null). Re-checked with Product 88/88, the backend type check and the frontend type check only; no second full regression.

**Owner spending direction (2026-12-11):** `b391702` makes unknown spend non-blocking on company-test, as described under the changed assumptions below. Re-checked with Product 88/88, accounting, think-safety, unit, the shim suites, the focused think-rt accounting tests and both type checks.

**Corrected candidate for the Codex closure verification:** `b391702` code, with docs following. Review range: `9dfeb6f..b391702`.

**Closure corrections (2026-12-11).** Codex's closure verification of `9dfeb6f..b391702` closed F3, F8 and F9 and left six findings partially closed. All six are corrected in `287eabb`, with follow-ups in `e0edb1f`:

| Finding | Codex reproduction | Correction | Regression |
|---|---|---|---|
| F1 | A PM shares an answer based on a Site 01 note with a Site 02 reviewer in a site-restricted project. | The answer's coverage comes from the operational content Think actually received in the conversation, whoever the author is: site notes, records, published Q&A and an Ask-Mira thread, audited at each read. Unrestricted projects are unaffected. | A site-01 note or record (`findRecords`) shared to a site-02 reviewer: refused with `restrict_by_site`, shared without it. Similar-record titles returned to Think count as record reads (`e0edb1f`). |
| F2 | The form's shape (`versionId: null`) published a restricted quotation. | A quotation needs its pinned, project-wide source, so a null `versionId` is refused. The form selects the source from the project's project-wide documents. A reference label and the user's own note stay source-free. | The form shape with a quotation gets 400; source-free values get 200. A quotation stored earlier without its source is never issued on read (`e0edb1f`). |
| F4 | Lost after the provider work: alarm replay dispatched both calls again. | A durable claim for each revision, with its two utility run ids, is written before dispatch (schema 17 `enrich_claims`). A claimed revision is never dispatched again. A stale claim becomes `interrupted`, its open entries recorded as unknown cost. Explicit retry: `notes/<id>/organize` and `qa/<id>/organize`. Other notes and paid work continue. | Replay → no calls; stale → interrupted, no calls; another note organized; retry → done. |
| F5 | After supersession, the old thread could be republished more widely. | Publication only from the confirmed state. | A superseded thread's publication fields are unchanged after a refused publish. A supersession cannot be rewritten (`e0edb1f`). |
| F6 | Note deleted during hashing; the snapshot still registered. | Existence, readability, revision and text are rechecked synchronously right before registration. | Deleted mid-registration → 404, no version, no conversation, bytes removed. |
| F7 | A foreground claim armed no recovery alarm. | Every transcription claim arms its own check at expiry, unless an earlier alarm is already set. | A foreground claim sets the alarm at expiry; a second claim is refused. |

**Verification:**
- **Negative controls:** each correction's regression fails on the code without it.
- **Affected suites:** Product 88/88, accounting, think-safety, unit, the shim suites, both type checks and the app build. No full regression.
- **Schema:** now **17** (additive). A Production deploy would migrate 12 → 17.

**Remaining limitations:**
- **Unsent analysis conversation:** not resumed. An explicit analyze-retry starts a new one, as before.
- **Ledger concurrency verified.** `CaseLedger.reserve` and `settle` await only storage `get` and `put` between load and save, so Durable Object input gates serialize them in production. The Node shim lacked input gates and could lose one of two concurrent reservations. It now serializes calls per ledger, and the F4 tests require both claimed run ids (decision and title) in the ledger.

**Final residual corrections (2026-12-11).** Codex at `e0edb1f` found F5 closed (along with F3, F8, F9; schema 17 verified) and F1, F2, F4, F6 and F7 partially closed. Corrected in `20fac32` and `1c0f6ee` by invariant rather than by endpoint:

| Finding | Codex reproduction | Invariant now enforced | Regression |
|---|---|---|---|
| F1 | Ask Mira dropped a thread's uncited dependencies. | A snapshot inherits every pin, dependency, coverage and site of each Q&A thread whose content Think received, whether through Ask Mira or published Q&A retrieval. The existing checks enforce them at sharing, retrieval and publication, and they carry through repeated handoffs. | One and two handoffs keep the site-01 dependency; retrieval of the handed-off thread is refused; unrestricted projects can still share. |
| F2 | The project audit returned a legacy quotation verbatim. | Every delivery of rules goes through one redaction, `#rulesView`: current rules, overview, visit workspace and audit details. Stored audit records are unchanged. | The audit hides the unbound quotation and keeps values and notes; the stored row is unchanged. |
| F4/F7 | A ledger read failure stranded bookings; retries hit `duplicate_active`. | A booking whose execution is no longer active is recorded as unknown cost: its recording is not transcribing or is stale, or its enrichment label is not held by a running claim. Recovery stays pending until the ledger acknowledges it, is retried every minute and is safe to repeat after a lost acknowledgement. It never dispatches. Retries wait only for the item's own bookings. A settlement failure inside a paid call is recovered the same way. Each enrichment call keeps its own result. | A failed read, then a lost acknowledgement, then success, for both enrichment bookings and a transcription. The retry waits, then works without a duplicate. Recording A's stuck booking does not block B or C. |
| F6 | Membership revoked during a personal-note snapshot. | At the registration boundary: the note's existence, readability, revision and text, and the destination (membership, `doc.register` and `assistant.use`). A snapshot whose conversation cannot start is removed with its bytes. | Revocation, a viewer role and site loss, each during or after registration, leave no version, conversation or bytes. |

**Verification:**
- **Negative controls:** each fix's regression fails without it.
- **Affected suites:** Product 88/88, accounting, think-safety, unit, the shim suites and both type checks. No full regression.

**Behavior changes:**
- **Propose from a note** now needs `doc.register`, so reviewers can no longer use it.
- **Ask Mira from a participant-only thread:** the new conversation inherits the thread's source dependencies and site coverage, not its participant list, in line with project-level collaboration.

**Corrected candidate for the focused closure verification:** `1c0f6ee`. Review range: `e0edb1f..1c0f6ee`.

**Superseded candidate:** `e0edb1f`. Review range: `b391702..e0edb1f`; full range `9dfeb6f..e0edb1f`.

**Changed assumptions and residuals**
- **Unknown spend is recorded but does not block on company-test** (owner, 2026-12-11; this supersedes the strict blocking first accepted). Measured cost is settled in full, and unknown cost stays explicitly unknown (counted at its reservation against the cap, never reported as a charge). On company-test it does not refuse later paid starts (`unknownSpendAdmits`), and reconciliation through `/api/admin/product/utility-recovery` is optional. Other environments keep the strict block; Production policy is a separate decision. A lost transcription is now settled as unknown, so an explicit user retry is possible, while nothing is repeated automatically.
- **Duration headers can be forged.** A file whose headers understate its length can still be dispatched. Its cost is then settled in full from the provider's reported duration: counted, not prevented.
- **Analysis retry can start a new conversation.** If an invocation is lost between recording the analysis conversation and submitting its turn, the recording stays `analyzing` with an empty conversation. An explicit analyze-retry by the user then starts a new conversation. Nothing is duplicated automatically.
- **Older shared answers have a narrower live check.** Mira answers shared on company-test before `ea81099` carry only their cited pins, so for them the live check covers less. Production has no Q&A yet.
- **Unblinded answers stay with their participants.** In a blinded project, an unblinded member's shared answer goes only to unblinded reviewers and is never published.
- **Unrecognized refusal formats count as unknown.** A Workers AI refusal whose message does not start with its code is treated as unknown: conservative, it needs a reconciliation.
- **Site-restricted sharing is conservative.** There, a site-limited CRA's shared answer can reach only reviewers who can read all of that CRA's sites. Any author's answer also carries the sites of the operational content Think read.
- **Older conversations predate the read audit.** Notes and Q&A read before `287eabb` were not recorded against their conversation. An answer shared from such a conversation carries only what was recorded (company-test only; Production has no Q&A).

## Final verification and release (2026-12-11)

- **Independent verification:** the Grok verification of candidate `1c0f6ee` was accepted by the owner. All nine original findings (F1–F9) are closed, and no unnecessary architecture, parallel frameworks or release-blocking maintainability issues were found.
- **Accepted limitations:**
  - Enrichment recovery timing: an interrupted enrichment becomes visible and retryable only after the 10-minute stale window, and recovery after a ledger failure is retried every minute.
  - Historical synthetic Q&A snapshots carry only the reads recorded when they were made.
  - An unsent audio-analysis conversation is not resumed; an explicit analyze-retry starts a new one.
- **After verification:** `2e3eb0a` corrects two audio recovery comments. It is comments only, with no functional change.
- **Final consolidated regression** (once, at `2e3eb0a`): **24/24 suites passed.**
  - think-rt 143/143, Product 88/88, test:e1r 10/10, accounting 14/14 and unit 52/52.
  - The utilities, shim, think-safety, e1-preservation, e1-evidence, think-responses, Luna compatibility, timeline-b, recover-reply, studio-client, S3 contracts, dev-loop and knowledge-eval suites.
  - Backend and frontend type checks, the dry-run `check` and the app build.
  - Not run: suites that need a deployment, network or browser (studio-auth, studio-e2e, integration-echo, integration-utility, app:browser-check), and paid evaluations.
- **Release:** `v2.0.0-pilot.4` is tagged on the release documentation commit that follows `2e3eb0a`, and `main` is fast-forwarded to it (ADR-77).
- **Schema:** 17. A Production deploy would migrate 12 → 17.
- **Production unchanged.** The tag authorizes neither a Production deployment nor processing of real clinical data.

## Limitations and open items
- **Production:** still pre-fix for container lifecycle (inactive); pilot.3 and these changes are not deployed. Audio, Q&A, Notes, lightweight AI and Monitoring are enabled only where Operational Records are (company-test).
- **Multi-user collaboration** (recipients, reviewers, confirmers other than the author) verified only in Product tests; owner planned it for the internal pilot.
- **My Actions** not browser-checked.
- **Lightweight organization** quality is imperfect by design (categories sometimes empty; one summary added "예정"); accepted for editable metadata.
- **Calendars:** the public source is a third-party service (date.nager.at; only country and year are sent); its Korean data matched known 2026 holidays including substitutes, and also lists 5/1 and 7/17, which projects can override. Calendars are loaded on demand; a year not loaded shows "달력 미확인".
- **Intermittent failures** other than the input limit are now explained by the recorded reason but not otherwise addressed.
- **Diarization** is unreliable on synthetic voices (merged speakers); the CRA corrects speakers per segment.
- **Real data:** synthetic only. Real recordings and real clinical documents need separate authorization.
