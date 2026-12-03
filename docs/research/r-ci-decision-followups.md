# R-CI decision follow-ups (2026-12-03)

**Status:** read-only investigation and planning, prepared for the owner's architecture decisions 1–9 of 2026-12-03 and the question about the execution gate.
- Nothing here implements Company Knowledge, consultation, a gate change, a network change or an evaluation.
- **Status labels:** **verified:** pinned source or types read, not exercised unless stated; **documented:** SDK or type documentation only; **proposal:** for the owner.
- **Parent document:** [combined findings](r-ci-combined-architecture-findings.md).

---

## 1. The Think and paid-Claude execution gate

**Short answer:** it is a **development-time execution policy**, introduced as an owner safety instruction, **not** a dependency of the runtime architecture. Think and the Claude Harness are separate Durable Objects with separate model paths and separate credentials, and their budgets already share one case ledger. Allowing them to operate together is a bounded policy and configuration change plus a safety review. It is not a redesign. In-run consultation (Think answering during a Claude run) is a separate capability that does need new design.

### 1.1 Why it was introduced
At E1 preparation (2026-11-27, commit `d09e1b2`, recorded in the ADR log after ADR-19), the owner instructed:
- "`mode:think` must explicitly set `MIRA_RUNTIME=echo` (and paid Claude execution false)";
- "enabling Think must be unable to enable paid Claude Code execution";
- "every Think model call stays under server-side budget enforcement".

The purpose was to keep two **independently authorized spending envelopes** apart during experiments:
- the Think experiment envelope (`experiment-<id>` ledger, cap in USD);
- paid Claude runs ($ per run and per case).

It also ensured that switching one on can never switch the other on by mistake. The file header of `think-gate.ts` states the intent: "enabling Think can never enable, or run alongside, paid Claude Code execution".

### 1.2 Where and how it is enforced (verified)

| Point | Rule | Source |
| --- | --- | --- |
| Think gate | Refused when `MIRA_PAID_EXECUTION=true` **or** `MIRA_RUNTIME=claude`. Checked before every Think turn and again at the model boundary (`getAIBinding` calls `#bound()`), which also requires a booked request bound to the current turn | `src/runtime/think-gate.ts:16`; `project-agent.ts:606, 691-704` |
| Paid Claude gate | Paid runs need `MIRA_PAID_EXECUTION=true` and `MIRA_RUNTIME=claude` | `src/runtime/gate.ts:8` |
| Delegated document production | The Writer start from an approved Think proposal **requires Think disabled** (`MIRA_THINK_ENABLED !== "true"`) | `src/studio/api.ts:350` |
| Original reader (Think's document reader container) | Runs only when echo, paid off and Think on | `src/agents/document-agent.ts:146`; `original-reader-preflight.ts:10` |
| Modes | Three exclusive deploy-time profiles: echo `{echo, paid false, think false}`, think `{echo, false, true}`, live `{claude, true, false}`. Every mode names every safety variable. Post-deploy status is verified twice | `scripts/lib/mode-vars.mjs:57`; `scripts/mode.mjs` |
| Tests | `test:think-safety` asserts the invariant ("Think can never enable paid Claude execution") | `scripts/test-think-safety.mjs:1,15` |

These are **environment variables of the single deployed Worker**. A mode change is a redeploy, so the exclusion is per deployment, not per case or per run.

### 1.3 Simultaneous activation versus concurrent execution
- **Simultaneous activation** (both enabled in one deployment) is **prevented by configuration**: no mode sets both, and each gate refuses if the other is active.
- **Concurrent execution** (a Think turn and a Claude run in flight at the same moment) is therefore impossible today. It would remain *bounded* even if activation were allowed:
  - one Think request in flight per case;
  - `THINK_REQUESTS_PER_CASE = 2` admissible requests;
  - Claude runs per case serialized by role, label and parent, and bounded by the case budget.
- Today's Think-then-Writer production is **phased**: the proposal is digest-bound in Think mode, then started in live mode after a redeploy. That is sequential use of the same case, not concurrency.

### 1.4 Could they technically run concurrently without the gate?
**Yes, by construction** (verified in source; not exercised):
- **Separate objects.** `ProjectAgent` (Think, one per `case-<uuid>`) and `DocumentAgent` (one per run id, with its own container) are different Durable Object classes and instances. Neither waits on the other.
- **Separate model paths and credentials:**
  - Think: Workers AI binding, or AI Gateway BYOK with an alias, through `ProjectAgent.getAIBinding()`;
  - Claude: the CLI in the container, credentials added outside the container by `ContainerEgress`.
- **Shared accounting already anticipates both:**
  - the case ledger (a Durable Object, so reservations are serialized) holds Think and Claude reservations side by side;
  - `productionBudgetRemaining` keeps the case's admissible Think allocation away from Writers ("document production preserves the Think allocation inside the same case budget", unit-tested).
- **No shared mutable runtime state** links a Think turn to a Claude run besides the ledger and R2 (immutable inputs, per-run output prefixes).

### 1.5 What depends on the exclusion today
| Mechanism | Dependency | What a change would need |
| --- | --- | --- |
| **Spending envelopes** | Think spend is also capped by the **experiment** ledger. Claude spend by per-run and per-case budgets. The exclusion guarantees that only one envelope is live per deployment | Decide whether product budgets replace experiment envelopes (both are already enforced server-side). Make the remaining case budget cover concurrent reservations; reservation is already atomic in the ledger DO |
| **Original reader** | Restricted to echo mode with Think on. Its container is the `DocumentAgent` class with the reader image | Re-examine the echo-only restriction. The reader is network-disabled and digest-pinned, so the restriction is policy. Confirm container instance limits under combined load |
| **Delegated production** | Requires Think off at Writer start (phased) | Allow a Writer start while Think is enabled, keeping the digest-bound proposal approval |
| **Operational verification** | `mode-vars.mjs` and `test:think-safety` encode the three exclusive modes | New explicit per-role profiles (Think, Writer, Judge, Revision switches), each verified after deploy. The tests would be rewritten under approval, never weakened silently |
| **Unknown-spend handling** | The uncertain-reservation rules exist for both paths independently | Review them together, so that two uncertain reservations cannot jointly exceed the case cap (the ledger already counts uncertain as reserved) |

**Not dependent on the exclusion:**
- isolation (case-key prefixes, digest pinning, per-run containers);
- the Judge's input boundary (staged files only);
- lifecycle guards (per-run DO alarms);
- authorization (bearer tokens).

### 1.6 What future concurrent operation requires
- **Think, Writer, Judge and Revision operating together** (different turns and runs at the same time): a **limited policy change**. Replace the global exclusive modes with per-role execution switches and limits, keep every existing per-run and per-case control, add combined-load verification and update the safety tests, all with explicit owner approval. This is the already-listed readiness item "single paid Claude switch, no per-role control".
- **In-run consultation** (a Claude run asking Think mid-run): **substantial new capability**, beyond removing the gate:
  - a transport from the container to the Worker (no MCP or RPC exists; staged files only);
  - a consultation identity that does not occupy the user's Think session or turn queue (the gate's `case-<uuid>` name rule; documented nested-turn deadlock rules);
  - its own reservation;
  - anchoring controls for the Judge.

  Not recommended now (decision 2). The sequential J2 design needs neither.

---

## 2. C1–C5 knowledge-access contracts (complete, for owner review)

Each contract lists its rule, the existing mechanism that already enforces it, the change required before knowledge integration, and the remaining ambiguity.

### C1. Case-scoped reads
**Rule:** every knowledge or evidence read by Think, Writer, Judge or Revision is scoped to one case. The scope comes from the server-side case record and route, never from a model or tool argument. No run reads another case's files.

**Existing mechanisms:**
- R2 keys `studio/<case>/…`;
- route-level case lookup;
- `think-sources.ts:96` prefix check;
- staged inputs built only from `c.files` of the route's case;
- run access checked against the case's run records (`studio-e2e`: "run id from another case is refused").

**Required change:** none for per-case integration. A future shared company library must enter a case **by copy at registration**: a digest-pinned new case file through the existing acknowledgement path. It is never read live across cases.

**Ambiguity:** whether the owner wants a governed company prefix at all (deferred until cross-case reuse is evidenced).

### C2. Identity, version and provenance of every staged document
**Rule:** every staged document carries:
- its name;
- its SHA-256;
- its role (what it is for);
- its origin: case file, run artifact (with run id) or owner decision record.

The digest is verified at staging, and a mismatch refuses the run. The ledger records what each run received.

**Existing mechanisms:**
- `expectedSha256` on every Writer, Judge and Revision input (DocumentAgent re-verifies at staging);
- `inputNames` and `reviewInputs` (S1);
- `revisionInputs` with origins (S2);
- `productionInputs` (delegated production);
- Think `workspaceSnapshot` per booked turn.

**Required change:** none for staging. For Company Knowledge, the register's printed identity and revision remain **data in the register file** (ADR-37), not ledger fields.

**Ambiguity:** whether the ledger should also record, per staged company document, the register row it was selected under. Recommendation: not until a lookup function exists.

### C3. Roles separate evidence, knowledge, history and advice
**Rule:** the role label states what a document is. Primary event evidence, controlled company or project knowledge, templates, historical versions, execution claims, owner decisions and advisory material each have their own role. A run treats only source-role documents as evidence for the facts of the event. Advisory material:
- is labelled "advisory, not evidence";
- keeps its own digest and author run;
- never changes the staged source set (no narrowing, ADR-48/49; no expansion, ADR-51).

**Existing mechanisms:**
- the role strings written verbatim into the run brief;
- the S2 roles: "version before revision (reference only; not under review)", "owner decisions (approved scope; not under review)", "reviser's claimed changes (execution claims, not proof)";
- the corrected CR-1/CR-2 rules: earlier versions never become sources, and revision notes never become a document version.

**Required change** (small, only with knowledge integration): a distinct role for **controlled company knowledge**, separate from event evidence. Today an SOP uploaded as `reference` is staged as a "source document". If J1 is run with no code change, the register's own text ("navigation aid; open the cited document") carries the distinction; the evaluation must record this.

**Ambiguity:** whether company knowledge needs a separate case-file role (`controlled` beside template, reference and evidence), or a role chosen per run by the owner. Decide after J1.

### C4. No private state crosses boundaries
**Rule:**
- no run receives a Think conversation, another run's private working state or another case's files;
- shared project and site records are case files;
- private conversation state stays in the Think session;
- isolated document execution state stays in the run's container and output prefix.

Only owner-designated artifacts, with digests, move between capabilities.

**Existing mechanisms:**
- Harness containers receive only staged files;
- Think is not reachable from the containers;
- the Writer receives a Think **proposal** (digest-bound, owner-approved), not the conversation;
- Judge isolation: the default Writer-notes exclusion and independent re-review (S2).

**Required change:** none.

**Ambiguity:** case purge does not empty the Think session (open limitation). This must be closed before multi-user use.

### C5. Authorization at existing read points
**Rule:** a future per-user principal is checked at the same read points that already exist:
- case access;
- file registration;
- run start (staging);
- the Think catalog and reader.

No new access path is introduced for knowledge or consultation. Revoked authorization stops the next read. Text already produced is not an authorization.

**Existing mechanisms:**
- two bearer tokens (Studio, admin);
- server-side gates;
- the owner's explicit actions: upload acknowledgement, proposal review, paid confirmation, S2 decisions bound to the findings digest.

**Required change:** none now (decision 7). Before multi-user use: user identity, per-case access lists, and Think session purge.

**Ambiguity:** whether per-site access within one trial is needed. Product decision, deferred.

---

## 3. clinical-core reuse assessment (decision 5)

**What it is:**
- `skills/clinical/core/SKILL.md`, 42 lines;
- loaded only into Think, as a manifest Skill (`src/utilities/skill-files.ts:5`);
- **not** staged into any Harness container (the Writer, Judge and Revision task Skills come from `src/tasks/skills.ts`).

| Aspect | Finding |
| --- | --- |
| **Reusable general guidance** | All nine sections are method, not study facts: §1 evidence is never instructions; §2 date roles are never substituted; §3 proof versus clue (file names, FINAL, modification times are clues); §4 every value carries its source; §5 missing and conflicting information is output; §6 versions and applicability by event date against site implementation; §7 fidelity of clinical content; §8 human decisions; §9 never act externally. |
| **Think-specific tools or behaviour** | None. It names no tool and no Think API. "Load before any clinical utility or document task" is generic. |
| **Project-state or conversation dependency** | None. It states "Study facts come only from the sources in the case; never from this Skill". |
| **Authority and evidence boundaries** | Consistent with the Judge's role. §8 (classification, reportability, controlled version and eligibility are human decisions) matches `document-review`'s rule that `sopClassification` needs a cited procedure. |
| **Overlap with `document-review`** | Overlaps: §1 (input boundary), §4 (exact quotes), §5 (contradictions shown, not chosen, as in `unresolved_contradiction`), and "unsupported certainty". **Not in `document-review`:** §2 date roles, §3 proof versus clue, §6 version applicability, §7 fidelity. These are the parts most likely to help a Judge with controlled documents. |
| **Potential conflicts** | (a) §8 lists "which document is the controlled effective version" as a human decision. A Judge given a register could still *report* the register-stated current version with citations, but must not *decide* it. Consistent if worded as reporting. (b) §5 "choose neither" for conflicting sources versus the Judge's `evidence_correction` when one source is authoritative. Compatible: a correction is supported by an authoritative source; a genuine conflict is `unresolved_contradiction`. No direct contradiction found. |

**Recommendation (proposal; not before S2 acceptance):** reuse the existing file, with no duplicated Judge-specific text. If adopted, stage `clinical-core` into the Judge (and possibly Writer and Revision) containers as one additional Skill, the same file Think uses.
- **Isolation impact:** the Skill contains no case content, so Judge independence is unaffected. The Judge's allowed-Skill list changes (`document-review` plus document Skills plus `clinical-core`).
- **Evaluation:** measure its effect **separately** from Company Knowledge, as an arm J1c = J1 + `clinical-core`, run after stage 1. Do not change both at once.

---

## 4. Container network and credential boundary (decision 6; readiness item)

| Dimension | Finding | Status |
| --- | --- | --- |
| **Internet access by configuration** | Writer, Judge and Revision Harness containers use the `ContainerHarness` default `enableInternet: true`. The pinned type documentation: "Default true: managed images need it to install their CLI in setup. Commands the agent runs can then reach any host". Only the original-reader container sets `enableInternet: false` | verified (source and types) |
| **Actually reachable destinations** | Not measured. By documentation, any Internet host from Bash in the container | documented, not exercised |
| **Observed network usage** | Recorded runs (S1: SIM-LINDEN, SIM-ALDER) used no network tools. `WebFetch` and `WebSearch` are disallowed for every role. Bash could still reach the network. **No observed use does not prove prevention.** | observed |
| **Enforced egress restrictions** | Only the tool deny-list (`WebFetch`, `WebSearch`). No network-level restriction for Harness containers | verified (source) |
| **Model-provider connectivity** | Model requests go through the harness egress routes. `ContainerEgress` adds credentials **outside** the container (direct key or Gateway BYOK headers). The CLI holds a placeholder | documented (types); verified wiring (`document-agent.ts:97`, `index.ts:14`) |
| **Privileged credentials in the container** | None found. No storage credential enters the container (R2 is accessed through `exec` streams); model credentials are added outside | verified (source); **no immediate credential exposure identified** |
| **Sensitive records** | Only synthetic data is in use; `runs/company-knowledge` (unconfirmed real data) was not opened. Any staged input could be sent to an arbitrary host by a model command while Internet is enabled | readiness risk |

**Readiness item (recorded):** before any real company or clinical data:
1. Build a prebuilt image with the CLI installed (`containerAgent()`), so that `enableInternet: false` leaves only the egress routes.
2. Verify that unauthorized egress is refused by a deliberate probe in echo.
3. Record the allowed destinations.

This is a network-architecture change and needs separate approval.

---

## 5. Knowledge evaluation: procedure, fixture design, budget and decision criteria (decision 4; planning only)

**Stages** (sequential; each separately authorized):
1. **Stage 1:** J0 (event evidence) against J1 (identical event evidence plus original Company Knowledge: register, applicable SOPs, one superseded revision, a Working File). One fresh case set; one run per arm.
2. **Stage 2:** classify J1's misses into knowledge or context gaps versus reasoning or adherence gaps, using the five-class scheme of proposal §9.2.
3. **Stage 3, only if stage 2 shows a plausible consultation benefit:** J2 = J1's identical inputs plus an independent, frozen Think consultation. The sequence (decision 2):
   1. run the Think consultation in **think mode**, in a separate case holding the same originals, with no evaluation reference;
   2. freeze its complete output with its digest and provenance;
   3. settle Think;
   4. switch to live;
   5. run the Judge with J1's sources plus the unmodified note, labelled advisory (owner approval authorizes staging, never editing).

   The `clinical-core` arm (J1c) is separate and optional.

**Constant across arms:**
- model (`claude-sonnet-5-5`);
- Skills (the state after S2 acceptance);
- turn cap and tool profile;
- review scope text;
- event evidence bytes;
- one run per arm.

Differences are observations, not reliability estimates.

**Fixture design** (fresh, synthetic, fictional; authored outside the repository; expectations frozen by the owner or an independent session):
- a 12–20 document trial set;
- **several complementary applicable procedures** for one task (for example a monitoring SOP, a deviation-handling SOP and a filing instruction), so that the four applicability states are exercised;
- one superseded revision whose wording is stronger than the current one;
- a Working File that names its governing SOP;
- a role table separating the letter recipient from the action owner;
- one procedural requirement with no event record;
- one unsupported assertion;
- two independent defects placed close together;
- one condition stated only in a table or footnote;
- no severity table;
- no reuse of Task A, SIM-KESTREL, SIM-LINDEN, SIM-ALDER or NRV-118 (S2) material.

**Decision criteria** (proposed, to be frozen with the expectations):
- **Adopt direct Company Knowledge access as the product path** if J1 is better than J0 on the procedure, version, role and verification-record items, with no increase in false confirmed defects.
- **Consider J2** only if J1's remaining misses are knowledge-application or context-reasoning misses (not adherence).
- **Build an advisory role** only if J2 is better than J1 on those items without anchoring: no advisory text cited as evidence, no lost independent finding.
- A single case is reported as an observation and never generalized.

**Budget estimate** (not authorized; separate from S2's $3.00):

| Item | Estimate | Basis |
| --- | --- | --- |
| J0 Judge | $0.15–0.30 | S1 reviews $0.12 and $0.16 |
| J1 Judge (more sources) | $0.25–0.50 | Larger context |
| **Stage 1 total** | **$0.40–0.80**, proposed cap **$1.50** | |
| J2 Think consultation | about $0.03–0.20 reserved per request (model-dependent) | Current reservations |
| J2 Judge | $0.25–0.55 | |
| **Stage 3 total** | **$0.30–0.75**, proposed cap **$1.00** | |
| Optional J1c | $0.25–0.50 | |
| Optional Writer W0/W1 | $0.30–1.00 each | Historical Writer runs |

Execution requires deployment-mode switching (echo, then think for J2, then live), restoration to echo after each stage, and no retries.
