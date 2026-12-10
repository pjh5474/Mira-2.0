# ADR-82 Native compaction and conversation search (N2)

**Owner authorization (2026-12-10).** N1 accepted. N2 approved as automatic compaction from the user's perspective, run by Mira inside an admitted, metered turn, plus eligibility-filtered native session search. The SDK's `compactAfter`, proactive overflow reconstruction and reactive retry stay disabled. No separate summarization pipeline, search index or vector database. [ADR-81](adr-081-native-product-conversation-history.md) · [Foundation plan](../research/native-foundation-n1-n3.md)

## Decision

**Compaction.**
- `configureSession` registers only `onCompaction`. The function returns the summary Mira has already produced, or nothing. `compactAfter` and `contextOverflow` stay unset, `maxRetries` stays 0, and chat recovery is unchanged.
- Compaction is triggered when a Product turn's admitted history exceeds its share of the per-call input ceiling.
- The items that do not fit are summarized by one `streamText` call on the turn's own model, so it runs through `getAIBinding()`. That call is admitted, recorded as a dispatch row and settled from terminal usage, as an invocation of the booked request. It has no tools, is not retried and counts against the request's step and spend limits.
- The summary input is the admitted text projection only: no tool output, failed turns, working memory or system prompt.
- The summary instructions keep evidence attribution verbatim: document names, version IDs, locations and evidence references stay with the statement they support. They also keep deadline triggers with their requirement and distinguish original text, interpretation, user information, confirmed decisions and unresolved points (amended 2026-12-10).
- Native `session.compact(leafId)` stores the overlay. Mira records its covered turns and message IDs in `think_compaction`.
- If the summary is empty or the call fails, the turn falls back to ADR-81: older exchanges are dropped whole and the restate notice is added.

**Using overlays.**
- An overlay reaches the model only if Mira recorded it and every message it covers is still admitted and not withheld.
- A recorded overlay that fails this test is bypassed. The SDK has no API to withdraw one overlay, but it keeps the rows beneath it, so Mira reads the covered originals by ID with `session.getMessage` and admits them under the normal rules.
- An overlay Mira did not record is never used, and the restate notice is added.

**Previews.** After compaction, Think's in-memory `this.messages` view shows the overlay in place of the rows it covers. `submission()` and `#outcome()` therefore fall back to the stored message, so UI previews and outcomes keep the full original reply.

**Search.**
- The Product case declares a `conversation_search` block with a search-only provider.
- The provider calls native `session.search` and returns only hits whose message ID is admitted in the current turn and not withheld. Hits are attributed by turn and capped at 1,500 characters each and 6,000 in total.
- The FTS index covers only text parts, so tool output is never a hit.

**Tool schemas.**
- The SDK's own `set_context` and `search_context` declare schemas without `additionalProperties: false`, so Mira's Responses request check refuses them.
- Product therefore re-declares both names with strict schemas. The handlers delegate to the native context blocks (`setBlock`, `appendToBlock`) and to the same provider.
- The request check is unchanged.

**Code location.** The logic is in `src/agents/native-context.ts`. `ProjectAgent` keeps the lifecycle hooks, turn binding, eligibility admission and the metered model.

## Verification

Locally exercised with the real Think SDK in workerd and a scripted provider. See `scripts/think-rt/product-native-context.test.mjs` and the updated ADR-81 test.

- Turns whose history fits make no compaction call.
- Over the threshold, one summary call is made and both calls are metered on the booked request with known cost.
- The summary input excludes failed turns, tool output and working memory.
- The turn sees the summary instead of the covered reply.
- The original reply is preserved (`fullReply`) and the UI preview survives.
- The next turn reuses the overlay without a new call.
- A tampered provenance record leads to the summary being bypassed and the covered originals read in order.
- A failed summary is not retried and falls back to the notice.
- Search returns admitted text only. Failed turns, tool output and other conversations are not found.

These are mechanics checks with scripted summaries. They show nothing about summary quality.

## Limits

- The trigger is a share of the per-call input ceiling: 16,000 characters on the standard Luna profile.
- One compaction can cost one of the turn's steps.
- An overlay recorded before a covered turn became ineligible is bypassed, not rebuilt. Re-compacting a span that is only visible through a bypass fails into the notice.
- Native search matches a phrase (FTS5), so Think must use distinctive words.
- Live summary fidelity, and whether Think uses search well, await an integrated evaluation.
