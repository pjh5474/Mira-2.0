# Product Foundation Slice 1: final PF-03 result-boundary corrections (2026-12-05)

**Source:**
- the independent verification of `32488bf` and `c38cdee` (FAIL): eight of the nine remaining findings closed, PF-03 partially closed with two open result paths;
- the owner direction "Final PF-03 Result Boundary Correction".

**Status:** implemented locally ([ADR-66](../decisions/adr-066-final-pf-03-result-boundary-corrections-2026-12-05.md)); not deployed and not pushed; targeted independent verification pending. **Slice 1 is not accepted, and PF-03 is not declared closed.** The eighteen independently closed findings are unchanged.

No paid model calls, deployment, push, cloud resource change, Slice 2 work or historical evidence change.

## 1. Unpublished Writer results: restricted (no new authorization path)

In a Product conversation, Think no longer touches Writer output. The user reviews it through the Product registry and document view.

| Path | Change | Where |
|---|---|---|
| Think `getDocumentProduction` | **Restricted to status:** `{proposalId, output, state}`. No draft file, brief, findings, specialist notes or required-content report. A `selection` is refused (`draft_not_inspectable`). | `ProjectAgent` (Product turns only) |
| Reader on a produced draft | **Removed for Product:** `authorizeProducedArtifact` refuses every Product case, so neither Think nor `DocumentAgent` can read a Writer DOCX. The now-unreachable Product branch in `DocumentAgent.readOriginalForTurn` was removed. | `document-production.ts`, `document-agent.ts` |
| Raw prior-draft reuse | **Removed for Product:** Think's `proposeDocument` refuses `previousProposal` (`prior_draft_unavailable`). The Studio contract and start refuse a Product proposal that names a prior draft, including one saved before this change (no contract offered; 409, nothing reserved). | `ProjectAgent`, `studio/api.ts` |

Studio behaviour is unchanged. Published Product drafts remain available through the registry and the authorized review path. Future revision should build on the Product document lifecycle.

## 2. Blocked-result text: one final decision

The per-report `agentAccess("delivery", execGen)` loop is replaced by **one** organization decision for the assembled response, taken after every other I/O. Each blocked report's admitted generation is compared with the generation that decision returns. The response is then serialized once, with no later await. A withheld report keeps its state and digest, not its text. Fewer RPCs, one authorization point.

## Focused regressions

| Probe | Result on `32488bf` | Result now |
|---|---|---|
| `test:product` "Final PF-03: … ONE final organization decision …": two blocked reports; the generation changes immediately after the first delivery decision. The response is decided once: both reports delivered. The next response withholds both, keeping state and digest. | fails (two decisions, mixed response) | pass |
| `test:product` "Final PF-03: … not readable through the Reader … never reused raw": (a) `authorizeProducedArtifact` for a booked, production-enabled Product Think turn; (b) a prior-draft proposal is offered no contract and its start is refused, nothing started. | fails at (a) (the draft was authorized); (b) was not reached on the old tree | pass |
| think-rt `product-staging` "PF-03: Product Think retrieves document production status only …": real `ProjectAgent` in workerd. Status has only `output`, `proposalId` and `state`; selection refused; prior-draft proposal refused, not saved. | fails (the brief's instructions were returned) | pass |

## Verification (local)

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `npm run check` (dry-run) | pass |
| `test:product` | 50/50 |
| `test:shim` | 94/94 |
| `test-original-reader` | 29/29 |
| full `test:think-rt` | 95/95 |
| `test:unit` / `test:think-safety` / `test:accounting` | 51/51, 17/17, 12/12 |
| `test:dev-loop` / `test:s3-contracts` / `test:studio-client` | 7/7, 8/8, 13/13 |

## Remaining limitations

- In a Product conversation Think cannot inspect or revise a Writer draft; the user reviews it in the document view, and a revision is a new brief.
- A response is decided at one point: a revocation after that decision applies from the next response (no retroactive withdrawal of text already sent).

## Next

Targeted independent verification of these two paths, then controlled synthetic deployment and owner browser acceptance (separately authorized). Live preflight, the real Reader check and paid document-quality checks remain later gates.
