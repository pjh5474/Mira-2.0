# Handoff: Clinical Intelligence & Agent Collaboration, first phase (for Codex, 2026-12-08)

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
