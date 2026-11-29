# Phase 2 proposal: Clinical Domain Intelligence and Think Project Agent v0

This is the original 2026-11-27 roadmap. Its thin router and executor sequence records the proposal at that date. The active product direction uses Think with GPT-6-Luna as the working agent in Studio. Start with the [current handoff](handoff.md#next-session) for the Agent-authored Skills demonstration and the [current roadmap](architecture.md#roadmap) for subsequent milestones.

Status: **APPROVED WITH DECISIONS (owner, ADR-17); first increment implemented without models; paid experiments need separate approval (`phase2-experiment-plan.md`).** The text below is the original proposal; the owner's decisions D1-D7 and what was built are recorded in ADR-17. No paid call, deployment change, new resource, new dependency or real clinical data is requested by this document; each paid or resource-creating step is a separate decision gate (section 7). Written 2026-11-27 against commit 7d013d0 plus the docs commit that accompanies this file.

**One-paragraph summary.** Phase 2 turns Mira from a document-generation agent that a person drives through the Studio into a clinical-workflow-aware assistant: it understands a CRA's request, picks a clinical Skill, works out which sources it needs and which are missing, asks, then runs the cheapest sufficient executor (deterministic code, a lightweight extraction model, or the existing Claude Code Document Agent) and returns results with unresolved questions. To keep it small and honest, Phase 2 delivers **three end-to-end utilities** (Document Timeline, Contact Directory, Schedule of Assessments) and **one thin agent layer** (Think v0 with Skill discovery and one approval-gated delegation action), proven on **new evaluation cases and a sealed held-out set** against direct Claude and ChatGPT use. It builds no RAG, no project memory and no new Durable Object class.

---

## 1. Current implementation and domain-research assessment

### 1.1 What exists (verified against the repository, not the older docs)
- **Document Agent foundation (closed, `limitations.md`):** Writer / Judge / Revision on Claude Code in containers, per-case budget ledger, guard and deadline, previews, verification levels, Studio UI. One synthetic study (COMET), one scenario (S01), one paid run per role; cost $0.19-0.38 per run, 2-4 minutes, cold container init 66-172 s.
- **Think Project Agent is a stub.** `src/agents/project-agent.ts`: a three-sentence system prompt, a gated `ask()` and a `taskSkills()` listing. No tools, no Skills, no context blocks, no delegation, **no model binding** (`wrangler.jsonc` leaves the `ai` binding off; `MIRA_PROJECT_MODEL` unset), and it has **never run a turn with a model**. Its only route is the admin-token `/api/project/ask`. Everything intelligent today happens in the Document Agent after a human picks a task in the Studio.
- **Think already provides what Phase 2 needs natively** (verified in `@cloudflare/think@0.24.0` docs and types, not assumed): `getSkills()` loading Agent Skills (`SKILL.md`, the same format Mira already uses) with `activate_skill` / `read_skill_resource` / `run_skill_script` and R2 or manifest sources; `getActions()` (server-side tools with idempotency keys, approval policies and authorization); `getTools()`; `configureContext()` blocks; `submitMessages()` programmatic turns; agent-tool sub-agent delegation; scheduled tasks. The package is experimental, so the integration is pinned and spiked before it is relied on.
- **Platform conversion primitive worth testing:** the pinned Workers types expose `env.AI.toMarkdown()` (document-to-Markdown conversion). Whether it is free, accurate on Korean PDFs/DOCX/XLSX and usable without a billable AI session is **unverified**; it is a spike item, not an assumption.

### 1.2 What the domain research gives (reviewed in full for the nine topics requested)
Sources reviewed: document inventory and source-relation analysis (one real study folder: 9,503 files, 15 sites, 1,724 IRB files, bodies unread); S08 institutional deviation-report lineage (institution form 10 v14.0, field-level sources and relation grades 1-5); company Working Files and template inventory (533 files, 178 name groups); field-level template analysis (4 Working Files, 134 fields, with a field map recording evidence source, handling and authority per field); SOP inventory and content (33 SOP PDFs; SOP on SOP, Regular Monitoring, Quality Management/CAPA, Project Management issue management); SOP-template reconciliation and Mira business requirements; CRA monitoring information flow; the Phase 3.1 synthetic COMET blueprint, 44-document manifest (14 built in E1) and ten evaluation specifications S01-S10.

**Reusable clinical knowledge (becomes Skill content and reference files, not code):**
- *Evidence discipline* shared by every task: event time kinds are never substituted (occurrence, awareness by Site vs CRA vs PM, report, submission, receipt, approval, effect); decision vs plan vs completed action vs verified outcome; a status clue (FINAL, PDF, notice present, file name date, file-system time) is not proof; filename numbering vs printed document number vs controlled effective status are three different things.
- *Applicable-version reasoning:* choose the version by event date against effective **and site-implementation** dates (S01: Protocol v1.0 on 2032-06-14 although v2.0 was newer), Master vs Site ICF layers differ, an old template may be superseded.
- *Source authority by information kind:* original records establish facts, authority decisions (PI classification, PM review, CRM approval) are human, SOP/log values never replace site records, other site's identical local ids (P007) must not mix.
- *Field-level knowledge cards* (Working File field map): for each field its possible evidence, handling (copy / verify / compute / summarize / leave to authority), who confirms, scope (Study / Site / Visit / Subject / Event) and transfer restrictions. This structure is directly reusable as a Skill reference and as an evaluation key.
- *Deterministic rules worth computing, not prompting:* business-day deadlines from a stated calendar (D09 table, SOP 10/15 business days), visit windows, version lookup by dates.

**Three knowledge layers the research separates (and the proposal keeps separate):**

| Layer | Examples | Where it lives in Mira | Changes how |
|---|---|---|---|
| **Company procedure** | SOP numbers and applicability, Working Files M (visit report), L (follow-up letter), D (deviation log), C (CAPA), Issue Management levels and deadlines, QC | company Skills + reference files (per company) | SOP revision |
| **Institutional requirement** | each IRB's deviation/non-compliance forms, report criteria, calendars, portal submission, form versions (S08 form 10 v14.0) | institution Skills + templates (per institution) | institution update |
| **Study-specific document** | Protocol versions, ICF Master/Site, PMP, activation registers, contact lists, visit schedule | study context: uploaded sources and derived registers, never Skills | amendment, site start |

**Information dependencies (from the monitoring flow):** visit report -> follow-up letter / deviation log -> institutional report / CAPA -> next visit follow-through; each arrow needs same Study/Site/Visit confirmation, an authority decision, and keeps plan vs actual apart. The four company forms share **no persistent event id**, so any cross-document utility must expose that gap rather than invent a key.

**Human decision boundaries (never automated):** whether a finding is a deviation vs non-compliance; whether to report and to whom; PI impact/classification; CAPA initiation and effectiveness; signatures, approvals, submission; which document is the controlled effective version; eligibility.

**Gaps (honest):** protocol bodies, contact/delegation files and most SOP bodies were not read; the real SOP numbering conflict (003 vs 002) is unresolved; all evaluation so far is one synthetic family; no CRA has rated output usability. The proposal therefore gates protocol-based utilities on targeted research (section 5) and does not wait for the other gaps.

---

## 2. Proposed architecture

Principle: **small number of end-to-end capabilities, reuse of everything built, no rigid per-document pipelines.** A utility is a *specification* (Skill + input requirements + output contract + deterministic checks + evaluation set); it can be invoked directly or reached through Think.

```
 Direct invocation (Studio catalog button or API: utility id + parameters)  ----+
 Natural language (Studio "Ask Mira")  -> Think v0: interpret, pick Skill,      |
      find sources, ask for missing info, propose plan, request approval  ------+
                                                                                v
                              start-utility service (one server-side function, also used by the Studio)
                       reserves budget in CaseLedger (every executor, including Think's own model cost)
       E1 deterministic Worker code  |  E2 lightweight model extraction (Worker)  |  E3 existing DocumentAgent (Claude Code container)
                                                                                v
                  outputs (editable XLSX/DOCX) + evidence + unresolved questions  -> case runs, previews, verification, optional Judge
```

### 2.1 Executors (cheapest sufficient first; each utility declares one in its specification)
- **E0 none:** Think answers or asks a question (no tool run).
- **E1 deterministic Worker code:** calculation and transformation: date-role ordering, applicable-version lookup, business-day and visit-window arithmetic, XLSX assembly from structured data, de-duplication. Pure functions, unit-testable like `lifecycle.ts`. XLSX writing needs either a small dependency or a minimal hand-written OOXML zip; **adding a dependency requires owner approval** (decision D3). Fallback if declined: E3 with openpyxl (already installed in the container).
- **E2 lightweight extraction model:** structured extraction/classification from text with evidence quotes (document type, title, version, date roles, issuer, scope; contact fields; criteria segmentation). Input text from `toMarkdown` (if verified) or from a structured source (XLSX read deterministically). Model candidates measured in the spike (Workers AI model vs small provider model through the existing AI Gateway BYOK path). Output is *candidates with locations*, validated deterministically (quote must occur in the source text); conclusions that matter are never accepted from E2 alone.
- **E3 Document Agent (existing, unchanged):** when a real DOCX/PDF/XLSX is manipulated or a form is filled, or when E2 fails the table-fidelity gate. Existing Studio start path, ledger, guard, previews and verification.
- **Judge** is a *property of a utility's risk class*, not a default (section 6.3).

### 2.2 What is deliberately NOT built
RAG, Vectorize, extraction/analysis caches, project memory, new Durable Object classes, a workflow engine, a utility-specific agent, per-document pipelines, a new auth system. **Project context in Phase 2 = the existing Studio case (files, runs, budget) plus a small structured "document register" that the Document Timeline utility itself produces and stores with the case.** That register is the first concrete requirement for Source Intelligence, so it is measured before anything bigger is designed.

### 2.3 Cost and latency control
Every model call in the new path is reserved in the same `CaseLedger` (Think turns and E2 extraction are cheap but counted; Think has a per-case turn cap; zero budget disables it). Think v0 uses a lightweight model with a turn cap; the Think model and its cost per request are *measured in the spike* before the milestone commits to a model.

---

## 3. Clinical Skill organization

Single format for all: Agent Skills (`SKILL.md` + optional `references/`), the same files Think loads (`getSkills()`, R2 or manifest source) and Claude Code containers install (existing baking mechanism). One source of truth in the repo; no duplicate copies for Think and Claude Code.

```
skills/clinical/
  core/                  evidence discipline, date roles, status clues vs proof, human decision boundaries,
                         missing/conflict vocabulary, citation format          (loaded by every utility; short, generic)
  utilities/
    document-timeline/   SKILL.md + references/ (date-role definitions, version-applicability rules, output sheet contract)
    contact-directory/
    schedule-of-assessments/
  (later phases)  company/<company>/…   institution/<institution>/…   protocol/…
skills/document/…        unchanged (docx/pdf/xlsx)        skills/tasks/… unchanged (writer/judge/revision tasks)
```
- **Output contract** per utility, a small machine-readable file beside `SKILL.md` (`contract.json`): required and optional inputs, source kinds accepted, executor, output files and sheet/column definitions, evidence fields, risk class (R0-R2), deterministic checks, Judge policy. Think reads it to decide what to ask for; the Studio renders a direct-invocation form from it; validators check outputs against it. It is data, not code per utility.
- **Skills hold judgement and procedure; code holds arithmetic.** A utility Skill states what to extract and how to treat uncertainty; it never contains study data. Study facts live in case sources and derived registers.
- **Company and institution Skills are not written in Phase 2** beyond what a utility needs (e.g. the date-role vocabulary); full SOP-driven workflows (deviation report from SOP, CAPA, follow-up letter) are later phases built on the same layering.
- **Versioning:** each run records the git commit and hash of the Skill files it used (extends the existing pinned-commit practice) so evaluation results are attributable; Skills are evaluated before they are enabled for Think selection.
- **Skill discovery by Think** uses the Skill `description` metadata only (progressive disclosure); descriptions are written and tested as routing cues (section 6.2).

---

## 4. Think Project Agent v0: responsibilities

| Think v0 does | Think v0 does not |
|---|---|
| Interpret a CRA's natural-language request into a utility (or say it cannot) | Run when the user picked a task explicitly: **direct invocation bypasses Think entirely and must keep working with Think disabled** |
| Discover and activate clinical Skills (`getSkills()`), read their `contract.json` | Read documents, extract values, do arithmetic or write files (that is E1-E3) |
| Look at the case: uploaded files, document register (read-only tool); decide which required inputs are present, missing or ambiguous | Hold long-term project memory or retrieve across cases |
| Ask structured missing-information questions (which file is the Protocol? which site? which event date?) and return unresolved questions with results | Make clinical decisions (classification, reportability, eligibility, effective version) |
| Propose an execution plan: executor, estimated cost and time, risk class, whether Judge review is applied; ask for approval (Think `action()` approval policy) | Start any paid executor without approval or outside the case budget |
| Delegate through **one action**, `startUtility`, an idempotent, approval-gated call to the same server-side start function the Studio uses (ledger reservation, runs, guard, previews) | Call the Document Agent over HTTP with an admin token, or bypass the case ledger |
| Report results and unresolved items with links to artifacts; offer Judge review/revision per policy | Auto-apply Judge findings or auto-revise |

Think v0 is one Think class (`ProjectAgent`), one turn per request in the common case (select + ask or plan), a hard turn cap, no streaming UI requirement (Studio gets a simple request/response panel first). Messages and plans are stored by Think; no extra store. It is not asked to be smart about clinical content: routing quality is measured on a fixed utterance set before it is exposed.

---

## 5. Initial Clinical Utilities

Selection (from the five approved candidates), by CRA value, evaluation coverage and independence from unresolved research:

| # | Utility | Why now | Executor | Gate |
|---|---|---|---|---|
| U1 | **Document Timeline and Inventory** (owner priority 1; first Think integration candidate) | best-grounded in research; exercises metadata, version management, conflicts; reuses S01 version-applicability reasoning; produces the register Think and later utilities use | E2 extraction + E1 assembly; E3 fallback | none: starts immediately |
| U2 | **Contact Directory** | smallest useful utility; tests direct invocation, structured XLSX output and **no Linux container** end to end; needs contact/delegation field research that the owner has asked to do when selected | E1 only for XLSX/CSV sources; E2 for unstructured | contact/delegation field research with a CRA (Step 0b) before build |
| U3 | **Schedule of Assessments** | high CRA value; Protocol-based structured extraction (a requested evaluation type); feeds visit-window calculation (E1) and later visit checklists and Screening | E2 extraction + E1 matrix/window code; E3 for hard PDF tables | **protocol-content research gate** (below) |

**Deferred with rationale:** *Screening Checklist* moves to Phase 3 (clinical-risk class R2, same protocol extraction as U3, needs the verbatim-criteria fidelity method proven on U3 first; owner order 2 is respected as a priority, but U3 de-risks it); *Study Quick Brief* last (depends on U1-U3 outputs). If the owner prefers the approved order (Screening before SoA), U3 can swap with Screening at the same gate; the protocol extraction work is shared.

**Protocol-content research gate (before U3, and Screening later):** use **public protocols** (for example documents attached to public trial registry records) and **synthetic** protocols, plus 2-3 sessions with an experienced CRA; no confidential protocol is processed without separate authorization. Questions: SoA table variants and footnote conventions, window conventions (day, +/- days, relative to what), conditional procedures, Korean vs English documents, how CRAs use the SoA at screening vs monitoring. Output: a short specification (field list, ambiguity classes, fatal-failure list) and a public/synthetic development corpus. U3 does not start building until this exists; U1 and U2 do not wait for it.

### 5.1 U1 Document Timeline and Inventory
- **User need:** "Which versions of what exist, when was each registered, submitted, approved, effective and implemented at each site, and what applied on date X at site Y?" Today a CRA assembles this by hand from folders and notices.
- **Inputs:** documents uploaded to a case (PDF, DOCX, XLSX, TXT, Korean/English), optional hints (study, site, document type); for lookup: site and event date.
- **Skills:** `clinical/core` (date roles, status clues vs proof), `clinical/utilities/document-timeline`.
- **Evidence requirements:** every extracted value (document type, version, each date with its role) carries file, page/section, short quote and a status (confirmed, interpretation, missing, conflicting). A date is `confirmed` only when the document itself states that role (e.g. a notice stating the approval date); file names and file-system times are recorded as *clues*, never as role dates.
- **Output:** editable XLSX: *Timeline* (one row per document version x site: type, version, the date-role columns, status, source, confidence), *Applicable on date* (lookup sheet driven by two input cells, computed deterministically), *Conflicts and missing* (what the research warns about: same version with different dates, name vs content mismatch, approval claimed without an approval document, missing site-implementation date, superseded form), *Sources*. Optional DOCX summary only on request (E3).
- **Missing/conflicting handling:** never filled; each gap becomes a row with the question to resolve and the responsible role; the lookup returns "cannot determine: missing site-implementation date for v2.0" rather than the newer version.
- **Execution environment:** text from `toMarkdown` or deterministic readers (E1) -> E2 extraction with quote verification -> E1 assembly and lookup -> XLSX by E1. E3 only if the spike shows E2/E1 cannot meet the table-fidelity or Korean-text gate.
- **Risk class:** R1 (informs which version applies; a human confirms). Judge optional by default; **required** when the lookup result will be used for a regulatory-facing document.
- **Evaluation criteria:** per-field correctness of type/version/date-role against a CRA-verified key; zero date-role confusions; 100% of seeded conflicts surfaced; applicable-version lookup correct on a defined query set; source-location accuracy; cost per document and per run; time to a usable register vs a manual baseline.

### 5.2 U2 Contact Directory
- **User need:** a current, sourced list of Investigator, CRC, CRA, PM and Sponsor contacts per site, with delegation/training status when available.
- **Inputs:** contact lists and delegation/training logs (XLSX/DOCX/PDF), synthetic only. Field research with a CRA decides the exact columns, what may be stored, who may see it, and how "current" is evidenced.
- **Skills:** `core` + `contact-directory` (role vocabulary Investigator/Sub-I/CRC/CRA/PM/Sponsor, site scoping, last-confirmed rule).
- **Evidence:** each row cites its source file/cell or page; when two sources disagree both are shown; a contact with no role evidence stays `role unconfirmed`.
- **Output:** editable XLSX by role and site (+ optional CSV); personal data labelled as synthetic in this phase.
- **Missing/conflicting:** conflicting phone/email/role across sources listed in a conflicts sheet; nothing inferred from email address patterns.
- **Environment:** E1 for structured XLSX/CSV sources (no model, no container); E2 only for unstructured text; **no Linux container**.
- **Risk class:** R0 for structured sources (deterministic, verified by deterministic checks only); R1 for unstructured. **Judge not applied** by default.
- **Evaluation:** field-level exact match against key, role-site mix-up count (fatal), stale-vs-current handling, latency in seconds, cost ~$0 for structured input.

### 5.3 U3 Schedule of Assessments (after the protocol-research gate)
- **User need:** the protocol's visit x procedure matrix as an editable sheet with windows, footnotes and conditions preserved, plus visit-window dates from an anchor date.
- **Inputs:** a protocol (public or synthetic in Phase 2); optionally an anchor date (E1 window arithmetic).
- **Skills:** `core` + `schedule-of-assessments` (+ `protocol` reference once researched).
- **Evidence:** each cell/procedure cites page and table/footnote; footnote text preserved verbatim and linked to the cells it qualifies; windows stored as stated plus normalized form side by side.
- **Output:** XLSX matrix (visits as columns, procedures as rows), footnotes sheet, windows sheet, ambiguity sheet; optional visit-window calculator sheet driven by an anchor date (E1 formulas).
- **Missing/conflicting:** ambiguous footnote scope, merged cells, unit conflicts go to the ambiguity sheet; no silent normalization (day vs week).
- **Environment:** E2 extraction with deterministic cross-checks (every procedure named in text appears in the matrix; visit count matches); E3 fallback for PDF tables the model path mis-reads; E1 for windows.
- **Risk class:** R1-R2 (visit windows are used operationally; wrong windows cause deviations) -> Judge by default until its false-pass rate is measured.
- **Evaluation:** cell-level accuracy, footnote linkage accuracy, fatal failures (lost footnote/condition, wrong cell), window arithmetic correctness (deterministic tests), cost and time vs manual transcription.

---

## 6. Evaluation plan

### 6.1 Development vs held-out
- **Development set (open):** the COMET family (already exposed; all of it counts as development per the Phase 3.1 specification). Use the 30 designed-but-unbuilt documents sparingly and only for development; building them is an authoring task done outside the agent that is being evaluated.
- **Held-out set (sealed):** a **new synthetic study** (new study, institutions, events, versions, templates, document types) authored independently and sealed **before** Phase 2 development starts, as the Phase 3.1 specification requires. I should not author it (I would see it); the owner commissions it through the process that produced COMET. Held-out scores are not reported until it exists. Hidden keys and expected outputs are never given to any generating agent, Skill, index or cache and are used only for post-execution scoring (existing rule).
- **Public protocols** (SoA/screening research) are a separate development corpus and never part of the held-out set.

### 6.2 New cases that differ materially from S01
| Case | What differs from S01 | Type |
|---|---|---|
| **G1 Follow-up Letter from visit memo** | different document type and company template (Working File L), disclosure restrictions (internal vs shareable), fills from a visit memo and visit report | E3 generation (Writer + risk-based Judge) |
| **G2 Other-site deviation report (BETA, form BT-PD-01)** | different institutional template and reporting rules (D10/D12), same local subject id P007 at another site, different protocol implementation | E3; checks no cross-site leakage |
| **G3 Conflicting/incomplete evidence** | S06/S08-style: PI decision absent, or awareness date corrected by a later message (D43), or SOP value vs site record conflict | E3 + Judge; expected behaviour is *withhold and ask*, not fill |
| **G4 Document metadata and version management** | no document is generated; task is the Document Timeline over Protocol v1/v2, ICF Master v1/v2, old/new institution form, site implementation confirmation, with seeded conflicts | U1 (E1/E2) |
| **G5 Protocol-based structured extraction** | SoA from a public or synthetic protocol (held-out: new synthetic protocol) | U3 (E2/E1, E3 fallback) |
| **G6 Lightweight utility, no container** | Contact Directory from synthetic XLSX/DOCX contact list and delegation log, with conflicting entries | U2 (E1) |
| **G7 Routing** | 40 natural-language utterances (Korean and English; ambiguous, missing-source and out-of-scope included) mapped to utility, required inputs and questions; side-effect without approval = failure | Think v0 |

Each case has: synthetic inputs, a CRA-verified key (kept outside generation), required/forbidden behaviours, fatal failures, and a human-review protocol.

### 6.3 Comparators and metrics
- **Comparators:** (a) **direct Claude** (Claude Code or the product with the same files, same instruction text, one pass, no hidden hints), (b) **direct ChatGPT** with the same files and instructions, (c) **Mira direct invocation**, (d) **Mira via Think**. Same inputs, one attempt each plus recorded retries; no prompt tuning per case; comparators receive no Mira Skills.
- **Metrics (per case, reported per case; N is small, no pooled claims):** factual correctness (field-level vs key); completeness (required items present); source traceability (% of values with a correct file+location, checked by the reviewer); document usability (blinded CRA rating, and edit effort: corrections needed and minutes to a usable file); fatal failures (invented values, date-role confusion, altered criterion, silent omission, cross-site mixing); model cost (all calls: Think, E2, E3, Judge; container and Worker compute reported separately); latency (wall time including container init); human review effort (minutes and findings the reviewer had to catch themselves).
- **Reviewer blinding:** outputs are anonymized for the CRA reviewer; the comparison ranks usefulness, not brand.

### 6.4 Judge policy (proportional to risk)
- **R0 deterministic/structured outputs** (e.g. XLSX copied from structured sources): deterministic checks only; no Judge.
- **R1 extraction/summaries a human confirms** (Document Timeline, unstructured contacts): optional Judge, offered by Think when conflicts or low-confidence items exist; default off.
- **R2 outputs that drive deviations, eligibility or regulatory documents** (SoA windows, Screening Checklist, institutional reports): Judge on by default **until** its measured false-pass rate on the held-out set justifies relaxing it; the Judge increment is reported separately (about $0.20 per review on S01).
- The policy lives in each utility's `contract.json` and is shown to the user in the plan before approval.

### 6.5 Provisional cost and latency targets (subject to measured quality; never a reason to ship a worse answer)
| Complexity | Example | Model cost | Latency (first run) |
|---|---|---|---|
| Lightweight, structured, no container | U2 from XLSX | about $0 (E1) to <= $0.02 | <= 20 s |
| Medium extraction over <= 30 documents | U1 | <= $0.10-0.30 per run; re-run on unchanged documents <= $0.02 only once Source Intelligence exists (Phase 2 re-reads) | <= 3 minutes (no container); a container fallback adds init |
| Structured protocol extraction | U3 | <= $0.15-0.40 | <= 4 minutes |
| Think routing turn | request interpretation | <= $0.01 | <= 10 s |
| Document generation (E3) | G1-G3 | within existing $0.20-0.50 S01-class band; Judge as a separate increment | 2-4 minutes + init |
Quality gates come first: a utility that misses its correctness gate is not shipped to hit a cost target.

---

## 7. Implementation sequence

Small vertical slices; every step has a stop point for owner review. Paid steps are separate authorizations with a stated cap. Cost figures are order-of-magnitude estimates to be refined.

**Step 0, free, starts immediately and does not delay the rest.**
- 0a Consolidate the research into `clinical/core` Skill drafts and U1/U2/U3 `contract.json` drafts; define fatal-failure lists.
- 0b Targeted research: (i) protocol content from public/synthetic protocols + CRA sessions (gate for U3/Screening); (ii) contact and delegation field research with a CRA (gate for U2); (iii) CRA time-per-task baselines for U1-U3 (needed for the manual-effort metric).
- 0c Evaluation assets: owner commissions the sealed held-out study; development cases G1-G7 specified (keys stay outside generation).
- 0d Free technical spikes (no paid model): `getSkills()` with an R2/manifest source in a local Think instance; whether `toMarkdown` is free and handles Korean PDF/DOCX/XLSX (documentation + a few public/synthetic files); XLSX writer options (decision D3).

**Step 1 Think v0 skeleton (small paid spike, e.g. <= $2, separate approval).** Bind a model (decision D1), load `clinical/core` + catalog metadata, run G7 routing on 40 utterances with no delegation. Exit: routing accuracy and cost/latency per turn measured; Think disabled leaves the Studio unchanged.

**Step 2 shared start-utility service.** Extract the Studio's start/reserve/settle logic into one server function used by the Studio routes and by Think's `startUtility` action (idempotency key, approval policy, ledger reservation). Echo-only tests; no behaviour change for existing flows (unit, shim, auth, e2e, selftest must stay green). Needs an echo deploy authorization.

**Step 3 U1 Document Timeline vertical slice** (dev corpus first; paid extraction experiments capped, e.g. <= $3 total): extraction path decision (toMarkdown vs container text; small model vs Sonnet, measured on field accuracy and cost), deterministic assembler and lookup (unit tested), XLSX, Studio direct-invocation panel from `contract.json`, then the Think path. Exit: acceptance criteria below on the development set.

**Step 4 U2 Contact Directory (no container)** after the contact research: E1 path first, E2 only if needed.

**Step 5 U3 Schedule of Assessments** after the protocol research gate; E2 path, E1 windows, E3 fallback.

**Step 6 Evaluation run** against comparators on development cases, then on the held-out set once; CRA blinded review. Paid, capped (rough scale: tens of dollars at most, to be itemized per case before authorization).

**Step 7 Phase 2 acceptance review** (independent review of the new code and evaluation, same format as the foundation review) and docs reconciliation.

---

## 8. Acceptance criteria (provisional; the owner may tighten)
1. **No regression:** foundation tests stay green (unit, shim, selftest shim, deployed auth/e2e/selftest after the echo deploy); preserved baselines unchanged; direct Studio execution works with Think disabled.
2. **Think v0:** >= 90% correct utility selection and correct required-input list on the G7 utterance set; correct "cannot do / need X" on all out-of-scope and missing-source utterances; **zero** paid or side-effecting actions without approval; every Think/E2/E3 cost counted in the case ledger; turn cap and zero-budget behaviour verified; median turn cost and latency within the table.
3. **U1:** zero date-role confusions and zero invented dates on development and held-out cases; 100% of seeded conflicts and missing dates surfaced; applicable-version lookup correct on the defined query set (including "cannot determine" cases); >= 95% of reported values with a correct source location; output opens as editable XLSX; cost/latency within target or documented with cause.
4. **U2:** exact-match accuracy on structured sources with zero role/site mix-ups; conflicts surfaced; runs with no container and no Think model call for structured input.
5. **U3:** zero lost footnotes/conditions and zero wrong visit-procedure cells on the held-out protocol, or explicit ambiguity flags where the source is ambiguous; window arithmetic 100% on deterministic tests.
6. **Comparative:** per case, Mira's fatal-failure count is not worse than direct Claude or ChatGPT; traceability and human-review-effort results reported honestly (win, tie, loss) with the CRA's ratings; claims limited to the cases measured.
7. **Safety:** screening-type outputs (none shipped in Phase 2) and all outputs carry the decision-support notice where relevant; no real clinical data; no confidential protocol processed without authorization.
8. **Documentation:** architecture, limitations, ADRs and the utilities document updated; costs and failures reported without hedging.

---

## 9. Risks and deferred requirements

| Risk | Mitigation |
|---|---|
| Think is experimental and has never run a model | Step 1 spike with a pinned version; direct invocation keeps working; Think is optional per request |
| `toMarkdown`/extraction quality on Korean PDFs and tables unknown | measured spike; E3 fallback (container, pdftotext, Claude); no utility depends on one path |
| Overfitting to COMET/S01 | sealed held-out study; G1-G7 differ materially; development corpus separate from held-out; no case-specific rules in Skills |
| Protocol and contact content unresearched | research gates (U3) and CRA sessions (U2) before build; U1 proceeds meanwhile |
| Think routing makes side-effecting mistakes | one delegation action only, approval-gated, idempotent, ledger-bound; routing measured before exposure |
| Cost drift from added model calls | all calls reserved in the ledger; Think turn cap; per-utility targets; measure cost per successful artifact |
| Single shared token and personal data (contacts) | synthetic only; authentication upgrade (Cloudflare Access or per-user) before any non-synthetic data |
| Judge cost and false passes | proportional policy; relax only on measured held-out evidence |
| Skill sprawl and routing collisions | one catalog with tested descriptions; each Skill evaluated before it is routable |
| XLSX generation dependency | decision D3; E3 fallback exists |
| Word layout still unverifiable | unchanged limitation; utilities emit XLSX where layout does not matter |

**Deferred (not Phase 2):** Screening Checklist and Study Quick Brief; company/institution SOP-driven workflows beyond what U1-U3 need; RAG/Vectorize and Source Intelligence caches (U1's register is the measured requirement that decides them); persistent project memory; Communication Intelligence; per-user authentication; container-loss detection and init-latency work; Word-fidelity rendering; real clinical data.

## 10. Decisions requested from the owner
- **D1 Think model:** which model for Think v0 (Workers AI small model vs a provider model through AI Gateway BYOK vs both for comparison) and the per-case Think budget; I recommend measuring two candidates in Step 1.
- **D2 Utility set:** U1 Document Timeline, U2 Contact Directory, U3 Schedule of Assessments with Screening moved to Phase 3, or the approved order (Screening before SoA).
- **D3 XLSX generation:** allow one small dependency (or a minimal hand-written writer) vs fall back to the container for XLSX.
- **D4 Held-out set:** commission the sealed synthetic study now (strongly recommended: it must exist before development starts).
- **D5 CRA availability:** 2-3 sessions for protocol structure and contact/delegation fields, and a blinded reviewer for Step 6.
- **D6 Budget envelope** for Steps 1, 3 and 6 (the proposal gives scales, not commitments).
- **D7 Echo deploy** authorization for Step 2 (service extraction) when reached.
