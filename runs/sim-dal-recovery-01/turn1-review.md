# SIM-DAL recovery turn 1

**PASS. Cleared for the second owner-submitted request.** This is an engineering recovery test. The original SIM-DAL live FAIL remains on record. The serving version was `dbd27f5a-b277-4265-a25e-1fbdc62bfa9f` at implementation commit `8904b96dbba067261f4cc28d125454fe4349ee7b`.

## Reply and source verification

Studio history and the completed submission store the same final reply. There was one admitted request, `b978beb8-1a28-48e7-ab5d-3ff5e336287d`, and one occupied slot. Its run was `think-b978beb8-1a28-48e7-ab5d-3ff5e336287d`. The four local originals, verified registration and booked source snapshot agree on the SHA-256 hashes. The transcript shows five successful `readDocument` selections and the request record confirms five successful operations against the four originals. The live exports preserve arguments, statuses and timings. The exact live tool result payloads are unavailable in those exports. The source checks below use the immutable originals.

| Source | Verified finding |
| --- | --- |
| `dal-release-memo.pdf`, page 1 | Written sponsor release is required for DAL-021. Target dates do not establish completion. |
| `dal-sponsor-release-table.pdf`, page 1, table 1 | DAL-021 appears next to `Written sponsor release` under required release evidence. The selection contains no issued release. |
| `dal-handover.docx`, body blocks 1–3 and body table 1 | The `block: 1` selection returns the following body blocks as well, including block 2, `기관 DAL-021 교육기록 확인이 필요합니다.` Table 1 row 2 contains `교육 기록` and `미확인`. The brief correctly describes the training evidence as unconfirmed. |
| `dal-register.xlsx`, `개시대장!A2:G2` | A2 is `DAL-021`, B2 is `교육기록 미확인`, C2 is a typed date (`2036-06-17`), D2 and E2 are numeric (`2` and `1`), F2 is `SUM(D2:E2)` with no cached value and G2 is blank. |

The brief accurately said the requested range omitted its headers and avoided claiming an activation decision. The adjacent authorized row resolves the date's role. `개시대장!C1` is `목표일` (target date). The same row labels D1 `확인 수` (confirmed count), E1 `미결 수` (open count), F1 `합계` (total) and G1 `비고` (notes). These headers identify the fields. They do not establish completion or explain why that date was selected.

**Future agent-quality improvement, nonblocking.** When another bounded read of authorized material can resolve uncertainty, consider taking it before referring the question to the CRA. In this run, `개시대장!A1:G1` would have clarified the date and count labels. The owner requested `A2:G2`, and the response correctly scoped its conclusions to that range.

## Execution and accounting

- Paid model verified. One Luna Responses request chain used 12 invocations out of 16. The final invocation returned the readiness brief. The provider reported 50,060 input and 791 output tokens in total, with 542 output tokens on the final invocation. Estimated input grew from 6,013 to 13,376 per call against a 32,000 limit. Actual per-call input grew from 2,269 to 5,547. The run finished `answered` in 18.240 seconds with no admission refusal or deadline exhaustion. Five original selections used five of the 12 allowed reads.
- Cloudflare runtime verified. The first reader initialization took 981 ms. Staging totaled 218 ms across four originals, with the staged DOCX reused on its second selection. Parsing totaled 640 ms. The five reads spanned 6.303 seconds from first start to last completion. All five completed successfully.
- The independent Cloudflare inventory added exactly one placement, `c0015b309c922fa78d1414bde922d56b4f4096fe645cd34b49127797b966df37`, on digest `sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee` with standard-3 (2 vCPU, 8 GiB RAM, 16 GB disk). The direct instance record confirmed termination at 2026-11-29 14:46:10.489 UTC after 10.001 seconds of placement. Cloudflare recorded exit 137 after the last successful read and after the answer, consistent with turn cleanup. The unchanged approved reader requests no egress and checks its non-root process, `NoNewPrivs`, dropped capabilities and original-file permissions before parsing.
- The case and `experiment-sim-dal-recovery-01` ledgers both settled the same $0.10 reservation to $0.001537 of known, metered model spend, with both settlement acknowledgements and no unresolved balances. This is one charge recorded in two ledgers. One owner execution and its $0.10 reservation remain authorized.
- Cloudflare returned no attributed usage rows for the placement. Actual CPU, memory and disk usage remains unknown. The approved synthetic policy counts the full 121 planned instance-seconds at a nominal $0.00739552, separate from invoice reconciliation. One 121-second allocation remains under the separate $0.05 compute allowance.

The workbook, authenticated download and post-turn-2 closure remain pending. Raw Studio, accounting and Cloudflare records are preserved alongside this review.
