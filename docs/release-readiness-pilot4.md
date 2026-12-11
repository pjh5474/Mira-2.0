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

## Limitations and open items
- **Production:** still pre-fix for container lifecycle (inactive); pilot.3 and these changes are not deployed. Audio, Q&A, Notes, lightweight AI and Monitoring are enabled only where Operational Records are (company-test).
- **Multi-user collaboration** (recipients, reviewers, confirmers other than the author) verified only in Product tests; owner planned it for the internal pilot.
- **My Actions** not browser-checked.
- **Lightweight organization** quality is imperfect by design (categories sometimes empty; one summary added "예정"); accepted for editable metadata.
- **Calendars:** the public source is a third-party service (date.nager.at; only country and year are sent); its Korean data matched known 2026 holidays including substitutes, and also lists 5/1 and 7/17, which projects can override. Calendars are loaded on demand; a year not loaded shows "달력 미확인".
- **Intermittent failures** other than the input limit are now explained by the recorded reason but not otherwise addressed.
- **Diarization** is unreliable on synthetic voices (merged speakers); the CRA corrects speakers per segment.
- **Real data:** synthetic only. Real recordings and real clinical documents need separate authorization.
