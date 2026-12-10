# ADR-81 Native Product conversation history (N1)

**Owner authorization (2026-12-10).** The owner accepted the [native capability audit](../research/native-think-capability-audit.md) as a living reference and approved N1 implementation and offline verification. N2 compaction and session retrieval and N3 writable working memory are to be scoped narrowly from the installed SDK. No paid model call, deployment, Production change, dependency upgrade or cross-conversation memory is authorized. [Foundation plan](../research/native-foundation-n1-n3.md) · [ADR-50](adr-050-native-capability-first-and-capability-based-architecture.md) · [ADR-79](adr-079-pre-approval-clarification-continuity.md)

## Decision

- Product Think history comes from the canonical native session. `#nativeHistory` walks `session.historyBatches({ leafId: <booked user message>, newestFirst: true })`, the SDK's active-path read with compaction overlays applied.
- Only native messages bound to an admitted booked request reach the model. An admitted request is settled, has known cost, has both acknowledgements, is answered and has a completed native submission. Its user message is the booked `userMessageId` and its reply is the submission's `messageId`.
- Each admitted message contributes its text only. Tool calls, tool results, reasoning and files are not replayed. A user message enters only with its own reply on the same path, so exchanges stay whole.
- User text stays labelled by turn. A source-version pointer is added only when the version and digest are still in the turn's authorized catalog. If an earlier reply consulted a source missing from that catalog, the reply is withheld.
- Exchanges are kept newest first within 25% of the profile's per-call input ceiling, counted the same way as admission. On the standard Luna profile (32,000 tokens per call) that is 16,000 characters; 40,000 on the extended profile and 64,000 on Sol (corrected 2026-12-10; an earlier draft quoted the extended ceiling as Luna's). Older exchanges are dropped whole and the existing restate notice is added; since [ADR-82](adr-082-native-compaction-and-conversation-search.md) they are first compacted, and dropped only when compaction fails.
- The kept messages then go through the SDK's own `truncateOlderMessages` with Think's stepped window and `truncationStep`, and through `convertToModelMessages`.
- The four-exchange and 12,000-character limits are removed. The UI reply preview no longer feeds the model. `REPLY_PREVIEW_CHARS` is now a display cap only.
- History no longer stops after the first approvable proposal. Proposal authority is fixed by its digest and by the code that refuses a Product `previousProposal`, not by what the model can see. ADR-79's clarification guidance in `proposeDocument` stays scoped to preparation.
- The booked request fallback no longer slices the native user message to 4,000 characters.
- Studio keeps its one-exchange preview context, and Timeline is unchanged. Neither is a Product conversation, and Studio's comparison conditions stay reproducible.

## What is native and what stays custom

| Behavior | N1 |
| --- | --- |
| Canonical session read, active branch selection and compaction overlay application | Native, through `historyBatches` |
| Read-time truncation of older text | Native function and window, applied after eligibility |
| Model-message conversion | Native `convertToModelMessages` |
| Provider transcript repair | Not needed for the projection, which contains no tool parts. The current turn's in-flight steps are still assembled by Think. |
| Truncation of older tool results | Not applicable, because historical tool results are excluded |
| `beforeTurn` messages override | Kept. Native read options cannot apply Mira's admission predicate, so the override remains the eligibility boundary. |

`MODEL_RECENT_WINDOW` (4) is not exported by Think 0.24.0. `nativeKeepRecent` restates its one-line formula.

## Verification

Locally exercised with the real Think SDK in workerd, a scripted provider and the test organization stand-in. See `scripts/think-rt/product-discovery.test.mjs`.

- Early clarification and attribution survive more than four exchanges. A 7,500-character reply, longer than the preview, is replayed whole. Source pointers survive.
- A provider failure is never replayed, and neither is the raw source text returned by an earlier tool call. No historical function calls or outputs reach the provider.
- Unknown usage blocks the conversation until an operator reconciles it. After reconciliation, an answered reply has known cost and is eligible under the pre-existing rule.
- History survives a workerd restart over the same persisted state.
- A revocation refuses the turn before any provider call. Product locks the whole conversation on any source revocation.
- Native truncation marks an older 12,000-character reply. Exchanges beyond the share are dropped whole with the notice.
- Slice 3 still keeps the saved proposal unchanged and refuses the amendment, now with history present.
- Conversation isolation is unchanged.
- All four new or changed tests fail on the previous implementation.

These tests verify mechanics only. They do not show clinical quality or live model behavior.

## Limits

- A reconciled unknown-usage reply becomes eligible. Tightening that rule would be a separate owner decision.
- An overlay message has no booked request and is skipped. No compactor is configured. N2 must add overlay provenance before compaction is enabled.
- Studio's preview context remains.
