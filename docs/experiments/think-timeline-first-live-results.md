# First live Think-only Document Timeline result

**Outcome: failed end to end.** Think independently read the four sources, activated the two relevant Skills and staged an editable-format XLSX draft. The next inference was refused before dispatch at an estimated 17,008 input tokens against the 16,000 limit. The request ended without a final agent response. Studio withheld the staged workbook. Private operator recovery retrieved the original bytes after both ledgers settled and echo was restored.

## Workbook and CRA assessment

The recovered workbook answers the main study question. It records v2.0 approval on 2034-04-09, study effectiveness on 2034-04-20 and documented SIM-K07 implementation on 2034-04-23. The SIM-K07 evidence supports v2.0 use on 2034-04-24, subject to review of the controlled version and superseding instructions. The register leaves SIM-K08 v2.0 use on that date unresolved. The draft asks for dated site implementation evidence and identifies the designated document owner and site as follow-up contacts. It records v1.0 study effectiveness on 2034-02-12 and asks for the missing site dates. It could call out the missing v1.0 approval date explicitly.

The eight Timeline rows link to eight Sources entries. Every registered filename, original SHA-256, cited line and exact quote matched a frozen original. The model accurately qualified the approval and effectiveness dates in prose, but repeated them as SIM-K07 and SIM-K08 rows in the structured **Site or scope** column. Site filtering can therefore give a study-level event the appearance of site-specific evidence. The workbook also groups v2.0 before the earlier v1.0 effective date. A CRA can use the draft to prepare a site follow-up and trace the evidence. A controlled version decision still requires review.

Native Excel opened all three sheets without a repair prompt. The date cells are typed, the sheets are unprotected and their headers are frozen. Long qualifications, quotes and open questions wrap heavily in the narrow columns. The Timeline evidence ID was partly off-screen at the observed zoom and window size. The two dated applicability conclusions are in **Open questions**, which slows lookup. There is no built-in filter. The installed Excel reported an unlicensed product and disabled editing controls, so an edit-and-save check was blocked. The workbook was closed without saving and hashed again. Its bytes were unchanged.

## Execution record

| Item | Observed |
| --- | --- |
| Experiment | `timeline-demo-01`, one synthetic case and one accepted Studio request |
| Worker source | `818f041`, including the accepted `f693ed1` remediation and the existing routing follow-up |
| Starting echo version | `1a2c10d2-30e7-438b-a9c0-2e8af58f1078` |
| Verified Timeline version | `d51d07aa-4a71-4349-bda1-5ff2bf40d631` |
| Case | `case-e63e3271-6e52-4e9f-812c-8d61fb439f0e`, SIM-ORBIT Timeline |
| Think run | `think-91cbfd3f-175c-4b7e-9324-a842ee61b893` |
| Studio submission and SDK request | `d73470f5-bafc-48d4-9f08-d59a26ae3691` |
| Model and limits | GPT-6-Luna via OpenAI Responses, low reasoning, 10 invocations, 3,072 output tokens per call, 16,000 estimated input tokens per call, 120 seconds, zero automatic retries, $0.03 reservation |
| Timing | POST at 2026-11-28 13:08:56.043 UTC, terminal Studio read at 13:09:21.852 UTC, 25.809 seconds end to end. The SDK recorded 22.269 seconds from its start to completion. |
| Terminal state | SDK `error`, Studio `failed`, empty agent reply, no published artifact |

Studio's authenticated API handled the synthetic-data acknowledgement, registration, one `POST /ask` and status polling. The registered case view matched each of the four frozen source sizes and hashes. No evidence selection, extracted answers, or test answer hints were supplied to the agent. The prior Gateway attestation was accepted as the verification for this run. The Gateway management API, dashboard and credentials were left alone during execution. [Frozen request, original files and hashes](think-timeline-first-live-preflight.md#frozen-request-and-inputs) · [Standing Gateway attestation](../development.md#standing-mira-dev-ai-gateway-attestation)

### Ordered model and tool activity

| Provider invocation | Tool calls in transcript order | Input estimate | Provider input | Provider output | Cache read / write tokens |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | `activate_skill` → `clinical-core` | 4,692 | 1,611 | 19 | 0 / 1,608 |
| 2 | `activate_skill` → `document-timeline` | 6,899 | 2,510 | 20 | 1,608 / 899 |
| 3 | `ls /workspace` | 8,728 | 3,267 | 19 | 2,507 / 757 |
| 4 | `ls` request directory | 8,895 | 3,338 | 48 | 3,264 / 71 |
| 5 | `read` catalog, then `approval.txt`, `implementation.md`, `protocol-v1.md` and `protocol-v2.md` via their registered aliases | 9,411 | 3,618 | 254 | 3,335 / 280 |
| 6 | `buildTimelineWorkbook` input validation error. The visible payload includes an empty required date for the missing SIM-K08 date. | 10,934 | 4,406 | 852 | 3,615 / 788 |
| 7 | `buildTimelineWorkbook` completed with the missing date represented as “Not recorded.” | 15,157 | 6,260 | 784 | 4,403 / 1,854 |
| Refused before dispatch | The next continuation would exceed the input estimate limit. | 17,008 | — | — | — |

All seven dispatched calls had completed provider terminal events and numeric usage. The tool correction was a new model decision in the same request. No SDK, Gateway or user retry was issued. The two Skills were appropriate to the task. The draft reflects their distinction between implementation evidence and controlled-version confirmation. The transcript contains no Skill resource read and clips long tool arguments. Per-tool timing is unavailable. The trace captures provider request, response and Gateway log IDs for all seven calls.

### Accounting and restoration

The seven calls used **25,010 input tokens** (18,732 cache-read, 6,257 30-minute cache-write and 21 other input) and **1,996 output tokens**, with zero reported reasoning tokens. The estimated Standard list-price spend was **$0.001969545**. Both ledgers reserved $0.03 for the same run and settled at **$0.001970** with outcome `error`, no uncertainty and no reconciliation pending. Both settlement acknowledgements were recorded, and post-restore reads confirmed the same rows. The operator script's initial equality test compared the unrounded estimate against the rounded ledger amounts. The audit applied the ledger's micro-dollar rounding. No flush or manual reconciliation was needed. Provider invoice reconciliation and independent per-call BYOK source remain unverified.

Normal `mode:echo` restored version **`8e0e84c1-ec30-4c09-bab5-ad326c866e86`**. The mode command passed its two exact-version checks. Two additional authenticated reads at 13:10:50.172 and 13:10:52.249 UTC confirmed that same version in echo with Think, Timeline and paid Claude disabled and no active experiment. The emergency deployment path was not used.

### Artifact custody

Studio run history recorded no published workbook, and its authenticated download returned HTTP 404 `no published workbook`. Following restoration, a read-only operator fetch retrieved the single staged object from the existing private R2 bucket. The 6,368-byte download matched the object metadata size, its SHA-256 and its ETag. SHA-256 **`8ab39bddc934e8a0efd03fa35cacecd9a87490bf3e3b9befdf139c35a57c647b`** also matched after opening in Excel. This recovers the original for review. Studio publication remains blocked for this failed request. [R2 object retrieval](https://developers.cloudflare.com/api/resources/r2/subresources/buckets/subresources/objects/methods/get/)

The ignored evidence directory `runs/timeline-demo-01/` preserves the workbook, original request and sources, zero-byte `agent-response.txt` for the empty reply, terminal submission, transcript, per-call usage and identifiers, both ledgers before restoration and after restoration, Studio history and download status, R2 download verification, Excel content and reference audit, deployment logs and exact restored-version records. See [evidence hashes](think-timeline-first-live-evidence.sha256).

## Status and owner review

Source discovery, Skill activation, workbook staging, metered settlement and echo restoration are **Cloudflare runtime verified**. Seven Luna invocations are **paid model verified**. Full-task completion through Studio was **blocked** at the input admission guard. The workbook's content and opening in Excel were assessed for this single synthetic case. Native editing and general CRA suitability remain unverified. The official E1-L FAIL and earlier E2/E3 evidence are preserved.

For owner review, use this trace to decide whether to reduce the carried context after workbook-tool failure and success, and whether to make draft publication possible without increasing the approved limits. Consider a compact site applicability summary, study-level scope rows and wider evidence and follow-up columns when evaluating a later workbook design. Any implementation or new live effort needs separate owner direction.
