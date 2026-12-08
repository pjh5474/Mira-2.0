# Handoff: Clinical Intelligence & Agent Collaboration, first phase (for Codex, 2026-12-08)

## Current checkpoint

### Slice 2 and native capability checkpoint

The [daily report for 2026-12-08](../daily/2026-12-08.md) covers this checkpoint and the earlier release and evaluations.

The owner accepted Slices 1 and 3 on their stated offline scope. Clinical effectiveness and live Writer adherence await clinical evaluation. Slice 2 is implemented locally under [ADR-80](../decisions/adr-080-controlled-template-verification-applicability.md). Plain, enforced-control and mixed fixtures exercise the verifier, including limited coverage and spare-row deletion. Read-only frozen replay found V2-A structurally limited and V2-B structurally failed. These observations leave both historical results in force. Writer and Judge still inspect actual content and template application. Final inspection and repair adherence remain a live trace and artifact evaluation.

| Workstream | Current evidence and next decision |
| --- | --- |
| Native Think context | Static SDK and repository review plus a scripted current-path baseline. A stable case preserves a native session. The four-exchange projection and UI reply preview currently shape the provider input. The proposed scoped native projection needs owner approval and the specified revocation, continuity and exact-approval checks before changing Product. [Reconciliation](native-think-context-reconciliation.md) |
| Slice 4 specialist | The previous offline probe established the need for explicit parent-request identity. The bounded Product adapter proposal is ready for approval. Close real Reader, shared metering, replay, cancellation and recovery coverage before any activation. [Adapter](clinical-specialist-product-adapter.md) |
| Judge baseline | Both local packages were rehashed, 11 manifest entries per package including operator files. The accepted planning envelope is one blinded run per case, $1.00 reservation, $2.00 case ceiling, $0.24–$0.70 expected total model cost and $0–$0.13 normal infrastructure use. Paid execution and deployment require separate authorization. Findings-only cohort. [Execution plan](clinical-intelligence-judge-baseline-plan.md) |
| Security | The personal Worker credential paths and browser profile remain tracked. Rotation, revocation and session invalidation remain unverified. Owner remediation gates affected operations. Offline synthetic work may continue. [Owner checklist](mira-dev-credential-remediation.md) |

Review the proposed offline specialist adapter and native-context comparison independently. After security prerequisites and separate execution approval, the frozen Judge baseline is the first planned paid diagnostic. Carry its findings and the Slice 2 inspection evidence into integrated Think, Writer and Judge evaluation. Evaluate pre-approval continuity under the current window until a scoped native alternative is exercised. Product acceptance requires integrated workflow evidence and a held-out case for generalization. Slices 1 and 3 do not reopen solely to close isolated clinical misses.

### Slice 3 checkpoint

The owner accepted the Slice 1 implementation and its offline verification. Slice 3 pre-approval clarification is implemented locally on `develop` under [ADR-79](../decisions/adr-079-pre-approval-clarification-continuity.md). Product Think reuses authorized conversation history and its source catalog, supplies up to four earlier eligible exchanges within 12,000 characters, labels user responses by turn, and keeps prior source versions as leads for authorized rereading. The prompt guides focused questions, source requests, conflict disclosure, pauses for blocking uncertainty and supported partial drafts. Think carries material answers through the existing brief with attribution. The Product Writer wrapper `2026-12-08.2` preserves that distinction and the existing proposal and execution digests bind it. The expanded history ends once an existing proposal becomes approvable. Linked amendments remain deferred.

**Offline evidence.** The targeted regression failed against the previous behavior. It now exercises two clarification answers after the original request, a missing fact and applicable procedure, conflicting status in two registered sources, an unresolved human decision, continuation to a limited proposal and rejection of a linked amendment. It also checks history separation between conversations. The existing fully specified scripted scenario proposes directly. Product HTTP exercises attributed instructions, rejection of a stale execution contract, approved input staging and exact Echo export. Typecheck, Product (67), agent shim (94), S3 contracts (8), E1 verification and preservation, and the targeted real-SDK workerd suites (15) passed. Scripted output and Echo establish mechanics. Live clarification quality and Writer adherence await evaluation.

**Independent workstreams.** The workerd specialist probe exercised an explicit child-to-parent link with scoped synthetic access, model/allowance checks, closed and expired link refusals, private handoff and sequential same-ID replay. The proposed Product adapter still requires approval and tests against the real Reader, metered provider and cancellation/recovery boundaries. The [Judge execution plan](clinical-intelligence-judge-baseline-plan.md) freezes both cases, their settings, reservations, estimates and closeout. Stage 1 would be the first separately approved paid cohort. Historical V2-A and V2-B verdicts stand. [Specialist findings](specialist-consultation-and-context-enrichment.md#explicit-parent-binding-probe)

**Next development.** Review the small optional specialist adapter before any Product integration. Slice 2 may proceed independently with representative plain-cell, control-based and mixed fixtures when authorized, keeping the scope on verifier applicability and final-render evidence. Later proposal amendment requires task identity, successor linkage and serialized supersession. Collect clinical integration evidence separately from development acceptance. Confirm affected credential rotation, revocation and session invalidation through the separate owner actions before using affected environments or operator sessions. [Security status](../limitations.md#development-credential-and-browser-profile-exposure)

### Slice 1 owner checkpoint

The owner accepted the [phase 1 proposal](clinical-intelligence-phase-1-proposal.md) with the sequencing, evaluation and security decisions in [ADR-78](../decisions/adr-078-clinical-intelligence-progressive-integration.md). Continue on `develop`. Slice 1 is implemented and locally exercised. The two frozen-artifact Judge reviews are prepared offline. The accepted plan allows independent offline specialist feasibility and pre-approval clarification work to progress without using a failed Think run as a prerequisite. Each paid cohort, Product specialist implementation and deployment requires its own approval.

### Slice 1 implementation and verification

- `PRODUCT_INSTRUCTIONS` and Product's `proposeDocument` description direct Think to inspect applicable versions and relevant originals, carry source locations and material clocks, distinguish human input from evidence, and place requirements in the document or appropriate handoff. The [Product Writer wrapper](../../src/studio/api.ts#L475) instructs Writer to preserve controlled template structure, reopen the final saved DOCX and check that material content is actually in the intended location before reporting inclusion. Existing proposal and `requiredContent` shapes are reused. Product gets wrapper version `2026-12-08.1`. Studio retains `2026-12-04.2` so the known comparison conditions and its wrapper reproduction stay intact.
- The Product regression failed on the original Writer guidance. With the update, the existing HTTP path accepted a scripted Think request, displayed the proposal and contract, refused a stale contract, staged the digest-pinned originals after approval and returned the exact Echo fixture as a personal draft export. Real Think SDK tests in local workerd checked Product prompt/tool delivery, discovery, version scope and revocation with a scripted provider. Typecheck, Product, Echo/agent shim, S3 contracts and both E1 preservation commands passed. These are local mechanics checks. The suite uses a simulated Writer to supply the DOCX and does not establish clinical quality, Claude instruction adherence or Microsoft Word layout.

### Blinded Studio Judge baseline

Local, ignored packages are in `.wrangler/clinical-intelligence-judge-baseline/review-01` and `review-02`. Each has eight source files including its template, one exact DOCX target renamed `draft.docx`, plus separate upload roles, request payload and SHA-256 manifest for the operator. Only the nine files under `inputs/` and the request's scope belong in the Studio case. The manifest and upload roles are operator controls. The original files, scores and reports stay frozen.

| Package | Target and source identity | Local manifest SHA-256 |
| --- | --- | --- |
| review-01 | V2-A owner package stage 4 DOCX from `68ea7910`. Verification uses that run's recorded artifact hash and case-view files. Copy the eight history-matched originals from `runs/sim-wren/writer-cmp-1/prepared/inputs/`. Use the verified original `request.md` text as scope rather than uploading it as evidence. | `57485376af01da6e793058d6af8f2e11f100bd0e572db368e15b956e1b78d63f` |
| review-02 | V2-B owner package DOCX from `4188366c`. Use the eight history-matched originals under that run's `prepared/inputs/`, and its digest-matched `prepared/instructions.txt` as scope, restricted to the supplied DOCX. The IRB policy and distractors remain out of scope. | `b508191363c690850c0cc14dbaa9d02d46bc9f5ba18cbaa4ff7712db14ee7cb2` |

If the local cache is cleared, recreate from those same sources and case-view input identities (file name, size, SHA-256, role). Use the shared neutral scope from the packages: “Review only the supplied editable DOCX as a [site-facing follow-up letter/internal monitoring visit report], against its original task, template and the supplied sources. Identify material content and structural findings and describe evidence or inspection limits. Other deliverables are outside this review.” Append the original task. Set `targets` to `["draft.docx"]` and `sources` to the eight filenames. Keep owner findings, evaluation keys, Writer explanations, required-content ledger, trace and comparative PDFs outside the model-facing set. Use fresh cases in the existing `/api/studio/cases/<case>/judge` uploaded-document route after cohort approval. Capture the image, model, Skill and tool profile and receipt before adjudication. Two reviews are estimated at $0.24–$0.70 settled with a proposed $1 reservation each, pending approval. [Stage 1 plan](clinical-intelligence-phase-1-proposal.md#controlled-evaluation)

### Remaining findings and integration

| Remaining issue | Responsible path | Acceptance and interim scope |
| --- | --- | --- |
| Material omissions and weak placement in the frozen drafts | Slice 1 Think/Writer and Slice 5 Judge baseline and integration | Inspect actual drafts for precise source and requirement coverage, and see that Judge detects material misses without relabeling present content. The items in the proposal's reconciliation remain open and the outputs remain human-reviewed drafts. |
| Unmarked protected regions and repair/final inspection | Slice 2 Writer and verifier, Judge/human review | Fixtures verified applicability offline. Review unmarked roles and row-expansion authority against the controlled template. Existing trace identifies observed repairs and the published preview binds to collected bytes. Confirm live adherence in an authorized diagnostic. Retain a limitation when the Writer's exact inspected bytes cannot be established. |
| Clarification quality and stale proposals | Slice 3 Think and later CaseLedger amendment work | Offline continuity and attribution mechanics exercised. Evaluate necessary questions, a supported partial draft and same-task continuation in a separately approved cohort. Amend an approvable proposal only after serialized successor linkage and supersession are exercised. |
| Optional SOP/PMP consultation | Slice 4 native joined specialist | The local workerd probe confirmed a distinct child request and absent ambient parent turn on RPC. Await adapter approval. Product activation depends on verified scoped originals, cancel/deadline, a single metered path, recovery and audit, and measured incremental value. [Adapter](clinical-specialist-product-adapter.md) |
| Personal development credentials and browser profile | Separate priority security workstream | Both credential paths and 272 profile files are still tracked. Rotation, revocation and session invalidation are unverified. Affected operations stay paused pending applicable owner evidence. [Owner checklist](mira-dev-credential-remediation.md) |

The sections below preserve the original assessment handoff.

## The task

Read the owner's brief **in full** first: [clinical-intelligence-milestone-brief-2026-12-08.md](clinical-intelligence-milestone-brief-2026-12-08.md). It is verbatim and includes the mandatory "System-Level Capability and Progressive Integration" principle.

**Phase 1 is a repository-grounded capability assessment and implementation proposal only** (brief §13, ten deliverables). It ends with a recommended smallest first implementation slice, presented for owner approval.

**Authorized:** repository inspection, investigation, technical research and writing the proposal.

**Not authorized:**
- broad implementation;
- paid model calls or evaluations;
- deployment;
- Production changes;
- changes to historical evidence, manifests, scores or acceptance criteria.

**Shared rules:** see [AGENTS.md](../../AGENTS.md):
- push only with owner approval;
- never print secrets;
- the sealed answer key stays outside the workspace.

**Owner-only material:** [sim-kestrel-review-key.md](../experiments/sim-kestrel-review-key.md) and the owner's V2-A and V2-B findings (brief §3). They may inform the proposal and evaluator design. They must never enter a Think, Writer or Judge input, a Studio case or a blinded evaluation.

## Repository state at handoff

- **Branch:** `develop`, equal to `origin/develop`, HEAD at this handoff commit (after `63d2dba`). The working tree is clean.
- **Deployments:**
  - company-test: Echo `81b56b5a`, with the candidate images `df06b72b…` (Writer) and `b01fc691…` (Judge) still bound;
  - Production (`mira-company-dev`): `b2d6e17e`, `product-pilot`, unchanged;
  - nothing is active and nothing is unreconciled.
- **DOCX milestone records:**
  - [V2-A results](../experiments/docx-quality-v2a-results.md): accepted; completion guidance only partly followed.
  - [V2-B results](../experiments/docx-quality-v2b-results.md): formal FAIL on gates 2, 3, 10 and 11. The failure is kept as a historical record and does not justify redesigning the document pipeline.
  - The owner review packages are in `runs/docx-quality/owner-review/`.
- **Evidence integrity:** the E1 issue is closed ([recovery record](../experiments/evidence-byte-recovery.md)). Frozen evidence directories are protected with `-text` (last lines of `.gitattributes`), and all 1,397 tracked manifest entries match.
  - On this Windows clone, Git has `core.autocrlf=true`. Any new evidence directory needs a `-text` rule **before** `git add`.
  - `runs/evidence-recovery/` and raw traces (`runs/sim-wren/`, `runs/sim-kestrel/**/trace/`) are git-ignored and must stay out of Git.
- **Separate open security issue** ([limitations](../limitations.md), not part of this milestone):
  - `80d225c` committed `runs/.admin-token` and `runs/.studio-token`, the personal `mira-dev` target's tokens, which are present on every remote branch, and a browser profile under `runs/company-knowledge/build/edge-profile/`.
  - **Status:** unchanged; not rotated or untracked.
  - Confirm its status without printing any value. Don't include such files in new commits.

## Findings so far (phase-1 investigation, partial)

### 1. No SDK upgrade is needed for delegation (verified in the installed source)

The installed versions are `agents` 0.34.1 and `@cloudflare/think` 0.24.0. `@anthropic-ai/*` SDKs are not installed: the Writer and Judge run Claude Code inside containers.

`agents` (`node_modules/agents/dist/agent-tools.d.ts`, `agent-routing-*.d.ts`) provides:
- **`agentTool(cls, { description, inputSchema, outputSchema? })`:** an AI SDK tool that dispatches a chat-capable sub-agent;
- **`Agent.runAgentTool(cls, { input, signal, detached?, eventDelivery? })`:** returns `{ runId, status, output, summary, error }`;
- **controls:** `cancelAgentTool(runId)`, `maxConcurrentAgentTools`, `onAgentToolStart` and `onAgentToolFinish` hooks, `reportProgress` and `onProgress`, and `inspectAgentToolRun`;
- **child addressing:** children are Durable Object facets addressed by `runId`. `subAgent()` is deprecated in favour of `dynamicAgents.get()`.

Think 0.24 supports running as an agent-tool child (re-binding child runs, recovery).

**Not yet checked:**
- how these interact with Mira's own model-boundary accounting: every `AI.run` must go through `#invoke()` with a booked request bound to the current turn (see the class comment in `src/agents/project-agent.ts`);
- the reader lanes, the source authorization of a child, and how deadline and abort propagate.

These are the key questions for any sub-agent design. Also check the official Cloudflare Agents documentation for `agentTool`, per the AGENTS.md verification policy.

### 2. Think today: `ProjectAgent extends Think` (`src/agents/project-agent.ts`, about 1,600 lines)

**Tools:**
- `listCaseFiles`;
- `proposeDocument`: the production brief with `files`, `template`, `output`, `requiredContent` (basis `specified`, `to_resolve_from_sources` or `owner_reserved`), `requiredContentRationale` and `formattingOnly`;
- `getDocumentProduction`;
- `readDocument`;
- discovery tools `findDocuments` and `openDocument` (Product, on demand);
- `buildWorkbook` and `buildTimelineWorkbook`;
- `proposeSkill`.

**Instructions:** product instructions are the `PRODUCT_INSTRUCTIONS` array (about lines 55–63). The routing instructions (`INSTRUCTIONS`, about line 100) are the older v0 router.

**Already in the Product instructions:**
- "Ask the user only about material uncertainty you cannot resolve from the accessible documents…";
- keeping decisions with humans.

**Approval:** every production run is approved against an exact proposal digest and execution contract (`src/studio/api.ts`, `mira.execution-contract/1`).

**Related files:** `src/studio/document-production.ts`, `required-content.ts`, `think-sources.ts` and `findings.ts` (the Judge findings shape, with categories, kinds and evidence locations).

### 3. Interactive clarification already has an accepted design record

[interactive-clarification-pre-production-readiness.md](interactive-clarification-pre-production-readiness.md), accepted by the owner on 2026-12-08, defines:
- two modes, intent clarification and readiness clarification;
- six provenance classes;
- the existing mechanisms to extend;
- seven constraints in today's flow, K1–K7, of which four are designated foundations (its §10):
  - **K1:** Product Think sees only the current request and the last answered exchange;
  - **K3:** `specified` requires a staged-source citation, so a user-provided value has no basis of its own;
  - **K4:** no proposal supersession;
  - **K5:** no prior-draft reuse in Product.

**Start Workstream C from this record. Don't write a new one.** A related earlier note is [specialist-consultation-and-context-enrichment.md](specialist-consultation-and-context-enrichment.md) (short). ADR-032 covers Think delegating document production to Claude Code, and ADR-048 covers direct evidence and context augmentation.

### 4. The `interview-me` Skill

- **The original** is a third-party Claude Code plugin Skill on this machine at `C:\Users\warwa\.claude\plugins\synced\…\interview-me\skills\interview-me\SKILL.md`. It is outside the repository.
- **It was not read in this session,** and it is not vendored into Mira. Check its licence before copying any text.
- **Adapt, don't copy:** the design record adapts its principle (clarify intent before downstream work) and deliberately does not copy its procedure.

### 5. Document-quality closure evidence (Workstream A)

What the existing records can and cannot establish:
- **Trace (`session-0.jsonl`):** records every Bash command, including each `soffice` render, and every `Read` of a page image. Render order, the page images opened and edits between renders can therefore be reconstructed: `scripts/experiments/writer-cmp-behaviour.mjs` and the V2-B §5 analysis did exactly this.
- **Gap:** the trace does **not** record the digest of the DOCX each render used. Only the delivered artifact digest is recorded at collection.
- **Repair rounds:** counting them is possible from the trace, but by heuristic.
- **Research note:** V2-B §8 covers digest binding. It is not implemented, and the owner asked not to require first/final text equality.
- **`verify-docx`** (`src/runtime/verify-docx.py`) assumes content-control forms. On plain-cell forms it raises "template-empty cells filled" and "text outside controls" failures that are not defects (V2-B §4). Repeated-entry row expansion is also flagged.

## Still to do in phase 1 (brief §13)

1. **Owner findings (brief §3).** Reconcile them against the actual sources and artifacts:
   - V2-A: the SIM-WREN inputs are in `runs/sim-wren/writer-cmp-1/prepared/inputs/` (git-ignored; local only);
   - V2-B: the 8 inputs are in `runs/sim-kestrel/docx-quality-v2b/prepared/inputs/`;
   - classify each finding with the brief's §4 table and its System-Level principle.
2. **Delegation contracts.** Finish the SDK and harness assessment: how `agentTool` children would fit Mira's accounting, authorization, reader-lane, deadline and observability contracts. Note that the Writer's Claude Code `lean` tool profile and `disallowedTools` (`src/runtime/writer-settings.ts`) limit its native Task/sub-agent tools.
3. **Production brief and Judge.** Assess them against brief §8–9 (`proposeDocument` schema, the `request.md` staging, `findings.ts`, the revision and re-review flow).
4. **Write the proposal** with the ten deliverables: minimal architecture, smallest document-quality closure, slices with acceptance criteria and non-goals, an evaluation plan with cost estimates, risks and owner decisions.
5. **Then stop for owner approval.** Update the living feature docs and ADRs only after decisions are approved.
