# Luna Responses compatibility closure

**CONDITIONAL PASS.** The tested GPT-6-Luna Responses API path is **Cloudflare runtime verified** and **paid model verified**. The smoke used synthetic development fixtures, commit `3fb203d`, and private `mira-dev`. The raw records remain read-only in ignored `runs/luna-compat-01/`.

| Synthetic request | Outcome | Completed calls | Latency | Application estimate | Each ledger |
|---|---|---:|---:|---:|---:|
| Korean response | Correctly described the empty case | 4 | 9.718 s | $0.00074598 | $0.000746 |
| Repeated Korean prefix | Correct reply and 2,892 cached input tokens on the first call, up from zero | 4 | 9.121 s | $0.00021757 | $0.000218 |
| Document Timeline inventory | One valid typed proposal covering all four synthetic files, parked | 5 | 6.645 s | $0.00041251 | $0.000413 |

All thirteen calls completed with usable terminal usage. Independent recomputation from those counts totals $0.00137606 at list price. Both ledgers settled all three requests at $0.001377 after per-request rounding, with zero unresolved spend. Request three reached the five-call limit. There was no approval, utility execution, Claude Code invocation or container run.

The Think version was `3f38b5e2-4667-4bf1-a93d-7941b8c02e7f`. Two consecutive status reads confirmed echo version `1407d370-86f8-4b37-8ec8-3cd1193c39ae` with Think and paid Claude disabled. Both deployments used Wrangler with container rollout disabled. Post-restoration reads confirmed the parked proposal and paired ledger records were preserved.

## Owner-inspected Gateway record

The metrics match request 3, call 1 in the local record. The owner observed HTTP 200, streaming `v1/responses`, 638 ms Gateway duration, SDK user agent `ai-sdk-openai/4.0.125` and metadata `agent_role:think`, `env:dev`. Request and response payloads were unavailable. The Gateway reported 1,070 input tokens, of which 1,043 were cached and 24 written, and 19 output tokens.

`(3 × 0.10 + 1,043 × 0.01 + 24 × 0.125 + 19 × 0.50) / 1,000,000 = $0.00002323`, exactly matching the Gateway-reported cost. This confirms the observed cache-read and 30-minute cache-write pricing for that call. The application totals are list-price estimates and the Gateway figure is per-call pricing evidence. Provider invoice reconciliation remains unverified.

## Credential-source limitation

The owner confirmed the OpenAI credential registered under `default` and required provider credentials. The metered request required that alias and the no-wholesale header. The dashboard record does not expose credential source or alias, and programmatic settings and metadata reads returned HTTP 403. The owner may inspect any additional available audit records. This limitation does not trigger another smoke.
