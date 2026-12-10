# ADR-84 Joined procedural specialist adapter (Slice 4)

**Owner authorization (2026-12-10).** Proceed with the bounded specialist adapter and offline verification: one joined, read-only SOP/PMP specialist via the native SDK, reusing the Reader, metered binding, parent-request identity, authorization, shared limits, cancellation and recovery. No general orchestration framework. User activation and paid execution stay separately controlled. [Proposal](../research/clinical-specialist-product-adapter.md) · [Binding probe](../research/specialist-consultation-and-context-enrichment.md#explicit-parent-binding-probe) · [ADR-78](adr-078-clinical-intelligence-progressive-integration.md)

## Decision

**Activation.** The `consultProcedure` tool exists only in a Product turn with originals when `MIRA_THINK_SPECIALIST_ENABLED` is `"true"`. The flag is unset in every deployed configuration. The tool is added to the Product allowlist under the same condition.

**Dispatch.**
- Main Think gives one question and up to four document IDs of originals already open in its turn. The specialist cannot open or discover documents.
- The parent admits one consultation per booked request, and only when the request keeps room for three child calls plus two calls for Main Think's synthesis, and two original reads.
- The parent records a durable grant in `think_specialist`: an unguessable grant ID, the parent run, child run `specialist-<parent run>`, tool call, booked model, pinned documents with version and digest, and the absolute deadline of the parent request.
- It then calls the native `runAgentTool(ProcedureSpecialist, …)` joined, with the parent's abort signal and `eventDelivery: "terminal"`.
- The grant is closed when the child ends, and again when the parent request settles.

**Child.**
- `ProcedureSpecialist` is a Think facet of the case's ProjectAgent.
- It stores its grant outside the transcript. Its user message carries only the question and the readable document list.
- Its system prompt is read-only SOP/PMP analysis with the monitoring follow-up and issue/deviation Skills as method.
- It has one tool, `readProcedure`, runs at most three steps with no retries, and its timeout is the parent deadline.
- It has no provider binding of its own. Its model is built on a binding whose `fetch` calls the parent's `specialistFetch`, and its tool calls `specialistRead`.

**Callbacks.** Every callback is checked against the grant. The child identity must match, the grant must be open and within the deadline, and the parent request must still be the booked, submitted, unsettled request the grant names. Ambient turn state is never used.

**Inference.**
- `specialistFetch` counts the child call against the local ceiling. It then runs the parent's own `#invokeFetch` with the explicitly bound request, which applies the same mode and turn checks, the Responses request check and `admitInvocation`.
- The child allowlist is `readProcedure` only.
- The call gets a durable dispatch row and is settled from terminal usage, on the parent request. There is one reservation, no second budget, retry or fallback.
- Unknown usage blocks further calls, as before.

**Reads.** `specialistRead` accepts only granted document IDs, within the two-read ceiling. It uses the parent's `#readForTurn` with the explicit binding, so the same Reader lane, ordinals, read allowance, deadline, cancellation, pinned identity and `DocumentAgent.readOriginalForTurn` path apply. The existing Reader authorization and use audit apply unchanged.

**Result.**
- Main Think receives a bounded finding of at most 6,000 characters, labeled as the specialist's interpretation rather than verified evidence.
- It also receives `evidence[]` (amended 2026-12-10 for evidence traceability). Each entry has the read's evidence reference (`source-XX-part-NN.txt`, the same reference `readDocument` gives), document, version, digest, location and original excerpt, up to 1,200 characters.
- These readings join the turn's evidence references, so Main Think can quote and cite them like its own, and workbook quote verification applies.
- The child is instructed to cite every material statement by evidence reference with the exact words, and to mark statements as ORIGINAL, INTERPRETATION, CALCULATION or UNRESOLVED. [Gap assessment](../research/evidence-traceability-gap-assessment.md)
- The organization audit records `conversation.specialist_consulted` with the parent run, child run, status, calls and read identities. No evidence text is copied into the audit.
- The child's error is kept only in the operator record.

**Code location.**
- `src/agents/procedure-specialist.ts` holds the child class, grant rules, result format and tool declaration.
- `src/agents/think-model.ts` is the shared model construction.
- `ProjectAgent` keeps the grant table, binding checks, metering and Reader admission.

## Verification

Locally exercised with the real Think SDK and `runAgentTool` in workerd, scripted models and a scripted Reader reading. See `scripts/think-rt/product-specialist.test.mjs`.

- **Main path.** One consultation reads a granted original through the parent's Reader. It returns the finding with its evidence reference, exact version, location and excerpt, and a workbook citing that reference passes the existing quote check. All six calls are metered on one parent request with known cost.
- **Isolation.** The child's requests name only `readProcedure`, and the child sees the question, not the conversation. The grant never reaches a provider request or the Product views.
- **Audit.** One audit record is written.
- **Refusals.**
  - Late, forged and mismatched callbacks are refused and dispatch nothing.
  - Ungranted versions and unopened documents are refused.
  - The call ceiling of 3 and the read ceiling of 2 hold, and the refused selection never reaches the Reader.
  - A second consultation in the same message is refused.
- **Cancellation.** Cancellation during the child's read closes the grant, settles as aborted with known cost and dispatches nothing more.
- **Unknown usage.** A child call without terminal usage stays unknown on the parent request and blocks further inference.
- **Activation.** The tool is not offered without the flag, and a simple turn completes without the child.

These are mechanics checks with scripted models. They show nothing about specialist quality or the usefulness of delegation.

## Limits

- **Recovery after eviction is not verified.** A parent evicted mid-consultation goes through the existing chat recovery, which does not retry. The grant closes when the request settles. Reattachment to a retained child result is not exercised.
- **Not exercised:** the production compatibility flags for joined cancellation, which use the SDK's cancel RPC rather than a signal across RPC; parallel tool calls into the child; and a real container Reader.
- **The child's model fetch crosses RPC.** The `Response` is streamed back from the parent's metered fetch. This was exercised locally only.
- **One consultation per message**, with fixed ceilings. Cross-turn reuse, parallel, recursive or detached consultation, external side effects and Judge or Writer delegation are out of scope.
- **Activation, user exposure and paid comparison require separate approval.**
