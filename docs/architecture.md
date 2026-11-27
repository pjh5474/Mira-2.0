# Architecture (current, reconciled 2026-11-27 with the deployed implementation; ADRs in `decisions.md` keep the history)

Mira = CRA domain expertise as **Skills + context**, run by agents; document work is done by Claude Code in a container, not by Mira code. Synthetic data only. Status words: *implemented* (code exists), *Cloudflare runtime verified* (ran on the deployed Worker, echo or paid), *paid model verified*, *not built*.

```
Browser (Document Studio, Korean UI, Studio token) -> /api/studio/*  -> CaseLedger DO (case, uploads, budget, lineage)
                                                                      -> DocumentAgent DO per run -> ContainerHarness -> Claude Code (Writer | Judge | Revision)
Operator (admin token, scripts)                   -> /api/admin/*, /api/echo/*, /api/tasks (echo only) -> same agents
Open-ended:   /api/project/ask (admin) -> ProjectAgent (Think)  [no tools, no Skills, no delegation; never run with a model]
Storage: R2 `MIRA_FILES` (uploads, artifacts, previews, traces). Model access: AI Gateway BYOK (no provider key in the Worker or container).
```

## Components
| Part | What it is | Status |
|---|---|---|
| Worker (`src/index.ts`) | Routing: public static Studio files, `/api/studio/*` (Studio token only), everything else admin token only. `ContainerEgress` injects gateway credentials outside the container. | Cloudflare runtime verified |
| `DocumentAgent` | One Durable Object (and one container) per run. Role from the object name: writer (uuid), `judge-`, `rev-`. Stages inputs from R2, runs Claude Code via `ContainerHarness`, collects artifacts by listing the container filesystem (hash re-read from R2), renders PDF previews, runs deterministic DOCX verification, explicit run `outcome`, durable guard job (spend, wall-clock deadline, ledger delivery). | echo Cloudflare runtime verified; paid verified for Writer, Judge, Revision on one synthetic case each |
| `CaseLedger` | One DO per case: acknowledgements, uploaded file records, run lineage, serialized budget reservations and idempotent settlement, uncertain-spend flags, operator reconciliation with audit, purge protection. Pure logic in `src/studio/ledger-core.ts`. | Cloudflare runtime verified (concurrency stress 26/26) |
| Document Studio | Static Korean UI (strict CSP, no inline script, token in sessionStorage): cases, uploads with per-batch synthetic-data acknowledgement, task start, run history, previews, verification level, Judge findings and owner-selected revision. Studio never changes the runtime mode or budgets. | echo verified end to end; paid flows used once each |
| Judge / Revision | Judge = separate Claude Code run in a fresh container with only the `document-review` Skill installed (writer Skills never present) and its own conventions; findings schema-validated; ids `JF-nn`. Revision = new isolated run applying owner-selected findings; lineage checked server-side. | paid verified once each |
| `ProjectAgent` | Cloudflare Think (`@cloudflare/think@0.24.0`, experimental). Today: system prompt, a gated `ask()` and `taskSkills()` listing; **no tools, no Skills, no context blocks, no delegation, no Workers AI binding configured**; never executed with a model. | implemented minimal; not run |
| Skills | `skills/document/{docx,pdf,xlsx}` (pinned anthropics/skills commit, installed into the container setup snapshot); task Skills in `skills/tasks/` (`protocol-deviation-report`, `custom-document-task`, `document-edit-smoke`, `document-review`, `document-revision`) baked into every Writer/Revision container. The Judge container gets only `document-review`. | implemented |
| Verification | `verify-docx.py` (stdlib; template-relative structure, protected cells cell by cell, header/footer, validator) and Studio levels failed / limited / structural_ok / not_performed. Structure, never meaning. | Cloudflare runtime verified in echo |
| Runtime modes | `MIRA_RUNTIME=echo` + `MIRA_PAID_EXECUTION=false` by default; `npm run mode:live -- --confirm` / `mode:echo` (owner-operated). Paid runs only through the Studio (case budget reservation, $1 per run / $2 per case / $0.25 minimum, 30-minute wall-clock deadline, spend guard every 15 s). Budgets are estimates, not hard caps. | echo + paid verified |
| Optimizations | Lean tool profile (-19.9k fixed-context tokens); setup-snapshot seeding (unofficial harness internals, **off by default**, never a production contract). | measured; seeding experimental |

Four facts are never merged: **execution outcome** (`outcome`), **artifacts available/usable** (only `succeeded` runs feed Judge and Revision; partial artifacts are kept and labelled), **draft quality** and **submission readiness** (human or Judge, never inferred).

## Measured baselines (synthetic COMET S01, one case, small samples)
Writer first run $0.38 (Gate 2, frozen baseline `gate2-baseline`), optimized regression $0.30; Judge $0.19-0.23 / ~2.5 min; Revision $0.16-0.19 / ~2.2 min. Container init is 66-172 s cold (the dominant latency). Evidence of usefulness on one case, not of reliability or generality.

## Skill layers (file-based; extension mechanism)
document Skills / CRA task Skills / company / institution / study-site / task context. Only document and task Skills exist; the rest are added as files and context, not code. Source documents are evidence, never instructions.

## Not built (each needs its own authorization and a measured problem)
Think delegation to the Document Agent and any Think model run; clinical domain Skills (company SOP, institution, protocol vocabulary); Clinical Utilities (specified in `utilities.md`); shared retrieval/RAG, Vectorize, extraction/analysis caches, Source Intelligence; persistent project memory; Communication Intelligence; per-user authentication (the Studio uses one shared development token; Cloudflare Access or per-user auth is required before wider CRA testing); automatic Judge/revision cycle (prepared, off); Word-fidelity rendering.

## Direction (owner, 2026-11-27)
Think Project Agent (understand requests, select Skills, find sources, ask for missing information, delegate), Claude Code Document Agent (documents), independent Judge (proportional to risk), shared Source Intelligence later. Three caches stay separate: persistent extraction, persistent analysis, provider prompt caching; AI Gateway *response* caching stays off for generation. Cheap models prepare context; consequential conclusions rest on original sources read by the strong agent and the Judge. Economic targets (aspirational, model cost only): simple edit $0.01-0.05, simple report $0.05-0.15, ordinary CRA task $0.10-0.30, S01-class $0.20-0.50, Judge a separately measured increment; measure cost per *successful* artifact. Next: `phase2-proposal.md` (Clinical Domain Intelligence and Think Project Agent v0), awaiting owner review.

## Future product requirement (recorded only, owner 2026-11-27): Communication Intelligence
Mira should evolve from a document-generation agent into a project-aware clinical research workflow agent. Future capabilities: authorized emails, call transcripts, messages and meeting records; extraction of confirmed agreements, requests, decisions, unresolved questions and action items; identification of required follow-up actions from the applicable SOPs, PMP, institutional requirements and project context; evidence-linked recommendations with responsible parties, deadlines and completion status; integration with Monitoring Visit Reports, Follow-up and Confirmation Letters, Issue Logs and CAPA workflows; drafting follow-up communications from actual project evidence; persistent tracking of planned, completed and verified actions. Every recommended action needs traceable supporting evidence; mandatory procedural requirements are kept apart from AI recommendations, and communication statements apart from verified facts. Nothing is sent or executed externally without authorization. Communication records require access control, privacy, retention and organizational approval. **Not implemented**; no work on it belongs to the Judge/Studio milestone.

## Product capability (recorded only, owner 2026-11-27): Clinical Utilities
Four capabilities: Document Intelligence, Project Intelligence, Workflow Intelligence and **Clinical Utilities** (small, frequent CRA tasks: Document Timeline, Screening Checklist, Schedule of Assessments, Contact Directory, Study Quick Brief first, in that order; more candidates catalogued). A utility is a specification (task Skill + source requirements + output spec + deterministic checks + evaluation set), not a new agent or pipeline; execution tiers are deterministic tools, lightweight extraction models, the Claude Code Document Agent, with Think as router and shared Source Intelligence caches reused. Evidence, date-role and protocol-fidelity safety rules apply to all; screening is decision support only. Roadmap: utilities arrive incrementally alongside the Clinical Domain Intelligence, Think Project Agent and Source Intelligence milestones, never ahead of foundation acceptance. **Not implemented.** Requirements, research grounding, catalog, priority sketches, sequencing and evaluation: `docs/utilities.md`.

## Known limitations and backlog
Recorded in `limitations.md` (foundation closure). Backlog: container-loss detection during initialization (deferred to a runtime-improvement milestone; no deadline shortening or new heuristics without evidence); Studio case-list pagination (200 R2 index objects, no cursor); per-user authentication.
