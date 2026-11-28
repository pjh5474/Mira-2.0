# Think-only Timeline engineering confirmation

**Result: PASS for `timeline-demo-02`.** One GPT-6-Luna request on the frozen SIM-ORBIT case produced a source-grounded workbook and final reply. Studio delivered the original workbook through its authenticated route. Both ledgers settled, and echo restoration was verified. The first live demonstration and the independent E1-L evaluation retain their official FAIL results.

## Workbook and final response

Think activated `document-timeline` and `clinical-core`, discovered the request workspace, read its source catalog and independently opened all four originals. The operator registered the frozen files and submitted the original request verbatim through Studio's authenticated API. The request contained no preselected evidence or extracted answers.

| Finding | Workbook and final response | Frozen source |
| --- | --- | --- |
| v1.0 study effectiveness | Timeline records 2034-02-12 at study scope. It leaves both site implementation dates unresolved. | `protocol-v1.md`, lines 3–4 |
| v2.0 approval | Timeline and reply report 2034-04-09. The workbook records this at study scope. | `approval.txt`, line 2 |
| v2.0 study effectiveness | Timeline and reply report 2034-04-20. The workbook keeps it distinct from approval and site implementation. | `protocol-v2.md`, line 3 |
| SIM-K07 on 2034-04-24 | Both support v2.0 use based on implementation recorded on 2034-04-23. They advise confirming register authority and checking for superseding or conflicting evidence. | `implementation.md`, line 3 |
| SIM-K08 on 2034-04-24 | Both leave v2.0 use unresolved. The workbook asks for a dated implementation record. | `implementation.md`, line 4 |

All seven Timeline evidence IDs resolve to Sources entries with the correct registered filename, original SHA-256, line and verbatim quote. The scope column keeps all three study-wide dates at study level, correcting the first run's site duplication. The draft asks the designated study document owner to confirm the authoritative approval evidence and controlled version. An explicit missing v1.0 approval item would make the inventory clearer. The final reply directly answers both site questions and is consistent with the workbook and sources.

Native Excel opened **Timeline**, **Sources** and **Open questions** without a repair prompt. The workbook has typed date cells, unprotected sheets and frozen headers. Narrow qualification and question columns cause heavy wrapping, and the Timeline evidence column extends beyond the observed viewport at 100% zoom. The draft is suitable for preparing CRA follow-up and tracing the underlying records. Excel licensing disabled edit-and-save controls, so a native edit-and-save check on a disposable copy was blocked. The original workbook was closed without saving and its SHA-256 remained unchanged.

## Execution and accounting

| Item | Observation |
| --- | --- |
| Experiment and case | `timeline-demo-02`, `case-b0d3eae3-8db7-4c31-9c39-76fc2246ac80` |
| Think run | `think-9aa9d2b3-3249-4a3c-bd33-64da32e66c9f` |
| Studio submission and SDK request | `70e83a43-c64b-405b-99ea-f7497a5794e4` |
| Starting echo | `8e0e84c1-ec30-4c09-bab5-ad326c866e86` |
| Verified Timeline deployment | `dad676ee-dff2-4d3d-bbf5-8d739d331fa8` |
| Runtime source | `e2785d6` plus the approved local remediation. The captured build-source patch has SHA-256 `2be6ba26d9437bdcd3093ce0b58f0c5c96056ed4780cc0cb4fd7597141480faa`. |
| Approved profile | OpenAI Responses GPT-6-Luna, 32,000 estimated input tokens, 3,072 output tokens, ten invocations, 120 seconds, zero automatic retries, low reasoning, $0.10 per request and experiment |
| Timing | POST at 2026-11-28 13:46:13.528 UTC, terminal Studio read at 13:46:35.921 UTC, 22.393 seconds end to end |
| Terminal | SDK `completed`, Studio and ledger `answered`, workbook available, final reply preserved |

### Ordered model and tool activity

| Luna call | Tool activity in transcript order | Estimated input | Provider input | Provider output |
| ---: | --- | ---: | ---: | ---: |
| 1 | Activate `document-timeline` | 4,692 | 1,611 | 20 |
| 2 | Activate `clinical-core` | 6,633 | 2,409 | 19 |
| 3 | List `/workspace` | 8,840 | 3,308 | 19 |
| 4 | List the request directory | 9,007 | 3,384 | 53 |
| 5 | Read the catalog, then `approval.txt`, `implementation.md`, `protocol-v1.md` and `protocol-v2.md` through their workspace aliases | 9,524 | 3,674 | 279 |
| 6 | Submit workbook arguments. Validation rejects empty dates in the missing-date rows. | 11,047 | 4,487 | 789 |
| 7 | Submit corrected workbook arguments. The tool stages the XLSX. | 12,941 | 5,319 | 804 |
| 8 | Return the final response. | 16,901 | 6,148 | 146 |

The tool correction was a model decision within the same submission. The verified SDK profile and attested Gateway configuration disabled automatic retries. All eight dispatched calls recorded completed provider terminal events with numeric usage. The reply call's 16,901 estimate exceeded the earlier 16,000 ceiling and fit the revised profile. The live records preserve provider request, response and Gateway log identifiers. The full provider request bodies and the live byte impact of the validation-message change are unavailable.

Luna used **30,340 input tokens** (24,171 cache-read, 6,145 cache-write, 24 other) and **2,129 output tokens**, including 21 reported reasoning tokens. Estimated Standard list-price spend was **$0.002076735**. Both ledgers recorded the same run, $0.10 reservation, known settlement at **$0.002077**, and outcome `answered`, with neither uncertainty nor pending reconciliation. Both settlement acknowledgements and post-restoration ledger reads matched. The standing Gateway attestation applied. Per-call credential-source visibility and invoice reconciliation remain unverified.

## Artifact and restoration

Studio's authenticated download returned HTTP 200 and 6,466 bytes. The unsigned request returned HTTP 401. The download header, run history, terminal result, saved workbook and post-Excel hash agree on SHA-256 **`95103cc75a236429834021fc685647584776b7045ddfa4d9ff8b8f7e48e02eee`**. After echo restoration, the same Studio route again returned identical bytes.

Normal restoration deployed echo version **`707ac799-e84b-46ec-9a9f-bbd52dcbd4a0`**. The mode command passed two matching exact-version reads. Two further authenticated reads at 13:48:04.782 and 13:48:06.885 UTC confirmed the same version with Think, Timeline and paid Claude disabled and no active experiment.

The original workbook, request, source snapshots, verbatim reply, trace, cost and settlement records, deployment logs, and integrity checks are preserved under ignored `runs/timeline-demo-02/`. The earlier run's 41 recorded hashes verified. [Confirmation evidence hashes](think-timeline-engineering-confirmation.sha256) · [First live FAIL](think-timeline-first-live-results.md)

Successful Studio delivery and restoration are **Cloudflare runtime verified** for this run. The eight Luna calls are **paid model verified**. Partial delivery after a failed reply remains **locally exercised** because this run completed. The repeated synthetic fixture is an engineering confirmation. Broader clinical performance and independent generalization remain unverified.
