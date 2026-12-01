# GPT-6.2-Sol compatibility smoke: results (2026-12-01)

**PASS.** The owner authorized one smoke from `2fa7062`: one short text request to GPT-6.2-Sol in a separate synthetic case.
- **Limits:** model cost capped at $2.00 for the case; no Reader, no Writer, no automatic retries.
- **Result:** one request and one model call, answered, with known usage settled identically in both ledgers. Echo was restored and verified.

| Item | Value |
| --- | --- |
| Think deployment | `8f0acef7-c8fb-40a2-aefc-451f66780a1f`. Built from `2fa7062` by `mode:think --workspace --extended-profile --model openai/gpt-6.2-sol --byok-alias default`, experiment `sol-smoke-01`, cap $4.00. Verified twice by version. |
| Effective configuration | runtime echo, paid Claude off, Think on, originals reader off, document production off. Request reservation $2.00, Think case cap $4.00, case budget $2.00 (`MIRA_BUDGET_TASK_USD` default). Extended profile, effort `low`, retries 0. Tools: `ls`, `find`, `grep`, `read`, `activate_skill`, `read_skill_resource`, `buildWorkbook`. |
| Case / run | `case-f8ea3beb-fd95-4e07-8512-1665fcd1d5a9` (SIM-SOL-SMOKE, no files) / `think-7409e7d5-ac27-46a9-aa14-92f81f096896` |
| Request | "This is a synthetic connectivity check with no case material. Reply with exactly one short sentence confirming you received it. Do not use any tools." |
| Reply | "I received your connectivity check." (35 characters, SHA-256 `99de5d8b…1581527`, message `3b4c8687-92b7-4253-8b3e-d9f84e6149de`) |
| Model identity | Mira booked and sent `openai/gpt-6.2-sol`, with vendor model `gpt-6.2-sol` in the request body. The AI Gateway log `01a230a0-f5c4-7438-a413-381b69dc699c` records provider `openai` and model `openai/gpt-6.2-sol`. Provider request `req_37f6d57df0e842aa9d2b1ae52b51878e`, response `resp_001195e8d4d434e5016b0e7f3c811887d091ae6440772d7cf4`. Mira does not record the `model` field of the provider's stream, so any dated snapshot name is not captured. |
| Provider usage | `input_tokens` 2,051 (`cached_tokens` 0, `cache_write_tokens` 2,048 = `ttl_30m_tokens` 2,048, `ttl_12h_tokens` 0); `output_tokens` 10 (`reasoning_tokens` 0); `total_tokens` 2,061. Finish `completed`. |
| Cost | $0.005226 known: 3 ordinary input tokens × $2.00 + 2,048 30-minute cache writes × $2.50 + 10 output tokens × $10.00, per 1M tokens. The Gateway log reports the same cost and the same usage. |
| Ledgers | **Case:** reserved $2.00, spent $0.005226, settled, `answered`, not uncertain or unreconciled. **Experiment `sol-smoke-01`:** the same. Both acknowledgements recorded. Both are unchanged after echo restoration. |
| Gateway | Single step (no retry), BYOK alias `default`, wholesale off, payload logging off, HTTP 200, 5.1 s. |
| Echo | `de7e3c9e-96d0-4c82-8487-96f92b4ae6f7`. Runtime echo; paid Claude, Think and document production off; no experiment. Verified twice by version. |

**Observations:**
- The live usage object has exactly the fields the parser expects, including the cache-write breakdown by lifetime.
- The first call wrote its 2,048-token prefix to the cache at the 30-minute rate, as documented.
- No container ran.
- Payload logging was off, so the request content is not stored in the Gateway.

**What this does not establish:** Sol's behaviour on multi-step tool turns, Reader use, production proposals or the comparison task. Each of those needs separate authorization.

Evidence is in `runs/sol-smoke-01/` (git-ignored). [Hashes](sol-smoke-evidence.sha256)
