# Known limitations

## Product Foundation slice 1 (implemented locally 2026-12-04)

Status: **implemented; independent review FAIL (PF-01–PF-11); corrections implemented in `16e88bf`, independent closure verification and acceptance pending** ([checkpoint](research/product-foundation-slice-1-checkpoint-2026-12-04.md), [corrections](research/product-foundation-slice-1-review-corrections-2026-12-04.md), ADR-62). Original review target `f4d29b8`.

**Update (2026-12-07; the status line above is the 2026-12-04 state).**
- Slice 1 implementation is **closed**: the final verification of `1406664` passed, and all nineteen findings are independently closed ([ADR-64](decisions/README.md)).
- The Product runs in echo in the company environment (`mira-company-dev`, Access-protected), from `slice-2` `5b3d756`.
- The `product-think` preset and paid Writer checks remain unrun and separately authorized.

The "Not owner-testable yet" item below describes 2026-12-04.

Local implementation of [plan §16](research/product-foundation-implementation-plan.md#16-slice-1-as-implemented-2026-12-04) (ADR-58); not deployed; synthetic data only. Accepted gaps:
- **Not owner-testable yet:** needs a Cloudflare Access application (team domain and AUD) and a deployment with migration `v3` under the `product-think` preset (Think with the proposal tool, `MIRA_EXECUTION_POLICY=per-role`); both need separate authorization ([deployment checklist](deployment-checklist.md)). Paid Writer checks per document type (§11 acceptance) are not run.
- **Conversation storage purge (mandatory prerequisite before genuine multi-user use):** deletion hides the conversation from every product view and API, but the Think session content, the product case and run artifacts are retained until a purge path exists.
- **Original reader (restored 2026-12-04, pre-acceptance correction):** product conversations use the existing bounded reader (`readDocument`, same container, lease, deadline and booking checks). The reader scope comes from the case record (`org/<orgId>/d/`), the file must be one of the case's registered sources with the exact digest, and the Organization store re-checks, before any container start, that the conversation is open and owned by the user, that the user still holds `assistant.use`, can read every conversation source now (sites, private records, blinding), and that the exact storage key and digest are a source version of that conversation. Covered locally with a fake container (`test:product`); not exercised against a real container in a product conversation. It is still published only when `MIRA_THINK_ORIGINALS_ENABLED=true`; the reader runs no model and stays bound to the Think turn's booking under either execution policy.
- **Request object** of a product proposal stays at `studio/<caseId>/work/requests/` (keyed by the product case and unreachable through Studio), not under the organization prefix.
- **Required-content document check** (assessment schema 3, PF-09/PF-10): the contract must be declared (an empty one with a rationale); `specified` items are checked against the approved value; the check reads only the visible text of the body, headers, footers, footnotes and endnotes (no deleted revisions, field instructions or hidden text), bounded per part (8 MiB) and in aggregate (24 MiB); skipped parts make the inspection incomplete (`not_found_in_inspected`). Matching is exact after case and whitespace normalization, so equivalent but differently written values fail closed. Comments, embedded objects, charts and images are not read. It establishes neither placement, completeness, context nor factual correctness, and never replaces human review. Earlier drafts keep their recorded assessment.
- **Draft publication interruption:** draft identity and key derive from the run, so a retried publication reuses them; bytes of a run whose conversation is never viewed again stay unregistered (one object per run) until a cleanup or purge exists.
- **Usage** (PF-07) is derived from the case ledgers on each read; the organization `usage` table (schema v2, `recorded_version`) is no longer written or read. Amounts are estimates, not provider billing; unknown spend is shown as unknown.
- **Revocation (conservative, kept; PF-03):** access-reducing changes lock affected conversations immediately and permanently; authorization is re-checked at Writer admission, after dispatch (cancelled on refusal), at Writer, Think and Reader staging and at response delivery. A Think turn has no cancellation entry point: it settles normally, its staging and reads are refused; content already shown cannot be withdrawn.
- **PM designation** (PF-05) is available through the API (organization admins) but has no UI control yet; expired invitations are not purged.
- **Billing route** (matrix H) is recorded per run as configuration (`deployment.billingRoute`); with a gateway and no BYOK alias, whether a stored key or Unified Billing paid for a request is not observable.
- **No rate limiting** on the product API beyond the existing Think and Writer budgets.

**Safe-update requirements (ADR-61, accepted 2026-12-04), open items.** The first two are prerequisites for future operational use, not blockers for synthetic slice 1 acceptance:
- **Drain gate not built:** there is no way to refuse new AI executions while letting running ones finish, other than an execution-mode deploy.
- **Deploy during an active run not exercised:** Durable Objects defer code updates for at most 300 s (best effort); Writer, Judge and Revision runs can last 30 min. Their persistence and guard paths are expected to resolve an interruption, but no scenario covers a deploy-triggered reset mid-run.
- **Run provenance (admission vs continuity):** admission identity is recorded at start: Writer, Judge and Revision `RunRecord.deployment`, Think `config.deployment` (Worker version, tag, execution policy). Runtime continuity is recorded at the end: `RunRecord.settledWorkerVersionId` and the Think request's `settled_version` name the Worker version that recorded the terminal outcome; a difference means an update landed while the run was active. Versions in between (if several deploys passed) are not recorded, and per-call versions of a Think turn are not recorded. Organization usage is derived from the case ledgers since `16e88bf` (the schema v2 `usage.recorded_version` rows are no longer written); a run's admission identity is reached through its run record. Records written before these fields keep them absent or NULL.

## Product frontend: React foundation (`ui-ux` branch, 2026-12-06; on `slice-2` since 2026-12-07)

Stage A accepted on developer verification only ([ADR-71](decisions/adr-071-product-frontend-stack-stage-a-acceptance-and-brand.md)); not frontend acceptance; `/app-next/` local only.
- **Bundle size:** with route-level splitting (Stage C) the entry chunk is 636 kB JS (207 kB gzip; it grew by the audit wording and error mapping in `presentation.ts` and by the welcome gate, which renders before the router; project overview 7 kB, Project Documents 11 kB, Company Knowledge 16 kB, team 22 kB, members 15 kB, usage 6 kB, audit 5 kB, institutions 2 kB; the Conversation Workspace chunk 51 kB, the Document & Review Workspace chunk 26 kB); Vite warns above 500 kB. The entry holds React, the router, TanStack Query, Base UI and the shell; further splitting is possible but not done.
- **Navigation (2026-12-07):** the React frontend is the one Product frontend, at `/app`; the legacy single-file page is retired (Git history keeps it) and `/app-next` answers 301 to the same path and query under `/app`. A bookmark of a legacy hash route (`/app#/…`) opens the React start page, not the old screen. Starting documents can be chosen only when a conversation is created.
- **Document & Review Workspace (Increment 3):** opening the page reads the extracted text, so every opening is recorded on the server as one audited review view (in `/app` only a button press did); extracted text flattens tables to one cell per line and shows no formatting, images, comments or layout (the DOCX export is the original); the page needs the project in its address (`/p/<project>/d/<version>`), since the version metadata API does not return it, and shows the draft only after that project's authorized document list confirms the version (one list read per opening, cached); the way back to a conversation exists only when opened from one (`?c=`); 확인 필요 on the conversation's result card is shown only for drafts among the workspace's 20 most recent (otherwise nothing is shown, never a pass); the assessment's limitations and item notes are English server text, shown as recorded; no blinded-draft fixture exists in the preview, so blinded restrictions were verified only through the unchanged server and Product tests, not in the browser. Judge findings, finding decisions, revision, comparison, re-review and release are not implemented and not offered.
- **My Workspace and review queues (Increment 4):** 확인할 일 is built from the review queue (at most 200, open first) and the user's 20 most recent drafts, so it is not every outstanding item (the page says so); 수정 요청 appears only for requests the user made, and the approval that removes an attention draft from the list is known only from the user's own requests; running and blocked document production are not on the home page (E1, no aggregated read; they stay in their conversations); site labels need the project's document list and overview, read once per project that has an action item (read-only, no audit); PM review coordination is shown for projects where the role manages the team (`project.members`), which is the PM role today; 최근 대화 shows 8 of the workspace's 20 most recent (내 대화 has the complete per-project lists); administration screens, Company Knowledge and project documents still open in `/app`. Blinded-draft browser verification remains a final frontend acceptance item (no blinded draft fixture).
- **Project Documents and Company Knowledge (Increment 5, 2026-12-07):** project documents show one version each, as the API records them (no version history, classification, effective date or applicability, and no route to add a version of a project document); registered documents can only be downloaded, not viewed in the browser; the registration scope list offers every project site, and a site the registrant may not use is refused by the server after the upload starts (the form says so beforehand); file checks before upload mirror the server's rules, which stay authoritative; the current Company Knowledge version is always the latest registered one (no separate designation, so a mistaken version can only be superseded by a newer one); retirement and restoration take effect immediately after one confirmation (retirement) or none (restoration); the knowledge download and project document download links return the server's JSON error as a file if access was lost since the page loaded (as in `/app`).
- **Team, Sites and Administration (Increment 6, 2026-12-07):**
  - Unblinding-authority delegation stays API only. The Owner who delegates is normally not a project member and cannot open the project team, so a control needs an organization-level view of project teams, which does not exist; project-level usage and audit routes are not exposed (not in `/app` either).
  - Names: the usage and audit pages show a project's name only when the administrator is a member of it, otherwise its identifier; users are shown by the email in the organization member list (an identifier for anyone no longer listed); audit targets are identifiers, with a name only where the caller already has one; the server's audit `detail` (for example `unblindedCleared`) is not returned by the organization audit route and so is not shown.
  - Usage covers what the case ledgers record (Mira runs), labelled as estimates; the summary strip adds the rows shown; there is no per-period view, export or Cloudflare cost.
  - The audit list is the 200 newest events, filtered and searched in the browser only; there is no paging or server-side filter.
  - Consequences in confirmations are the server's rules stated generally (for example "conversations whose material becomes unreadable are locked"); which conversations would lock is not known before the change and is not predicted. The execution-approval note on a role change is conditional for the same reason.
  - The invitation dialog offers Member and Admin, as `/app` does; Owner invitations remain platform-issued.
  - The role-change "only PM" warning counts PMs on the team page; the server's rule counts active organization members and decides.
  - Organization removal of the Owner's own account is not offered (the server refuses self-changes); there is no transfer of ownership.
  - A refused removal lists the blocking projects by name only where the administrator is a member of them.
- **Rendered document preview (OWN-01, Stage D correction pass, 2026-12-07; developer verified):**
  - A generated draft opens on its rendered view: the PDF that LibreOffice made of those exact bytes in the Writer's container at the end of its run.
  - It is a LibreOffice rendering, not Word. Pagination, fonts and spacing can differ (see [S1 rendering](#standalone-document-review-s1-implemented-2026-12-02-deployed-acceptance-pending) and the SIM-ALDER and S01 observations). The DOCX stays the original.
  - Only drafts produced by a Writer run whose rendering succeeded have one. Seeded drafts, failed or timed-out renders (120 s), files over 20 MB and other formats show the extracted text with the reason.
  - Rendering is skipped when the container file's SHA-256 no longer matches the collected artifact.
  - The rendering is not regenerated for older runs, and none is made outside the Writer.
  - It is shown with the browser's built-in PDF viewer in a frame (page navigation and zoom are the viewer's). Mobile browsers often do not display PDFs in a frame; the page offers 새 탭에서 열기, which was not verified on a mobile browser.
  - The rendered PDF is a **document copy**: the browser's viewer can save and print it. For the synthetic pilot, users who may review the draft receive it; this is an accepted exception to the ADR-62 export contract ([ADR-73](decisions/adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md) decision 3). Each delivery is audited as `draft.preview_pdf`; the original DOCX stays behind `draft.export`. The copy policy for real clinical data is not decided.
  - The run's rendering is kept with the run's artifacts (`runs/<run>/previews/`), not with the Product version. If the run's records are purged, the draft shows "no rendering" and the text.
  - Local verification used a local LibreOffice (Windows) through the preview fixture, not the container. The container path has existed since Studio but has not been exercised through Product with a real draft.
- **Access re-check on entry (SD-01, 2026-12-07):** documents, conversations, Project Documents, Project Overview, My Workspace and the review queues show nothing protected from an earlier visit until the server has answered again since the page opened.
  - Each entry shows a short loading state.
  - The draft text and rendering are not re-read for this: they are shown from this session's memory after the lightweight checks pass, and discarded on any denial.
  - A change made elsewhere while a page stays open is seen on the next entry, refocus or poll, not pushed.
  - **Accepted residual (synthetic pilot, [ADR-73](decisions/adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md) decision 2).** While the page rechecks access after such a change, content this browser already received can stay visible briefly. Seen in the closure review: the draft title and embedded PDF during a focus-triggered recheck, and a cached conversation title on Back into a conversation list. New entries, direct loads, every new request and the server's checks are unaffected, and a denial removes the cached content. Not acceptable for real clinical data without a further decision.
- **Multi-organization invitations (SD-06, deferred; single-organization pilot):** after a user joins one organization, the remaining invitations to other organizations are reported by `/me` but cannot be opened from the signed-in workspace, in `/app` as in `/app-next`. This is a future usability item unless the owner authorizes multi-organization onboarding.
- **Project Overview and welcome gate (Increment 7, 2026-12-07):**
  - Drafts needing attention are those in the project's document list whose recorded assessment says so; drafts without a recorded assessment are not listed, and an empty list is not a pass.
  - Open formal reviews show at most five (mine to decide first); the rest are in the project review queue. Counts are of the lists the caller can read (unblinded-only and other-site material is excluded, as the page says for blinded projects).
  - The welcome gate reports a refused acceptance by the server's status (404 covers expired, revoked, already used and another email alike; the server does not distinguish them); it does not show invitations to users who already have a workspace, as in `/app`.
  - After acceptance the page reloads into the accepted organization (as `/app`); a user with several organizations switches with the sidebar selector.
- **Verification scope (checkpoint 2026-12-07):** developer verification only for Increments 3–7 (no independent review). The [Stage D independent review](reviews/2026-12-07-stage-d-independent-frontend-acceptance-review.md) of `c0b013b` was NO-GO. Its [closure verification](reviews/2026-12-07-stage-d-closure-verification.md) of `fe3084c` was NO-GO with residuals; the owner's dispositions are [ADR-73](decisions/adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md) (two small corrections, accepted residuals). The reviewer could not complete the full browser suite (browser transport), so earlier full-suite counts remain developer-reported. No final frontend acceptance; `/app-next` has never been deployed; the frontend has only ever been exercised against the local preview with stubbed Think and Writer, so no live Product model output has been seen through it.
- **Turn polling in the legacy page (closed by retirement, 2026-12-07):** the retired single-file page polled on turn states the API never reports; the React frontend polls on `in_progress` and pending production.
- **Cancelled versus failed Writer run (API limitation):** the conversation view reports any settled run whose ledger outcome is not collected or succeeded as draft `unavailable` with its run id only (`classifyProduction`, `src/studio/document-production.ts`); an owner abort (`aborted`) and a failure look the same, and the abort is not a Product audit event. The frontend must not invent a distinction; showing one needs an API change, which is not authorized.
- **Korean DOCX rendering.** The second company smoke export showed square glyphs in Word while the LibreOffice preview displayed Hangul. A local Echo correction sets an explicit East Asian font on its new Korean text. The live Writer receives separate font guidance. The owner's Word check remains pending. [ADR-76](decisions/adr-076-korean-fonts-in-editable-docx.md)
- **Raw wording:** required-content bases appear as codes (`to_resolve_from_sources`) on the draft page and in the execution conditions row; the lock reason, the draft notice and Writer limitations are English server text; Writer drafts are titled `Draft: <file name>`. In the new Conversation Workspace the bases and the lock reason are in user wording (the server text stays available as detail); the retired legacy page showed the codes; in the new Document & Review Workspace bases, Writer status and document checks are in user wording, while Writer limitations remain English server text, still to be handled in the presentation layer (`frontend/src/lib/presentation.ts`) during migration, keeping the server text as detail.
- **Not verified:** the full Worker under `wrangler dev` or any Cloudflare runtime with the assets binding; Access path coverage of `/app-next/*`.

## Continuous pilot and test environment (ADR-77; released as `v2.0.0-pilot.1`, 2026-12-08)

- Deployed: Production `company-dev` in continuous `product-pilot` (`b2d6e17e`); `company-test` in Echo (`7f7a2700`). The first bullet of the earlier local-only state no longer applies.
- The operator API cannot show Product Writer costs; the acceptance Writer cost on `company-test` and the Round 1 Writer cost are visible only to the owner and are not recorded.
- The pilot envelope is environment-wide, not per organization; it is correct only while one organization uses the environment. Rotation is manual; an unrotated envelope runs until its cap is spent.
- One unreconciled Think row in the envelope blocks Think for the whole environment until an operator reconciles it.
- The Writer has no Mira-side organization-wide ceiling; the gateway spend limit (eventually consistent, not a hard cap) and the prepaid balance with auto top-up off are the organization-level bounds.
- Repository hygiene (separate priority): `80d225c` introduced the personal `mira-dev` token paths and a browser profile. See the [current status](#development-credential-and-browser-profile-exposure).
- Resolved 2026-12-08: the `core.autocrlf=true` checkout damage to tracked evidence was recovered byte-for-byte and the frozen evidence directories are now `-text` ([recovery record](experiments/evidence-byte-recovery.md)); both E1 commands pass.

## Open observations (end of day 2026-12-02)

Classified as **confirmed defect**, **accepted limitation** or **to investigate**. None is being fixed now.

| Observation | Class | Evidence and note |
| --- | --- | --- |
| The Think-reader deadline test fails when every `think-rt` file runs in parallel | To investigate (load sensitivity) | It passes in isolation and serially (84 of 84). It is not an echo deployment blocker. Concurrency and load verification is required before multi-user testing. [S1 record](experiments/s1-standalone-review-acceptance.md) |
| A container interrupted during setup is detected only at the 20-minute stage deadline | Accepted limitation (foundation 1, below) | integration I2 on 2026-12-02 settled at $0 after 20.1 minutes |
| The I2 ledger outcome reads `failed`, while the limitation text says `not_started` | To investigate (description discrepancy) | Recorded as observed; nothing changed |
| A single paid Claude switch, with no per-role control: live mode enables Writer and Revision as well as the Judge | Accepted limitation (operational) | The owner starts only the authorized role, and gates are checked after each run |
| The Writer `notes.md` default exclusion is verified only locally | To investigate (deployed coverage gap) | The echo Writer produced no `notes.md`, so the deployed e2e check passed without anything to exclude. The shim covers it. |
| The SIM-ALDER render-check script needs `pdfinfo` and `pdftoppm`, which are not installed locally | Confirmed defect (script portability) | The check was completed manually with pypdf and PyMuPDF; the script is unchanged |
| The SIM-LINDEN paid review neither invoked the docx Skill nor ran its validation script | To investigate (Skill adherence) | The Judge disclosed it in `notChecked`. The independent assessment found no material consequence in this case. It is not recorded as substituted, and is to be compared in SIM-ALDER. |
| The SIM-ALDER paid review (2026-12-03) also did not invoke the docx Skill or run its validation script: 2 of 2 paid reviews | To investigate (Skill adherence) | Disclosed in `notChecked`. Recorded only; no behaviour forced. The deterministic `verify-docx.py` does not cover review targets (Judge deliverables are not DOCX), so target validation was not performed in either run. [S1 record](experiments/s1-standalone-review-acceptance.md#paid-sim-alder-review-result-2026-12-03) |
| SIM-ALDER: unsupported statements labelled `confirmed_defect` (F-01 training, F-04 follow-up method) instead of a verification request or risk; an established defect bundled with a debatable change (F-05) | Confirmed by the independent assessment (A-Q1–A-Q4); criterion 8 not met | Not corrected. [S1 record](experiments/s1-standalone-review-acceptance.md#developer-semantic-assessment-kept-separate-from-the-independent-packet) |
| The SIM-ALDER reference says everything else in the draft matches the evidence, but the Section 4 e-mail follow-up sentence is unsupported | Confirmed defect (reference completeness) | The frozen reference is not edited. An append-only addendum (`d22be407…`) records the clarification. F-04 is a valid additional finding. |
| Harness intermediates exclude page PNGs (`.docx`, `.xlsx` and `.pdf` only) | Accepted limitation (evidence) | The exact delivered images are recoverable from the session trace |
| The experimental request limits are 2 per case and per experiment envelope | Accepted limitation (experimental) | Revisit before always-available Think Q&A or consultation |
| Experiment 1 evaluator disagreements (A2, S1-03 and A-false); GPT inconsistency on byte-identical drafts | Unresolved (owner adjudication) | [Results](experiments/taska-direct-evidence-review-01-results.md) |


<a id="deferred-security-item-development-credentials-tracked-in-git-recorded-2026-12-04-deferred-by-the-owner"></a>

## Development credential and browser-profile exposure

`runs/.admin-token`, `runs/.studio-token` and 272 files under the historical browser-profile path remain tracked. Commit `80d225c` is present in the local remote-tracking refs. The 2026-12-04 decision deferred rotation and untracking. Current credential rotation, revocation of exposed credentials and invalidation of exposed browser sessions are unverified. The Phase 1 owner decision makes this a separate priority workstream. Confirm remediation using environment and identity-provider metadata or an authorized owner attestation. History changes require explicit approval. [ADR-78](decisions/adr-078-clinical-intelligence-progressive-integration.md)

Rotation, server-side session revocation and denial verification are owner actions. Keep affected operations paused while the relevant checks are unresolved. Tip cleanup and any history rewrite remain separate decisions. [Actionable owner checklist](research/mira-dev-credential-remediation.md)

## Clinical Intelligence integration

Slices 1 and 3 are owner-accepted within their offline scope. Clinical discovery, deadline reasoning, clarification quality, attribution, placement and recall still need evaluation against actual drafts. Product history uses eligible native session text within a quarter of the per-call input ceiling ([ADR-81](decisions/adr-081-native-product-conversation-history.md)). Older exchanges are compacted by one metered call of the turn into a native overlay used only while every covered turn stays eligible ([ADR-82](decisions/adr-082-native-compaction-and-conversation-search.md)); when the summary fails they are dropped whole with a restate notice. Summary fidelity, search use and conversation working memory ([ADR-83](decisions/adr-083-conversation-working-memory.md)) are locally exercised only, with scripted Think. A reconciled unknown-usage reply becomes eligible. Amendment requires task identity, successor linkage and serialized supersession. Product specialist delegation is implemented offline behind a disabled flag ([ADR-84](decisions/adr-084-joined-procedural-specialist.md)). Its quality, recovery after eviction and live behavior are unverified. The advisory document text assessment retains its documented false negatives. Slice 2's verifier still needs human or Judge review of unmarked protected regions and row-addition authority. Trace and preview records establish observed repair activities and published preview identity, with exact Writer-inspected bytes and live adherence still unverified. Users still review drafts before use. The Judge baseline is accepted in principle and awaits execution approval. [ADR-78](decisions/adr-078-clinical-intelligence-progressive-integration.md) · [ADR-79](decisions/adr-079-pre-approval-clarification-continuity.md) · [ADR-80](decisions/adr-080-controlled-template-verification-applicability.md) · [Remaining findings and owners](research/clinical-intelligence-handoff-2026-12-08.md#remaining-findings-and-integration)

## Judge findings: partial validation (Product Foundation improvement, recorded 2026-12-04)

The findings validator is all-or-nothing: one malformed finding, including a malformed optional `elements` block, makes the whole `findings.json` invalid. The raw file is kept and no approval or revision can use it. Isolating only the affected finding, with an explicit partial-validation state that blocks decisions on it, is deferred to Product Foundation. Also deferred: task roles are not carried into a closure or independent re-review of a revision (it uses the default source labelling), and roles are available only for reviews of uploaded documents.

**Task-role lifecycle (owner-accepted limitation, 2026-12-04).** `taskRole` is recorded for the initial review of uploaded documents only. It is not inherited by a closure or independent re-review, nor by the revision itself. End-to-end Company Knowledge lifecycle coverage (review, decision, revision, re-review under the same roles) is **not demonstrated** and must not be claimed. Not addressed now.

## Judge review: compound-requirement false omission (Stage 1, recorded 2026-12-04)

Both J1 reviews reported a real procedural defect but also stated that content present in the target report (issue ID, timestamps, event references) was missing, while their own `verifiedOk` confirmed those chronology times. The report had been fully extracted; the failure is in requirement decomposition and verification before asserting a collective absence, and in classification as `confirmed_defect`. Frequency and cause of the model behaviour are unknown (two runs, one item; reasoning redacted). No correction yet: see [Stage 1 record section 8.2](experiments/knowledge-stage1-record.md#82-f2-repeated-false-omission-diagnostic-conclusions) and the planned Evidence Intelligence capability. The coverage `pagesTotal: 0` rejection (F1) is corrected in code and awaits the next deployment.

## Existing evidence-integrity issue (recorded 2026-12-04; CLOSED 2026-12-08)
Closed: all 1,397 tracked manifest entries match their authoritative hashes. One file (`runs/taska-review-01/mechanical-verify.py`) is a hash-verified CRLF reconstruction. The remaining uncertainties (64 unmanifested files set to their committed bytes; other clones) are listed in the recovery record. Cause: a `git pull` on 2026-12-04 09:07 with `core.autocrlf=true` rewrote the newly tracked evidence with CRLF line endings. The original bytes were recovered from the Git objects and the CRLF originals, and `.gitattributes` now protects them ([recovery record](experiments/evidence-byte-recovery.md)). Original entry: `npm run test:e1-preservation` fails on this machine: `raw/T01.json` does not match its recorded SHA-256 (actual `dba64aaa…`, expected `e7d0db2c…`). It fails identically with the 2026-12-04 changes stashed, so it predates them. The historical E1 evidence was not modified and the cause (local copy, transfer or line endings) is unknown. Follow the transfer and verification procedure in the [handoff](handoff.md#milestones-and-evidence) before relying on this suite.


## Open lifecycle issues from the stalled revision (recorded 2026-12-04)
Run `rev-139543c4…` (S3 acceptance, echo) never got a container, ended `not_started` after 30:00 and settled at $0. Cancellation while the prompt is queued is fixed in `7118f01` (deployed as `69cd8406`). Still open:
1. **Container provisioning stall, unexplained.** No instance was ever created; the harness never reported the prompt running. Platform capacity or a lost start; no evidence in the run record. Not reproduced.
2. **Staging deadline restarts (fixed locally 2026-12-04, see below).** `STAGE_DEADLINE_MS` (20 min) is computed inside `#step`, so it restarts whenever the staging loop is re-entered or the object is evicted. The stalled run outlived it and ended at 30:00 by another mechanism (the harness 30-minute idle timeout is the nearest match; unconfirmed). **Must be fixed before paid validation**: anchor the deadline to `submittedAt`.
3. **Misleading image-mismatch error (fixed locally 2026-12-04, see below).** With no container to inspect, the staging check reports `observed image null` and "image or baked task Skills do not match"; the real condition is "no container available". Misclassifies the cause (digests were identical to the successful runs). In a paid run the end path would also count the run as submitted-not-known-never-run (uncertain spend).

**Fix (2026-12-04, committed locally; deployed in echo on the next version):** the staging deadline is absolute (`submittedAt` + 20 min, from the persisted record) and cannot be moved by polling, loop re-entry or eviction; harness calls in staging, cancellation and submit are bounded (`LIFECYCLE_TIMING`) and an unanswered call is never treated as a verdict; settlement still requires a confirmed withdrawal, and an unconfirmed one leaves the run open for retry. An observation with no container is now `state: unavailable` with its own message; a digest, role or Skills difference stays `mismatch`, and both still fail closed. Item 1 (provisioning stall) remains open. Paid validation still needs its own authorization.


## Original-document workspace

- Original PDF, DOCX and XLSX reading is implemented. The owner-confirmed standalone preview passed all seven local acceptance items. The prebuilt reader's image, parser privilege drop, staged hashes, real selections, reuse and termination are Cloudflare runtime verified on SIM-DAL. Recovery verified Luna usage, a source-linked brief and authenticated workbook delivery. The workbook omitted the required typed target date and failed clinical acceptance. [Originals owner procedure](experiments/original-document-owner-test.md) · [Recovery result](experiments/sim-dal-recovery-results.md)
- The snapshot diagnostic failed at setup-marker verification before staging. The exact cause of the marker failure remains unresolved. Cloudflare verified termination of the failed snapshot placement and the successful image placement. Actual attributed usage remains unknown. The full-allocation accounting exception applies only to synthetic SIM-DAL. [Reader decision](decisions/adr-029-prebuilt-document-reader-on-the-existing-container-binding.md)
- PDF coverage is limited to text-layer pages and detected tables. DOCX coverage is limited to main body structure. Excel reads return stored values and do not recalculate formulas. Recovery exercised the revised response capacity and showed the normalized uncached formula and explicit blank. OCR, complex layout handling, advanced editing and rendering, and native Office rendering or edit-and-save behavior remain deferred or unverified. [Synthetic originals](../evals/clinical-originals/README.md) · [Recovery result](experiments/sim-dal-recovery-results.md)
- Studio Think follows up using one eligible previous exchange (its reply preview), including a verified partial artifact reference where available. Product uses native session history (ADR-81). Broader conversation history and direct CSV, JSON and HTML reading are deferred. The original source snapshot stays associated with each booked turn. Full removal of Think conversation state during case purge is still open.

## Delegated document production

Production runs in a separate operator-controlled Claude phase. A subsequent Think review uses a separately enabled Think phase and the existing request slots. The bounded reader covers DOCX body content and tables. The specialist's PDF rendering, structural report and independent visual inspection cover layout and protected template regions. The live SIM-LINDEN brief, initial Writer draft and owner-directed formatting revision passed. Think review failed after it inferred visible clipping from an outline excerpt. The local remediation marks the outline as incomplete and gives selection and review guidance. Autonomous review and revision remain unproven. [SIM-LINDEN closure](experiments/document-production-sim-linden-results.md) · [Reader coverage decision](decisions/adr-034-explicit-docx-outline-coverage.md)

## Standalone document review (S1, implemented 2026-12-02; deployed acceptance pending)

- **Uploaded-document reviews.** Since S2 (local, `5f3b18d`), they can be revised from per-finding decisions, for a **single target only**: a multi-target review is refused.
- **Internal review without sources.** With no reference sources, the review is an internal document review only. It is not factual, procedural or compliance verification, and the instructions and Studio say so.
- **Coverage and review basis are model-reported.** `coverage` (pages inspected) and `reviewBasis` come from the model's `findings.json`.
  - The server records which files were reviewed and which were supplied as sources (`reviewInputs`), and flags a claimed source verification when no sources were supplied.
  - The server does not check claimed page inspection against the trace. That is an acceptance check and a deferred deterministic verifier (D8).
  - Sources cited in findings show citation, not inspection.
- **Revision notes and re-review (S2, local).** Re-reviewing a revision run is independent by default: no notes, decisions or before-version are staged. A closure review stages them under separate roles.
- **Strict findings contract.** A present but malformed optional value rejects the whole file. The raw file is kept and the diagnostics are shown. `null` in an optional field counts as absent. Parsing success is not compliance with the S1 acceptance contract.
- **Partial results.** Findings of a Judge run that did not succeed are shown as partial, and are never offered or accepted for revision.
- **LibreOffice rendering.** Review rendering uses LibreOffice in the Harness container and does not show Word layout.

## Approve, revise and re-review (S2; deployed in echo; CLOSED WITH QUALIFICATIONS, accepted 2026-12-03)

- **Closure statuses are model-reported.** The server is deterministic about completeness (an unreported approved location is `not_reported`, never done), out-of-scope entries and the decisions digest. It does not itself diff the documents. "No change outside the approved locations" is an acceptance check by Claude Code's own diff (§11 criterion 5), not production code. [S2 record](experiments/s2-approve-revise-rereview.md)
- **Document state only.** Closure and acceptance never establish that a clinical or operational issue is resolved, verified, signed or approved.
- **DOCX validation of Judge review targets is still not performed.** `verify-docx.py` covers revision deliverables only when a template is staged. S2 does not change this.
- **One active revision per Judge run.** The duplicate guard serializes decision sets on the same review.
- **Code-review findings CR-1 to CR-3** were corrected in `cdf7de5`; CR-4 to CR-7 are accepted with dispositions. [S2 record §3](experiments/s2-approve-revise-rereview.md#3-code-review-of-the-s2-changes-focused-self-review-findings-reported-not-yet-corrected)
- **Paid revision confirmation (S2 follow-up).**
  - The confirmation shows the server-resolved authorization: approved locations, the exact owner instruction or "no instruction", and the accepted-only, rejected, deferred and undecided findings.
  - The confirm is bound to the digest of the exact `selected-findings.json` that will be staged. A changed decision gets a fresh confirmation and never runs under the old one.
  - An instruction on an accepted finding without an approved location is sent and refused by the server (400). It is no longer dropped in the page.
  - Remaining gap: text written into the instruction field without an input event (an extension or autofill) is not captured.
  - The server's refusal texts are English.

  [S2 record §17](experiments/s2-approve-revise-rereview.md#17-targeted-client-correction-and-confirmation-binding-2026-12-03)
- **Not exercised in S2; carried forward to integrated evaluation before real clinical use:** source-conflicting instruction refusal, truthful `not_implemented` closure, paid independent re-review. The historical S2-B instruction discrepancy is unresolved. [S2 record §19](experiments/s2-approve-revise-rereview.md#19-s2-qualified-closure-owner-acceptance-and-frozen-baseline-2026-12-03)
- **Timing-sensitive Think runtime test:** `workspace.test.mjs:773` (a reader turn-deadline wall-clock assertion under 2,500 ms) failed once under full-suite load and passed in isolation 3/3. It is recorded as a *suspected* pre-existing timing flake; the cause is not established. Re-run it in isolation before treating a single failure as a regression.
- **Unconfirmed revise requests leave a `selected-findings.json` under the case's `work/` prefix.** The server writes it before the paid-confirmation check. Such a record is **not** evidence that a revision ran: only a ledger revision entry whose `revisionInputs.decisions` names the key is.
- **Revision extra sources accept only `evidence`-role files.** A `reference` SOP reaches a revision only through the base's sources. [R-CI](research/r-ci-combined-architecture-findings.md)

## Readiness items recorded by ADR-52 (2026-12-03)

- **Container egress (mandatory before any real company or clinical data).** Writer, Judge and Revision containers run with the harness default `enableInternet: true`. Only `WebFetch` and `WebSearch` are denied. Absence of observed network use is not enforced isolation. [Follow-ups §4](research/r-ci-decision-followups.md#4-container-network-and-credential-boundary-decision-6-readiness-item)
- **Conversation deletion (privacy and lifecycle).** Case purge does not empty the Think session (C4).
- **Execution gate.** Think and paid Claude are mutually exclusive by development-time policy, not runtime dependency. Per-role switches and concurrent-execution verification are deferred to integration. [Follow-ups §1](research/r-ci-decision-followups.md#1-the-think-and-paid-claude-execution-gate)
- **Per-case copies of controlled documents** are acceptable for experiments only; they are not the shared-library architecture (C1).

## Core readiness review 4c2af32..e9f1cf0 (2026-12-04): corrected F1-F3; deferred items

**Closed (2026-12-04).** F1, F2 and F3 were independently verified and closed (ADR-57 §3). Core System suitable for synthetic/internal development only. Deferred items below are mapped to Product Foundation slices in the [implementation plan](research/product-foundation-implementation-plan.md).

Corrected in `e785c8d` (echo `6700266e`) and, for F1, finally in `e645b88` (echo `0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`), 2026-12-04; readiness review closed: F1 cancel-before-start race, F2 elements as a veto over approved changes, F3 revision binding not shown (see the [handoff](handoff.md)). Deferred, carried forward:
- **Cancel before start: proven non-execution vs possible execution** (final F1 correction `e645b88`, deployed in echo `0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`): $0 "never ran" only when no container was ever launched for the run; once a container was launched, delivery cannot be excluded and the run is settled as started, usually uncertain, for owner reconciliation.
- **Template-seeding cancellation race (activation prerequisite; not a current blocker).** This predates the final F1 correction. With template seeding enabled, an owner cancellation arriving during the `templateSeed` call in `startStudio` (`src/agents/document-agent.ts`, between the first staging save and prompt submission) would find no operation and no launch record and settle $0 "never ran". The post-seeding save (`#save` of the stale record) would then overwrite the terminal record, and the prompt would be submitted and run. It is **not reachable in the deployed configuration**: with `MIRA_SEED_SETUP` disabled, only storage operations run in that window and the Durable Object delivers no other event during them. **Keep `MIRA_SEED_SETUP` disabled.** Before enabling template seeding:
  - make the post-seeding save compare-and-set, so it never overwrites a terminal record;
  - re-check the run state before prompt submission;
  - add focused regression coverage of cancellation during template seeding.

  This is a mandatory feature-activation prerequisite.
- **Upgrade verification requirement (`agents` 0.34.1):** the non-execution proof relies on the harness launch-record semantics (`container-harness:runtime` written before the container starts and never deleted; prompts sent only to a launched container; a withdrawn operation is settled locally and never resent). Re-verify against the harness source and re-run the cancel-before-start shim scenarios on any `agents` upgrade.
- **Review-qualified finding identity** is displayed (`<judgeRunId>#JF-nn` in the paid revision confirmation) but not persisted: closure items, open items and revision notes still record bare `JF-nn`. No ID schema migration.
- **Start deployment and billing route:** since `c8d3802` (ADR-61) Writer, Judge and Revision runs record the admitting Worker version and execution configuration at start, and since `f4d29b8` Think requests do too (both also record the version at settlement). Since `16e88bf` runs also record the configured billing route (configuration, not attestation of the route that billed a request) and refusals record their terminal Worker version.
- **Container timeout classification:** corrected in `16e88bf`: a timed-out image inspection or manifest read is reported as a timeout, not as a mismatch or "no container available".
- **Task roles** are not inherited by revision, closure or independent re-review (unchanged). **Finding-level partial validation** is not implemented (fail-closed per file). **Tracked development credentials** remain deferred.
- Not ready for real clinical data or production use (readiness disposition); ADR-52 readiness items above still apply.

## Prebuilt agent images (accepted 2026-12-03)
- The Writer and Judge images are not base-identical to the managed route (package list only; Debian packages unpinned). `skillsMatch` trusts the baked manifest and does not hash installed files; the deployed `/diag/skills` listing is the role-isolation evidence.
- A changed image map is registered only by a deploy with the container rollout. `mode:echo` does not register it and runs are refused fail-closed. [ADR-55](decisions/adr-055-prebuilt-writer-and-judge-images-owner-acceptance-2026-12-03.md)
- The probe's `docx` line is cosmetic. The first smoke script's four FAILs were a wrong evidence route, not a defect.


## Agent-authored Skills

- Luna drafting, exact approval, native reuse and answer quality passed on one synthetic live task. Comparative learning effectiveness and performance on unseen clinical tasks remain unmeasured. [Live result](experiments/agent-authored-skills-live-results.md)
- Approved Skills are scoped to the case under the existing two-slot workspace limit. Review uses the shared Studio owner role, and confidentiality relies on source isolation and human review. Cross-case publication and company-wide, project-wide or personal knowledge management are future work. Broader CRA knowledge, company SOP integration and independent evaluation on unseen clinical tasks remain open. [Roadmap](architecture.md#roadmap)

## CRA Clinical Skills

The accepted monitoring and issue-management Skills cover general CRA methods for synthetic evaluation. Company-specific procedures require review of the applicable controlled sources. SIM-ORCHARD passed brief, Writer, document production and clinical content on owner review. Its Think review failed because Think did not re-open the registered evidence. Catalog-path guidance and same-turn proposal state are locally exercised only. Live review accuracy, native Word edit-and-save of the produced letter and performance on unseen tasks remain unverified. [Research register](research/cra-knowledge-integration.md) · [SIM-ORCHARD closure](experiments/cra-monitoring-sim-orchard-results.md)

## Company knowledge

In Studio, company procedures enter Mira only as registered case sources (ADR-37). (Product: the organization's Company Knowledge library exists on `slice-2`, ADR-68; see [Company Knowledge](features/company-knowledge.md).) SIM-KESTREL uses fictional documents only. The pinned DOCX reader is expected to omit content-control checkbox states, so Think cannot verify checkbox selections from text reads. Document production outputs DOCX only. XLSX Working Files stay in Think's handoff until ADR-39 is implemented. [SIM-KESTREL procedure](experiments/sim-kestrel-owner-test.md)

## Timeline demonstrations

The first live Timeline run on short synthetic TXT and MD sources staged a workbook and then hit the input cap. The recovered workbook had a study-versus-site scope ambiguity. The engineering confirmation on the same case exercised successful artifact delivery and opened the workbook in Excel. Local licensing blocked an edit-and-save check. Partial publication after a known pre-dispatch capacity refusal is locally exercised. Unclassified failures still withhold the workbook. [First live result](experiments/think-timeline-first-live-results.md) · [Engineering confirmation](experiments/think-timeline-engineering-confirmation.md)

## Foundation closure (owner acceptance 2026-11-27)

The owner accepted the deployed integration results (ADR-14, commit `7d013d0`). The table preserves the specialist foundation's scope and limitations at closure. Its setup-snapshot and cold-start observations concern the optional Claude Code Harness. The Think reader now uses a prebuilt image. Evaluation baselines (`gate2-baseline`, `runs/judge-eval`, `runs/rev-eval`, the protected blind case) and existing Studio functionality are preserved.

| # | Limitation | Evidence | Impact | Disposition |
|---|---|---|---|---|
| 1 | **Delayed detection of container loss during initialization.** A container stopped while the run is still initializing leaves the run `staging` (reservation held, guard ticking) until the 20-minute stage deadline, then it ends `not_started` with the ledger settled at $0. A container lost while RUNNING is classified `lost` (spend uncertain, operator reconciliation) but was never reproduced on a real container. | ADR-14, integration test I2 (elapsed 1206 s) | up to 20 minutes of a stuck-looking run and a held reservation; bounded, no spend or integrity defect | **Deferred to a future runtime-improvement milestone.** Do not shorten the stage deadline or add container-loss heuristics without evidence. |
| 2 | **Word pagination differences and defects.** LibreOffice previews (labelled as such) do not show Word layout. The original S01 draft renders 2 pages in LibreOffice and 3 in Word with a nearly empty page 2; the revision shifted but did not remove that defect. Word pagination is observable only by a human in Word. | ADR-9, ADR-12 | forms with fixed page capacity can overflow in Word unnoticed by every automated step | open; the Judge reports it as "not observable"; fix only with a Word-fidelity method or per-form capacity rules |
| 3 | **Live-provider cancellation and gateway-side spending limits are UNVERIFIED.** Abort and the deadline stop are requests; the escalation container stop is untested live; AI Gateway spend limits and `byok_only` were never exercised. Budgets are estimates priced from the session log, not provider billing; the Anthropic credit balance is the only hard cap. Container compute is not in the ledger. | ADR-5, ADR-10, ADR-13, ADR-14 | an in-flight provider request can overshoot a per-run estimate | open; never claimed as verified |
| 4 | **Container initialization latency.** Cold setup 66-172 s per run (apt, pip, npm, Skills); seeding from a setup snapshot (2-14 s, one 131 s outlier) relies on harness internals and is off by default. | ADR-8, ADR-9 | the dominant share of a short run's wall time | open; a custom image and a supported snapshot mechanism are deferred; utilities should avoid a container where a lighter path suffices (see `phase2-proposal.md`) |
| 5 | **Limited verification for unsupported document structures.** Deterministic verification covers DOCX against its template; forms without content controls, nested tables, XLSX, PDF and Markdown deliverables report `limited` or `not performed`. Verification is structure, never meaning. | ADR-13, `verify-docx.py` | protected fields in plain-table forms are not machine-checkable | open; Studio labels it; a general engine is explicitly out of scope |
| 6 | **Single-tenant development authentication.** One shared Studio token (browser) and one admin token; no per-user identity, roles or audit by person; no token rate limiting; the synthetic-data acknowledgement is a record, not a control; uploads are size/name checked, not content-type validated. | ADR-10, review report | acceptable for the private synthetic development environment only | open; Cloudflare Access or per-user authentication is required before broader CRA testing or any non-synthetic data |
| 7 | **Limited clinical evaluation coverage.** One synthetic study family (COMET), one scenario (S01) run through Writer, Judge and Revision, one paid run each; the study is exposed to development (not held-out); no real CRA review of output quality; Judge reliability unproven (two known defects found, one case). | ADR-9, ADR-11, ADR-12 | evidence of usefulness, not of reliability or generality | addressed by the Phase 2 evaluation design (new cases, held-out set, CRA review) |

Other carried items (from the review and ADRs, unchanged): Studio case list capped at 200 R2 index objects; the DO end path is verified by echo containers and unit/shim tests but not by a paid run after the remediation; a Judge setup differs from the writer's (seeding would not apply); `runs/` evidence is git-ignored (local only); no per-run compute-cost accounting.

## Historical E1 routing limits
- **Workspace tool exposure in E1.** The original v0 profile exposed read and mutation tools on the agent's own virtual workspace in 4 of 40 requests. The later private workspace gives Think only scoped, allowlisted read access for case sources.
- **Think's v0 routing configuration is not tuned:** default 256 output-token limit truncated replies, step budget too tight; routing accuracy 60% on the development set (`docs/experiments/e1-report.md`).
- **Think agent state is not purged by the case-purge route** (the E1 cases' Think transcripts remain in the dev environment).
- **A new deployment can take up to about a minute to serve every request;** status read immediately after a deploy may show the previous configuration (the mode scripts now re-check for up to two minutes).


## Added by the Luna route (2026-11-28; ADR-21)

The tested Responses path is Cloudflare runtime verified and paid model verified by the three-request smoke (ADR-23). Live cancellation, eviction, retention terms and behaviour beyond this synthetic sample remain unverified.
- **Credential-source audit.** The owner confirmed the configured `default` OpenAI BYOK alias and provider-only setting. The observed Gateway log omitted credential source and alias. Programmatic metadata reads returned HTTP 403. No repeat smoke is required.
- **Emergency shutdown.** The shutdown sequence was locally exercised. The emergency deployment path remains unexercised. Runtime shutdown verification does not settle in-flight spend.
- **Routing acceptance remains open.** Independent E1-L lookup correctness was 16/18, below the 90% gate. Follow-up wording is locally exercised only. Held-out behaviour and any reduction in five-call turns require a fresh independent confirmation.
- **List-price estimates, not billing:** prices come from OpenAI's model page read 2026-11-28 (Standard processing, input up to 272K tokens). Input above that is unknown spend; Batch/Flex/Fast are never requested and the boundary refuses a service tier. The owner-inspected Gateway record confirmed cache-read and cache-write pricing for one call. Provider invoice reconciliation remains unverified.
- **`strict` function schemas are off** (an optional field in `startUtility` cannot be expressed in strict mode); Mira's closed zod validation and `authorizeAction` are the gate.
- **The boundary depends on SDK internals:** `createAI` calling `binding.fetch("https://workers-binding.ai/ai-gateway/gateways/<id>/openai/v1/responses")` and Think calling `getAIBinding()` for string models. Re-run `npm run test:think-rt` and `npm run test:luna-compat` after any `agents`, `@cloudflare/think`, `ai` or `@ai-sdk/openai` change.
- **Windows development:** a real Python 3 is required (`python3` may be the Store stub); LF-pinned paths are enforced by `.gitattributes`, a pre-existing Windows checkout needs its tracked files refreshed once (see `docs/development.md`). historical `runs/` evidence is tracked (except `runs/sim-wren/`) and byte-protected with `-text`; untracked evidence must be copied byte-for-byte, and `npm run verify:e1-evidence` proves the E1 copy.

## Open Phase 2 items
- **Approval execution is disabled** (P2-05 open): approvals are not yet bound to immutable source versions, actor, expiry and execution identity. Required before any execution-capable Think test.
- **Shared Studio trust domain and Think state retention** (P2-09): no per-actor access; purge does not clear Think messages/approvals; the case list now hides internal ledgers.
- **Legacy deterministic Timeline utility.** Study separation refuses mixed studies. Quote grounding is syntactic and document-level metadata is ungrounded. The utility lacks span/hash references and staged verification, paired settlement and download re-hashing used by the later Think artifact flow.

## Added by the SIM-KESTREL remediation (2026-12-01; ADR-40)

All three changes are locally exercised in the real Think SDK test worker, including full-reply retrieval from an echo-mode worker over the same persisted state. None is deployed or live verified.
- **Read serialization is per Durable Object instance.** The lane is in memory and lives as long as the turn. Queued reads run one after another, so many parallel reads in one step can use more of the turn deadline. Queued reads wake and are refused, uncharged, on cancellation, deadline or reader closure. Deadline wake-up, explicit closure, reader self-closure and cancellation are locally exercised (ADR-42).
- **Follow-up context still truncates.** The next workspace turn receives at most 4,000 characters of the previous reply. Only the Studio retrieval route returns the complete text.
- **Scope classification is lexical.** A source counts as cited only when the brief names its registered name, `source-NN.txt` path or `document-NN` identifier. Paraphrased references are not detected. Only template-only proposals are refused. Whether the selected originals are sufficient remains the agent's and the owner's judgement.
- **Model-level SIM-KESTREL deficiencies are not addressed by platform changes.** Merged deviations, cross-applied awareness dates and missing deadline calculations need separate evaluation on the recovered full response.
- **Same-batch inspection depends on the pinned SDK's call ordering.** `proposeDocument` yields briefly and then waits for inspection calls already registered by `beforeToolCall`. Both orders are locally exercised with the pinned SDK. A sibling call that starts later than that yield would be missed. Re-run the batch tests after any `ai` or `@cloudflare/think` change.
- **Reader outcomes are classified by the reader (ADR-43, ADR-44).** Only refusals before the reader's execution boundary (its first side effect) are uncharged, whichever check raises them. A read call that fails in transport or does not answer by the deadline is charged as uncertain and closes the turn's lane, so a transient transport failure ends original reading for that turn. The fake reader in the Think tests mirrors the real classification, which is verified separately under the shim (`scripts/test-original-reader.mjs`, run directly).
- **The Writer-start scope check is lexical and needs the proposing turn's record (ADR-42).** Without that record, or when the lookup fails, Writer start is refused (`evidence_scope_unverified`, ADR-43); there is no weaker fallback. It counts every inspection recorded in the proposing turn, including reads after the proposal was saved. Once deployed, earlier template-only proposals whose briefs cite evidence, including SIM-KESTREL `9f0faf78…`, are expected to be refused at Writer start until the owner replaces them.
- **Sol verification.** The company smoke exercised Sol through Unified Billing and settled measured spend. The turn failed at Mira's former 32,000 input estimate ceiling. The revised 128,000 standard Sol ceiling has local synthetic verification. With the $2.00 reservation, a turn can exhaust its dollar allowance before 16 steps. Admission projects the next call from serialized request length and retains provider-reported usage for settlement, so actual spend can exceed the estimate. [ADR-75](decisions/adr-075-sol-standard-workspace-context.md)
- **The case budget is set per deployment (ADR-46).** `MIRA_BUDGET_TASK_USD` defaults to $2.00. The Product presets accept an explicit `--writer-case-usd` to set the shared ceiling. The Sol smoke value is $6.00, which leaves $2.00 for the Writer after protecting $4.00 for Think. [ADR-74 follow-up](decisions/adr-074-company-unified-billing-and-explicit-think-model.md#company-smoke-follow-up-2026-12-07)
  - **Sol at $2.00:** the first request reserves the whole budget, the second request is refused, and no Writer can start.
  - **Luna at $2.00:** one $1.00 Writer and one $0.80 Writer.
  - **For a comparison:** `TASK_USD` must be set identically for the Think and Writer deployments of each arm. Doing so is an owner decision.
- **Comparison coverage gaps (ADR-45, ADR-46).**
  - **Fixed model:** that a run keeps one model throughout rests on the `admitInvocation` model check and code review of the turn check. A pending Sol run under a Luna redeploy is not exercised; recovery is exercised only for a settled run.
  - **Studio:** the multi-proposal Studio card is reviewed statically, not in a browser.
  - **Legacy Writer runs:** the fallback for runs without `productionProposalId` is unchanged and not separately exercised.
  - **SIM-KESTREL digest:** it was recomputed once against git-ignored evidence, not by a committed regression.
  - **Prompt change:** the `proposeDocument` description now states the up-to-three capability. This is a general capability statement and names no task.
- **Task A evidence is exploratory (ADR-47).** One synthetic benchmark, one first attempt per arm, two independent evaluations that disagree on S1-03 and A-false. The answer key has no independent CRA validation, and human correction time was not measured. Do not generalize the scores.
- **Writers receive a subset of the evidence (ADR-47, P0-A).** A proposal carries at most eight files. Conclusions Think drew from withheld records reach the Writer only as brief text, and Task A drafts stated that such records were "not supplied". No post-production semantic review checks drafts against the sources (P0-B). **S3 (implemented locally, not deployed):** user designation and a 40-file / 100 MiB staged set; see [S3 §9](research/s3-direct-evidence-plan.md#9-implementation-record-2026-12-03-local-only).
- **The original user request does not reach the Writer or the Judge (ADR-48, proposed).** Both see only Think's brief, plus the platform wrapper and the Writer's instructions. A request snapshot has no information layer: every case file is booked, and user evidence cannot be told apart from SOPs or registers. **S3 (implemented locally, not deployed):** the Writer now receives `request.md` as context; the Judge still does not.
- **Writer verification uses one template per run (confirmed 2026-12-01; design deferred).** With two DOCX templates in one Writer run, every output is verified against the first template, so a correct output can fail the hard footer check (Task A Luna handoff). The original report stays as recorded; revalidate offline against the correct template. The fix is deferred to an explicit per-deliverable output and template contract. **S3 (implemented locally, not deployed):** per-output template binding replaces the first-template fallback.
- **Production proposals per turn (ADR-45).** At most three per turn and twelve usable per case. Archiving beyond twelve records one archived proposal per run; with the case request limit (two in Studio; ten in Product conversations, where the $0.30 money ceiling usually binds first) it is effectively unreachable. Writer runs start one owner confirmation at a time; there is no combined multi-output Writer run.
- **Studio paths with empty segments return 404 (ADR-42),** including a trailing `/`. The Studio client does not use such paths.
- **Refusals are visible in tool output, not in a separate count.** Studio activity marks reads refused before execution and reader failures both as failed. The executed count is the number of `think_reader` rows.

## Added by S3 (2026-12-03; local only, not deployed)

[S3 implementation record](research/s3-direct-evidence-plan.md#9-implementation-record-2026-12-03-local-only).
- **The owner-direct paid confirmation is not digest-bound.** It shows the output plan as display text only (owner decision: deferred, recorded as an unresolved authorization limitation).
- **Blocking conflicts are model-reported.** A production run is `blocked` only when the Writer writes `blocking-conflicts.md`; an overlooked conflict is not detected.
- **A `request.md` orphan is possible** if the proposal save fails after the request is written. It is inert, under the case prefix and deleted with the case; it is not evidence of execution.
- **The case role `reference` counts as non-template evidence** in the evidence-scope rule, as before S3.
- **Inferred bindings are not exact.** Owner-direct with one template and no declared outputs, and revisions resolved at revision time, verify every DOCX against that one template and are labelled INFERRED.
- **Template-less DOCX outputs are not validated.** A DOCX declared with no template is marked not-applicable and the verification summary is `limited`.
- **The reservation audit is a plan.** It records what was authorized at reservation; staging is shown separately as a correspondence with DocumentAgent's staged inputs.
- **Verified with scripted turns only.** Live Think and real Writer behaviour need the separately approved paid validation.

## Product Foundation Slice 1 closure corrections (2026-12-04; local only, not deployed; ADR-63)

[Closure corrections report](research/product-foundation-slice-1-closure-corrections-2026-12-04.md).

- **Organization-level PM designation is disabled.** A project whose only PM becomes unavailable cannot be recovered in Slice 1. Removing the sole active PM is refused. Recovery needs a separately authorized procedure.
- **Revocation is not retroactive.** Authorization is decided synchronously in the OrganizationStore, but cross-object RPC and container I/O are not serialized with it.
  - Content delivered before the decision is not withdrawn.
  - Bytes already staged in a container are not recalled.
  - A running Writer is cancelled by the guard within one tick (≤ 15 s).
  - Think turns cannot be cancelled; they are refused at staging.
- **A plain user abort whose RPC fails is not persisted.** The user can retry. Deletion and revocation are persisted.
- **The Writer agent compares only runtime and model** with the admitted settings. Other contract settings are bound at admission by digest and by the quiescence check. *(Superseded by ADR-64: the complete settings are compared.)*
- **The Think staged-use record is not covered by a test.** The Writer and Reader call sites are. *(Superseded by ADR-64: covered by `scripts/think-rt/product-staging.test.mjs`.)*
- **DOCX visibility** models `vanish` through direct properties, styles (`basedOn`) and `docDefaults`. Colour, size, `webHidden` and similar hiding methods are not modelled.
- **Required-content evidence checks citations against approved sources only.** Whether a cited file supports the value is for human review.
- **The pre-deployment compatibility check runs only in `scripts/mode.mjs`.** It is not exercised against a live environment.
  - An environment running `f4d29b8` or `16e88bf` Product code reports no persisted schema, so the script refuses to change it.
  - The Dashboard, Wrangler and CI paths are not checked.

## Product Foundation Slice 1 residual contract corrections (2026-12-04; local only, not deployed; ADR-64)

[Residual corrections report](research/product-foundation-slice-1-residual-corrections-2026-12-04.md).

- **Revocation is still not retroactive.**
  - Bytes already staged in a container are not recalled.
  - A Think turn past staging is not cancelled.
  - The read audit of a reading withheld after the parser ran remains, because the parser did read the source.
- **Fail-closed authorization in the Writer guard takes up to 4 unanswered passes** (about 1 minute). The bounds limit our waiting; they do not cancel the remote call.
- **The execution generation (`exec_gen`) covers loss of `execution.approve`.** Other access reductions use the existing permanent conversation lock.
- **Admitted settings from code without ADR-64 are refused as a mismatch** (fail closed), including during a mixed-version deployment window.
- **DOCX toggle semantics are conservative.** `vanish` specified at two or more style levels, or over a hidden default, is uncertain, so some visible text is reported instead of read.
- **Think reconciliation applies the experiment ledger, then the case ledger.** An interruption leaves one applied until the next `flushSettlements` resumes the persisted decision.
- **The preflight target binding is not exercised against a live environment.**
  - It needs `wrangler deployments status --env dev --json` and a status endpoint that reports the version.
  - The Dashboard, `wrangler rollback` and CI remain procedure-only.
  - Once schema 5 is persisted, schema-4 code is refused as a rollback target.
- **The Product Think staging tests use a test-only organization stand-in.** Real Think against a real OrganizationStore runs only in a deployment.
- **E1 evidence checks fail in a CRLF working copy.**
  - `runs/` is not pinned to LF in `.gitattributes`. The committed evidence is intact.
  - `verify:e1-evidence` and `test:e1-preservation` need an LF checkout of `runs/`.

## Product Foundation Slice 1 simplification-first corrections (2026-12-05; local only, not deployed; ADR-65)

[Simplification corrections report](research/product-foundation-slice-1-simplification-corrections-2026-12-05.md).

- **Users cannot cancel a Writer during preparation (staging) or finalization (collection).** Those intervals end by themselves (the staging deadline, collection) or through system cancellation.
- **Invalid text in a Product source fails Think staging.** It is no longer marked unreadable in the catalog beforehand, because the snapshot does not read Product bytes.
- **A draft published before an execution-approval withdrawal stays published** (not retroactive). Publication after the withdrawal is refused.
- **Known Think spend cannot be corrected by an operator.** If a measured amount were itself wrong, that needs a separately authorized procedure.
- **A target without a Product isolation level needs the owner's explicit `--no-product-data` assertion.** The script cannot verify the assertion.
- **Product echo runs may run without a prebuilt image** (the contract states `image: null`). Paid Product runs cannot.
- *(Supersedes the ADR-64 note that admitted settings from code without ADR-64 are refused: still true, and now also for the image.)*

## Product Foundation Slice 1 final PF-03 corrections (2026-12-05; local only, not deployed; ADR-66)

[Final PF-03 corrections report](research/product-foundation-slice-1-final-pf03-corrections-2026-12-05.md).

- **In a Product conversation Think cannot inspect, read or revise a Writer draft.** It sees the production status only. The user reviews drafts in the Product document view; a revision is a new brief without the earlier draft.
- **Blocked-result text in one response is decided at one point.** A revocation after that point applies from the next response.

## Completing the PF-03 simplification (2026-12-05; local only, not deployed; ADR-67)

[Complete PF-03 report](research/product-foundation-slice-1-complete-pf03-2026-12-05.md).
- **A conversation view whose access is withdrawn before its final decision returns only the denial,** including history and sources that were already loaded. A withdrawal after the decision applies from the next response.
- **Product Think's production status is classified from the run record and the output's object metadata.** Result content is not loaded.

## Slice 2 increment 1: Company Knowledge (2026-12-05; branch `slice-2`, local only, ADR-68)

- **No content search or automatic applicability matching.** Mira finds company documents by their metadata (ADR-70); applicability is a stated text, and the agents interpret it.
- **Company documents do not reach a Product Judge yet.** The human formal review workflow exists (ADR-69); Judge-assisted review is sequenced after knowledge discovery and the Follow-up Letter quality comparison.
- **Connected versions never change.** A new SOP version does not update a version a conversation already uses; Mira can connect the new version alongside it (ADR-70), and earlier turns and proposals keep theirs.
- **The local preview is not Cloudflare.** It uses in-memory storage and local identities, and Think and the Writer are unavailable. It is for browsing and workflow checks only.

## Slice 2 increment 2: formal review requests (2026-12-05; branch `slice-2`, local only, ADR-69)

- **Review is human only so far.** No Judge findings, Evidence Inspector, revision or re-review are attached to a request yet.
- **Approval is not release.** No release, issuance or transmission step exists. An approved version's notice says it is formally approved and not released, issued or transmitted (ADR-69 decision 2a); its export file name keeps the `DRAFT - ` prefix.
- **No approval withdrawal or reopening.** An approved version cannot receive a new ordinary review request; issues found after approval need a new version until a withdrawal or reopening workflow is decided (ADR-69 decision 2b).
- **Queues have no reviewer assignment or paging.** Any Reviewer/QA who can read a version may decide it; a queue shows at most 200 requests, open ones first.
- **No notifications.** Requests appear in My Workspace and the project's Reviews tab only.
- **Approval does not prove completeness.** It records a Reviewer/QA decision on one exact version, not a verification that the document is complete or correct.
- **Verification status.** The review workflow is independently verified at `73be49c` (PASS: pending visibility, approval status consistency, approved-version restriction, synthetic DOCX preview). Company Knowledge's stale-picker and date corrections are independently verified. Owner browser acceptance and deployed Product acceptance remain open; nothing is deployed.

## Slice 2: agent-driven knowledge discovery (2026-12-05; branch `slice-2`, local only, ADR-70)

- **One real-model run, not formally scored.** The company smoke tests and SIM-WREN Round 1 exercised discovery, opening, reading and proposal with live GPT-6.2 Sol. In Round 1 the owner observed automatic project-scoped source discovery and selection. Formal rubric scoring of source choice, applicability and versions is incomplete. The source trail of that run is not yet recorded from the owner's Product view, and one run does not establish reliability. [Round 1 record](experiments/sim-wren-eval-1-results.md)
- **SIM-WREN Round 1 open findings (2026-12-07).** The draft-assessment text check reported visible content as not found in six groups, one of them a verbatim false negative. Writer content completeness and DOCX table and line-break layout are also open. None is corrected. [Detail](experiments/sim-wren-eval-1-results.md#8-confirmed-improvement-opportunities-recorded-not-implemented)
- **Scope: Project documents and Company Knowledge.** Institution Knowledge, operational records (contact logs, tasks, issues) and Mira's own drafts are not discoverable. Legitimately issued Mira documents must be registered again to become project knowledge (lifecycle integration deferred).
- **Metadata search by default.** `findDocuments` matches words in titles, file names, kinds, sites, applicability and change notes. At most 40 results per search. In company-test, Knowledge RAG adds registry-validated hybrid hits to every query ([ADR-88](decisions/adr-088-knowledge-rag-default-on-in-development-and-testing.md)). Index cleanup of retired or deleted versions is deferred (the registry filters them out). Indexing failures appear only in `node scripts/knowledge-index.mjs status`. CRA effectiveness is to be observed in use. [Implementation and evaluation](research/knowledge-rag-integration-plan.md)
- **Per-turn limits.** A turn opens at most 8 text sources (16,000 bytes) and 16 model steps (standard profile); originals use the Reader's per-turn read limit. Broad tasks may need a follow-up message.
- **Up to ten requests per conversation, bounded by money first.** A product conversation and its evaluation run allow ten Think requests (owner, 2026-12-05; Studio keeps two), but the $0.10 per-request reservation and the $0.30 conversation and evaluation-run ceilings are unchanged, so ten are reached only while turns cost about $0.02 or less; otherwise a request is refused for budget. The Writer budget still sets aside two requests' worth of Think reservation per case (`THINK_REQUESTS_PER_CASE`); later Think requests compete with Writer spending for the remaining case budget.
- **60 connected versions per conversation.** At the limit Mira is told it cannot connect more; nothing is replaced. A new conversation starts empty.
- **The lock covers every connected source.** Losing access to any document Mira opened locks the conversation, as for selected ones (policy unchanged; to be judged from owner and CRA feedback).
- **Audit-retry residual not independently closed.** A failed staging record now forces a retry to stage and record again (corrected after `f646a2a`, developer verified); its independent closure is required before operational use with blinded clinical material.
- **A user cannot add a document to a running conversation directly.** They ask Mira, which opens it.
- **Draft sharing is conservatively restricted (ADR-70 P1).** A draft keeps the site and blinding restrictions of every source connected when its brief was saved, not only the Writer files. A conversation that opened another site's document yields drafts that cannot be shared; one that opened a blinded document yields blinded drafts. Draft sharing is outside the private synthetic evaluation unless its sharing contract is independently verified.

<a id="evidence-references-and-citations-2026-12-10-local-develop-offline-only-adr-85"></a>

## Evidence references and citations (ADR-85)

- **Live synthetic sample.** All seven distinct references cited during the `nf-live-3` Sol continuation resolved. The inspected deadline, protocol and correspondence claims were grounded and quote fidelity was observed. Broader citation quality, including human-decision labels, remains unevaluated. [Run results](experiments/nf-live-3-results.md#arm-a-continuation-2026-12-10)
- **Excerpt latency is unmeasured.** Each opened citation re-reads the original in a one-shot Reader container, with no cache. Container start-up may take seconds. Measure in a real container before adding caching. The local preview uses the Product DOCX text view as a labelled stand-in Reader.
- **Earlier replies are not upgraded.** References exist only for readings after this change. Turn-local `source-XX-part-NN.txt` names in earlier or later replies show as unavailable.
- **Location is the Reader's string.** "Page 4" or "Body blocks 3–end" is shown as recorded, in English. Opening the original does not jump to the location.
- **A changed Reader can disagree with history.** If the Reader's output for the same selection changes, the panel says the new extraction differs and shows the new text. The historical text is not stored, only its digest.
- **Attribution is labels only (G6).** No separate structure for interpretation, calculation, user statements or human decisions.
- **A brief's evidence must be among its files.** A required item cannot cite a document the Writer will not receive.

## Native Foundation carry-forward issues (2026-12-10)

The milestone is accepted for progression. Working-memory writes were exercised, with their independent effect unverified. Compaction, session search and specialist delegation remain unverified. These are accepted limits. The issues below belong to existing workstreams and have no separate corrective cycle. [ADR-87](decisions/adr-087-native-foundation-acceptance-and-knowledge-rag-planning.md)

| Workstream | Observed issue |
| --- | --- |
| Product frontend and conversation presentation | Turn 6 supplied a Markdown deadline table. Product displayed its pipe syntax and emphasis markers as text while rendering inline citation chips. |
| Conversation and source intake | The 4,000-character message limit prevented sending the full synthetic email thread. Its 9,540-byte Markdown copy also exceeded the 6,144-byte direct-text source limit. The approved DOCX replacement reached Original Reader. |
| Conversation continuity | When nf-live-2 turn 2 failed, the user's clarification and that turn's memory write were excluded by the settled, answered eligibility rule. Later replies lacked the clarification, and the user received no specific restatement cue. |
| Source reading and evidence attribution | Three direct `read` events were unsuccessful in the Sol continuation. Direct Markdown evidence was attributed by file and line, outside the `ev-` references assigned to successful original selections. |
| Deployment and evaluation operations | The original Sol conversation kept the $2.00 default and refused turn 2 after a nonzero first-turn cost. The continuation passed with the $4.00 override checked from deployed status before the first paid request. Keep `budget.perCaseUsd` in the effective deployment checks. |

[nf-live-2 assessment](experiments/nf-live-2-assessment-and-sol-plan.md) · [nf-live-3 results](experiments/nf-live-3-results.md)

## Knowledge RAG ingestion latency (observed in kr-sol-1 Gate 2, 2026-12-10, company-test)

**This is an operational limitation of AI Search ingestion.** The sequential ingestion used in kr-sol-1 is acceptable for this one finite evaluation. It is not the intended production ingestion architecture. [Evidence and run record](experiments/kr-sol-1-execution.md#gate-2-outcome-2026-12-10)

- **Observed in Gate 2.**
  - 18 synthetic fixtures, 638,609 bytes in total, 1,309 to 137,591 bytes each.
  - Each item took about 5 to 8 minutes from upload to indexing, regardless of size: a 2.6 KB item took as long as a 137 KB one.
  - Uploaded one at a time with polling, 5 items took about 38 minutes, including a stop caused by a script defect.
  - The owner uploaded the other 13 at once through the dashboard (11:11:25–27). The service processed up to 10 concurrently, queued the rest, and finished all 13 by 11:20:40: about 9.3 minutes.
- **Rate limits are routine and the service recovers on its own.**
  - 6 of 18 items logged `vectorize_rate_limited`: K02, plus 5 of the 13 concurrent dashboard items.
  - Every one completed without a client retry; K02 also received the evaluation's one authorized retry.
  - A client that treats the first error state as final, or reads it straight after a retry, can report a failure that the service is still recovering from.
- **Direction for future Knowledge ingestion (not implemented or benchmarked).**
  - Asynchronous registration.
  - Bounded concurrent indexing, with per-item status and per-item recovery.
  - Metadata discovery and Original Reader access that stay available whether or not indexing has finished.

## kr-sol-1 assessment limitations (2026-12-10)

- **Mixed candidate.** The smoke, A1 and the first half of B1 ran on `8db32d4`; the rest ran on `1bba1e5`, a change to request admission only. Two refused questions were re-asked in fresh conversations. [Assessment](experiments/kr-sol-1-execution.md#assessment-and-closure-2026-12-10)
- **Unresolved test failure.** One unidentified failure in `scripts/think-rt/workspace.test.mjs` after the admission change. Not investigated; Timeline deadline errors appeared in its output.
- **Citation capture.** Text files read with `read` produce inline references, not resolvable `[ev-]` citations (Q05, and the register in Q11).

## Project Intelligence and collaboration on company-test (2026-12-11)

See the [release readiness summary](release-readiness-pilot4.md) for verification status.
- Multi-user Q&A and review flows (recipients, reviewers, confirmers) are verified only in Product tests; the company-test project has one member.
- My Actions is not browser-checked.
- Automatic organization is imperfect by design (categories sometimes empty; a summary once added a word the note did not say); metadata is editable.
- Holiday calendars come from a third-party public source (date.nager.at; country and year only) and are loaded on demand; a year not loaded shows "달력 미확인".
- Speaker separation is unreliable on synthetic voices; speakers are corrected per segment.
- Formal review of a draft cannot be approved by its requester; review-stage dates were not exercised live.
- Production: deployed with `v2.0.0-pilot.5` on 2026-12-12 (schema 7 → 18, container lifecycle fixes included). Since `v2.0.0-pilot.8` (2026-12-13) all six capabilities are on in Production too, audio included ([release record](release-pilot6.md)). In Production an unknown-cost utility or transcription run blocks new Think turns until `utility-recovery`, and the Production search index keeps retired and deleted versions; AI Search usage is billed outside the ledger.

