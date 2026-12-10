# ADR-83 Conversation-scoped working memory (N3)

**Owner authorization (2026-12-10).** One conversation-scoped writable `working_memory` block of at most 1,500 tokens, through native `configureContext()` and `set_context`, with a small settlement-aware store. Think may remember and correct preferences, working methods, objectives, material clarifications, evidence references and open questions. Memory may inform reasoning and proposal preparation. It cannot establish evidence, authorization, clinical compliance, a human decision or approval. No cross-conversation sharing, memory database or memory service. [ADR-82](adr-082-native-compaction-and-conversation-search.md)

## Decision

**Block.**
- A Product case's `configureContext()` declares `working_memory` (1,500 tokens) with `whenChanged: "remind"`. Think therefore re-reads it from its provider on every turn and sends changes after the frozen prompt through `context.reminder()`, which Product already appends to the request.
- Studio and Timeline cases declare no blocks.

**Store.**
- The provider writes each `set_context` write to `think_memory`, tagged with the booked turn that made it. A write outside a booked Product turn is refused.
- `get()` returns the newest write of an eligible turn, meaning settled with known cost, both acknowledgements and answered. The turn in progress also sees its own writes.
- Writes from failed, cancelled, refused or unreconciled turns are therefore never published.
- An unknown-usage turn's write is published only if operator reconciliation leaves it an answered, settled turn, the same rule as history (ADR-81).
- `maxTokens` is enforced by the native `setBlock` and returned to the model as an error.

**Scope.** The block lives in one conversation's Durable Object storage. Any revocation locks the conversation before a provider call, so its memory is never sent after revocation.

**Authority.** No authorization, proposal, `requiredContent`, approval or Writer path reads the block. Product instructions describe it as Think's own notes, not evidence, verification, approval or a human decision.

**Compaction.** The block is in the system prompt and the reminder, not in session messages, so compaction never summarizes it.

## Verification

Locally exercised with the real Think SDK in workerd. See `scripts/think-rt/product-native-context.test.mjs`.

- A write is visible on the next turn and can be corrected by replacement.
- A failed turn's write is never published.
- Exceeding the limit returns an error.
- No proposal is created.
- Memory survives a workerd restart and is not visible to another conversation.
- A revoked conversation reaches no provider.
- Working memory is absent from the compaction summary input (ADR-82 test).

These are mechanics checks. They show nothing about memory quality or usefulness.

## Limits

- The 1,500-token limit is an initial bound.
- Writes are whole-block replace or append. Earlier writes stay in `think_memory` as an audit trail, and nothing purges them beyond the case lifecycle.
- Live memory behavior awaits integrated evaluation.
