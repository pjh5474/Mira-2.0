# Clinical Utilities (product capability, owner direction 2026-11-27)

Status: **product requirement and roadmap only.** Nothing here is implemented, and nothing here authorizes paid model calls, real clinical data, or interrupting the current foundation acceptance. Each increment needs its own authorization, a measured problem, and synthetic data first.

## 1. Position
Mira has four capabilities: **Document Intelligence** (complex, evidence-heavy documents such as S01), **Project Intelligence** (study/site context and sources), **Workflow Intelligence** (monitoring, issues, follow-up, communication) and **Clinical Utilities**: small, frequent CRA tasks with direct everyday value (a visit checklist, a contact list, "which Protocol version applied on 2032-06-14 at site X"). Utilities are not a lesser product: they are where a CRA meets Mira daily, they build trust in the evidence discipline, and they exercise the same shared services as the large workflows.

## 2. Architecture rules
1. **No per-utility agent, no document-specific pipeline.** A utility is a *utility specification*: task Skill + source requirements + output specification + deterministic checks + evaluation set. New utilities are added as files and context, not code (same rule as CLAUDE.md: Skills and context are the extension mechanism).
2. **Execution tiers, cheapest sufficient first:**
   - *Deterministic tools* for calculation and transformation: visit windows, business-day deadlines, date ordering and effective-version lookup from extracted dates, XLSX/DOCX assembly, deduplication.
   - *Lightweight model* for extraction and classification with evidence: document type, dates and their roles, contact fields, criteria segmentation. Candidates and locations only; never a consequential conclusion without the original source.
   - *Claude Code Document Agent* (existing Writer, Judge, Revision workflow) when a real document or complex file manipulation is the product (Study Quick Brief DOCX, filled institutional forms, multi-sheet XLSX).
   - *Think Project Agent* for request interpretation, utility selection, project-context retrieval and delegation. It is the router, not the worker.
3. **Two entry points, one specification:** direct invocation (a catalog entry with parameters, no language interpretation) and natural-language request (Think maps it to the same entry). A utility must be fully usable without Think.
4. **Shared services, built once** (these are the Source Intelligence milestone, not utility code): document extraction, document metadata, version and date information, source analysis caches. Every utility reads them; none keeps a private copy. Until they exist, the first increments run as Skills on the existing Studio workflow and re-read the sources each time (honest cost, no hidden cache).
5. **Reuse the quality loop:** utilities whose output a CRA may rely on go through Judge review and owner-selected revision exactly like S01; trivial deterministic outputs get deterministic verification only.

## 3. Evidence and clinical safety (applies to every utility)
- Every extracted value carries a **traceable source reference** (file, location, short quote) and a status: confirmed / interpretation / missing / conflicting.
- **Dates keep their roles and are never substituted:** document creation, registration, submission, receipt, approval, effective date, site-implementation date (plus event, awareness and report dates for workflow utilities). File names, file-system times, "FINAL", a PDF, or the presence of a notice never establish approval or effectiveness (research finding, see section 4). Applicable version is decided by the event date against effective and site-implementation dates, not by recency.
- **Protocol fidelity:** criteria, thresholds, units, exceptions and conditional relationships are preserved verbatim or structurally exact; no paraphrase that changes meaning; no merging of conditions; translation (Korean/English) is labelled and keeps the original text alongside.
- **Expose, never invent:** missing and conflicting information is a first-class output (a "needs confirmation" list), not an empty cell filled with a plausible value. A blank stays blank; zero is not "unknown".
- **Screening utilities are decision support.** They organize source criteria against information the CRA supplies; they never state that a subject is eligible or ineligible, and the output says so. No autonomous eligibility determination. Subject-level data is out of scope until the owner authorizes it; synthetic data only.
- Outputs are **editable** (XLSX, DOCX, others as appropriate), carry run and source identity, and label what was machine-extracted. Nothing is sent or submitted externally.

## 4. What the existing CRA domain research says (and does not)
Reviewed: `Mira_Clinical_Trial_Document_Analysis`, `Mira_CRA_Monitoring_Information_Flow`, `Mira_Project_Issue_Management_Analysis`, `Mira_CRA_Workflow_Procedure_Map` (and the inventories they summarize) from `ChatGPT/Mira`. These come from one real study folder's inventory (9,503 files, 15 sites, 1,724 IRB files; document bodies were NOT read) plus SOP/template analysis, so they ground the *shape* of the problems, not protocol content.
- **Version and date problems are real and large (Document Timeline).** 881 duplicate-name groups, 304 title groups with differing version/date clues, 84 IRB rows whose file name and package stage disagree, 5,533 rows with dates in file names whose meaning is unverified. Status clues (draft 693, submission candidate 574, notice/approval candidate 159, receipt candidate 14) are explicitly not proof. Approval, submission, receipt and effect are separate verifications; site application of a version comes from site-level IRB evidence, and Master versus Site ICF layers differ. Applicable-version lookup by event date is exactly the S01 reasoning (Protocol v1.0 vs v2.0 on 2032-06-14).
- **Contacts and site data live in known places (Contact Directory, Quick Brief):** `00. Contact details`, `04. Investigator & Site` (467 files: qualification, training, delegation), PM folder (PMP/R&R, handover). Their contents are unread; field requirements are hypotheses to confirm with CRAs.
- **Protocol/CRF live in `03. Study Document` (Protocol 12, CRF 9 files):** the research did not read them, so Screening Checklist and Schedule of Assessments requirements are NOT yet grounded in real protocol structure; they need a protocol-content review with an experienced CRA before specification.
- **Workflow research supports the monitoring utilities:** visit report -> follow-up letter / deviation log -> IRB report / CAPA -> next visit follow-through; plan versus actual and decision versus action must stay separate; there is no persistent shared event id across the four company forms, so cross-document discrepancy and action tracking cannot rely on a key and must expose that. Issue management (Issue Log, levels, approval deadlines of 10/15 business days, PM-owned closure) defines what an open-issue summary and a CAPA/follow-up tracker must show and which deadlines are deterministic business-day calculations.
- **Open questions the research already lists for experienced CRAs** (document status authority, old/new version pairs, who decides unconfirmed items) are prerequisites for the utilities, not details.

## 5. Candidate catalog (all documented; none built)
| Group | Utility | Tier(s) | Main output | Needs |
|---|---|---|---|---|
| Document | Document inventory and metadata | light extraction + deterministic | XLSX register | Source Intelligence metadata |
| Document | **Document Timeline** (registration, submission, approval, effective, site implementation) | extraction + deterministic | XLSX timeline per document and site | metadata, version info |
| Document | Version history; applicable-version lookup (study, site, event date) | deterministic over timeline | XLSX/answer with sources | Document Timeline |
| Document | Amendment summary and impact analysis | Claude Code (reads both versions) | DOCX/XLSX comparison | version pair, Domain Intelligence |
| Document | Missing-document identification | deterministic against a required-document list | XLSX gap list | study document plan (company/institution Skills) |
| Protocol | **Screening Checklist** (I/E criteria) | extraction + Claude Code | editable XLSX/DOCX checklist, decision support only | protocol text |
| Protocol | **Schedule of Assessments** extraction | extraction + deterministic | XLSX visit x procedure matrix | protocol text |
| Protocol | Visit-specific checklists; visit-window calculation | deterministic over SoA | XLSX/DOCX per visit; dates | SoA |
| Protocol | Prohibited/restricted medication reference; protocol quick reference | extraction | XLSX/DOCX reference | protocol text |
| Project | **Contact Directory** (investigator, CRC, CRA, PM, Sponsor) | extraction + deterministic | XLSX directory | contact sources |
| Project | Delegation and training summary | extraction | XLSX | delegation/training logs |
| Project | Milestone and deadline tracker | deterministic | XLSX | dates from sources |
| Project | **Study Quick Brief**; onboarding/handover brief | Claude Code over utility outputs | 1-2 page DOCX | other utilities, PMP |
| Workflow | Monitoring preparation checklist | Claude Code + deterministic | DOCX/XLSX | prior visit, open items |
| Workflow | Open issue and deviation summary; CAPA and follow-up tracker | extraction + deterministic | XLSX | issue/deviation sources |
| Workflow | Cross-document discrepancy identification | Claude Code + Judge | discrepancy list with sources | multiple sources |
| Workflow | Communication-derived action items | extraction | action list, never sent | Communication Intelligence (separate future requirement, authorized communications only) |

## 6. Priority five (owner order) with first-increment sketches
Each sketch is a starting point to be refined with CRAs; fatal failures are the evaluation's hard gates.

1. **Document Timeline.** *Value:* one place to see what was registered, submitted, approved, effective and applied at each site, and which version applied on a given date. *Sources:* IRB packages, notices, Protocol/ICF/CRF versions, activation registers. *Output:* XLSX, one row per document-version-site with the seven date roles, status, source reference, confidence; a conflicts/missing sheet. *Fatal failures:* approval inferred from file name, "FINAL", PDF or notice presence; filesystem time used as an event date; recency used instead of effective date; a missing date filled in. *First increment:* Skill on the existing workflow over a synthetic mini-collection, then the deterministic applicable-version lookup.
2. **Screening Checklist.** *Value:* source-accurate I/E checklist a CRA/CRC can edit and use at screening. *Output:* XLSX/DOCX listing each criterion verbatim with id, source location, answer columns left blank, "requires investigator judgement" flags; explicit notice that it is not an eligibility decision. *Fatal failures:* altered threshold/unit/exception, merged or dropped criterion, any eligibility conclusion. *Prerequisite:* protocol-structure research with a CRA.
3. **Schedule of Assessments.** *Output:* visit x procedure matrix with windows, footnotes and conditions preserved; flags for ambiguities; feeds visit-window calculation and visit checklists. *Fatal failures:* lost footnote/condition, wrong visit-procedure cell, silently normalized windows. *Check:* deterministic cross-checks (every procedure referenced in text appears in the matrix).
4. **Contact Directory.** *Output:* XLSX by role and site with source per row and last-confirmed date. *Fatal failures:* mixing roles/sites, stale contact shown as current, invented fields. *Notes:* personal data: synthetic only until the owner authorizes privacy and access rules. Good first test of direct invocation and structured output; low risk.
5. **Study Quick Brief.** *Output:* 1-2 page DOCX (study identity, applicable versions, key dates, contacts, open items), every statement sourced, built from the other utilities' outputs. *Fatal failures:* statements without a source, open or conflicting items omitted. *Dependency:* the earlier utilities and their caches; therefore last.

## 7. Sequencing with the milestones
Utilities arrive **incrementally alongside** the planned milestones, not as a separate track:
- **Foundation acceptance (current):** unchanged and first. No utility work interrupts it.
- **Clinical Domain Intelligence:** supplies the protocol/visit/date vocabulary and company/institution Skills the utilities need; Document Timeline and (after the protocol-structure review) Screening Checklist and SoA are specified here as Skills with synthetic evaluation sets.
- **Think Project Agent:** adds natural-language routing and project-context retrieval over the same utility specifications; direct invocation exists before it.
- **Source Intelligence:** introduces the shared extraction/metadata/version caches; utilities move from re-reading sources to reading the shared layer, and cost per utility is re-measured.
Cheap start: a utility specification + Skill run through the existing Studio Writer (Judge and revision optional by risk). Only after a measured need does a utility get deterministic helpers or cache integration.

## 8. Evaluation (per utility, before it is called usable)
- **Correctness:** field-level comparison with a CRA-verified key on synthetic cases; evidence-location accuracy; counts of fatal failures (invented value, date-role confusion, altered criterion, silent omission); missing/conflict exposure rate.
- **Usability:** CRA edit effort (fields corrected, time to a usable output), clarity of the needs-confirmation list.
- **Cost and latency:** model cost per *successful* artifact including failed attempts, deterministic share, wall time; infrastructure reported separately (as in `architecture.md` economic targets).
- **Manual-effort reduction:** measured against a timed manual baseline by an experienced CRA, on the same inputs.
- Rules: development and held-out sets stay separate (see the Phase 3.1 evaluation specification); no optimization specifically for S01 or any single case; hidden answer keys are used only for post-execution scoring.

## 9. Open questions for experienced CRAs
Which utilities are used weekly and how long each takes today; the authoritative source for status and effectiveness of each document type; preferred output layouts and languages; which contact and delegation data may be stored and who may see it; how site-implementation dates are evidenced in practice; protocol structure variations across sponsors (SoA footnotes, window conventions, screening vs baseline); which utilities need Judge review versus deterministic checks only.
