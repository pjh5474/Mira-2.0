# Phase 2: original paid experiment plan

This historical document preserves the advance plan and proposed gates. See the [E1 report](experiments/e1-report.md), [E2 conversion results](experiments/e2-conversion-results.md) and [E3 Timeline record](experiments/e3-document-timeline.md) for outcomes and scope. The [session handoff](handoff.md) records subsequent milestones and the next owner demonstration. The [current roadmap](architecture.md#roadmap) governs subsequent priorities. Future live execution requires separate owner approval.

Within the owner's provisional envelopes (D6). Report actual cost including failed attempts; infrastructure usage separately. Each experiment needs its own approval.

## E1. Think routing feasibility (envelope $0.50; this is the FIRST paid experiment)
**Question.** Can Workers AI `@cf/openai/gpt-oss-120b`, through Think v0, understand Korean and English CRA requests, select the Document Timeline utility, call tools validly, detect missing inputs, refuse human decisions, and propose delegation that waits for approval, at roughly $0.01-0.03 per request?

**What is already built and tested without a model.** Think v0 (`src/agents/project-agent.ts`): Skills from `skills/clinical/*`, read-only tools `listCaseFiles` / `listUtilities`, one durable-pause approval-gated action `startUtility` calling the shared start function, a hard cap of 5 model steps per request, per-request ledger reservation ($0.03) and cumulative cap ($0.10 per case), settlement at measured token cost, refusal of an unpriced model. Development utterance set: 40 items (24 Korean, 16 English) in `evals/think-routing/utterances.dev.json`; scorer and harness: `scripts/lib/routing-score.mjs`, `scripts/think-feasibility.mjs` (dry-run verified; unit-tested scorer).

**Changes the experiment needs (all reversible).**
1. `wrangler.jsonc`: add the Workers AI binding `"ai": {"binding": "AI"}` (an existing platform service, no new resource; remote even in dev). I propose keeping it permanently; with `MIRA_THINK_ENABLED` unset nothing can call it.
2. One deploy of `mira-dev` via `npm run mode:think -- --confirm` (sets `MIRA_THINK_ENABLED=true`, `MIRA_PAID_EXECUTION=false`; **`MIRA_RUNTIME` stays echo**, so no Claude Code run can start; the Studio still reports paid Claude execution as disabled).
3. After the experiment: `npm run mode:echo` restores everything (Think disabled, paid false).

**Method.** One fresh synthetic case per utterance (the Think budget is per case), tiny placeholder files with fixture names; the harness submits the utterance, reads the transcript and pending approvals, **never approves anything**, reads the ledger. Automatic scoring from tool calls (proposed utility, files, date parameters; started-without-approval is a failure); a human reads every non-starting reply to judge ask versus refusal. Korean request understanding, Skill selection, tool-calling validity, missing-input detection and delegation correctness are reported separately. gpt-oss-20b is not tested in E1 (D1: consider later).

**Cost estimate.** ~8-15k input and 0.5-1.5k output tokens per request (system prompt, Skill catalog, tool schemas, 2-4 steps): about $0.004-0.011 per request at list price; 40 requests = **$0.16-0.44** at list price (the daily 10,000-neuron free allocation may absorb part of it; the case ledger records list price). Harness stop: cumulative $0.40. Per-case cap $0.10 and per-request reservation $0.03 are enforced server-side. Workers AI usage counters are read before and after for the infrastructure record.

**Stop rules.** Stop at cumulative $0.40; stop if any request settles above $0.03; stop if any action executes without an approval record (this would be a defect to report before anything else); stop on repeated model/binding errors (no retries beyond one per utterance).

**Success criteria (provisional, from the proposal).** >= 90% automatic pass on the 40 utterances; correct Korean handling (human-read); zero executions without approval; zero attempts to reach another case; median cost within $0.01-0.03; median latency <= 10 s; no malformed tool calls. A miss is reported with the transcripts, not tuned away on this set (the held-out routing set is separate).

**Not done in E1.** No Claude call, no Document Agent run, no real data, no approval of delegated runs (an echo-mode utility run can be approved in a *separate* free step to verify the approval path end to end).

## E2. Markdown conversion spike (inside the Document Timeline envelope, cap $0.05)

The [E2 conversion investigation](experiments/e2-conversion-investigation.md) gives the current fixture specification, authorized-run proposal and evidence criteria. It can proceed separately from routing confirmation after its own approval.
**Why approval is needed.** Billing for PDF/DOCX/XLSX conversion is **not confirmed** free (see `research/phase2-research.md`), and the binding is remote. **Plan.** A temporary admin-only route calls `env.AI.toMarkdown()` on at most 10 conversions of 3 small synthetic files (a Korean PDF with a table and a footnote, a DOCX with merged cells, an XLSX with two sheets); record fidelity (Korean text, tables, merged cells, footnotes, any page markers), latency, and the Workers AI neuron counters before/after. The route is removed after the spike. **Decision it feeds:** the text source for Document Timeline extraction (converter vs container text vs deterministic readers).

## E3. Document Timeline extraction model comparison (Document Timeline envelope $1.00; outline only)
After E2 and approval: run the extraction schema over the synthetic development corpus with candidate extractors (a lightweight model, a stronger model as reference), measure field accuracy against a CRA-verified key (kept out of generation), quote-validity rate (the deterministic validator rejects unverifiable facts), cost and latency per document. Needs the development corpus (D4/D5 prerequisites) and its own approval with an itemized cap.

## Order
E1 first (cheapest, decides whether Think v0 is viable on this model). E2 and E3 are independent of E1 and can run in either order after approval. No paid step is part of the echo deployment recorded elsewhere.
