# Owner brief: Clinical Intelligence & Agent Collaboration (2026-12-08, verbatim)

The owner gave this milestone brief and its mandatory principle on 2026-12-08. They are preserved verbatim as the accepted development context. Status and handoff: [clinical-intelligence-handoff-2026-12-08.md](clinical-intelligence-handoff-2026-12-08.md).

---

# Mira — Next Milestone: Clinical Intelligence & Agent Collaboration

## 1. Development context

Mira is evolving from a clinical document-generation system into a project-aware Clinical Research Companion that supports CRAs and PMs throughout the clinical trial lifecycle.

The established architectural direction remains:

- Think: project understanding, clinical intelligence, reasoning, planning and orchestration.
- Reader: authorized access to original documents and evidence.
- Claude Harness: high-quality document creation, transformation and revision.
- Judge: independent document review, requirement assessment and revision proposals.
- Knowledge: company, project, institution and operational knowledge.
- Human approval: clinical decisions, authorized revisions and final approval.

We do not want to recreate capabilities that existing AI models, Cloudflare SDKs, Claude Harness or established libraries already provide.

The next milestone should improve Mira's intelligence, collaboration and practical clinical usefulness rather than introduce another complex deterministic document pipeline.

## 2. Current baseline

Use the current `Mira` repository and verify its actual HEAD, development branch and working-tree state before starting.

The V2-B experiment was recorded in commit `45333b2`.

Review the relevant existing documentation, including:

- `CLAUDE.md`
- `docs/handoff.md`
- Existing architecture decisions and living feature documentation
- `docs/experiments/docx-quality-v2a-results.md`
- `docs/experiments/docx-quality-v2b-results.md`
- `docs/experiments/docx-quality-v2b-kestrel-preparation.md`
- `docs/experiments/sim-kestrel-owner-test.md`
- `docs/experiments/sim-kestrel-review-key.md`
- Existing Think, Reader, Writer, Judge, Skills, conversation, approval and execution mechanisms
- Existing research or design records concerning sub-agents, adaptive execution and interactive clarification

Use the owner-review packages under `runs/docx-quality/owner-review/` where available.

Preserve historical experimental records. Do not retroactively change their acceptance criteria.

V2-A and V2-B demonstrated meaningful improvements in document rendering, language handling, table layout and pagination.

V2-B remains a formal FAIL under its original acceptance criteria.

Do not interpret the remaining failures as justification for redesigning the document-production architecture.

## 3. Owner review findings

The owner-side review examined the actual DOCX files, rendered PDFs, production notes, required-content ledger and available clinical evidence.

### V2-A — Monitoring Follow-up Letter

The final document is visually professional, but several content issues remain:

- Some attendance information was omitted.
- The date on which PASI assessments began was omitted.
- The explicit protocol reference for re-consent was weakened.
- The SAE follow-up reporting recipient and explicit 24-hour requirement were not adequately reflected in the delivered letter.
- Some relevant requirements were already understood by the Writer and recorded in its notes but were not transferred into the actual document.
- The required-content ledger did not fully represent every unresolved placeholder or omission.

These are not exclusively evidence-discovery failures.

### V2-B — Monitoring Visit Report

The document accurately represents most major clinical facts and provides a usable internal review draft.

The following findings require attention:

- C01: The previous notification to the PM on 3 March was not clearly represented.
- C02: The elapsed Issue Log deadline and the conflict between the applicable SOP and PM instruction were omitted.
- C03: Occurrence, site awareness, CRA awareness and confirmation dates were not sufficiently distinguished for the two potential deviations.
- C04: The informed-consent checkbox may imply a wider verification scope than the available evidence supports.
- C05: The previous A1 action's elapsed deadline was omitted.
- C06: Primary-endpoint SDV and Week 8 SDV were not clearly distinguished.

The production notes partially address some of these findings.

The applicable Sponsor notification deadline also needs attention.

The IRB policy was intentionally excluded from V2-B inputs. Do not penalize the Writer for not calculating an unsupported institutional deadline.

These findings must be independently reconciled with the actual sources, artifacts and original evaluation scope. Do not treat this summary as a substitute for the original evidence.

## 4. Distinguish the causes of omissions

Before proposing changes, classify the observed problems.

| Failure category | Example | Potential resolution |
|---|---|---|
| Evidence discovery | Relevant procedure not examined | Think, Reader, specialized analysis |
| Clinical reasoning | Applicable timelines or evidence conflicts overlooked | Think or Sub-agent |
| Requirement transfer | Relevant information known but not included in production instructions | Production Brief |
| Production omission | Requirement understood but absent from the delivered document | Writer guidance and Judge |
| Assessment error | Existing content incorrectly classified as missing or included | Independent review |
| Missing information | Fact cannot be established from available sources | Interactive Intelligence |
| Execution-contract violation | Repair limit exceeded or final file not inspected | Existing execution controls |

Do not assume that adding a Sub-agent will solve every failure category.

## 5. Workstream A — Minimal document-quality closure

Preserve the successful V2-A and V2-B rendering improvements.

Investigate the smallest appropriate solutions for:

1. Clinical content and evidence attribution taking priority over visual optimization.
2. Preserving controlled template structure.
3. Distinguishing legitimate repeated-entry row expansion from unauthorized structural modification.
4. Reporting pre-existing template layout limitations rather than repairing them through clinical content changes.
5. Correctly applying structural verification to plain-cell, content-control and mixed templates.
6. Verifying repair-round limits and final-render inspection.

Before introducing a new completion-verification mechanism, inspect the existing Harness tool records and trace capabilities.

Determine whether the existing evidence can already establish:

- The identity of the rendered DOCX.
- Which pages were opened.
- Whether the final delivered document corresponds to the last rendered document.
- The number of actual repair rounds.

Distinguish rendering from repair. Opening every page is evidence of page access, not proof of correct visual comprehension.

Do not implement an unconditional text-equality requirement between the first and final renders. Legitimate factual corrections and editorial improvements must remain possible.

Avoid additional layout agents, document-editing engines and large deterministic validation pipelines.

Natural hyphen-position line breaks are not the current development priority.

## 6. Workstream B — Sub-agent Capability

Investigate how Mira can use specialized Sub-agents to reduce information omissions and improve complex clinical reasoning.

### 6.1. Existing capability assessment

Inspect:

- The installed versions of Cloudflare Agents SDK and Think.
- Their existing sub-agent, delegation, tool-calling, scheduling and context-management mechanisms.
- Mira's existing Reader, document registry, source authorization, Skills and model-execution mechanisms.
- Claude Harness's available native agent capabilities.
- Existing cancellation, deadline, accounting, authorization and observability contracts.

Use official documentation and the actual installed SDK source where necessary.

Clearly distinguish capabilities available in the current installed version from capabilities requiring an SDK upgrade.

Do not create a custom orchestration framework if existing mechanisms are adequate.

### 6.2. Intended architecture

Main Think should remain responsible for the user's task.

It should be able to delegate a bounded analytical task to a specialized Sub-agent when doing so is useful.

Candidate specialization areas include:

- Protocol and ICF analysis.
- SOP and PMP requirements.
- Monitoring findings and prior actions.
- Safety reporting requirements.
- Deviation and issue management.
- IRB requirements.
- Document version and temporal applicability.
- Future contract, budget and EDC-related analysis.

These are candidate responsibilities, not a requirement to implement nine separate agents.

Prefer reusable execution capabilities and task-specific Skills over dedicated agent classes for every clinical domain.

Sub-agents should be able to use authorized original evidence where appropriate. They must not receive only an incomplete Main Think summary.

Their results should communicate:

- Relevant findings.
- Applicable requirements.
- Supporting source references and scope.
- Evidence conflicts.
- Missing information.
- Unresolved decisions.
- Important limitations.

Main Think must synthesize these results rather than treating every specialist conclusion as authoritative.

### 6.3. Dynamic delegation

Simple tasks should not require multiple agents.

Investigate how Main Think can decide whether specialist analysis is warranted based on task complexity, evidence diversity, uncertainty and clinical importance.

Support parallel execution only when tasks are genuinely independent and existing execution controls can support it safely.

Do not introduce mandatory multi-agent execution for every document type.

### 6.4. Shared clinical intelligence

Consider whether the same analytical capability can later be invoked by Judge or Writer when additional clinical expertise is required.

Think should remain the primary clinical intelligence layer.

Judge must retain independent access to relevant evidence and must not simply accept Think's conclusions as correct.

Avoid circular delegation, recursive agent chains and duplicated clinical knowledge management.

## 7. Workstream C — Interactive Intelligence and interview-me

We previously discussed incorporating the principles of the `interview-me` SKILL into Mira.

This is an established product direction, not a new isolated feature.

Its purpose is to help Mira establish a sufficient shared understanding with the user before or during task execution.

Investigate the original Skill, any existing local copy or prior design record, and Mira's existing interaction and approval mechanisms.

If the original Skill is unavailable, explicitly report that limitation rather than reconstructing its exact instructions from memory.

### 7.1. Interaction types

Mira should be able to handle:

- Intent clarification.
- Missing information.
- Evidence conflicts.
- Requests for additional documents.
- Scope clarification.
- Decisions requiring an authorized person.
- Execution or revision approval.

### 7.2. Investigate before asking

Mira should first attempt to resolve uncertainty through:

1. Existing conversation and project context.
2. Registered knowledge and original evidence.
3. Relevant Skills and native tools.
4. Specialized Sub-agent analysis when appropriate.
5. User clarification when the information remains unavailable or a human decision is required.

Do not ask users questions that existing authorized project information can answer.

Do not ask unnecessary questions merely because a task is complex.

### 7.3. Blocking and non-blocking questions

Distinguish between:

- Information essential to proceeding safely.
- Information that can be left unresolved in a review draft.
- Optional preferences.
- Decisions that only an authorized human can make.

The user should be able to proceed with a useful partial draft when appropriate, with unresolved matters explicitly recorded.

Do not fabricate clinical facts to avoid asking questions.

Do not make classification, medical, regulatory or approval decisions reserved for authorized personnel.

### 7.4. Interaction continuity

Investigate how existing conversation state and persistence mechanisms can support:

- Asking a focused question.
- Receiving the answer.
- Retaining the original task context.
- Associating the response with its source and scope.
- Updating the task understanding.
- Continuing the original work without unnecessarily restarting evidence discovery.

A user's statement is a distinct source of information. Do not silently convert it into independently verified documentary evidence.

Reuse existing approval mechanisms where appropriate, but do not confuse ordinary clarification with authorization to execute an operation.

Avoid building a separate interview engine unless a clear requirement cannot be satisfied through existing capabilities.

## 8. Workstream D — Production Brief and requirement transfer

Investigate the existing production proposal and Writer handoff.

We want Think to communicate a clinically informed task brief without restricting the Writer's access to original authorized documents.

A production brief should be capable of carrying:

- The user's actual objective.
- Deliverable and audience.
- Applicable source documents and versions.
- Important clinical findings.
- Relevant SOP and protocol requirements.
- Material deadlines and their conditions.
- Evidence conflicts.
- Confirmed user decisions.
- Unresolved information.
- Template and document-specific requirements.

Determine whether the current proposal and existing handoff already support these concepts.

Do not introduce a comprehensive mandatory schema simply to represent every possible CRA workflow.

The Writer must retain the ability to analyze original evidence, correct misunderstandings and exercise its document-production capabilities.

A requirement being present in production notes does not automatically mean that it was appropriately represented in the deliverable.

The appropriate destination depends on the requirement: the document, production notes, an internal handoff or a separate deliverable.

## 9. Workstream E — Judge collaboration

Investigate how the existing Judge can review the actual delivered document against:

- The original user request.
- The production brief.
- Applicable evidence and procedures.
- The document's intended audience.
- Important clinical requirements.
- User-confirmed decisions.
- Remaining unresolved matters.

The Judge should distinguish:

- Incorrect facts.
- Missing required content.
- Unsupported conclusions.
- Inappropriate content placement.
- Unresolved evidence conflicts.
- Document-structure defects.
- Visual or editorial defects.
- Limitations of its own evidence access.

Reuse the existing finding, approval, revision and re-review workflow.

Do not create a new review system where the current one can be extended.

The Judge should propose specific, evidence-supported corrections. Actual document revision remains subject to the established user-approval workflow.

## 10. Evaluation strategy

Design a controlled evaluation that measures the incremental value of agent collaboration.

### Stage 1 — Existing artifacts

Use the frozen V2-A and V2-B outputs to establish whether the current Judge can identify important content omissions and distinguish them from formatting defects.

The owner's findings must remain evaluator-only material during blinded evaluation.

### Stage 2 — Think contribution

Evaluate whether Main Think improves task understanding, requirement discovery and production preparation compared with Writer-only execution.

### Stage 3 — Sub-agent contribution

Compare Main Think alone against Main Think with bounded specialist delegation.

Measure whether delegation produces additional correct and relevant findings rather than duplicated analysis or additional noise.

### Stage 4 — Interactive Intelligence

Include cases with:

- A fully specified task requiring no questions.
- A material missing fact.
- Conflicting source documents.
- A missing applicable procedure.
- An authorized human decision.
- A user who wants to proceed with an incomplete review draft.
- Continuation after a clarification response.

Evaluate unnecessary-question rate and successful task continuation, not just the number of questions asked.

### Stage 5 — Integrated workflow

Evaluate the combined Think, Sub-agent, Interactive Intelligence, Writer and Judge capabilities where appropriate.

Use SIM-WREN and SIM-KESTREL as diagnostic and regression cases.

Use a new held-out case before claiming generalization.

Preserve the evaluation boundaries of all historical runs.

Measure:

- Evidence-grounded requirement recall.
- Incorrect or unsupported findings.
- Clinical content completeness.
- Evidence attribution and version applicability.
- Preservation of human decision authority.
- Material omissions detected by Judge.
- Unnecessary clarification requests.
- Document usability.
- CRA correction effort.
- Execution time, token consumption and settled cost.
- Execution reliability and isolation.

Do not use regression-test counts as evidence of clinical intelligence or product value.

## 11. Security and operational boundaries

The previously recorded committed `mira-dev` tokens and browser-profile issue must remain a separate security workstream.

Confirm its current status without printing or exposing credential values.

Do not include credentials, browser profiles, session data or unrelated run directories in new commits.

Do not use real clinical data.

Do not execute paid model calls, deploy services, alter Production or enable paid execution as part of this investigation.

Do not change historical evidence, manifests, scores or acceptance criteria.

## 12. Mandatory development principle — Simplicity and proportionality

Do not assume that every proposed capability needs new code.

For every identified gap, consider:

- Reusing an existing mechanism.
- Improving a Skill or instruction.
- Simplifying an existing workflow.
- Removing unnecessary restrictions.
- Restricting unnecessary flexibility.
- Introducing the smallest necessary implementation.
- Deferring a nonessential capability.

Preserve essential authorization, source integrity, execution lifecycle, accounting and clinical safety contracts.

Avoid repeating Mira 1.0's development pattern, where increasing implementation and validation complexity delayed practical product development.

## 13. Deliverables for this first phase

Begin with a repository-grounded capability assessment and implementation proposal.

Provide:

1. Current repository and implementation status.
2. A capability inventory identifying what is already implemented.
3. Evidence-supported gaps in the existing architecture.
4. Existing SDK and Harness capabilities that can be reused.
5. A minimal proposed architecture for specialist delegation and Interactive Intelligence.
6. An assessment of the existing production brief and Judge workflow.
7. The smallest proposed document-quality closure.
8. Implementation slices with dependencies, acceptance criteria and non-goals.
9. A controlled evaluation plan with estimated execution costs.
10. Risks, alternatives and unresolved owner decisions.

For every proposed implementation, reference the relevant existing files, functions, SDK capabilities and architectural decisions.

Recommend the smallest first implementation slice that provides meaningful product value.

Document the accepted development context so future sessions do not lose the Sub-agent, interview-me and agent-collaboration decisions.

Update living feature documentation and decision records after decisions are approved.

## 14. Authorization for this phase

Repository inspection, existing implementation investigation, technical research and preparation of the development proposal are authorized.

Do not begin broad architectural implementation yet.

Do not run paid evaluations or deploy anything.

Present your findings and proposed first implementation slice for owner approval.

Challenge the proposed direction wherever a simpler existing capability can achieve the same outcome.

The objective is not to build a sophisticated multi-agent system. The objective is to build a reliable and useful Clinical Research Companion that understands clinical work, discovers relevant information, collaborates with its users, produces high-quality documents and independently reviews its own work.


        


## Mandatory Development and Evaluation Principle — System-Level Capability and Progressive Integration

Mira is a collaborative agent system. Individual components are not expected to independently satisfy every requirement of the complete product.

Do not automatically block development progress whenever an isolated component evaluation identifies a limitation, omission or weakness.

For every material finding, assess:

- Whether the finding violates the component's essential responsibility.
- Whether it represents a fundamental security, data integrity, authorization, accounting, execution or clinical safety defect.
- Whether another existing capability can compensate for the limitation.
- Whether a planned capability, such as specialist Sub-agents, Interactive Intelligence, improved Production Briefs or independent Judge review, is better positioned to address it.
- Whether the finding should be evaluated at the integration level rather than resolved within the isolated component.
- Whether resolving the finding now would introduce redundant responsibilities, unnecessary complexity or speculative implementation.

Classify findings into:

1. Blocking defect — must be resolved before the affected operation can safely proceed.
2. Capability-specific defect — requires correction within the responsible component.
3. Compensable limitation — may be addressed by another existing or planned capability.
4. Integration-dependent issue — requires evaluation of the combined workflow.
5. Accepted limitation — documented and proportionate to the current product stage.
6. Nonessential complexity — simplify, remove or defer rather than expand the implementation.

For deferred or compensable findings, document:

- The observed limitation and its practical impact.
- The capability expected to address it.
- The proposed integration milestone.
- The acceptance criteria for demonstrating effective compensation.
- Any operational restrictions required until that compensation is verified.

A future capability must not be treated as evidence that a current defect is already resolved.

Preserve the original results and acceptance criteria of historical experiments. A failed isolated experiment can remain a valid FAIL while development of the broader system continues.

Do not repeatedly extend a development milestone merely to make every isolated evaluation pass.

Distinguish component acceptance, development continuation, integration acceptance and production readiness.

Evaluate Mira primarily by the quality, reliability and usefulness of its complete clinical workflow, rather than demanding unnecessary perfection from every individual agent.

The objective is complementary intelligence, not duplicated intelligence.

Avoid repeating Mira 1.0's pattern of repeatedly expanding deterministic validation and component-level safeguards at the expense of practical product development.
