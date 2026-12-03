# Combined architecture findings for the owner decision gate (R-CI)

**Date:** 2026-12-03. Read-only. No implementation, infrastructure, Skill change, model call, deployment or evaluation was started on the basis of this document.

**Inputs:**
- [r-ci-architecture-investigation.md](r-ci-architecture-investigation.md): the repository-grounded investigation (the "internal report").
- [independent-architecture-knowledge-integration.md](independent-architecture-knowledge-integration.md): external, top-down research supplied by the owner (the "external report").
- The owner's direction of 2026-12-03:
  - a hybrid architecture;
  - knowledge access distinguished from applicability;
  - a broader consultation scope, not yet implemented;
  - a corrected comparison design;
  - S3 not dependent on consultation;
  - minimum authorization contracts defined now.

**Status labels:**
- **verified:** read in pinned source or types; not exercised at runtime unless stated;
- **documented:** public documentation only;
- **proposal:** this document's recommendation, for the owner.

---

## 1. Areas of agreement with the external research

1. **Skills hold method; controlled documents stay originals.** SOPs, Working Files and project documents stay registered, digest-pinned sources (ADR-37). They are never copied into Skill text. The internal report reaches the same conclusion (B.5).
2. **Consultation is not the default path.** Writer, Judge and Revision read authorized originals directly. A consultation answer is advisory, a secondary source, and never evidence. Both reports cite the same risk: anchoring the Judge and losing information through compression.
3. **Conversation is not a trial record.** Verified project state belongs in originals, the register and the case ledger. Private conversation state stays separate (ADR-50).
4. **No new retrieval infrastructure.** No knowledge graph, answer-generating vector RAG, clinical rule engine, Judge-specific runtime, or second clinical model inside the Harness. Their absence is not the bottleneck at Mira's scale.
5. **Not every observed limitation is a knowledge problem.** Classifying unsupported statements, splitting findings, and Skill-activation adherence are reasoning or execution-adherence problems. Knowledge access alone is not expected to fix them. S2/O-3 addressed the first two with generic Skill text.
6. **S2 is independent of the knowledge architecture.** Approval semantics are deterministic controls. S2 is implemented (`5f3b18d`) without any knowledge dependency.
7. **S3 can proceed with owner-designated sources** and must not depend on consultation or an index.
8. **The first experiment needs no code.** Supplying company documents as ordinary case sources is enough to measure direct knowledge access.

## 2. Areas of disagreement, or of qualification

| External claim | Position | Reason |
| --- | --- | --- |
| The deterministic lookup returns `selected` (one row), `ambiguous` or `not_established`; the model may not choose | **Qualified** | Several procedures can legitimately apply to one task: a monitoring SOP, a deviation SOP and a TMF filing instruction can all govern one follow-up letter. Code can decide **authorization, identity, version currency of the same controlled document, and integrity**. Semantic applicability and procedural precedence remain agent reasoning, reported with citations. "Ambiguous" conflates four different states, so §5 separates them. |
| Consultation is a candidate only when the lookup returns `ambiguous` | **Too narrow** (owner direction B) | Other plausible purposes: cross-document procedural interpretation, project-context reasoning, responsibilities and dependencies, operational significance, and naming additional records needed for verification. None is implemented until its added value is shown. |
| J2 = Judge with Think advice **instead of** company originals | **Rejected as the primary comparison** (owner direction C) | It confounds consultation quality with the loss of direct source access. The primary J2 keeps J1's exact inputs and adds the advice. A summary-only arm can be a separate experiment on replacing source access. |
| J0 and J1 must be equal on reasoning items ("otherwise the case is contaminated") | **Not adopted as a rule** | Knowledge can legitimately change reasoning outcomes. For example, an applicable requirement makes a documentation defect citable under O-3. Measure the actual effect; do not presume it is zero. One case is not causal proof either way. |
| The one new contract is a lookup function `lookup_controlled_document` | **Deferred** | Owner designation of sources already delivers the J1 inputs. A lookup function is justified only if J1 helps **and** manual designation proves to be the bottleneck. |
| Measure first, adopt epistemic Skill text later | **Superseded by an owner decision** | O-3 adopted one generic evidence-status and finding-boundary rule in S2. Fresh-case evaluation measures it; it is not tuned to a benchmark. |
| The limitation reassessment *is* the J0/J1/J2 experiment, not a later step | **Agree in substance** | The gate experiment is the reassessment of knowledge-type limitations. I-E after S3 still reassesses the integrated system. |

## 3. Findings established by repository inspection

| # | Finding | Status | Where |
| --- | --- | --- | --- |
| R1 | Think and paid Claude are mutually exclusive runtime phases: the Think gate refuses while `MIRA_RUNTIME=claude` or paid execution is on. **Live in-run consultation is impossible under the current gates.** Changing this is an owner decision (AGENTS.md forbids weakening `think-gate.ts`). | verified | `src/runtime/think-gate.ts:16,26` |
| R2 | One `ProjectAgent` (Think) per case. The name must be `case-<uuid>`. Conversation, project state and the per-case Think session coincide in one object. | verified | `think-gate.ts:26`; internal report D.1 |
| R3 | Writer, Judge and Revision see **only staged files**: digest-pinned inputs with role labels. There is no Worker RPC or MCP path from the Harness to Mira. Staged files are therefore the only realistic knowledge path today. J1 is effectively the product path. | verified | `api.ts` staging; no `--mcp-config` |
| R4 | The Harness containers keep the default `enableInternet: true`. Only the original-reader container sets it to `false`. General egress from Writer and Judge Bash is **verified in source, not exercised**. This is a readiness item, not a consultation dependency. | verified (source) | `document-agent.ts:301` (reader); internal report C.2 |
| R5 | The pinned `@cloudflare/think@0.24.0` type declarations contain `runTurn`, `submitMessages`, `subAgent`, `addMessages` and the documented nested-turn guard ("throws rather than deadlocking"). `agents@0.34.1` contains `agentTool` and `runAgentTool`. **Present in types; never exercised in Mira.** | verified (types) | `node_modules/@cloudflare/think/dist/*.d.ts`, `node_modules/agents/dist` |
| R6 | Think already uses native Skills (`getSkills()`, `activate_skill`, `read_skill_resource`). | verified | `project-agent.ts:136`; `think-accounting.ts:13-14` |
| R7 | The ADR-37 register is an owner-confirmed **text file** (a `reference` role), read by the model as navigation. It has no parser or schema in code, and it already expresses version, status, scope, SOP-to-Working-File links and precedence notes as data. | verified | internal report B.2 |
| R8 | The Think catalog bounds the register: 6,144 bytes per text source and 16,000 bytes in total. | verified | `think-sources.ts:7-9` |
| R9 | Revision extra sources accept only `evidence`-role files. A `reference` SOP reaches a revision only through the base run's or the reviewed upload's sources. | verified | `extraEvidence` in `api.ts` |
| R10 | `THINK_REQUESTS_PER_CASE = 2`. Any consultation arm needs an extra Think request per case. | verified | `ledger-core.ts:117` |
| R11 | Identity today: case id, run-id lineage, digest pinning and two bearer tokens (Studio and admin). There is no user principal and no per-user authorization. Case purge does not empty the Think session (limitation open). | verified | `auth.ts`; `limitations.md` |
| R12 | A pre-staged, owner-approved consultation already exists for the Writer: the Think production brief. The Writer is told to verify it rather than transfer it. | verified | `project-agent.ts:300-340`; `api.ts` production route |

## 4. Public-document claims that remain unverified in the pinned implementation

- Runtime behaviour of `runTurn`, `submitMessages` idempotency, `subAgent` and `agentTool` in 0.24.0 and 0.34.1: present in types, never run in Mira. The changelog's "v0.17.0" numbering does not map obviously onto `agents@0.34.1`.
- Whether `getSkills()` R2 and manifest sources behave as documented in 0.24.0. Mira uses only the bundled workspace Skills.
- Whether the Claude Code CLI in the Harness honours a user-scope MCP configuration written at setup. Untested, and not needed by the recommendation.
- Runtime confirmation of general egress from the Writer and Judge containers (R4).
- Session compaction and hydration limits as documented. Not exercised at Mira's turn sizes.
- Whether a second `interceptOutboundHttp` from Mira code works beside the harness's own interception.

None of these is required by the recommended minimal architecture. Each would have to be verified before any design that depends on it.

## 5. Recommended minimal knowledge-access architecture (proposal)

**Principle:** capability sufficiency. Reuse what exists; add nothing until a fresh-case comparison shows a gap that the addition would close.

1. **Controlled knowledge is a set of authorized originals,** registered in the case with digests. The owner designates which ones a run receives, exactly as for any other source. Writer, Judge and Revision read them **directly**. Think reads them through the existing catalog and reader.
2. **Code decides only what code can decide:**
   - authorization (case scope, the owner's designation);
   - identity and integrity (SHA-256);
   - the role label;
   - for **versions of the same controlled document**, which revision is current at a given date, when the register states it.

   Code never decides which of several different procedures applies.
3. **The agent decides applicability, and reports it in four distinct states:**
   - several applicable, complementary documents: cite each for the requirement it supplies;
   - conflicting versions of the same controlled document: cite both, prefer the version the register shows as current at the event date, and say so;
   - unresolved applicability or precedence: report it as a `verification_request` naming the documents and who must decide;
   - no authoritative source supplied: the procedural requirement is not established, and no procedure is invented from general knowledge.

   This needs, at most, generic method text, and only if J1 shows the need.
4. **Optional, only if J1 shows the need:** allow `reference` files as Revision extra sources (R9). This is one predicate and one test.
5. **Not built:**
   - a lookup function;
   - consultation;
   - MCP;
   - an index;
   - a cross-case library;
   - identity migration.

   The cross-case library candidate, if it is ever evidenced, is a governed company prefix **copied by digest** into a case at registration, never a live cross-case reference.

**Minimum authorization, context-scope and provenance contracts, fixed now** (owner direction E), so that no later interface needs unrestricted cross-case access or shared private conversation:
- **C1:** every knowledge read is scoped to one case. Scope comes from the server-side case record, never from a model argument.
- **C2:** every staged document carries its name, SHA-256, role and origin (case file or run artifact). Ledger fields such as `reviewInputs` and `revisionInputs` (S2) record them.
- **C3:** advisory text, if ever staged, carries its own role ("advisory, not evidence"), its own digest and its author run. It never changes the staged source set: it neither narrows (ADR-48/49) nor expands it (ADR-51).
- **C4:** no run receives another case's files, any Think conversation, or another run's private state. Only owner-designated artifacts with digests are allowed.
- **C5:** a future per-user principal adds authorization checks at the same read points (registration, staging, catalog). It does not need a new access path.

## 6. Is any Think Consultation implementation justified?

**Not now.**
- **Live in-run consultation** is blocked by the gates (R1). Enabling it is a gate redesign with security and spend consequences. Recommended: defer it to the readiness milestone together with per-role paid switches.
- **Pre-staged consultation** for the Judge can be **evaluated with no code**: an independently generated Think note, supplied in J2 as an additional labelled input or through the recorded scope text.

  Build a dedicated `advisory` role (C3), one Skill sentence and a ledger field **only if** J2 shows added value over J1 without anchoring. Added value means better applicability, responsibility or verification-record reasoning, with no loss of independence.

## 7. Recommended comparative evaluation (proposal; nothing executed)

**Sequential design (owner direction C):**
1. **Stage 1, direct knowledge access:**
   - **J0:** Judge with the event evidence only.
   - **J1:** Judge with the event evidence plus the original company documents (register, applicable SOPs, a superseded revision, a Working File).
2. **Stage 2, remaining limitations:** classify J1's misses. Distinguish knowledge or context gaps from reasoning or adherence gaps, using the five-class scheme in proposal §9.2.
3. **Stage 3, consultation, only if an added benefit is plausible from stage 2:**
   - **J2:** **J1's identical inputs** plus an independently generated Think consultation note, labelled advisory. The note is produced in a separate case, without the Judge's output.
   - A summary-only arm (advice replacing originals) is optional and separate, and answers a different question.
4. **Writer, then Revision.** Only after stage 1 shows benefit: W0 versus W1 on the same packet. Revision follows once S2's paid acceptance is complete.

**Case requirements** (from both reports):
- one fresh synthetic trial with 12–20 documents;
- several complementary applicable procedures, **not one**, so the four-state reporting (§5.3) is exercised;
- a superseded revision whose wording is stronger than the current one;
- a Working File that names its governing SOP;
- a role table that separates the letter recipient from the action owner;
- a procedural requirement with no event record;
- an unsupported assertion;
- two independent defects placed close together;
- one condition stated only in a table or footnote.

**Controls:**
- expectations frozen before any run, by the owner or an independent session (O-4);
- answer keys outside the repository;
- one run per arm;
- independent assessment, with assessor disagreement recorded and not averaged;
- no reuse of Task A, SIM-KESTREL, SIM-LINDEN or SIM-ALDER material;
- a single case is reported as observation, not causal proof.

**Budget:** not estimated here. It needs an owner authorization separate from the S2 $3.00 envelope. As an order of magnitude, J0 and J1 Judge runs are about $0.15–0.30 each, plus about $0.25 of reserve for one Think consultation turn in J2.

## 8. Actual dependencies between S2, knowledge integration, S3 and S4

| Work | Depends on | Can run in parallel with |
| --- | --- | --- |
| S2 paid acceptance (two fresh cases, ≤ $3.00) | S2 code (done locally); deployment approval | Knowledge stage 1 (both need paid runs; they are sequenced only by budget and mode switching) |
| Knowledge stage 1 (J0/J1) | Fresh company case set; owner predeclaration; paid authorization | S3 design and implementation |
| Optional Revision `reference` extras | J1 or S2 evidence that it is needed | anything |
| Consultation (J2, then possibly the advisory role) | Stage 1 and 2 outcomes | S3 |
| S3 Direct Evidence and template binding | ADR-49 decisions; owner-designated sources. **Not** consultation or an index. | Knowledge stages 1–3 |
| I-E reassessment | S3 plus whatever knowledge integration was adopted | — |
| S4 integrated hold-out | The architecture actually intended for productization, fixed before S4. Gate cases are not reused as S4 scores. | — |
| Live consultation; multi-user identity | Readiness milestone (gate redesign; per-user principal; Think session purge) | — |

**Correction to the approved sequence (O-1), for the owner to confirm:** "decision gate → I1 integration → S3" can become "decision gate → S3 in parallel with knowledge stage 1 → integration only of what stage 1 justifies → I-E → S4". S3 does not wait for an integration that may turn out to be "designate the files".

## 9. Decisions requiring owner approval

1. **Architecture direction.** Adopt §5 (direct access to designated originals; applicability by agent reasoning in four reported states; contracts C1–C5), with no lookup function, consultation, MCP or index for now.
2. **Live consultation.** Accept R1, and defer any Think and paid-Claude gate redesign to the readiness milestone.
3. **Sequence.** Confirm the §8 correction: S3 in parallel with knowledge stage 1.
4. **Evaluation:**
   - approve the §7 sequential design, with J2 defined as J1 plus advice;
   - decide who authors the company case set and who predeclares the expectations;
   - set a budget, separate from S2.
5. **Judge isolation.** Stage `clinical-core` into the Judge container now, after stage 1 evidence, or never?
6. **Egress readiness item.** Record the Writer and Judge default `enableInternet: true` (R4) as a readiness item now?
7. **Identity.** Accept that case, run and digest identity suffices until multi-user use, with C1–C5 fixed now and Think session purge as a prerequisite for multi-user use.
8. **Think request limit.** Raise `THINK_REQUESTS_PER_CASE` for the J2 arm, or run J2's consultation in a separate case?
9. **Approval of advisory notes.** If an advisory note is ever staged, must the owner approve it, as production briefs are approved?
