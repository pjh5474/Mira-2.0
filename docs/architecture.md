# Architecture (concise)

Mira = CRA domain expertise as **Skills + context**, run by agents; document work is done by Claude Code, not by Mira code.

```
Direct task:   API -> DocumentAgent (DO + ContainerHarness + Claude Code) -> artifacts in R2   [-> Judge, later]
Open-ended:    API -> ProjectAgent (Think) -> tools / DocumentAgent -> result                  [delegation, later]
```

| Part | Runtime | Status |
|---|---|---|
| `ProjectAgent` | Cloudflare Think (`@cloudflare/think`) | minimal: model, prompt, gated `ask()` |
| `DocumentAgent` | `ContainerHarness` + `claudeCode()` (one DO + container per run) | implemented, not yet run in a container |
| Judge | separate session, original sources only, <=1 auto-revision | **not built**; `RunRecord.judge` and `TaskRequest.review` are the hooks |
| Skills | document (docx/pdf/xlsx, pinned anthropics/skills, installed in container snapshot); task (`skills/tasks/*`, written per run into `/workspace/.claude/skills`) | 1 task skill |
| Storage | R2 `MIRA_FILES`; per-run record in DocumentAgent storage | minimal |

Layers kept separate: document Skills / CRA task Skills / company / institution / study-site / task context. Only task Skills exist today; the rest are added as files and context, not code. Source documents are evidence, never instructions.

Four facts, never merged: **execution completed** (`execution.status`), **artifacts available** (`artifactsAvailable`, only when verified files exist), **draft quality** and **submission readiness** (both `not_assessed` until a Judge/human sets them).

Think and Claude Code coexist as two Durable Object classes in one Worker. Neither calls the other yet. Think owns its own loop; the CLI owns its own loop; Mira writes no loop.

Files: R2 <-> DO <-> `ctx.container.exec()` binary streams <-> `/workspace/runs/<id>/{input,work,output}`. See `decisions.md` ADR-6.

## Direction (owner, 2026-11-27) - what is built vs intended
Built: Think Project Agent (minimal), Claude Code Document Agent in ContainerHarness, R2 artifact boundary, AI Gateway BYOK path. **Intended, not built** (each needs its own authorization and a measured problem first): independent Judge (<=1 automatic revision), shared retrieval layer (evaluate Cloudflare AI Search vs SQLite FTS vs metadata filters before Vectorize; candidate evidence only, never replaces full-document reading for exhaustive tasks; access control enforced by the application), versioned Source Document Intelligence, persistent extraction cache (key: document version + file hash + extractor version) and analysis cache (key adds analysis type, model config, prompt/Skill version; AI interpretation is never a source document or a confirmed fact), scoped context layers (CRA task Skills / company / institution / study-site) composed rather than duplicated and versioned for traceability.
Three caches stay separate: persistent extraction, persistent analysis, provider prompt caching. AI Gateway *response* caching stays off for generation. Cheap models may prepare context (classification, metadata, candidate locations); consequential conclusions rest on original sources read by the strong agent and the Judge.
Economic targets (aspirational, model cost only; infrastructure and amortized extraction/indexing reported separately): simple edit $0.01-0.05, simple report $0.05-0.15, ordinary CRA task $0.10-0.30, S01-class $0.20-0.50, Judge = separately measured increment. Measure cost per *successful* artifact including failed attempts. Prior Candidate B S01: 1.52M input tokens, 361 s, no retrieved artifact - not the pattern to repeat. Known optimization candidate: 66-70 s toolchain init per run (prebuilt versioned image only if end-to-end data justifies it; keep run isolation).
Roadmap: 1 live runtime validation (Gate 1) -> 2 S01 quality baseline vs Claude product (separate authorization, no hidden answers to the writer) -> 3 cost/retrieval optimization on the same task, then a larger mixed collection -> 4 Judge value -> 5 project intelligence -> 6 workflow advantage vs ChatGPT/Claude.

Upcoming milestones (owner, 2026-11-27): independent Judge experiment on the unchanged S01 draft, then a lightweight Document Studio UI (submit synthetic documents, configure a task, monitor, retrieve artifacts, request revisions). See ADR-8.

## Built since the last direction update (2026-11-27)
Independent **Judge** run type (a separate Claude Code run in a fresh container; Think cannot open DOCX/XLSX/PDF or render pages, so it is not used as Judge), owner-triggered **revision** run type, free deterministic DOCX verification, per-case budget ledger with a durable server-side spending guard, deterministic PDF previews, and the private **Document Studio**. See ADR-10.
## Future product requirement (recorded only, owner 2026-11-27): Communication Intelligence
Mira should evolve from a document-generation agent into a project-aware clinical research workflow agent. Future capabilities: authorized emails, call transcripts, messages and meeting records; extraction of confirmed agreements, requests, decisions, unresolved questions and action items; identification of required follow-up actions from the applicable SOPs, PMP, institutional requirements and project context; evidence-linked recommendations with responsible parties, deadlines and completion status; integration with Monitoring Visit Reports, Follow-up and Confirmation Letters, Issue Logs and CAPA workflows; drafting follow-up communications from actual project evidence; persistent tracking of planned, completed and verified actions. Every recommended action needs traceable supporting evidence; mandatory procedural requirements are kept apart from AI recommendations, and communication statements apart from verified facts. Nothing is sent or executed externally without authorization. Communication records require access control, privacy, retention and organizational approval. **Not implemented**; no work on it belongs to the Judge/Studio milestone.

## Product capability (recorded only, owner 2026-11-27): Clinical Utilities
Four capabilities: Document Intelligence, Project Intelligence, Workflow Intelligence and **Clinical Utilities** (small, frequent CRA tasks: Document Timeline, Screening Checklist, Schedule of Assessments, Contact Directory, Study Quick Brief first, in that order; more candidates catalogued). A utility is a specification (task Skill + source requirements + output spec + deterministic checks + evaluation set), not a new agent or pipeline; execution tiers are deterministic tools, lightweight extraction models, the Claude Code Document Agent, with Think as router and shared Source Intelligence caches reused. Evidence, date-role and protocol-fidelity safety rules apply to all; screening is decision support only. Roadmap: utilities arrive incrementally alongside the Clinical Domain Intelligence, Think Project Agent and Source Intelligence milestones, never ahead of foundation acceptance. **Not implemented.** Requirements, research grounding, catalog, priority sketches, sequencing and evaluation: `docs/utilities.md`.

## Backlog
- Studio case list pagination: the list reads at most 200 R2 index objects without a cursor (page with the cursor or keep the index in one Durable Object before a deployment can exceed about 100 cases).
- Run the DO end paths (collect -> classify -> settle) against a real echo container after the remediation: needs an authorized mira-dev deploy.
