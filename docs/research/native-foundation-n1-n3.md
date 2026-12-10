# Native foundation N1–N3: native history, compaction and session retrieval, working memory

**Status (2026-12-10).** N1 is implemented and committed (`f431086`) under [ADR-81](../decisions/adr-081-native-product-conversation-history.md). N2 and N3 were approved by the owner on 2026-12-10 and are implemented and locally exercised under [ADR-82](../decisions/adr-082-native-compaction-and-conversation-search.md) and [ADR-83](../decisions/adr-083-conversation-working-memory.md); the code is in `src/agents/native-context.ts`. Two deviations from the scopes below: compaction makes its own summary call with `streamText` on the turn's metered model and passes it to `onCompaction` (rather than summarizing inside `fn`), and `set_context` / `search_context` are re-declared with strict schemas because the SDK's schemas fail the Responses request check. The scopes below were checked against `@cloudflare/think` 0.24.0 and `agents` 0.34.1 in `node_modules`. They need no new dependency, service or database. No paid call, deployment or Production change was made. [Capability audit](native-think-capability-audit.md) · [Reconciliation](native-think-context-reconciliation.md)

## N1 result

Product Think now reads earlier turns from the native session path and admits only messages bound to settled, answered booked requests, as text. It keeps whole exchanges newest first within 25% of the per-call input ceiling and applies Think's own read-time truncation and model-message conversion. The four-exchange and 12,000-character limits are gone. The UI preview no longer reaches the model. Details, tests and limits are in ADR-81.

### Custom history code

| Code | Disposition | Reason |
| --- | --- | --- |
| Product prompt built from `#workspaceTurn().reply`, the 4,000-character preview | Removed | The session holds the canonical text. |
| `CLARIFICATION_HISTORY_EXCHANGES` / `_CHARS` (4 / 12,000) | Removed | Replaced by a share of the real per-call input ceiling. |
| One-exchange policy after an approvable proposal (Product) | Removed | Approval is bound by the digest and the `previousProposal` refusal, not by model visibility. |
| 4,000-character slice in the booked request fallback | Removed | The booked request is the stored text. |
| `beforeTurn` messages override | Retained | It is the eligibility boundary. Native read options take a leaf, not an admission predicate. |
| Settlement, usage and acknowledgement SQL (`earlier`) | Retained | It defines eligibility. |
| Source-version pointers checked against the live catalog | Retained, plus withholding | A reply whose consulted source left the catalog is withheld. |
| Partial-workbook reference branch | Retained | A published artifact is not in the session text. |
| Studio one-exchange preview context | Retained | Outside the Product scope. Studio comparison conditions stay reproducible. |
| `nativeKeepRecent` | Added (one line) | Think does not export its stepped-window formula. |

### Native behaviors restored

| Behavior | Restored? |
| --- | --- |
| Canonical session access (`historyBatches`, leaf path) | Yes |
| Active branch selection | Yes. The leaf is the booked user message. |
| Compaction overlays | Applied by the read, but an overlay has no booked request, so N1 skips it. Nothing compacts yet. |
| Read-time truncation | Yes, for text. Tool results are excluded rather than truncated. |
| Model-message conversion | Yes |
| Provider transcript repair | Not needed for the text-only projection. It still runs for the current turn's steps. |
| Native model-message assembly (`_assembleModelMessages`) | No. It is private and has no eligibility hook. The projection reproduces its read, truncation and conversion around that boundary. |

## N2 minimum scope: compaction and eligible session retrieval

### What the installed SDK does (source findings)

- `Session.compactAfter(n)` runs `_maybeAutoCompact` on every `appendMessage`. That includes the user message appended when a turn is submitted and the reply appended at its end, both outside Mira's per-call admission. Its compaction function receives the raw path, including tool payloads and failed turns. **Leave it unset.**
- `contextOverflow.proactive` compacts in `prepareStep`. It then replaces the turn's message head with `_assembleModelMessages` over the raw session, which **bypasses the `beforeTurn` projection mid-turn**. **Leave it off.** `contextOverflow.reactive` reruns the turn, which is a second billed call. **Leave it off.** `maxRetries: 0` and `chatRecovery` stay as they are.
- `session.compact(leafId)` is explicit. It stores a non-destructive overlay `{fromMessageId, toMessageId, summary}`, and raw rows stay readable by `session.getMessage(id)`. No public API withdraws one overlay; `clearMessages` deletes everything.
- After compaction, `this.messages` is hydrated with overlays. `submission()` and `#outcome()` read reply text from `this.messages`, so a compacted reply would disappear from Product history unless those reads move to `session.getMessage`, as `fullReply()` already does.
- `session.search(query, { limit })` is FTS5 over **every** text part of every message, including failed turns and partial text. It is storage search and is not given to the model.
- A context block whose provider has `search()` makes Think add the native `search_context` tool. This is the installed model-accessible retrieval path. No vector store is needed.

### Proposed configuration

1. **Explicit compaction inside the booked turn.** In `configureSession`, register only `onCompaction(fn)`; leave `compactAfter` unset. When the eligible projection exceeds the history share, `#nativeHistory` calls `session.compact(<newest admitted message dropped>)`, so the trigger is threshold-based. `fn` summarizes only the projected admitted text of the oldest exchanges, never the raw path it receives. It makes one call through `getModel()` / `getAIBinding()` as an invocation of the current booked request, with admission, a dispatch row, terminal usage and reservation. If that fails, the turn continues with the existing dropped-exchange notice, without a retry.
2. **Overlay provenance in Mira SQL.** Record each compaction's covered run IDs, consulted source pins and the run that made it. `#nativeHistory` admits an overlay only when its record exists and every covered run is still admitted with live sources. Otherwise it reads the covered messages by ID. Product's conversation lock on revocation remains the primary guard.
3. **UI reads move to `session.getMessage`**, so previews survive compaction.
4. **Retrieval.** Add one searchable block, such as `conversation_search`, with a `search`-only provider. It calls `session.search`, keeps hits whose message ID is in the current turn's admitted map, returns attributed text within a character cap and has no `set`. Add `search_context` to the Product allowlist only.

**Offline checks.** Zero compaction dispatches under the threshold. Exactly one metered dispatch, counted in the request's calls and spend, above it. Summary input excludes failed turns and tool output. An overlay with a revoked or ineligible run falls back to raw messages. The UI keeps the reply after compaction. Search never returns a failed or other-conversation turn. Restart.

**Open question to verify first:** whether a model call made from `beforeTurn` passes `#invoke` admission as part of the bound turn. If it does not, compaction moves to the first step through `beforeStep`, under the same rules.

## N3 minimum scope: writable working memory

1. **Block.** `configureContext()` returns `{ label: "working_memory", description: "Mira's own working notes for this conversation. Not evidence, not approval, not a human decision.", maxTokens: 1500, provider }`. Think renders it in the system prompt with a usage percentage and exposes the native `set_context` (replace or append). Changes after the frozen prompt reach the model through `context.reminder()`, which Product already appends.
2. **Write policy (the only custom piece).** Without a provider, Think's SQLite provider writes immediately, even from a turn that later fails. A small Mira provider (`get` / `set` over the agent's SQL) instead records a write as pending for the bound run. It is committed when that run settles answered with known usage and both acknowledgements, and discarded otherwise. An unknown-usage run's write waits for reconciliation. After a discard, the block is reloaded so the in-memory copy matches.
3. **Scope.** One conversation's Durable Object. No cross-conversation sharing. `set_context` is on the Product allowlist only.
4. **Content guidance** in `PRODUCT_INSTRUCTIONS`: preferences, working methods, current objective, material clarifications with turn references, evidence references (name, version, location, not quotations), open questions and decisions. Correct or replace notes that become wrong.
5. **Non-authority is enforced in code.** No authorization, proposal, `requiredContent`, approval or Writer input path reads the block. A test asserts that a memory claiming a verification or approval changes none of them.

**Offline checks.** Visible on the next turn. Updates and corrections. Restart. A failed turn's write is discarded. An unknown-usage write is held until reconciliation. `maxTokens` overflow returns an error to the model. A compaction overlay does not contain the block. A revoked conversation never reaches the provider. A second conversation never sees the block.

## Remaining essential boundaries (unchanged by N1–N3)

Metered `getAIBinding()` with one booked model per request, per-call admission, a durable dispatch row, terminal usage, and unknown spend that is never treated as $0. No retries, fallback or reactive recovery. Settlement plus both acknowledgements before reuse. The eligibility override in `beforeTurn`. Live `agentAccess` at turn start and on every open, and the conversation lock on any revocation. Proposal and execution digests and the Product `previousProposal` refusal. Tool allowlists, a read-only workspace, no shell, MCP, Code Mode or browser. Gateway payload logging and response cache off. One Durable Object per conversation.

## Specialist adapter (Slice 4)

Implemented offline under [ADR-84](../decisions/adr-084-joined-procedural-specialist.md) (2026-12-10), off by default. The [adapter proposal](clinical-specialist-product-adapter.md) uses `runAgentTool` (agent-as-tool) rather than the deprecated `subAgent()` and does not depend on N1. The child receives a bounded question and granted originals, never the parent projection.
