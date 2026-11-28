# First live Think-only Document Timeline preflight

This is the historical preflight record for `timeline-demo-01`. The initial Gateway access stop was cleared by the [standing owner attestation](../development.md#standing-mira-dev-ai-gateway-attestation).

The single paid attempt is recorded in the [first live result](think-timeline-first-live-results.md).

## Verified state

- The clean checkout at `e140c4d6648db2bc1eb4dd6edbb3354faf293a01` includes the accepted `f693ed1` remediation. The subsequent routing follow-up changes shared Skill text and routing guidance. The Timeline profile limits, dependency lockfile, Wrangler configuration and four originals are identical to the accepted revision.
- Two authenticated Studio reads at 12:58:47 UTC on 2026-11-28 served version `1a2c10d2-30e7-438b-a9c0-2e8af58f1078`. They reported echo, disabled Think, disabled paid Claude and no active experiment. This build omits the Timeline status field. Wrangler independently reported that exact version serving 100% of traffic.
- The authenticated operator read returned the expected `404 ledger_not_found` for `experiment-timeline-demo-01`. Wrangler 4.168.0 completed a dev dry-run build without an upload.
- The Gateway settings and provider-key metadata API reads both returned HTTP 403 under the existing Wrangler and Gateway identities. Browser access timed out. The prior compatibility smoke records the owner's confirmation of provider-only mode and the `default` OpenAI alias at that time. Mira's metered Responses boundary requires the alias and the `cf-aig-no-wholesale: true` header. The current Gateway setting and alias remain unverified. [Previous credential audit](luna-compat-results.md) · [Cloudflare provider credential enforcement](https://developers.cloudflare.com/ai-gateway/features/unified-billing/#prevent-unified-billing-fallback-for-byok-third-party-providers)
- The E1 preservation checks verified all 44 evidence hashes and reproduced the historical 24/40 and independent 21/40 scorings with 0/6 date lookups. The official independent E1-L FAIL and the E2/E3 evidence were preserved.

## Frozen request and inputs

> Prepare an editable Document Timeline workbook for SIM-ORBIT. Distinguish protocol approval, effectiveness, and site implementation for the available versions. Using the registered sources, explain whether v2.0 was in use at SIM-K07 and SIM-K08 on 2034-04-24. Include evidence and unresolved questions in the workbook.

The UTF-8 request snapshot has SHA-256 `d4dccafd2aaef224e04ed77c3fe055f0e0e0f3fe365692cf6bee4ffc36600660`.

| Original | Bytes | SHA-256 |
| --- | ---: | --- |
| [approval.txt](../../evals/think-timeline/approval.txt) | 120 | `7b4da3b334cccaa0dcb9b8184cd985d0154cc13783e39862a0ddd856ce26213b` |
| [implementation.md](../../evals/think-timeline/implementation.md) | 179 | `d646a52f2a3d61463e842a55bd2851192ff26539e8687bd7e626d85a3861c200` |
| [protocol-v1.md](../../evals/think-timeline/protocol-v1.md) | 159 | `e24918ed318ac5422adde1924523394c718915174e47e03420bd93d76705fd6d` |
| [protocol-v2.md](../../evals/think-timeline/protocol-v2.md) | 163 | `24ab119478da10a177c300d431803977efbda90ec7b9d52c8fc097b42cbb7d15` |

The local evidence is under ignored `runs/timeline-demo-01/`. It includes the byte-identical originals, `request.txt`, `source-manifest.json`, `starting-echo.json`, `fresh-experiment.json` and the sanitized `gateway-preflight.json`.

## Execution and accounting

At the initial preflight stop, no remote case, request, model invocation, reservation, artifact or settlement had been created. The existing echo version continued serving, so that stop did not require a restoration deployment.

The owner reaffirmed that provider credentials are required, the OpenAI `default` alias is present, and payload logging, response caching and Gateway retries are disabled. The authorization resumed through the [first-live runbook](think-timeline-demo.md#first-live-test-after-independent-review).
