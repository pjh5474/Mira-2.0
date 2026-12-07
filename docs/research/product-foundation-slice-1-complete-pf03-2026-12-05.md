# Product Foundation Slice 1: completing the PF-03 simplification (2026-12-05)

**Source:**
- the independent verification of `3b4603c`/`a2b1eaa` (FAIL): two gaps remain;
- the owner direction "Complete the PF-03 Simplification".

**Status:** implemented locally ([ADR-67](../decisions/adr-067-complete-the-pf-03-simplification-2026-12-05.md)); not deployed and not pushed; targeted independent verification pending. **PF-03 is not declared closed, and Slice 1 is not accepted.** The eighteen prior closures and the corrections verified in `3b4603c` are unchanged.

No paid model calls, deployment, push, Slice 2 work or historical evidence change.

## 1. Status before content (simplified)

`productionResult()` is split along its existing seams:
- `classifyProduction()`: the existing classification. It reads the ledger attempt, the run record and the output object's metadata (`head`).
- the content loading (required-content report, specialist notes), which only `productionResult()` does.

`productionStatus()` returns the classification alone. In a Product conversation, Think's `getDocumentProduction`:
- refuses a draft selection first, with no result lookup;
- otherwise returns `{proposalId, output, state}` from `productionStatus()`.

It reads or decodes no Writer draft, notes or report. Studio still uses the full `productionResult()`, unchanged.

## 2. One final decision for the entire response (simplified)

The conversation view's two closing checks are now one:
- before: the delivery fence (`conversationAccess`), then a separate `agentAccess("delivery")`;
- now: one final `conversationAccess` decision, taken after every other I/O.

That call now also returns the conversation's execution generation. There is one RPC fewer and no new one.

| Final decision | Response |
|---|---|
| Conversation denied | Only the denial (`error`, `reason`) |
| Conversation allowed, a report's admitted generation is stale | Ordinary conversation content; that report's text withheld (state and digest kept) |
| Both valid | The complete response |

The response is serialized once, with no later await. A revocation after the decision applies from the next response; this is the accepted issuance boundary.

## Focused regressions (`test:product`)

| Probe | `3b4603c` | Now |
|---|---|---|
| "Complete PF-03: the status-only classification reads no result content": spied `MIRA_FILES.get` on a completed run with notes and a required-content report. Status makes zero reads (also for a blocked result); the full result loads both (control). | fails (no status-only path; the Think path used the full result) | pass |
| "Complete PF-03: a conversation denial at the final decision returns only the denial": (a) project membership removed immediately before the final decision gives a body of only `error`/`reason`, with no turns, sources, proposals, version ids or report text; (b) the reviewer's interleaving (revocation before a later delivery check) never yields conversation content without its report under a denial. | fails at (b) (mixed response) | pass |
| "Final PF-03: … ONE final organization decision …" (updated): the initial access plus one final decision, no delivery RPC. A change after the decision delivers both reports; the next response keeps conversation content and withholds both reports. | fails (separate delivery RPC) | pass |

The think-rt Product probe (status fields only; selection refused; no prior-draft proposal) still passes.

## Verification (local)

| Check | Result |
|---|---|
| `tsc --noEmit`, `npm run check` (dry-run) | clean, pass |
| `test:product` | 52/52 |
| think-rt `product-staging` | 4/4 |
| full `test:think-rt` | 95/95 |
| `test:shim` / Reader | 94/94, 29/29 |
| `test:unit` / `test:think-safety` / `test:accounting` | 51/51, 17/17, 12/12 |
| `test:dev-loop` / `test:s3-contracts` / `test:studio-client` | 7/7, 8/8, 13/13 |

**Limitation of the evidence:** the no-read property is shown at the function Product Think calls (`productionStatus`) with a storage spy. The Think tool's wiring is shown in workerd by its status-only output; that run has no completed Writer result.

## Next

Targeted independent verification of these two paths, then controlled synthetic deployment and owner browser acceptance (separately authorized).
