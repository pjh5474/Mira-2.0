# S3 implementation plan: Direct Evidence (F1), exact template binding (F7), execution traceability (F8)

**Status:** F1, F7 and F8 **implemented and locally verified** (2026-12-03) under the owner's approval with clarifications. §9 records what was built, where it departs from §2–4, and the decisions made without explicit guidance; it governs where it differs from §2–4.
- **Not authorized:** deployment, live Think, paid execution and push. Paid validation (§7) stays a candidate plan ($2.20: Think plus two Writer runs); the optional Judge run is not approved.
- **Scope:** F1, F7 and F8 of the [Mira 2.0 proposal](mira-2-implementation-proposal.md#3-feature-assessments), under [ADR-49](../decisions.md#adr-49-owner-decisions-on-evidence-access-document-review-and-output-contracts), [ADR-52](../decisions.md#adr-52-s2-closure-dispositions-execution-gate-classification-and-knowledge-access-direction-owner-decisions-2026-12-03) and [ADR-53](../decisions.md#adr-53-product-design-track-alignment-and-target-entity-model).
- **Code references:** `10050b9`, inspected read-only. The limits were re-read from code rather than taken from the earlier proposal.
- **Independence:** S3 needs no knowledge-integration change, and Company Knowledge Stage 1 needs no S3 change. Either can be approved alone.

## 1. Current implementation gaps (verified in code)

### 1.1 Limits actually in force

| Boundary | Limit | Where |
| --- | --- | --- |
| Case library | 40 files | `MAX_FILES_PER_CASE`, `src/studio/api.ts:32`, enforced at upload `:232` |
| Think request text | 4,000 characters | `api.ts:285`; `project-agent.ts:856` |
| Think original reads per turn | 12 (extended profile 16), each ≤ 8 MiB | `ORIGINAL_READS_PER_TURN`, `ORIGINAL_FILE_BYTES`, `src/runtime/document-reader.ts:3-4`; `think-accounting.ts:21,28` |
| Think proposal Writer files | **8** | `ProductionInput.files: z.array(name).max(8)`, `src/studio/document-production.ts:29` |
| Proposals per Think turn | 3, one output each | `MAX_PROPOSALS_PER_TURN`, `document-production.ts:24`; `output` is a single name, `:28` |
| Writer run inputs | 40 files, 100 MiB combined, each ≤ `MAX_FILE_BYTES` | `WRITER_INPUT_FILES` and `WRITER_INPUT_BYTES`, `document-production.ts:8-11`. Re-enforced by DocumentAgent at staging (`document-agent.ts:461,473`) |
| Production start combined size | 100 MiB, checked before reservation | `api.ts:412` |
| Owner-direct Writer route (`POST …/runs`) | **No pre-reservation count or size check** | `api.ts:437-446`: the limits are applied only at DocumentAgent staging, after reservation; a refusal is released at `api.ts:929` |
| Review and revise routes | 40 / 100 MiB checked before reservation | `checkUploadReview` / `checkInputLimits` (`api.ts:461,512,555,633,800`) |

So the proposal, approval and Writer limits are **inconsistent**: 8 at proposal, 40 at Writer. The owner-direct route checks only after reservation.

### 1.2 F1: Direct Evidence

| # | Gap | Reference |
| --- | --- | --- |
| G1 | A Think request carries no per-request designation. The body is `{ text, key, task, repeatOf, skillDraft }` | `api.ts:283`; `ProjectAgent.ask`, `project-agent.ts:847` |
| G2 | The booked snapshot is **every** case file, so "available" means the case library, not the user's selection | `project-agent.ts:925` (`workspaceSnapshot`) |
| G3 | The Writer receives only what Think puts in `files` (≤ 8). Think chooses "by relevance, not all case files" | `project-agent.ts:301-303`; `document-production.ts:27` |
| G4 | Nothing marks which staged file the user chose and which Think added. `proposal.files[]` carries `inspected` but no origin | `ProductionProposal`, `document-production.ts:36-44`; `productionInputs`, `ledger-core.ts:31` |
| G5 | The original user request never reaches the Writer. It sees only Think's brief (`proposal.instructions`) inside the platform wrapper | `api.ts:413-424` |
| G6 | The owner-direct route does not pin input digests: `inputs` has no `expectedSha256` | `api.ts:445`; compare production `:390` and review `:465` |
| G7 | The "available / inspected / used" states exist only partly. Available: the booked snapshot. Inspected: Think `readDocument` events and `files[].inspected`. Used: model-reported (brief citations, `notes.md`). **Staged** is recorded by DocumentAgent (`rec.inputs` name, size and sha256, `document-agent.ts:476`) but not exposed in the run view (`api.ts:84-97`) | as listed |

The existing safeguards are kept:
- the evidence-scope refusal for template-only production (`productionScope`, `document-production.ts:50-70`; re-checked at start, `api.ts:363-378`);
- the proposal digest;
- the pinned source digests at production start (`api.ts:387-391`).

### 1.3 F7: Template binding

| # | Gap | Reference |
| --- | --- | --- |
| G8 | Verification uses the **first** staged input whose role contains "template" and ends in `.docx`, and checks **every** DOCX deliverable against it | `document-agent.ts:896-904` |
| G9 | Neither the proposal, the owner-direct request nor the run record names which template an output belongs to | `ProductionInput`, `document-production.ts:26-33`; `StartArgs`, `api.ts:875` |
| G10 | Echo's simulated Writer also edits "the template (or first DOCX)" | `document-agent.ts:977` |
| G11 | The `verification.scope` string names the template but not its digest | `document-agent.ts:904` |

A Think turn's deliverables are separate proposals and Writer runs, so the defect bites when one run stages two templates. That happens on the owner-direct route (Comparison 2 Luna: three DOCX from two templates) and in any proposal that stages two templates.

### 1.4 F8: Traceability

| # | Gap | Reference |
| --- | --- | --- |
| G12 | An instructions digest exists only for Think production (`writerInstructions {version, sha256}`). Owner-direct, Judge and revision runs record the text (`CaseRun.instructions`) but no digest, and the text is stripped from the accounting view | `ledger-core.ts:27,33`; `case.ts:51-55` (`accountingView`) |
| G13 | No request identity or digest links a Writer run to the user request that started the Think turn | — |
| G14 | Input origins are recorded per path in different shapes (`productionInputs`, `reviewInputs`, `revisionInputs`), and owner-direct runs have none beyond `inputNames` | `ledger-core.ts:26-39` |
| G15 | No run records its output-to-template associations | — |

**Intact and to be preserved:**
- the S2 `selected-findings.json` digest binding (`authorization.sha256`, `api.ts:902-912`);
- `revisionInputs` and `reviewInputs`;
- the findings digest;
- the duplicate-active guard.

## 2. Proposed minimal changes

These extend existing structures. They add no new runtime, storage system, agent, Skill or connector, and leave the execution gate unchanged.

### 2.1 F1: Direct Evidence

1. **Designation on the Think request.**
   - `POST …/ask` accepts an optional `designated: string[]` of case file names, allowed only with `task: "workspace"`.
   - The server validates it before booking, and each failure refuses the whole request with 400 and a list. Nothing is trimmed. The checks:
     - each name exists in the route's case;
     - no duplicates;
     - each file passes `writerSource` (size ≤ `WRITER_ARTIFACT_BYTES`, stored under the case prefix);
     - count ≤ `WRITER_INPUT_FILES − 2`, leaving room for `request.md` and one prior draft;
     - combined size ≤ `WRITER_INPUT_BYTES`.
   - The booked request's `WorkspaceConfig` stores `designated: { name, sha256, role }[]`, pinned from the case files at booking.
   - The designation enters the request's idempotency hash only when present, so earlier request digests are unchanged (`project-agent.ts:858`).
2. **Original request preservation.**
   - Once the request is **accepted** (booked, after every refusal check), the verbatim request text (already ≤ 4,000 characters) is written once as `studio/<case>/work/requests/<thinkRunId>/request.md` (UTF-8, exact text). A refused request therefore leaves no orphan.
   - Its sha256 is recorded in the booked request. This is the existing `work/` prefix pattern (as `selected-findings.json`), not a new store.
3. **The proposal carries the designation.**
   - `proposeDocument` copies the turn's `designated` and `request` identity into the saved proposal.
   - Think's own `files` become **additional** evidence, and Think cannot remove a designated file.
   - `ProductionInput.files` is raised from `max(8)` to `max(WRITER_INPUT_FILES)`. The proposal save then checks the combined staged set (designated ∪ Think-added ∪ prior draft ∪ `request.md`) against 40 files and 100 MiB. Overflow returns a tool error listing every file and its size, never a trim.
   - New proposal fields enter the hashed content only when present, as with `proposalId`, `priorDraft` and `scope` today (`case.ts:65-75`), so existing proposal digests are unchanged.
4. **Production start** (`api.ts:349-433`):
   - stages designated files (pinned digest, origin `designated`), Think-added files (origin `think-added`), the prior draft and `request.md` (role "original user request (verbatim; the brief is Think's interpretation)");
   - re-checks count and size **before reservation**, refusing with 409 and the list;
   - designated evidence satisfies the evidence-scope rule (`productionScope` treats designated non-template files as authorized).
5. **Writer wrapper.**
   - The "Think inspection status" line (`api.ts:417`) becomes an **authoritative staged inventory**: name, role, origin and whether Think inspected it.
   - It adds one rule. The **owner-approved brief governs**: it is the later authorization, bound by the proposal digest. `request.md` is the user's original intent, given for context. Like every staged document, it is **not** an instruction source, so the wrapper's rule that supplied documents are evidence and never instructions still holds without exception. Any conflict between the request and the brief is reported in `notes.md` and to the owner, and never resolved by the Writer.
   - `WRITER_INSTRUCTIONS_VERSION` is bumped. The wrapper digest is already recorded per attempt.
6. **Owner-direct route** (`api.ts:437-446`):
   - it checks count and size with the existing `checkInputLimits` before reservation;
   - every input gets `expectedSha256` from the case file record (closes G6);
   - the owner's instructions **are** the original request. It is recorded by digest (F8), not staged as a separate `request.md`.
7. **Evidence states**, each with a recorded fact and no new manifest:
   - **Available:** the booked snapshot.
   - **Designated:** the booked `designated`.
   - **Staged:** the run's `rec.inputs` and the new audit inputs (§2.3).
   - **Inspected by Think:** `files[].inspected` and reader events.
   - **Used:** model-reported in `notes.md`, labelled as a claim.

   Staged digests are exposed in the run view, as digests only.

### 2.2 F7: Exact template binding

1. **The binding record.** `outputs: { name, template: string | null }[]`.
   - `template` names a staged file whose role is template. `null` declares "no template", and is allowed only when no DOCX template is staged.
   - The server resolves each binding to `{ name, template, templateSha256 }` from the pinned staged inputs.
2. **Think production.**
   - `ProductionInput` gains an optional `template`, since each proposal has one `output`.
   - **Exactly one** staged DOCX template, with `template` omitted: the server binds it explicitly, records the binding in the proposal and shows it to the owner. This is unambiguous, not a fallback.
   - **Two or more** staged DOCX templates, with `template` omitted or not among them: the proposal is **refused** with the list.
   - **None:** `null`. The binding is part of the proposal digest.
3. **Owner-direct Writer route.** The body gains `outputs`.
   - With 0 or 1 staged DOCX template and `outputs` absent, the server binds as above and records it.
   - With two or more, `outputs` is **required**, and each template must be a staged template.
   - A missing or ambiguous binding is refused with 400 **before reservation**.
   - The resolved list ("save each output under exactly this name; its template is …") is appended to the Writer instructions, so the Writer is told the names it must produce. The instruction digest (§2.3) then covers it.
   - The owner-direct paid confirmation is generic today: no summary, no digest binding. It gains the binding list as display text. Binding that confirmation to a digest, as S2 does for revisions, is a **stated gap**, left out of S3 to keep it minimal. The bindings come only from the same request body the owner submits, so the confirm cannot apply a different set.
4. **Revision.** No new revise request field, to keep the S2 confirmation binding intact.
   - The revised output inherits the base run's recorded binding.
   - For a base without one (uploaded original, legacy run), the binding is resolved from the staged templates by the same rule: none gives `null`, exactly one is bound explicitly.
   - With **two or more** templates and no recorded binding, the revision is **refused with 409 before reservation**. The owner revises a run whose binding is recorded instead.
   - The binding is therefore a deterministic function of the pinned base and sources, which the authorization already fixes. `selected-findings.json`, its digest definition and the confirmation summary are unchanged.
   - Showing the inherited template in the revision confirmation is a display addition. It does not change the digest.
5. **DocumentAgent verification** (`#postprocess`, `document-agent.ts:893-907`).
   - The start request carries the resolved bindings. Each DOCX deliverable named in a binding is verified against **its** template, and the scope names template and digest.
   - A DOCX deliverable with **no** binding gets a hard check `binding: not verified (no template bound to this output)`, never a check against another template.
   - A bound output that is missing is reported as a failed check.
   - `null`-bound outputs get validator-only checks, labelled "no template bound".
   - The pure selection logic moves to a testable function `verificationPlan(bindings, staged, deliverables)`.
   - Echo's simulated Writer (`#simulate`, `document-agent.ts:980`) today writes one stand-in from the template or the first DOCX (G10). It will write **one stand-in per binding, from that binding's template and under its output name**, so per-binding verification can be observed in echo.
6. **Compatibility.** Runs recorded before S3 keep their stored verification. The run view labels them "binding not recorded (pre-S3)". `summarizeVerification` levels are unchanged.

### 2.3 F8: Execution traceability

1. At reservation, every Writer, Judge and revision run records `audit` in its ledger entry:
   - `instructionsSha256`: the exact instruction text sent to DocumentAgent;
   - `request` (`{ name, sha256, thinkRunId }`), when the run descends from a Think request;
   - `inputs: [{ name, sha256, role, origin }]`.
     - `role` is the staged role label: what the file **is**, as in C3 (template, source document, artifact under review, owner decisions and so on).
     - `origin` is only **where it came from** (C2): `designated` (user, per request), `think-added`, `owner-selected` (owner-direct, review or revision sources), `case-file`, `run-artifact` (with its run id) or `platform-generated` (`request.md`, `selected-findings.json`).
   - `outputs`: the resolved bindings.

   All of these are values the route already holds.
2. The run view and the admin ledger view expose `audit` as names, roles, origins and digests only. Instruction and request **text** stays out of the views, as today. No request-body logging is added.
3. Existing fields remain the source of truth for their paths: `productionInputs`, `reviewInputs`, `revisionInputs` and `writerInstructions`. `audit` is the uniform summary across them, not a replacement.

## 3. Data and API contracts

All new fields are optional, and the existing payloads stay valid.

```text
POST /api/studio/cases/:case/ask
  { text, key?, task: "workspace", designated?: string[] }            // 400 on unknown, duplicate, oversize, over-count; never trimmed

Booked request (WorkspaceConfig)
  designated?: { name, sha256, role }[]; request?: { name: "request.md", key, sha256 }

ProductionInput (tool schema)
  { instructions, files: string[] (≤ 40, combined check), output, previousProposal, formattingOnly?, template?: string | null }

ProductionProposal (hashed content; optional fields present only when used)
  designated?: { name, sha256, role }[]; request?: { name, sha256 }; files[]: { name, sha256, role, inspected?, origin? }
  binding?: { output, template: string | null, templateSha256: string | null }

POST /api/studio/cases/:case/runs (owner-direct Writer)
  { task, instructions, files, outputs?: { name, template: string | null }[], confirmPaid }   // 400 before reservation on limit or binding failure

POST …/revise
  unchanged body                                                      // binding inherited or resolved; ambiguous → 409 before reservation

CaseRun.audit (ledger; exposed as digests)
  { instructionsSha256, request?: { name, sha256, thinkRunId }, inputs: { name, sha256, role, origin }[],
    outputs: { name, template: string | null, templateSha256: string | null }[] }

RunRecord.verification.scope    "DOCX <output> vs template <name> (<sha256>) …" per binding; "binding: not verified" when unbound
```

These are the reusable execution contracts a future Document Workspace consumes (ADR-53): explicit selection, origin labels, the preserved request, output bindings and lineage. They are named so they do not depend on the Studio Case being the product Project.

## 4. Compatibility and safety

- **The gate is unchanged.** Think proposes in think mode and production runs in Claude mode. The designation and `request.md` are pinned at booking, so they survive the mode switch. `gate.ts` and `think-gate.ts` are untouched.
- **No spending on refusal.** Every new refusal (designation, overflow, binding) happens before reservation. DocumentAgent's staging checks remain the last line.
- **Digests.**
  - Existing proposal and request digests are unchanged, because new fields are hashed only when present.
  - The S2 `selected-findings.json` bytes and the authorization digest **definition** are unchanged. No revise request field is added, and the binding is derived from inputs the digest already pins (§2.2 item 4). A regression test asserts byte equality of the record and confirmation behaviour.
  - Proposal approval still binds ID and digest.
- **C1–C5.**
  - Designated files come only from the route's case (C1).
  - Every staged item carries name, digest, role and origin (C2).
  - `request.md` has its own role, the user's request rather than evidence of events (C3). Think-added and designated are distinguished, and no new role mixes advice with evidence.
  - The request text goes to the Writer as an owner artifact, never Think's conversation (C4).
  - Authorization points are unchanged (C5).
- **Truthfulness:**
  - "Used" stays labelled as model-reported.
  - Binding verification stays "structural and validator checks only, not semantic correctness".
  - An unbound output is never reported as verified.
- **Prompt changes.** The Writer wrapper and the `proposeDocument` tool description change: these are platform text in code, not Skills. No Skill file changes. The wrapper version is bumped and recorded.
- **Compatibility of existing paths:**
  - S1 review routes are unchanged except for the `audit` field.
  - In S2 revision, an ambiguous multi-template base without a recorded binding is newly refused before reservation. This is the intended removal of the first-template fallback. No such base exists among the S2 evaluation runs, which each staged at most one template; this is not re-verified here and the tests will establish it.
- **Studio** (evaluation UI only, minimal):
  - a file checklist on the Think request for designation;
  - the proposal card shows designated, Think-added, the request and the binding;
  - the owner-direct form gets an output-to-template selector when two or more templates are chosen;
  - the run view shows audit digests.

  No redesign.

## 5. Local and echo verification plan

| Level | Checks |
| --- | --- |
| Unit (`test:unit`) | Designation validation (unknown, duplicate, oversize, over-count → refusal list). `verificationPlan`: one template, two templates with binding, two without binding (refused), unbound deliverable ("not verified"), missing bound output, `null` binding. Proposal digest unchanged when new fields are absent. `audit` construction per path |
| Shim (`test:shim`) | `/ask` designation refusals before booking. Production start: designated always staged with origin, overflow → 409 before reservation, `request.md` staged with its digest. Owner-direct: pre-reservation limits, `expectedSha256` on every input, binding refusal. Revision: binding inherited, ambiguous → 409, **S2 authorization digest and `selected-findings.json` bytes identical to before** |
| Think runtime (`test:think-rt`, full suite) | A workspace turn with designation through `proposeDocument`; Think cannot drop a designated file; overflow is a tool error, not a trim; two proposals with two templates bind correctly; existing tests unchanged |
| Client (`test:studio-client`) | The designation checklist sends exactly the ticked names. The binding selector appears with two or more templates. The 10 existing S2 scenarios still pass |
| All other suites | unit, utilities, selftest-shim, think-safety, utility-shim, accounting, e1r, e1-preservation, think-responses, luna-compat, timeline-b, recover-reply, typecheck, `check` |
| Echo deploy (only after approval of the implementation) | `studio-auth`; `studio-e2e`; a new focused deployed script on a fresh synthetic case. It covers owner-direct with two templates and explicit bindings (each output verified against its own template in echo), the same request without bindings (400, nothing reserved), and over-limit input (400). The served `studio.js` must equal the commit |

## 6. Owner-performed Studio acceptance (echo; no cost)

Use a fresh synthetic case: about 15 evidence files and two DOCX templates. No S2-A, S2-B or evaluation material.

1. **Owner-direct, two templates, bindings set:**
   - echo writes one simulated output per binding (§2.2 item 5);
   - each output's verification names its own template and digest;
   - the run view lists the staged inputs with origin `owner-selected` and digests.
2. **The same request without bindings:** a visible refusal, and nothing in the case's run list.
3. **Over-limit selection** (if the case allows): a visible refusal naming the limit, with nothing trimmed.
4. **Run view:** shows `instructionsSha256` and the input digests, and no instruction text beyond what the owner sees today.

The Think-coordinated path cannot be exercised in echo, because Think turns spend Workers AI budget and need think mode. It is accepted through the tests in §5 and the paid validation in §7.

## 7. Proposed paid capability validation (separate approval)

This uses a fresh synthetic H-DE-style case: a different domain, at least 15 sources, two deliverables with two templates, conflicting sources, and a detail found only in a spreadsheet cell. It is authored outside the repository and not reused from Task A, SIM-*, NRV-118 or the Stage 1 fixture.

| Step | Mode | Cap (estimate) |
| --- | --- | --- |
| 1. One Think workspace turn. The owner designates the full set, about 15 files plus two templates, and asks for both deliverables | think | $0.10 per request, $0.30 per case. The workspace profile is ready only when the deployed request and case budgets equal these profile values (`think-accounting.ts:53-54`). Today's echo status shows $0.03 and $0.10 because the workspace profile is off. At most 2 requests ($0.20) |
| 2. Owner reviews both proposals: designated, added, request and binding | — | — |
| 3. Switch to live. Two Writer productions, one per proposal | live | $1.00 each, $2.00 per case |
| 4. Optional: one Judge review of one deliverable against the request and sources | live | $1.00 (needs a second case, or a raised per-case cap; owner decision) |
| **Envelope** | | **$2.20** without the Judge; **$3.20** with it. Observed costs so far ($0.13–0.19 per Writer or Judge run) suggest well under that |

**Mechanical acceptance**, all read from the ledger and run records:
- every designated file is staged with origin `designated` and a matching digest;
- `request.md` is staged with its booked digest;
- each output is verified against its bound template;
- no output is verified against the other template;
- `audit` matches the staged inputs.

**Quality observation, assessed independently:** no Writer claim that a staged file was unavailable. The E1 evidence-access defects are checked for absence. These are not held-out quality claims; those belong to S4.

## 8. Non-goals

- No embedded Word editor, tracked changes or batch revision.
- No change to the execution gate, per-role policy or live consultation.
- No Company Knowledge role, shared library or register lookup. Those belong to knowledge integration after J1.
- No Project, Site, User or Conversation entity, and no storage or DO identity migration (ADR-53).
- No new Skills or Skill edits, no clinical-core change, no new agents or connectors.
- No raw request-body logging.
- No change to S2 decision semantics, the findings digest or the authorization binding.
- No held-out quality claim. S2's unexercised conditions stay carried forward to integrated evaluation.
- No production UI.

## 9. Implementation record (2026-12-03; local only)

Code is in the local commit that adds this section. Nothing is deployed; the service stays in echo with paid execution and Think off.

### 9.1 What was built

The shared rules are one pure module, `src/studio/output-binding.ts`, used by the Studio routes, `ProjectAgent` and `DocumentAgent`.

**F1, Direct Evidence**
- `POST …/ask` accepts `designated` (workspace requests only; not with `skillDraft`). Unknown, duplicate, out-of-case, oversize, over-count (> 38) and over-size (> 100 MiB combined) designations are refused with 400 and the full list **before booking**. Nothing is trimmed.
- The booked request stores the designated names. The idempotency hash includes them only when present. A designated file missing from the booked snapshot refuses the request and releases its reservations.
- `sources.txt` marks designated entries (`designated: true`) and carries a designation note.
- `proposeDocument`:
  - always includes every designated file, pinned to its booked digest;
  - Think's `files` are added to them; a designated file also chosen by Think keeps origin `designated` (and records `thinkSelected`);
  - an unavailable designated file refuses the proposal;
  - the complete final staged set (designated ∪ Think-added ∪ prior draft ∪ `request.md`) is checked for case-insensitive name collisions, 40 files and 100 MiB. Failure is a tool error with the names (`staged_set_refused`), never a trim or an overwrite.
- **Order and digest compatibility.** Without a designation the proposal content is byte-identical to before (Think's own file order, no new fields), so existing proposal digests are unchanged. A regression found during verification (the merged list briefly followed the catalog order) was fixed before commit; the SIM-KESTREL and document-production tests pin the historical order.
- **`request.md`**, F1(4):
  - written at **proposal save**, before the proposal is stored, at the deterministic key `studio/<case>/work/requests/<thinkRunId>/request.md`, with its sha256 in R2 metadata;
  - read back (`head`) and its digest and size checked; any failure returns `request_unavailable` and **no proposal is saved**, so a request without its pinned context can never become an executable proposal;
  - an interrupted or refused booking writes nothing; repeated proposals of one turn rewrite the same bytes at the same key (idempotent);
  - a proposal-save failure after the write can leave an orphan object. It is under the case prefix, deleted with the case, and is not evidence of execution (§9.4).
  - At production start the route reads it from R2 and refuses (409, before reservation) when its size or digest differs from the proposal.
- **Roles never change**, F1(3). `productionScope` sees each file with its own role. `request.md` (role "original user request (context only; the owner-approved brief governs)") and prior drafts are never counted as sources for the evidence-scope rule.
- **Brief governs**, F1(2). The Writer wrapper states that the owner-approved brief governs and the request is context, not an instruction source. For an unresolved material conflict that would make the output incorrect or unauthorized, the Writer must write `blocking-conflicts.md`, leave the affected content unproduced and report it in `notes.md`. A run with `blocking-conflicts.md` is reported as `state: "blocked"`, never as a completed draft.
- Owner-direct `/runs`: every input gets `expectedSha256`; duplicate selections and over-limit sets are refused with 400 before reservation.
- `WRITER_INSTRUCTIONS_VERSION` is `2026-12-03.3`.

**F7, exact template binding**
- **Think production.** `proposeDocument` takes an optional `template` (a staged DOCX template, or `null`). With one staged template and none named it is bound with basis `single-template`; with two or more and none named the proposal is refused (`template_binding_required`). The binding `{name, template, templateSha256, basis}` is part of the hashed proposal. Proposals stored before S3 are resolved at start by the same rule (409 when ambiguous, before reservation).
- **Owner-direct**, F7(1–3):
  - `outputs` declared: 1–10 unique, safe names, not reserved (`notes.md`, `blocking-conflicts.md` and so on), not equal to a staged input; each template is `null` or a staged DOCX template; only a DOCX output may have one. Mixed deliverables (a template-bound DOCX plus supplementary outputs with `null`) are allowed. The resolved list is appended to the Writer instructions ("Save exactly these outputs…"); the ledger keeps the owner's own text and the audit records the digest of the sent text.
  - `outputs` omitted: zero templates → no plan; one → plan `inferred` (basis `single-template`), verified and labelled **INFERRED, not an exact binding**; two or more → 400 before reservation.
- **Revision**, F7(4): no new revise field. A base with a recorded `bound` plan is **inherited** (basis `inherited`) for the documents being revised, after re-checking that the template is still staged with the same digest (409 stale otherwise). Without a recorded plan: zero templates → none; one → `inferred` with basis `resolved-at-revision` (never labelled historical); two or more → 409 before the decisions record is stored or anything is reserved.
- **Verification** (`verificationPlan`): each output only against its own template; a missing declared output is a hard failure; a template whose staged digest differs from the plan is a hard failure; a DOCX bound to `null` is marked not-applicable ("no template bound"); an undeclared DOCX is a soft "unexpected output"; legacy runs with two or more templates and no plan get "binding: not verified" for every DOCX. There is no first-template fallback. The last three all make the summary `limited`, never `structural_ok`.
- **Echo** writes one stand-in per binding from that binding's template and under its output name, a text stand-in for `.md`/`.txt` outputs, then `notes.md`. The unbound echo path is unchanged.
- **Owner-direct confirmation**, F7(5): the paid confirmation shows the output plan labelled display-only. It is **not** digest-bound (§9.4).

**F8, traceability**
- At reservation each Writer, owner-direct, production, Judge and revision run records `audit` (`mira.run-audit/1`, `recordedAt: "reservation"`): `instructionsSha256` of the sent text, `request` (`{name, sha256, thinkRunId}`) when it descends from a Think request, `inputs[] {name, sha256, role, origin}` and `outputs`.
- `DocumentAgent` now records each staged input's role. The run view adds `audit.staging`, a correspondence of planned with actually staged inputs: `not_staged`, `matches`, or `mismatch {missing, unexpected, digest, role}`. Records from before S3 have no staged role and are compared on names and digests.
- The reservation audit never implies staging or execution: the Studio labels it "the plan at reservation, not execution evidence". Model-reported usage stays in `notes.md` and is not mixed into the audit. Views expose names, roles, origins and digests only; no request text and no request-body logging.

**Studio (evaluation UI only).** A designation checklist on the Think request (built lazily from the case files), origins, binding and request digest on the proposal card, an `outputs` text field on the owner-direct form (`name | template`, `-` for none), the display-only output plan in the paid confirmation, and the audit block in the run view.

### 9.2 Local verification

| Suite | Result |
| --- | --- |
| `test:s3-contracts` (new) | 8/8: designation refusals, merge and origin, staged-set collisions and limits, owner-direct plans, production binding, revision inheritance and staleness, verification plan and summary level, staging correspondence |
| `test:shim` | 48/48, including 5 new S3 route scenarios and every S2 scenario unchanged |
| `test:think-rt` (full) | 85/85 on a clean run. An earlier run under extra local load failed one document-production test once (it passes 3/3 alone and in the clean run). New end-to-end test: designation refusals before booking, a designated template plus a Think-added second template (refused without `template`, bound when named), `request.md` staged with digest and role, inventory and brief-governs wrapper, reservation audit equal to staging, `blocked` result, and a pre-S3 two-template proposal refused before reservation |
| `test:studio-client` | 10/10 |
| Other suites | unit 46, utilities 5, selftest 26/26, think-safety 17, utility-shim 6, accounting 12, e1r 10, e1-preservation 1, think-responses 18, luna-compat 10, timeline-b 11, recover-reply 15; typecheck clean |

**S2 authorization contract.** `src/studio/findings.ts` (which builds `selected-findings.json` and its digest) is unchanged. The revise request body is unchanged. Every S2 shim scenario passes unchanged, including both paid confirmation scenarios (digest of the stored record, stale refusal, single start). A new scenario asserts that the stored selection carries no output-plan data and that an ambiguous-template revision is refused before the selection is stored.

### 9.3 Departures from §2–4

1. `request.md` is written at **proposal save**, not at booking, and its identity lives in the proposal rather than the booked request (owner clarification F1(4)): this is what keeps a partially persisted request from becoming executable.
2. The booked request stores designated **names**. Digests are pinned through the booked snapshot, and the proposal records `designated: {name, sha256, role}[]`.
3. Designated non-template files are **not** given extra authority in the evidence-scope rule. Each file keeps its own role (owner clarification F1(3)).
4. Owner-direct with one template and no `outputs` is **inferred**, not bound (F7(1)); `null` templates are allowed beside templates (F7(2)). §2.2 item 3 had proposed an explicit binding and `null` only without templates.
5. An undeclared DOCX output is a **soft** check, and legacy "not verified" checks are soft. Both make the summary `limited`. §2.2 item 5 had proposed a hard check.
6. **Validator-only checks for `null`-bound DOCX outputs are not implemented.** They are marked not-applicable and the summary is `limited`.
7. The pre-S3 run label is the absence of the audit block (no "binding not recorded (pre-S3)" text), and the revision confirmation does not yet display the inherited template.
8. The owner-direct form uses a text field, not a selector.
9. `blocking-conflicts.md` and the `blocked` state are new (F1(2)).

### 9.4 Remaining limitations and deferred items

- **The owner-direct paid confirmation is not digest-bound** (F7(5), deferred). It shows the output plan as display text only.
- **Blocking conflicts are model-reported.** Only a Writer that writes `blocking-conflicts.md` makes the run `blocked`. A Writer that overlooks a conflict is not caught.
- **A `request.md` orphan is possible** when the proposal save fails after the write. It is inert and deleted with the case.
- **The case role `reference` counts as non-template evidence** under the existing evidence-scope rule, because uploads default to it (decision below).
- **Inferred bindings** check every DOCX against the single template; they are labelled INFERRED and are not exact-binding claims.
- **The Think-coordinated path is verified only in the local Think runtime with scripted turns.** Live Think and real Writer behaviour (does the Writer honour the inventory, the brief-governs rule and the declared outputs) need the separately approved paid validation (§7).
- **Not deployed;** the §6 owner-performed echo acceptance needs an echo deployment, which needs approval.

### 9.5 Decisions made without explicit owner guidance

1. `reference` stays counted as evidence by the scope rule (unchanged behaviour; changing it would refuse ordinary uploads).
2. Designation count limit = 40 − 2 (room for `request.md` and one prior draft); designation is refused for skill drafts.
3. Name collisions are case-insensitive and refused (no isolated staging paths).
4. Undeclared DOCX outputs and legacy multi-template runs get soft checks that make the summary `limited` (rather than `failed`).
5. A `null`-bound DOCX is marked not-applicable rather than validated without a template.
6. Owner-direct `outputs` is limited to 10 entries; reserved names are the platform's supplementary outputs.
7. Pre-S3 proposals are bound at production start by the same rule, with 409 on ambiguity.

### 9.6 Echo deployment and owner acceptance (2026-12-03)

**Accepted locally** by the owner at `715b9b2`; echo deployment authorized.
- **Deployment.** `71121956` (code of `715b9b2`) exposed one echo-only defect: the per-binding stand-in failed on a same-file copy, so the bound run produced no outputs. Fixed in `e2ff062` and redeployed as **`f849647d-3d72-42c5-96db-4f84765e558c`**: echo, paid execution off, Think off. The served `studio.js` is byte-identical to `app.js.txt`.
- **Regression.** `studio-auth` 30/30. `studio-e2e` 55/55 on both deployments.
- **Focused check** (`runs/s3/deploy/s3-deployed-check.mjs`; synthetic case `case-ea04d977…`): **22/24 as run**.
  - **Passed:**
    - refusals before reservation: two templates without outputs, a binding to a non-template, duplicate output names, a reserved name, a duplicate file, and combined size over 100 MiB naming all 7 files;
    - each DOCX verified only against its own template, with the digest in the scope;
    - the INFERRED label;
    - a missing template-less DOCX reported as failed;
    - the audit pinned to case digests, with the staging correspondence `matches`;
    - `notes.md` excluded from a run review by default and included on opt-in;
    - the S2 run-path revision, with the staged decisions digest equal to the ledger digest;
    - uploaded revision: one template gives `resolved-at-revision`, two templates are refused with 409 and nothing reserved.
  - **Two assertions were wrong in the check script, not in the product.** They were re-evaluated against the retained results (`runs/s3/deploy/assertion-dispositions.json`), not rerun:
    1. W1 expected `structural_ok`. The truthful level is `limited`, with no hard failure: the synthetic templates have no content controls, and the echo stand-in leaves the action-log grid unchanged.
    2. The inherited-binding check compared the `null` digest of the template-less `visit-summary.md` with an undefined value. All three bindings are `inherited`, with correct digests.
- **Not exercisable in echo:** Think designation and `request.md` (local Think runtime only); the paid confirmation (covered by the shim and client tests).
- **Owner acceptance case:** `case-235c31c3-92b1-40c4-bdb7-ea02c1cb2159`, "SIM-PLOVER S3 acceptance (synthetic, echo)". It holds two DOCX templates, three evidence files and one reference file, and has no runs. The checklist is in the handoff.

### 9.7 Owner acceptance, qualified (2026-12-04)

**Accepted by the owner, steps 1-5 of the §9.6 checklist, in case `case-235c31c3-92b1-40c4-bdb7-ea02c1cb2159`, on echo `69cd8406-f585-43ba-8d92-6b37ed046af6` (S3 code through `e2ff062`; the cancellation fix `7118f01`).** Steps 1-4 passed on `2e7afb65`. Both records of step 5 are preserved:
- **Stalled revision `rev-139543c4-f637-49b0-94c6-c777c1795c25`:** no container was ever created; the run ended `not_started` after 30:00 with the misleading staging error "image ... do not match" (observed image and manifest `null`: nothing to inspect). Settled $0. Evidence: `runs/s3-stall/`. It exposed a cancellation defect (fixed in `7118f01`) and two lifecycle defects (staging deadline restarts; the misleading error), see [limitations](../limitations.md#open-lifecycle-issues-from-the-stalled-revision-recorded-2026-12-04).
- **Successful retry `rev-6f1df4ed…`:** collected, settled $0; all three outputs show the template and digest with basis `inherited` (letter and action log with their templates, `visit-summary.md` with no template).

Qualification: the container provisioning stall is unexplained and was not reproduced. Real Writer behaviour and the Think-coordinated path remain unverified until the paid validation (§7, not authorized).

### 9.8 Paid capability validation SIM-HERON and closure (2026-12-04)

**Owner decision: S3 paid validation accepted; S3 closed with qualified acceptance.** This is a mechanical capability evaluation of S3 (designation, `request.md`, per-output template binding, audit). It is **not** an independent held-out quality evaluation.

**Fixture.** SIM-HERON (study HLX-OPH-204, Site 0417): a fresh synthetic case outside the repository, with 21 files (19 sources, two templates), two deliverables, deliberate conflicts and facts available only in spreadsheet cells. No earlier fixture was reused. The upload manifest digest is `29fc1f35768f50543c6c58e250a7d68a693cf5adc7b3cdddae57dc79aecacc8d`. The owner-only answer key stayed outside the repository, the case and every Agent's context. Case `case-37640748-7900-4ec9-9b31-96d50b5d5436`; the owner created it and uploaded the files; roles and every SHA-256 were verified read-only against the manifest (21 of 21, 0 runs, $2.00 available).

**Owner steps 1-5 (all Studio operations by the owner):** case created and synthetic acknowledgements given; the 21 files uploaded with roles (9 reference, 2 template, 10 evidence); one Think request with all 21 files designated; the two proposals reviewed; both Writer productions started and confirmed one at a time. No Judge review was started.

**Deployments (all normal `mode.mjs` paths):** Think `581047f8-9706-486a-8b73-e242ebcf2175` (Luna workspace, originals, document production, extended profile; experiment `s3-heron-01`, $0.30 experiment cap, $0.10 per request, at most 2 requests per case, so a $0.20 ceiling); live `3bc8b6c8-abd3-4393-a7e9-89c9a2c26e05` (paid on, Think off); **echo restored `9a509b48-419a-41ce-a4a6-3633327db853` (verified: runtime echo, paid execution off, Think off).** The prebuilt image map was unchanged.

**Mechanical acceptance (developer run records):**

| Check | Result |
| --- | --- |
| Think turn | `think-28025bbf-d658-4082-901d-3d3426f8add3`, answered, settled **$0.002112** of $0.10 reserved. Two proposals, each with all 21 files `designated` and the booked `request.md` (sha256 `d6a73bbe...`) |
| Memo production `28025bbf-d658-4082-901d-3d3426f8add3` | succeeded, collected, settled **$0.293769** (limit $1.00). 22 staged inputs (21 designated plus `request.md`, digests equal the manifest). Verified against template 20 only (`21e4d296c4a5`, basis `declared`). DOCX validation passed; deliverable SHA matches the run record |
| Letter production `0667aced-55c1-8413-97be-30e0ee5d21df` | succeeded, collected, settled **$0.192103** (limit $1.00). 22 staged inputs. Verified against template 21 only (`9cb441af07b0`, basis `declared`). DOCX validation passed; SHA matches |
| Image | prebuilt Writer image matched on both runs |
| Accounting | total **$0.487984** of the $2.20 envelope; both ledgers settled, nothing reserved, $1.512016 remaining; echo restoration verified |

**Observations (not acceptance gates):**
- **Spreadsheet-only facts:** extracted correctly: the 21:15 total, the 12.1 °C peak and its time, the calibration certificate expiry (2032-04-30) and the 10:15 dispensing of K-0418 with the logger reading at that time (9.5 °C).
- **Source precedence:** the protocol and Amendment 3 govern over the superseded Pharmacy Manual rule, with the reason stated; the stability summary is treated as supportive only; the assessment trigger (SOP-077) is distinguished from the release tolerance; the logger record outranks the site email's narrative values, which are reported as differences and not as findings; the unrelated consent item and the superseded address are absent.
- **Conflict handling:** the quarantine time (about 09:00 versus 11:30, with the 10:15 dispensing between), the quarantine-record count versus the accountability log, three SAE onset dates, the outcome, the treatments and the reporting delay (both timestamps) are reported with both accounts and not silently resolved.
- **Audience-aware writing:** a Quality-facing memo with a labelled recommendation and unresolved items; a site-facing letter with no medical judgement, no non-compliance wording, the new site address and the 5-working-day deadline (2032-05-31).
- **Recommendation versus decision:** the memo recommends Category B and states that it is the CRA's recommendation and not a disposition decision, although the Think-authored instruction said not to infer a final disposition.

**Remaining quality weaknesses (developer observation; none blocks S3):** excessive conservatism in identifying supported values (the letter's "not settled" for the onset date and the awareness timestamps although SOP-052 makes the source document prevail); citation precision (some citations are by file number or sheet and not by exact location); information completeness; document layout.

**Limitations that stay open (unchanged):** the container provisioning stall (§9.7) is unexplained and was not reproduced; the E1 evidence-integrity issue (`test:e1-preservation`, a raw `T01.json` hash mismatch) is recorded in [limitations](../limitations.md) and not investigated. Neither materially affected this evaluation. One real Writer behaviour caveat: two runs on one fixture are not a reliability claim.

**Evidence retention.** The runs directory `runs/s3-heron/` (case and ledger snapshots, proposals, both run views and records, both deliverables with `notes.md`, the verification scripts) is preserved under the existing practice, with the committed manifest [`s3-heron-paid-evidence.sha256`](../experiments/s3-heron-paid-evidence.sha256). The stalled-revision evidence (`runs/s3-stall/`) and every historical record are unchanged. The owner-only answer key and the fixture builder are not in the repository.

### 9.9 Independent document review of SIM-HERON (owner-reported, 2026-12-04)

An independent review of the two deliverables is complete. **Evidence boundaries:**
- **Runtime mechanical acceptance** (§9.8) was verified through the developer's run records.
- **Independently reviewed:** fixture integrity, output-to-template structural fidelity, source accuracy and Microsoft Word rendering.
- **Not independently verified:** full runtime acceptance, because the run records were outside the independent review's scope.
- LibreOffice rendering verification and Microsoft Word rendering verification are different checks and are recorded separately; neither stands in for the other.

**Independent quality conclusions:** the IP excursion memo is **suitable for Sponsor Quality review**. The SAE query letter **needs a substantive correction before sending**: it must identify **2032-04-09 as the best-supported onset date, pending PI confirmation**. S3 qualified acceptance is retained. The outputs are not revised, no task-specific prompt patch is added, and no further S3 evaluation is run.

**Quality findings recorded for future evaluation:**
1. Distinguish the **best-supported value** from a final confirmed value (the letter withheld a supported value; a final value must not be asserted either).
2. Connect applicable **immediate-quarantine and no-dispensing requirements** to the observed dispensing event.
3. Avoid **unsupported temporal relationships**, such as turning a review on May 3 and an email on May 6 into a continuous May 3-6 review period.
4. Improve **follow-up completeness**, including alarm routing.
5. Address **missing relevant measurements**, including mean kinetic temperature (MKT).
6. Improve **source citation precision**.
7. Improve **table pagination and readability**.
8. Keep the **LibreOffice versus Microsoft Word** rendering distinction.

**Where the findings go.** Findings 1-3 are generic reasoning categories (support level of a value, linking a requirement to an event, temporal claims). They carry into the Company Knowledge evaluation criteria ([protocol section 11](knowledge-stage1-j0-j1-protocol.md#11-carried-observations-from-the-s3-validation-design-level-only)) and into the S4 evaluation design as **scoring dimensions** only. No SIM-HERON file, wording or fact is reused in a held-out S4 fixture or in the Stage 1 fixture, and no finding becomes a prompt or Skill patch before the evaluation results. Findings 4-8 are quality-improvement candidates for a later, separately approved task.
