# SIM-DAL first live originals test

**Outcome: FAIL for the owner workflow.** The pinned reader executed real PDF, DOCX and XLSX operations in both runs. Luna exhausted Think's ten-step limit before reading the XLSX cell range or producing final text. Studio displayed empty replies and no workbook. The two runs were paid model verified, and the original reader was Cloudflare runtime verified for both placements.

## Admissions and terminal behavior

Both records contain the identical readiness prompt. Each has a distinct idempotency key, submission and run. The second occurrence consumed a second execution slot and ten additional paid model invocations. The records do not identify what generated the second submission.

| Admission | Request and submission ID | Run ID | Idempotency key | Studio elapsed |
| --- | --- | --- | --- | ---: |
| 1 | `a072a1c7-f4fa-45c0-8c9d-3faef1fa1d90` | `think-a072a1c7-f4fa-45c0-8c9d-3faef1fa1d90` | `fa807fa7-4e33-40b0-abed-064bc9e27629` | 22.723 s |
| 2 | `4e65cf48-4f38-4143-9633-6872588bbfeb` | `think-4e65cf48-4f38-4143-9633-6872588bbfeb` | `07e16fa6-3cce-4fe6-980e-d661d44d736b` | 14.060 s |

Each transcript records five successful Skill activations, one successful `sources.txt` read and eight successful `readDocument` operations. Invocation 10 requested workbook metadata. Its tool result completed at the recorded request terminal time on both runs. The pinned Think SDK applies `stepCountIs(finalMaxSteps)` and the metered layer also caps dispatch at ten calls. There was no eleventh invocation, no admission refusal, and no deadline or provider failure. The largest estimated input was 13,400 versus the 32,000 ceiling, and both turns ended within 23 seconds of the 120-second limit. All twenty provider invocations reported `completed` and usage. Mira's terminal callback assigned the accounting outcome `answered` for the completed SDK response, while the persisted assistant message contained tool activity and no text. Studio correctly recorded `empty` and gave its generic notice. The terminal accounting row had neither a `why` string nor an admission `continuation_limit` in either run.

## Token usage

Both turns had identical per-call input estimates and provider input and output counts. The record has an input estimate and a configured output ceiling of 3,072 per invocation. It carries no per-call output estimate.

| Invocation | Input estimate | Provider input | Provider output | Request input items |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 5,835 | 2,184 | 19 | 2 |
| 2 | 8,042 | 3,083 | 96 | 4 |
| 3 | 10,949 | 4,333 | 20 | 14 |
| 4 | 11,247 | 4,468 | 24 | 16 |
| 5 | 11,622 | 4,636 | 20 | 18 |
| 6 | 11,924 | 4,767 | 28 | 20 |
| 7 | 12,300 | 4,932 | 20 | 22 |
| 8 | 12,663 | 5,114 | 24 | 24 |
| 9 | 13,018 | 5,291 | 24 | 26 |
| 10 | 13,400 | 5,488 | 20 | 28 |
| **Per-turn total** | **111,000** | **44,296** | **295** | |

Provider input grew by 3,304 tokens from call 1 to call 10. About 65% of that growth was already present by call 3, after Skill and catalog activity. Subsequent entries accumulated another 1,155 provider input tokens through call 10. Workbook metadata returned after call 10 and never reached another inference. Turn 1 had 38,781 cached input and 5,485 cache-write tokens. Turn 2 had 44,266 cached input and zero cache writes. That explains differing costs for equal token totals. The records do not measure each Skill's individual token contribution.

## Reader evidence

Both live runs used the same case source hashes and verified image digest `sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee`. One container was placed per run. All eight reader records per turn had no failure and only the first read reported initialization.

| # | Live selection in both runs | Turn 1 stage / parser (ms) | Turn 2 stage / parser (ms) |
| ---: | --- | ---: | ---: |
| 1 | `dal-release-memo.pdf`, metadata | 88 / 150 | 50 / 143 |
| 2 | `dal-release-memo.pdf`, page 1 | 0 / 69 | 0 / 68 |
| 3 | `dal-sponsor-release-table.pdf`, metadata | 53 / 61 | 37 / 68 |
| 4 | `dal-sponsor-release-table.pdf`, page 1 table 1 | 0 / 135 | 0 / 135 |
| 5 | `dal-handover.docx`, outline | 47 / 102 | 37 / 102 |
| 6 | `dal-handover.docx`, block 2 selection | 0 / 96 | 0 / 104 |
| 7 | `dal-handover.docx`, body table 1 | 0 / 96 | 0 / 104 |
| 8 | `dal-register.xlsx`, sheet inventory | 52 / 149 | 44 / 177 |
| | **Totals** | **240 / 858** | **168 / 901** |

| Run | First read began UTC | Reader init | Cloudflare placement start UTC | Last read finished UTC | Cloudflare terminal UTC | Placement duration |
| --- | --- | ---: | --- | --- | --- | ---: |
| 1 | 12:37:54.816 | 8.948 s | 12:37:57.869 | 12:38:11.081 | 12:38:11.731 | 13.862 s |
| 2 | 12:39:16.986 | 3.063 s | 12:39:18.129 | 12:39:27.515 | 12:39:27.770 | 9.641 s |

The Cloudflare instances recorded terminal exit 137 after the last successful reads, consistent with the reader destruction in the turn cleanup. Both placements reported the approved allocation of 2 vCPU, 8 GiB memory and 16 GB disk. The native submission records show `completed` at 12:38:11.790 UTC and 12:39:27.842 UTC with empty replies and null artifacts. The live API exports tool arguments, states, timings and source hashes. The exact tool output payloads are absent from these exports. The prior no-model receipt preserves the exact same-image PDF page and table outputs, Korean text `기관 DAL-021 교육기록 확인이 필요합니다.`, the `개시 준비 상태` DOCX heading and merged-cell alias, and `개시대장!A2:G2` with the typed June 17, 2036 date at C2. F2 has no stored result and G2 is blank. The live Excel calls resolved the workbook inventory only. The successful image diagnostic remains the evidence for typed-cell fidelity.

## Accounting and next test

The case and experiment ledgers both settled the same two runs at $0.001224 and $0.000593, a total of **$0.001817** estimated model spend. Both settlement acknowledgements are present for each request, with zero outstanding reservations or unknown model spend. Each $0.30 ledger has **$0.298183** of dollar headroom and **zero execution slots**. The current test also used all 20 authorized model invocations.

Cloudflare returned no attributed billing rows for either owner reader. Apply the approved synthetic policy and account for 121 seconds per owner placement. Including both diagnostic allocations, the experiment accounts for all **484 allowed seconds**. Nominal full-allocation compute is about **$0.02958** before platform overhead and included usage. Actual compute billing remains unknown.

Echo was restored to exact serving version `cea94107-b742-489a-a2dc-a142836dc768` and verified twice with Think, originals, workspace, Timeline, paid Claude and the diagnostic disabled. The experiment is closed. The run and artifact routes were read only during this investigation and no paid request was submitted.

For a fresh owner-approved test, keep the reader and existing input, time, per-turn dollar and no-retry controls. The observed plan would need at least two more model calls, one for the register range and one to write the answer, and would exceed the eight-read cap if it retained all metadata reads. Lead with known selections and make format Skill discovery conditional. This removes unnecessary tool steps and keeps the eight-read bound. Use a workspace-specific **14-step** ceiling with matching metered admission if approved, leaving room for a late tool result and final synthesis. Keep the Timeline profile separate. Surface a native step-cap exit with no final response as an incomplete result. Native Think context management and concise tool results are suitable for longer work if needed. The observed input headroom does not justify increasing the input cap or adding a model compaction call for this test. Preserve the successful reader acceptance and run the two owner turns only under a fresh authorization. [Think sessions](https://developers.cloudflare.com/agents/harnesses/think/sessions/)

## Evidence

Preserved under `runs/sim-dal-originals-01/`: Studio history, transcript, case, both native submissions, raw request records and source snapshots, both ledgers, Cloudflare placements and billing query, echo restoration, and the no-model receipt with complete parser excerpts. The two live replies are empty and there is no workbook or workbook tool invocation. [Evidence hashes](sim-dal-first-live-evidence.sha256) · [Synthetic originals](../../evals/clinical-originals/README.md)
