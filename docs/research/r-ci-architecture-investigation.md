# R-CI architecture investigation: Clinical Intelligence, Company Knowledge, Think Consultation, Identity

**Status:** read-only investigation, 2026-12-03, for the owner decision gate proposed in proposal §9.4 (R-CI) and O-7. Nothing was implemented, deployed, installed or sent to a model. No file in the repository was modified. `runs/company-knowledge/` was not opened.

**Baseline:** `HEAD` = `514f06a`. The working tree has **uncommitted changes** in `src/studio/api.ts`, `findings.ts` and `ledger-core.ts`, apparently S2 work by another session.

> **Note added when filed (2026-12-03):** those uncommitted changes were the same session's S2 implementation, in progress at the time and since committed as `5f3b18d`. Nothing in this report depends on them. The owner later supplied an external report; the combined synthesis is in [r-ci-combined-architecture-findings.md](r-ci-combined-architecture-findings.md). Unless noted, `api.ts` line numbers cite `HEAD` (`git show HEAD:src/studio/api.ts`). Other files are unchanged from `HEAD`.

**Installed versions** (from `node_modules/*/package.json`): `agents` 0.34.1, `@cloudflare/think` 0.24.0, `@cloudflare/computer` 0.10.0. `@modelcontextprotocol` contains only `client` and `core`; `server` is not installed.

**Status labels:**
- **verified from source:** read in code or types, not exercised at runtime;
- **documented:** stated in the installed SDK docs;
- **unverified:** inferred, not checked.

---

## 0. The constraint that decides the design

Two server-side gates make Think and paid Claude **mutually exclusive runtime phases** (verified from source):

- **Think gate.** `src/runtime/think-gate.ts:16` returns `"Think does not run while Claude paid execution is enabled"` whenever `MIRA_PAID_EXECUTION === "true"` or `MIRA_RUNTIME === "claude"`. `think-gate.ts:26` also refuses any agent whose name is not `case-<uuid>`.
- **Original reader.** `src/agents/document-agent.ts:143` throws `"original reader is disabled"` unless `MIRA_RUNTIME === "echo"`, `MIRA_PAID_EXECUTION === "false"` and `MIRA_THINK_ENABLED === "true"`.
- **Model boundary.** Every Think model call must pass `ProjectAgent.getAIBinding()` (`project-agent.ts:691-695`), which calls `#bound()` (`:698-704`). `#bound()` re-checks the same gate and requires a booked request bound to the **current turn**.

**Consequence.** A Writer, Judge or Revision run is a paid Claude run. For its whole lifetime, both Think and the Think reader are disabled. **Live in-run consultation is impossible with the current gates,** whatever the mechanism (MCP, Agents RPC, sub-agent, `chat()`, `submitMessages()`). A separate consultation identity (a facet or a `consult-*` object) also fails the `case-<uuid>` name check.

AGENTS.md forbids weakening `think-gate.ts`. Making live consultation possible would mean redesigning the gate, for example with per-role paid switches, which `limitations.md` already lists as the "single paid Claude switch" readiness item. That is an explicit owner decision with security and spend consequences, **not an integration detail**.

**The gate-compatible pattern is pre-staged consultation:**
1. Think writes an advisory note in an ordinary metered Think turn.
2. The note is persisted with its SHA-256 and reviewed by the owner.
3. A later Claude run stages it as a labelled input.

The pattern composes existing pieces:
- the phased Think-then-Claude production flow (ADR-32; `PENDING_PROPOSAL`, `project-agent.ts:34-35`);
- SHA-256-pinned staging (`expectedSha256` in every Judge and Revision input, `api.ts:463-464`);
- the input role string that `brief()` writes verbatim into `BRIEF.md` (`document-agent.ts:1178-1190`; each input line ends with `— ${role}`).

**For the Writer this already exists.** The Think production brief (`proposeDocument`, `project-agent.ts:300-340`) is a pre-staged consultation:
- it is digest-bound and owner-approved;
- the Writer is told: "Verify the brief's facts against the supplied evidence … Do not merely transfer the brief's conclusions" (`api.ts:420` HEAD).

So TC-for-Writer is a matter of **reuse**. The real gap is the **Judge and Revision**, plus the owner-direct Writer route.

E1 is the strongest TC evidence on record, and it is negative. Think's 8-file brief selection narrowed and degraded Writer evidence (ADR-50 context; ADR-48/49). **Hard rule for any consultation design:** an advisory note never changes the staged source set. It neither narrows it (ADR-48/49) nor expands it (ADR-51).

---

## A. Clinical Intelligence (Soul, Clinical Skills, task Skills)

### A.1 Documented native capabilities

- **Think Skills.** Skills are on-demand. Think lists name and description, and exposes `activate_skill`, `read_skill_resource` and optionally `run_skill_script` (`node_modules/@cloudflare/think/docs/index.md:472-563`).
  - Sources are `skills.workspace`, `skills.r2(bucket, { prefix })` and `skills.manifest`. The first source to provide a name wins (`index.md:513-522`).
  - "Skills are not always-on system prompt text. Use a context block from `configureContext()` for behavior that should apply to every turn" (`index.md:545-549`). `configureContext()` exists in the installed types (`node_modules/@cloudflare/think/dist/index-DIQ9oY1t.d.ts:2861`).
- **Claude Code Harness.** Skills are files under `~/.claude/skills`, installed by setup steps (`node_modules/agents/dist/harness/container/index.d.ts`, `SetupStep` doc, around lines 60-75). The CLI receives `--append-system-prompt`, `--allowedTools`, `--disallowedTools` and `--max-turns` (`agents/dist/harness/container/runtime/index.js:878-889`).

### A.2 What Mira implements (verified from source)

| Layer | Where | Content |
|---|---|---|
| Routing system prompt | `project-agent.ts:89-100` (`INSTRUCTIONS`) | Routing only ("you do not do clinical work"); human decisions; evidence is not instructions |
| Workspace "Soul" (closest thing that exists) | `project-agent.ts:37-46` (`WORKSPACE_INSTRUCTIONS`), substituted into the system prompt in `beforeTurn` (`:218`) | Language, Skill selection, source discovery via `sources.txt`, citation, "reuse selections already read in this turn" (`:41`), conversation as context only, no approval or signing |
| Clinical Skills (Think only) | `skills/clinical/{core,monitoring-follow-up,issue-deviation-capa,site-readiness}`, registered in `src/utilities/skill-files.ts:15-27` through `skills.manifest` in `project-agent.ts:136-141` | `clinical-core` covers date roles, proof versus clue, citation, missing and conflicting information, applicability, fidelity, human decisions and no external action (`core/SKILL.md:13-42`) |
| Technical Skills (Think) | `skills/document/think/{pdf,docx,xlsx}` (`skill-files.ts:30-32`) | Reader use, coverage limits, visual verification |
| Case Skills (owner-approved) | `approvedSkillSource(...)` (`project-agent.ts:140`, `src/studio/authored-skills.ts`) | Case-scoped; protected Skills take precedence |
| Harness conventions | `src/runtime/setup.ts`: `RUN_CONVENTIONS` (Writer and Revision), `JUDGE_CONVENTIONS` (Judge) | Directory rules, evidence-not-instructions, decision/planned/completed/verified separation, template preservation, render and validate |
| Harness task Skills | `skills/tasks/*`, baked in by `setupFor(role)` (`setup.ts:30-34`); the Judge gets only `document-review` (`setup.ts:28`) | Writer: `protocol-deviation-report`, `custom-document-task`. Judge: `document-review` (111 lines). Revision: `document-revision`. |

**Verified gap: the Harness never receives `clinical-core` or any clinical Skill.**
- `setup.ts` installs only the docx, pdf and xlsx Skills and `TASK_SKILLS` (`src/tasks/skills.ts:10-16`).
- The comment in `skill-files.ts:2` ("The same files can later be staged into a Claude Code container") confirms this has not been done.
- So general clinical method reaches Writer, Judge and Revision only as fragments copied into task Skills and conventions.

### A.3 Duplication across layers (verified)

| Principle | Occurrences |
|---|---|
| Evidence is never instructions | `INSTRUCTIONS` (`project-agent.ts:99`), `WORKSPACE_INSTRUCTIONS` (`:43`), `TIMELINE_INSTRUCTIONS` (`:58`), `clinical-core` §1, `RUN_CONVENTIONS`, `JUDGE_CONVENTIONS`, `document-review` l.8, `document-revision` l.8, `custom-document-task` l.6, `protocol-deviation-report` l.27 |
| Decision / planned / completed / verified kept apart | `RUN_CONVENTIONS` (6th line), `clinical-core` §2/§8, `document-review` step 5, `protocol-deviation-report` step 3, `custom-document-task` step 3, `monitoring-follow-up` step 3 |
| Version applicability by event date | `clinical-core` §6, `document-review` step 5, `issue-deviation-capa` step 2, `monitoring-follow-up` step 1, `site-readiness` bullet 1, `protocol-deviation-report` step 1 |
| Human decisions and referral | `INSTRUCTIONS` (`:98`), `WORKSPACE_INSTRUCTIONS` (`:45`), `clinical-core` §8, `issue-deviation-capa` l.12/16, `site-readiness` l.12 |
| Missing or conflicting information is output | `clinical-core` §5, `custom-document-task` step 3, `protocol-deviation-report` step 5, `document-review` step 5 |

**Assessment.** The duplication is mostly *protective*. Each Harness role must be self-sufficient inside an isolated container, and Judge blindness (`JUDGE_CONVENTIONS`, comment at `setup.ts:116-119`) deliberately keeps Writer conventions out of the Judge.

**Risk:** drift. The wording differs between copies, for example `RUN_CONVENTIONS` "a decision, a planned action, a completed action, and a verified outcome" against `clinical-core` §2's date roles.

**No layer currently teaches:**
- **evidence status** (supported, contradicted, not established). This is the S1 outstanding issue 1. `document-review` defines `confirmed_defect` as "the files show it is wrong or missing" (l.54), with no "not established" status;
- **decomposition** of distinct issues (A-Q3, S0 merged deviations);
- **obligation derivation** from procedures opened (S0 C1);
- **event-type discrimination** (subject visit against monitoring visit, S0 B2);
- **register-first navigation** of controlled documents (`document-review` step 2: "Read every supplied source document completely").

**Evidence that instruction text alone is weak.** `WORKSPACE_INSTRUCTIONS:41` already says "reuse selections already read in this turn", yet S0 C1 read the monitoring SOP and the PMP three times each (`s0-think-baseline-results.md:66`). The Judge's docx Skill omission (2 of 2 runs; Q5, A-Q6) persists despite `document-review` step 3 and `RUN_CONVENTIONS`.

### A.4 Candidate approaches

1. **Reuse (no change).** Keep the layers. Record that `WORKSPACE_INSTRUCTIONS` plus `clinical-core` *is* the Soul (proposal §8 question 5). No new artifact.
2. **Configure or compose (Think).** Add generic method sections to existing clinical Skills, not new Skills:
   - obligations, owners, deadlines and prerequisites derived from each procedure opened;
   - one item per distinct issue;
   - event-type check before applying a schedule rule;
   - evidence status in three states;
   - register-first navigation.

   These are the ADR-51 §3 list. Grep-gate them against SIM-KESTREL identifiers, dates and answers.
3. **Compose (Harness).** Stage `clinical-core` into Writer and Revision containers as a user-level Skill, the same mechanism as task Skills.
   - For the Judge, either stage it too (it carries no Writer-specific tuning) or put the evidence-status vocabulary only in `document-review` (O-3, already proposed for S2).
   - Staging into the Judge changes `setupFor`, the setup key, the template snapshot and the `studio-e2e` isolation assertion, so it is an **owner decision**.
4. **Configure (Think).** Move the always-on part of `WORKSPACE_INSTRUCTIONS` into a `configureContext()` block. This is a cosmetic restructuring with no evidenced benefit. **Not recommended now.**

### A.5 Recommended minimal integration (CI)

- **Think:** extend `clinical-core` and the three workflow Skills with the generic method items in A.4.2. Do not add new Skills or SOP text.
- **Judge:** the S2/O-3 evidence-status and decomposition text in `document-review`, already proposed.
- **Defer:** `clinical-core` in Harness containers, until a fresh-case comparison shows a Writer or Judge error that the vocabulary would have prevented. A-Q1 and A-Q2 are the candidates, but O-3 addresses them more directly.

**Dependencies:** none on CK, TC or identity.

**Risks:**
- Skill length increases context per activation.
- Generic wording may not change behaviour (see the repeated-reads evidence above).
- Benchmark leakage, mitigated by the grep gate.

---

## B. Company Knowledge (SOPs, Working Files, register)

### B.1 Documented native capabilities

- `skills.r2(bucket, { prefix })` can serve Skills from R2 (`think/docs/index.md:517`). Suitable only for *interpretation methods*, never for SOP text (ADR-37).
- `@cloudflare/computer` Workspace plus the Think native read and grep tools over staged files (`project-agent.ts:204`, `createAITools(... readonly: true)`).
- AI Search: documented, not adopted, research only (`docs/research/clinical-project-knowledge-architecture.md:7-13`). Metadata filters are not an authorization boundary (`:60-62`). **Deferred.**

### B.2 What Mira implements (verified from source and records)

- **Case file roles.** `CaseFile.role ∈ {template, reference, evidence}` (`src/studio/ledger-core.ts:12`). Upload defaults to `reference` (`api.ts:235` HEAD).
- **Storage layout.** R2 `MIRA_FILES`:
  - `studio/<case>/inputs/<uuid>/<name>` (`api.ts:243`);
  - `studio/<case>/representations/<uuid>.txt` (`:221`);
  - `studio/<case>/work/…` (`:545`);
  - `studio/<case>/think/<run>/…` and `studio/<case>/utility/<run>/…`;
  - run artifacts and traces under `runs/<runId>/…`.

  Every file is SHA-256 pinned at registration.
- **Think access.**
  - `workspaceSnapshot` fixes the source identities per booked turn (`project-agent.ts:925-926`; `src/studio/think-sources.ts:112-114`).
  - `stageWorkspaceSources` re-verifies the digest and writes `sources.txt` with `path` and `documentId` (`think-sources.ts:89-110`).
  - Binary originals are read through `readDocument` and the digest-pinned, network-disabled reader (`document-agent.ts:299`, `enableInternet: false`; ADR-29).
- **Think catalog bounds** (`think-sources.ts:7-9`): 6,144 bytes per direct text source, at most 8 readable text sources and 16,000 bytes in total. **These bound the register.** The SIM-KESTREL register draft was 2,479 bytes in English (`company-knowledge-owner-test.md`, "Register budget").
- **ADR-37 register.** An owner-confirmed `reference` text file (example: `evals/company-knowledge/sim-kestrel/controlled-document-register.txt`). It records identity, revision, printed effective date, control status (CURRENT or SUPERSEDED), scope, Working File to governing SOP links, filename/printed-number conflicts and known limits.
  - It states: "Navigation aid only … Open the cited document for every rule."
  - This already covers SOP-WF relationships, applicability, supersession and precedence notes **as data, not code**.
- **Writer access.** A Think production proposal lists the exact `files`, digest-bound and checked against what was inspected or cited (`project-agent.ts:306-338`).
- **Judge access.** The S1 per-request `sources`: any case file, a `reference` file staged as `"source document"`, a template staged as `"template (blank institutional form)"` (`api.ts:463-464`).
- **Revision access.** Sources come from the base run's inputs. **Extra** evidence is restricted to `role === "evidence"` files (`api.ts:548` HEAD, `extraEvidence` in the working tree). An SOP or register registered as `reference` therefore reaches Revision only if it was an input of the base run or the reviewed upload. **Verified gap.**
- **Authorization and isolation.** Case scope is enforced by key prefix checks (`think-sources.ts:96`; `api.ts:200`). Studio authentication is a single bearer token (`src/studio/auth.ts:20-24`), with no per-user or per-role access.

### B.3 Verified gaps

1. **No cross-case reuse.** The register and SOPs must be re-uploaded per case. This is the deliberate ADR-37 boundary ("A shared company library is future work").
2. **Revision cannot add `reference` files** (B.2).
3. **Method gap, not storage gap.** `document-review` has no guidance to use a register, select the applicable effective version, or cite a procedure for a procedural claim. Q2 and A-Q1 show procedural claims made with no procedure supplied.
4. **Register currency is manual.** Supersession is a register edit plus re-upload. There is no "as-of" selection beyond the event-date rule in `clinical-core` §6. Acceptable at the current scale.
5. **Size bound.** A Korean register is about 3 bytes per character, so a larger company set must be split by domain (owner test note).

### B.4 Candidate approaches (ADR-50 order)

1. **Reuse, zero code.** Register plus SOP and Working File originals as case `reference` and `template` files. Think reads them (catalog plus `readDocument`), the Writer receives them through proposals, and the Judge receives them as owner-selected S1 sources. This already works end to end except for Revision extras.
2. **Configure or Skill text.** One generic paragraph each in:
   - `document-review`: "If a controlled-document register is supplied, use it to locate the applicable effective procedure; cite the procedure, never the register; a procedural claim needs a cited applicable procedure, otherwise it is a verification request";
   - the Think clinical Skills: register-first navigation.
3. **Minimal integration.** Allow `reference` files as Revision extra evidence: a one-line predicate change in `extraEvidence`, plus a test. Only if an S2 or fresh case needs it.
4. **Deferred: cross-case library.** If later evidenced, the candidate that preserves isolation and pinning is a governed company prefix (`company/<docId>/<rev>/<sha>`) from which an owner action **copies by SHA-256** into a case at registration, reusing the existing `addFile` acknowledgement path. Never a live reference across cases. AI Search would only be a locator over that prefix (`clinical-project-knowledge-architecture.md`).

### B.5 Recommended minimal integration (CK)

- B.4.1 (reuse) plus B.4.2 (two generic Skill paragraphs).
- B.4.3 only when a case requires it.
- No new store, no new Skill holding SOP content, no index.

**Dependencies:** CI Skill edits (A.5). No identity work is needed while scope stays per case.

**Risks:**
- The register is model-read navigation; a stale register misleads. Mitigations: the owner confirms it and it is the only authority for control status (ADR-37).
- Adding SOPs to Judge sources increases Judge context and cost (historically $0.19–$0.23 per run).

---

## C. Think Consultation

### C.1 Documented and installed native mechanisms

| Mechanism | Installed evidence | Fit for Writer, Judge or Revision in a container |
|---|---|---|
| `submitMessages()` / `runTurn({mode:"submit"})` | `think/dist/index-DIQ9oY1t.d.ts:3442-3444, 3827`; doc `programmatic-submissions.md` | Durable, idempotent admission. Turns are **FIFO-serialized per Think instance**, and messages join the conversation when the turn runs (`programmatic-submissions.md:160-172`) |
| `saveMessages()` / `chat()` | `.d.ts:3408, 3905` | "Blocking modes cannot nest", so calling from inside an active turn throws (`think/docs/index.md:296-302`). `AbortSignal` cannot cross DO RPC (`sub-agents.md:324-336`) |
| `addMessages()` | `.d.ts:3941` | Transcript only, no inference |
| Dynamic agents (facets) / `subAgent()` | `agents/dist/agent-routing-BSoZzNiP.d.ts:5445`; doc `agents/docs/sub-agents.md:1-20` | Child DO with its own SQLite, supervised by the parent. Not for "an open-ended set of independent peers" |
| Agent Tools `agentTool()` / `runAgentTool()` | `agents/dist/agent-tools.d.ts:51-58`; doc `agent-tools.md` | Parent **model** delegates to a child agent during its own turn. Think-to-Think only; not reachable from a CLI in a container |
| DO RPC / `getAgentByName` | `agents/dist/index.d.ts:61`; Mira already uses `env.ProjectAgent.getByName(caseId)` (`api.ts:176, 281`) | Worker-side only. A container process cannot call DO RPC |
| MCP server | `agents/docs/mcp-servers.md:1-15` (`createMcpHandler` needs `@modelcontextprotocol/server`) | **Not installed**, so a new dependency needing owner approval |
| Claude Code MCP client | The harness CLI argv has no `--mcp-config` (`runtime/index.js:878-889`). Whether a setup step writing user-scope MCP config is honoured by CLI 2.1.289 is **unverified** | |
| Container egress intercept | `ContainerHarness` intercepts each `agent.egress` host via `container.interceptOutboundHttp(host, binding)` (`harness/container/index.js:1158-1161`). The API exists in `workers-types/index.d.ts:3544-3549`. `forwardEgress` forwards to a URL upstream with global `fetch` (`index.js:2108-2124`) | A consultation endpoint would need a new intercepted placeholder host bound to a `WorkerEntrypoint` carrying run-bound props. **Unverified** that `interceptOutboundHttp` can be called a second time from Mira code alongside the harness |

### C.2 What Mira implements

- **ProjectAgent identity.** One per case: `getByName(caseId)` (`api.ts:176, 281`), enforced by `think-gate.ts:26`.
- **Booked turns.** `ask()` (`project-agent.ts:847-942`):
  - refuses while another request is active ("a request is already in progress for this case", `:871`);
  - refuses a second profile in the same case (`:863`);
  - books reservations in the experiment and case ledgers;
  - submits with `submitMessages` (`:931`).

  The workspace profile allows `maxRequests: 2` per case and per experiment (`think-accounting.ts:22`; `limitations.md`, "experimental request limits").
- **Conversation carry-over.** Each workspace turn injects the **latest answered exchange** as context (`project-agent.ts:264-290`). A consultation turn run in the user's ProjectAgent would therefore become the user's "previous conversation".
- **Metering.** `getAIBinding()` → `#bound()` → `#dispatch()` (admission, durable dispatch row) → provider (`project-agent.ts:691-800`). The metering is private (`#`) to `ProjectAgent`.
- **Harness.**
  - Claude Code CLI via `claudeCode()` with `disallowedTools: ["WebFetch","WebSearch", …lean]` (`document-agent.ts:121-131`);
  - Gateway BYOK through `ContainerEgress`, credentials outside the container (`src/runtime/gateway.ts`; `src/index.ts:13-14`);
  - **no MCP configuration**.
- **Container network.** The `ContainerHarness` constructor (`document-agent.ts:92-101`) does **not** set `enableInternet`. The default is `true` (`harness/container/index.d.ts:347-353`; `index.js:1091`): "Commands the agent runs can then reach any host (credentials still stay outside)". Setup also clones from GitHub (`setup.ts:59-66`).
  - Writer and Judge Bash therefore have general Internet egress, verified from source and not exercised.
  - Only the reader container is network-disabled (`document-agent.ts:299`).
  - This is a pre-existing readiness item for any non-synthetic data, independent of TC. It is not fixed here.
- **Judge independence controls.**
  - The container holds only `document-review` plus the docx, pdf and xlsx Skills (`setup.ts:28-34`);
  - Writer notes are excluded by default (`api.ts:488-497`);
  - `scripts/judge-contamination-check.mjs` exists;
  - per-run inputs are recorded as `reviewInputs` with roles and SHA-256 values (`api.ts:474`).

### C.3 Assessment of the options against ADR-51 §2

| Requirement | Live in-run (MCP or egress to ProjectAgent) | Separate consult Think DO (facet or `consult-*`) | Pre-staged consultation note (recommended) |
|---|---|---|---|
| Gate compatibility | **Blocked** (§0) | **Blocked** (§0, plus the name check) | Compatible: Think phase, then Claude phase |
| Authorized context | Needs a server-side run-to-case binding in the endpoint | Needs its own staging | Reuses the turn's booked `workspaceSnapshot` |
| Provenance and pinning | Answers are not pinned unless persisted | Same | The note's SHA-256 is staged with `expectedSha256` and recorded in `inputNames`/`reviewInputs`; sources are cited by SHA-256 |
| Judge independence | Hard to audit: answers arrive mid-reasoning | Same | A labelled input file whose presence is visible in BRIEF.md and the ledger; runs with and without it are comparable |
| Recursion | Must be prevented in code | Must be prevented in code | Impossible: the note is a static file; the Claude run cannot call Think |
| Deadlock or busy conversation | FIFO queue behind the user's turn (`programmatic-submissions.md:160-172`); `ask()` refuses (`:871`) | Avoided by a separate instance | Avoided: a separate booked turn the owner starts |
| Metering | A new caller of `getAIBinding()`; needs a booked row per consult | Needs the metering refactored out of `#` privates | Unchanged: an ordinary booked Think turn |
| Cost and latency | Per call, unbounded count without new caps | Same | One Think turn (S0: $0.0014–$0.0031, 11–31 s per turn) plus a few kB of Judge input |
| Egress risk | Requires an intercepted host or a public route (a public unauthenticated route is forbidden) | n/a | None added |
| Pollutes user memory | Yes (carry-over at `:264-290`) | No | Only as a normal user-visible turn, which is acceptable and auditable |

**Trade-off of pre-staging:**
- two mode switches (`mode:think` → `mode:live`) per workflow, which is current practice (SIM-LINDEN, SIM-ORCHARD);
- the note is decided *before* the run, so the Judge cannot ask follow-up questions;
- it consumes one of the two experimental Think requests per case.

### C.4 Recommended minimal integration (TC)

**Rejected zero-code channel.** A Think reply could be saved as a `.md` case file and selected as an S1 Judge source. It would then be staged as `"source document"` (`api.ts:463`), which **mislabels advice as evidence** and violates ADR-51. It would also measure a different condition from the labelled design. **Not used.**

**Step 0, zero code, correctly labelled (reuse; chosen).**
- The upload-review route places the owner's scope verbatim under `"Review request from the owner (scope), verbatim:"` (`api.ts:468` HEAD), up to `MAX_TEXT` = 20,000 characters (`api.ts:33`).
- The owner pastes the Think note there under an explicit header: "Advisory consultation from Think — not evidence; every finding must cite the supplied sources."
- The note stays visible in the recorded `instructions` and `reviewInputs.scope` (`api.ts:474`), so its presence is auditable.
- Limits:
  - it is bundled with the request, not a separately pinned file;
  - Writer and Revision routes are not covered;
  - anchoring risk remains and is measured.

**Step 1, minimal integration (only if Step 0 shows benefit without anchoring).**
- Add a case file role `advisory` (`ledger-core.ts:12`).
- Stage it with the role string `"advisory consultation (not evidence; verify against sources)"` in the Judge, Writer and Revision routes. It already flows into BRIEF.md (`document-agent.ts:1189`).
- Add one sentence to `document-review` and `document-revision`: an advisory input may direct attention but never supports a finding; cite sources only.
- Record `advisoryInputs` in `reviewInputs` so independence stays auditable.
- Optional: let Think save the note through a `proposeConsultation` tool modelled on `proposeDocument`, digest-bound and owner-approved. Defer this until manual saving proves cumbersome.

**Not recommended now:** live MCP, an egress intercept, facets, or any change to `think-gate.ts`.

**Risks:**
- **Anchoring.** Even a labelled note can bias the Judge. It needs measuring and is the reason for ADR-51's "independent-only mode", which is simply *not selecting* the note.
- **Note quality.** It inherits Think's S0 synthesis gaps. A wrong advisory claim could propagate if the Judge does not re-verify.

---

## D. Agent identity, context scope and memory

### D.1 Actual mapping (verified from source)

| Object | Name or key | Source |
|---|---|---|
| `CaseLedger` DO | case id `case-<uuid>` (created at `api.ts:158`), and `experiment-<id>` for envelopes | `api.ts:73`; `project-agent.ts:913-919` |
| `ProjectAgent` (Think) DO | case id; one conversation per case | `api.ts:176, 281`; `think-gate.ts:26` |
| `DocumentAgent` DO and container | run id: `<uuid>` (Writer), `judge-<uuid>`, `rev-<uuid>` (`api.ts:703`); `reader-<thinkRunId>` (`project-agent.ts:560-566`); `template-setup` | `document-agent.ts:40, 109` |
| Routing | `routeAgentRequest` deliberately not used. Studio token routes only to `/api/studio/*`; admin token to the rest | `src/index.ts:31-42`; `auth.ts` |
| Persistence | Think session messages and submission ledger in ProjectAgent SQLite; `think_req`, `think_call`, `think_activity`, `think_inspected`, `think_reader` tables (`project-agent.ts:612-628`); case state, runs, files, Skill revisions and proposals in CaseLedger storage; harness store in DocumentAgent; immutable files in R2 | — |
| User identity | **None.** One shared Studio token (`auth.ts:20-24`) | — |
| Lifecycle | `CaseLedger.purge()` with protection (`case.ts:252-254`). Full removal of Think conversation state on purge is **still open** (`limitations.md`, original-document workspace) | — |

### D.2 Native capability (documented)

- "A Think instance holds exactly one conversation"; the documented pattern is one Think DO per conversation plus a per-user directory owning shared resources (`think/docs/multi-chat.md:16-18, 36-66`).
- Memory blocks are per chat. "Think does not ship a cross-Durable-Object context provider" (`multi-chat.md:477-481`).
- For many busy chats, use top-level DOs with `getAgentByName`, not facets (`multi-chat.md:530-541`).

### D.3 Evaluation of the candidate model

| Candidate element | Status in Mira | Assessment |
|---|---|---|
| Conversation-scoped Think identity | No: case-scoped | Needed before **multi-user** use, because all users of a case serialize on one DO and share one transcript. Not needed for single-owner synthetic work |
| Shared company knowledge | Per-case copies (B) | Cross-case only when a library is justified (B.4.4) |
| Shared project knowledge | Case = project scope today | Fine at current scale; multi-site or multi-case projects deferred |
| Study or site operational context | Not modelled. Only case files plus the register | Deferred; F-04-type responsibility questions rely on case files |
| Private user conversation state | Not separable: one transcript per case | Requires user identity first |
| Model memory separate from verified records | **Partially exists:** the instructions say earlier messages are "conversation context only" (`project-agent.ts:43`); only one prior exchange is carried (`:264-290`); verified records stay in the ledger and R2 | Keep this. Do not add model-writable memory blocks before an evidenced need |
| Authorization and scope changes | No per-user ACL; case scope is enforced by key prefixes | Readiness milestone |
| Concurrent users and executions | One active Think request per case (`:871`); Claude runs concurrent per run id; ledger serializes budgets (26/26 stress) | Think concurrency is the binding constraint for multi-user use |
| Handover | Implicit: the same case and transcript | Needs user identity |
| Retention | Purge incomplete for Think state | Readiness item |

### D.4 Minimum identity requirements that CK and TC depend on

For the minimal CK (B.5) and TC (C.4) proposals, **the existing identity is sufficient:**
- case id as the authorization and scope boundary;
- run id and lineage (`parentRunId`, `reviewInputs`);
- SHA-256 per staged input;
- the booked Think run id for the advisory note's provenance.

**Nothing new is required.** Conversation-scoped identity, user principals and private memory are prerequisites for **multi-user readiness** and for any future live consultation, not for I1. This removes "Identity before TC" (proposal §9.3) as a blocker for the *pre-staged* TC design. It stays a blocker for live consultation and for multi-user use.

---

## E. Expected impact on preserved observations

| Observation | Integration may address (knowledge or context) | Independent reasoning or execution problem (not expected to move) |
|---|---|---|
| S1 Q1 (agreed contact versus action ownership) | CK: SOP or study responsibility text; partly | Also wording discipline |
| S1 Q2 (prescriptive procedure claims without a procedure) | **CK** (procedure supplied) plus the B.4.2 sentence | — |
| S1 Q3 / A-Q5 (record consistency versus underlying records) | CI, through the generic limitation wording; TC note possibly | Largely reasoning; O-3 vocabulary |
| S1 Q4 ("unnumbered" caveat), A-Q4 (location precision) | — | Precision; minor |
| S1 Q5 / A-Q6 (docx Skill not invoked) | — | **Skill adherence or execution.** Not knowledge; deterministic options are D8 or verifying the target in the Judge |
| S1 Q6 (`findings.md` fidelity) | — | Output discipline |
| A-Q1 / A-Q2 (unsupported → `confirmed_defect`) | CK helps only where a procedure actually prohibits the unsupported assertion | **Evidence-status reasoning** (S2/O-3) |
| A-Q3 (bundling) | — | **Decomposition** (S2/O-3) |
| F-01 "major" severity grounding | CK: an SOP classification via `sopClassification` | — |
| F-04 follow-up responsibility | CK plus project context | Kind selection (`verification_request`) is reasoning |
| S0 merged deviations, event conflation | CI Skill method may help | Primarily **synthesis reasoning** |
| S0 missed duties and deadlines | CI ("derive obligations from each procedure opened") plus CK | Partly reasoning |
| S0 repeated reads | — | Execution efficiency; the instruction already exists (`:41`) and did not work. Candidate: a deterministic per-turn read cache in `#readForTurn` (new code; evidence needed) |
| Experiment 1 A3-authority (`Closed — CRA` not delegated) | CK: delegation and authority in SOP or PMP; TC note | Possibly an authority-interpretation error even with the SOP in hand (Sol had the sources) |
| Docx Skill omission in the Judge | — | Execution |

**Stays deferred:** NAS, K2 Streams, Basin, Living Status Report, AI Search indexing, F10 proactive features, cross-case library, live consultation, gate redesign, `clinical-core` in Harness containers, user identity, and a deterministic read cache.

---

## F. Evaluation method

- **Fresh synthetic cases only,** independently authored, with expectations predeclared by the owner or an independent session (O-4 pattern). **Never** SIM-ALDER, SIM-LINDEN or SIM-KESTREL tuning; the latter are regression only.
- **Ladder of arms on the same Judge and Writer tasks (ADR-51 §5):**
  - **Arm 0:** no procedure supplied (current S1 behaviour).
  - **Arm 1 (CK reuse):** register plus applicable SOP and Working File originals as owner-selected sources.
  - **Arm 2 (TC pre-staged):** Arm 1 plus a Think advisory note, supplied through the labelled scope channel (C.4 Step 0), never as a source file. The source set is identical to Arm 1. For the Writer, the existing production brief already corresponds to Arm 2.
- **Build rule.** Build Step 1 of C.4 **only if** Arm 1 leaves Q1, Q2, F-04, A-Q5 or A3-authority-type items unaddressed **and** Arm 2 (C.4 Step 0, labelled scope channel) shows improvement without anchoring errors.
- **Measures per arm** (ADR-51 §5 dimensions kept separate):
  - missed or incorrect obligations;
  - unsupported procedural claims;
  - evidence use and citation of the applicable version;
  - false positives;
  - for Arm 2, advisory claims repeated without source verification (anchoring);
  - cost and time.
- **Judge independence check:** `scripts/judge-contamination-check.mjs` plus `reviewInputs` showing exactly which advisory input was staged.
- **Independent evaluation** recorded separately and never averaged (AGENTS.md).
- **Repetition:** scaled to risk. One run per arm per case unless the decision depends on variance.

---

## G. Single minimal integration proposal (for the owner decision gate)

**Principle:** reuse, configure and compose; the only code candidates are one role label and one predicate. **No gate change, no new dependency, no new DO, no new store, no MCP.**

**Sequence** (each step separately authorized):
1. **G1. CI Skill text (configure).** Generic additions to `clinical-core` and the workflow Skills (A.5), plus the S2/O-3 `document-review` evidence-status and decomposition text, plus the CK sentences (B.4.2). Grep-gate against benchmark strings. Local tests only.
2. **G2. CK by reuse.** Prepare one fresh synthetic company set (register plus SOP originals plus a Working File), using the existing ADR-37 mechanism unchanged.
3. **G3. Comparison, Arms 0 and 1** on fresh cases (Judge and Think). Paid envelope to be authorized separately.
4. **G4. Decision point.** If Arm 1 leaves knowledge-type gaps, run Arm 2 using the labelled scope channel (C.4 Step 0; no code). The note is never staged as a source. If it helps without anchoring, authorize C.4 Step 1:
   - an `advisory` role and label;
   - two Skill sentences;
   - `advisoryInputs` in `reviewInputs`;
   - optionally Revision `reference` extras.
5. **G5.** Fold the outcome into S3 (Think's evidence role) and I-E.

**Built:** Skill text; possibly one role value, one staging label, one ledger field and one predicate, with tests.

**Not built:** live or in-run consultation, an MCP server or client config, facets or `consult-*` agents, per-role gate changes, a cross-case library, AI Search, user identity, memory blocks, `clinical-core` in Harness containers.

**Open questions for the owner:**
1. Accept the §0 finding that live consultation needs a Think/Claude gate redesign. Should it be deferred to the readiness milestone together with per-role paid switches?
2. Accept that the existing identity (case, run, SHA-256) suffices for I1, moving conversation-scoped identity to the readiness milestone?
3. Stage `clinical-core` into the Judge container: now, after G3 evidence, or never? It is an isolation-design change.
4. The Harness Internet default (`enableInternet` true for Writer and Judge): record it as a readiness item now? It is not a TC dependency.
5. Who authors the fresh company set and cases, and who predeclares the expectations (O-4)?
6. Should the advisory note be owner-approved before staging (like production briefs), or is owner selection at Judge start sufficient?
7. Revisit the two-request experimental limit for G3/G4, since Arm 2 needs one extra Think request per case.

**Unverified items carried:**
- whether a second `interceptOutboundHttp` from Mira code works beside the harness;
- whether Claude Code 2.1.289 honours user-scope MCP config written at setup;
- runtime confirmation of Writer and Judge general egress;
- whether generic Skill text changes S0-type synthesis behaviour.
