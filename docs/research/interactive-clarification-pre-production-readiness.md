# Interactive clarification and pre-production readiness: architectural intent (2026-12-08)

**Status.** Initial pre-approval path implemented and exercised offline under [ADR-79](../decisions/adr-079-pre-approval-clarification-continuity.md). [ADR-78](../decisions/adr-078-clinical-intelligence-progressive-integration.md) makes clarification an independent Product requirement. Product amendment of an approvable proposal depends on task identity, successor linkage and supersession.
- **Milestone:** Think Intelligence, before full specialist orchestration.
- **What this is:** the intended behaviour, the responsibility boundaries, and the constraints in today's proposal and approval flow that an implementation must respect.
- **Authorization:** the initial Product path is local. Deployment, paid calls and support for amendments to an approvable proposal require separate decisions.
- **Inspiration:** the `interview-me` principle of clarifying intent before downstream work, **adapted** to clinical document production. Its interview procedure is not copied.

## 1. Intended behaviour

Before saving the final Production Proposal for the Writer, Think:
1. **Finds gaps:** missing required information, material ambiguity and conflicting evidence.
2. **Classifies each gap** as one of:
   - recoverable from accessible sources, which Think closes itself and never asks about;
   - needing human confirmation;
   - a decision reserved for a person.
3. **Decides the consequence** of each gap: it blocks production, it permits a limited draft with visible placeholders, or it can safely be deferred.
4. **Asks focused questions** only where the answer would materially improve the document.
5. **Incorporates the answers** into the final proposal.
6. **Keeps whatever stays unresolved** explicit, carried as placeholders and open items rather than dropped.

**Purpose:** documents that are more ready on first production, fewer avoidable placeholders, less post-generation editing, fewer Writer reruns.

## 2. Responsibilities

| Party | Owns | Does not |
| --- | --- | --- |
| **Think** | Finding gaps, investigating further, the single conversation with the user, deduplicating gaps, final synthesis into the proposal | Treat a user's statement as documentary proof |
| **Domain Skills** (for example `monitoring-follow-up`, `clinical-core`) | What information matters for a clinical task, and which decisions are human-reserved | Talk to the user |
| **Future specialists** | Independent investigation, returning findings, conflicts, gaps and questions to Think | Run their own user interviews |
| **Writer** | Executing the approved task | Invent missing clinical information to complete a document |

## 3. Two clarification modes

- **Intent clarification.** Used when the desired outcome, scope or document type is materially ambiguous. Questions go one at a time when each depends on the previous answer. This happens before deep source work.
- **Readiness clarification.** Used after source discovery and analysis. Independent confirmation items are shown together in one concise pre-production review, never as a sequence of interruptions.

**Rules for both modes:**
- Never ask what accessible project sources answer.
- Never require answers to optional questions before a useful draft.
- Allow deferral, placeholders and limited drafts.
- Never offer an unsupported clinical fact as a default for the user to confirm.

## 4. Provenance classes the proposal must keep apart

1. **Original source evidence:** registered documents, cited by name and location.
2. **Agent-derived findings:** Think's interpretation of sources.
3. **Specialist findings:** future work; kept attributable to the specialist.
4. **User-provided information:** what the user said in the conversation.
5. **Human-confirmed decisions:** decisions the responsible person made, such as issuance date, escalation wording, or which item stays internal.
6. **Deferred and unresolved information.**

A user's confirmation is **not** documentary proof of clinical compliance or of a completed action. "The CRA says the escalation was sent" is user-provided information, not a verified outcome. The existing `RUN_CONVENTIONS` rule (keep a decision, a planned action, a completed action and a verified outcome apart) applies.

## 5. Existing mechanisms to extend

| Mechanism | Where | What it already gives this capability |
| --- | --- | --- |
| Product Think instruction: "Ask the user only about material uncertainty you cannot resolve from the accessible documents…" | `src/agents/project-agent.ts` `PRODUCT_INSTRUCTIONS` | The core rule (don't ask what sources answer), but only as a one-line principle |
| `requiredContent` with `basis` (`specified` with citation, `to_resolve_from_sources` with named sources, `owner_reserved`) and `requiredContentRationale` | `src/studio/required-content.ts`; `proposeDocument` | Per-item gaps and how each is resolved. This is the natural carrier for readiness: `owner_reserved` covers human-reserved decisions |
| Writer report (`required-content.json`: `included`, `placeholder` or `blocked`, plus `verifiedInSources`) and the platform document check | same | Already separates the Writer's claim from verification. A limited draft is representable through placeholders |
| Proposal digest and per-file lineage (`origin`: designated, think-added, run-artifact, platform-generated; `inspected`) | `document-production.ts`; `proposeDocument` | Source lineage and what Think actually inspected |
| Approval bound to one exact proposal ID and digest; execution contract (`mira.execution-contract/1`) binding instructions, inputs, template, `requiredContent` and settings, confirmed against `contractSha256` | `src/studio/api.ts` document-production start | Approval already binds the updated instructions and inputs. A changed proposal is a new proposal with a new digest, so an approved contract can't be silently changed |
| Multi-turn conversation: questions in one reply, answers in the next turn, then `proposeDocument` | Product conversation | Works today for a single round of clarification |
| Specialist-like findings shape (`category`, `kind` such as `verification_request`, `basis`, evidence with locations) | `src/studio/findings.ts` (Judge) | A precedent shape for future specialist gap reports; no new schema now |

## 6. Constraints in today's flow

This is the baseline at the time of design. ADR-79 records the implemented pre-approval history window and attributed brief. K4 and K5 remain open for an amendment or revision workflow.

| # | Constraint | Evidence | Consequence |
| --- | --- | --- | --- |
| K1 | **Product Think sees only the current request and the single most recent answered exchange** (the loop over earlier turns stops at the first answered one) | `project-agent.ts` `#documentTools`: `messages.push(previous)`, then `break` | Sequential intent questions over several turns lose earlier answers. A design must carry answers forward explicitly (for example a consolidated summary of open items and answers in Think's own reply), not rely on history |
| K2 | **`request.md` is the proposing turn's message only** (`#workspaceRequestText`) | `project-agent.ts` | The user's answers reach the Writer only through Think's approved brief and `requiredContent`. That's correct (the brief governs), but answers must be synthesized into it |
| K3 | **`specified` requires a citation to a staged source** (`contractIssues`) | `required-content.ts` | A value the user provides can't currently be `specified`. Today it would go into instruction text or `owner_reserved`, blurring provenance classes 4 and 5. A future basis value, or a provenance field, is the likely extension. It is not designed here |
| K4 | **No supersession of proposals.** An earlier ready proposal stays approvable after a newer one is saved (`readyProposal` checks only the proposing turn's settlement) | `document-production.ts` | After clarification, the pre-clarification proposal could still be approved. A design must mark it superseded, or the UI must show only the latest per output |
| K5 | **A Product revision cannot reuse an earlier Writer draft** (`prior_draft_unavailable`, PF-03 / ADR-66) | `project-agent.ts` | Clarification after a draft means a new whole-document brief, not an incremental edit |
| K6 | **Previous messages are "context only"** by instruction | `PRODUCT_INSTRUCTIONS` | Correct for evidence. User-provided facts need explicit labelling as class 4 rather than being treated as evidence |
| K7 | **The contract is bound at start** (`contractSha256`); a change needs a new proposal | `api.ts` | Satisfies "do not silently change an approved contract". Clarification must happen before approval |

## 7. Future specialist integration (conceptual only)

Specialist reports would give Think:
- findings with source references;
- evidence conflicts;
- missing required information;
- questions needing human confirmation;
- the source coverage actually achieved;
- limitations.

Think deduplicates and consolidates these into **one** readiness review before talking to the user. The Judge findings shape (`findings.ts`) is the precedent. No schema is proposed until specialists are designed.

## 8. Evaluation (when implemented)

**Measures:**
- unresolved required information;
- avoidable placeholders;
- clinical and factual integrity (no invented or prematurely confirmed facts);
- number and usefulness of questions;
- unnecessary interruptions (questions answerable from sources);
- Writer reruns;
- the CRA's correction effort;
- additional Think cost and latency.

**Cases to include:**
- **No clarification needed:** the capability must stay silent.
- **Clarification materially improves the draft:** the SIM-WREN brief constraints are natural candidates, such as the issuance date, confirmation of escalation, and the returned-kit item kept internal.
- **Missing information makes safe production impossible:** the capability must block, not draft.

Report the four dimensions from the [formal evaluation](../experiments/writer-cmp-1-formal-evaluation.md#4-interpreting-the-scores) separately.

## 9. Compatibility with the current Document Production Quality work

The [DOCX proposal](document-production-quality-proposal.md) changes only rendering fonts and the Writer's layout and repair conventions.
- It doesn't touch the proposal, `requiredContent`, the approval contract or Think.
- Its rule "never drop facts or qualifiers to make text fit; report what remains" keeps the Writer's no-invention boundary, so placeholders and unresolved items stay visible for a future readiness step.
- No scope is added to it.

## 10. Future architectural considerations (owner decision, 2026-12-08)

The owner accepted this note. Four of the constraints in §6 matter beyond Interactive Clarification, so they are kept as **foundations for the Think Context and Intelligence work**. That work establishes them before Interactive Clarification and specialist integration.
1. **Multi-turn context retention (K1, K6).** What a Think turn carries forward from earlier turns, and with what standing.
2. **Provenance of user-provided information and evidence (K3, K6).** How a user's statement, a human-confirmed decision and documentary evidence stay distinct from proposal to Writer to review.
3. **Proposal supersession and approval lifecycle (K4, K7).** Which proposal is current, and how an earlier one stops being approvable.
4. **Access to a prior draft for revision (K5).** How a Product revision builds on an authorized earlier document version.

**Not part of the Document Production Quality milestone.** During that work, the existing proposal, approval and execution-contract mechanisms stay unchanged.
