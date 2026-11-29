# SIM-DAL engineering recovery result

**Closed. Overall acceptance FAIL.** Turn 1 delivered a source-linked readiness brief. Turn 2 rechecked the originals and delivered an editable workbook through authenticated Studio. The workbook omitted the requested typed target date, so the clinical task was incomplete. This was a synthetic engineering recovery on known fixtures. The first SIM-DAL live FAIL remains on record. [Acceptance criteria](sim-dal-recovery-proposal.md#execution-after-approval) · [First live result](sim-dal-first-live-results.md)

## Accepted behavior and the missing date

The two owner submissions used `sim-dal-recovery-01`, case `case-3658c3bf-b4e1-4b64-a3de-1c07abbd2c43`, implementation `8904b96dbba067261f4cc28d125454fe4349ee7b` and live version `dbd27f5a-b277-4265-a25e-1fbdc62bfa9f`. The stored turn-2 prompt used the short wording for the handover and register recheck and explicitly requested a typed target date. The trace confirms the intended selections. Each booked snapshot matched the four registered original hashes.

Turn 1 correctly reported written sponsor release as a requirement and training records as unconfirmed. It cited the Korean DOCX body block 2, included by the body block 1 selection, and table 1 row 2. It preserved the register's date value, uncached formula and blank cell. The reply scoped its uncertainty about the date to the selected row.

Turn 2 read DOCX body table 1, `개시대장!A2:G2`, the PDF memo page and the PDF appendix table. The transcript records two workbook-tool errors followed by a successful workbook call inside the same turn. The original delivered XLSX has two unprotected sheets and three open or unresolved follow-up actions. The three action rows link to `E1, E2`, `E3, E4` and `E5, E6`, respectively. The six evidence records matched the original hashes and source locations.

| Evidence | Verified against the original |
| --- | --- |
| E1 | `dal-release-memo.pdf`, page 1. DAL-021 requires written sponsor release. |
| E2 | `dal-sponsor-release-table.pdf`, page 1, table 1. The DAL-021 row lists the written release requirement. |
| E3 | `dal-handover.docx`, body table 1, row 2. `교육 기록` is `미확인`. |
| E4 | `dal-register.xlsx`, `개시대장!B2`. `교육기록 미확인`. |
| E5 | `dal-register.xlsx`, `개시대장!C2`. Typed date value `2036-06-17`. |
| E6 | `dal-register.xlsx`, `개시대장!F2`. `=SUM(D2:E2)` with no cached result. |

`Follow-up!D2:D4` has no stored cells. The date occurs only as a text excerpt in `Sources!F6`. The reply and tracker call the date role unclear because the read omitted row 1. The authorized adjacent cell `개시대장!C1` contains `목표일` (target date), which resolves the field's role. Its value does not establish readiness or completion. The reader returned the requested row, and the workbook tool successfully exported the values it received. The agent supplied blanks and finished without checking the header, although four native steps and eight original reads were available. This is an agent-quality finding. Future Skill work can teach the agent to inspect a nearby header, legend or note when it can resolve ambiguity in a required output field, then carry a source-confirmed value into the correct typed cell with its evidence location. Preserve uncertainty about any distinct action-specific due date or completion status.

## Runtime and accounting

Original-document access and authenticated artifact delivery are Cloudflare runtime verified. Provider usage is paid model verified. Both turns finished `answered` with terminal Luna usage and without step, input-admission or deadline exhaustion. The 16-step, 12-read, 32,000 estimated input, 3,072 configured output and 120-second limits stayed in force. There were two admitted executions with distinct owner requests and zero remaining execution slots.

| Turn and request ID | Elapsed | Luna calls | Input / output tokens | Peak estimated input per call | Case and experiment ledger charge |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · `b978beb8-1a28-48e7-ab5d-3ff5e336287d` | 18.240 s | 12 | 50,060 / 791 | 13,376 | $0.001537 |
| 2 · `45bef037-be96-49a7-a372-60576e771f10` | 30.754 s | 12 | 62,103 / 2,377 | 24,304 | $0.002436 |
| **Total** | | **24** | **112,163 / 3,168** | | **$0.003973** |

The run IDs are the request IDs prefixed with `think-`. The case ledger and `experiment-sim-dal-recovery-01` each acknowledged settlement of both $0.10 reservations and recorded the same two charges. There are no pending reservations, unknown model charges or unreconciled balances. The ledger total is the metered estimate, with the same spend recorded in both ledgers.

| Turn | Original reads | Init / staging / parsing | Reader lifetime | Cloudflare termination UTC |
| --- | ---: | ---: | ---: | --- |
| 1 | 5 | 981 / 218 / 640 ms | 10.001 s | 2026-11-29 14:46:10.489 |
| 2 | 4 | 1,040 / 241 / 555 ms | 24.679 s | 2026-11-29 14:55:17.963 |

Cloudflare showed exactly the two expected placements since the pre-owner inventory. Each used the approved digest `sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee` and standard-3 allocation (2 vCPU, 8 GiB RAM, 16 GB disk). The accepted no-egress and non-root parser boundary carried forward on that image. Both direct instance records show terminal exit 137 after successful reads, consistent with teardown. Attributed usage queries returned no rows. Actual CPU, memory and disk billing is unknown. The approved synthetic policy accounts for both full 121-second allocations, **242 planned instance-seconds** at **$0.01479104** nominal before platform overhead and included usage. This consumes the planned instance-seconds within the separate $0.05 compute allowance.

## Closure and evidence

`mira-dev` was restored to echo at exact serving version `80e8d83d-f4bb-4f61-8434-65b8a01421da`, independently confirmed at 100% deployment and by two authenticated status checks. Paid Claude, Think, workspace, originals and Timeline are disabled. The experiment is disarmed. A fresh authenticated history request after echo returned both unchanged replies and the same artifact reference. The post-echo download matched the preserved original and Studio's published SHA-256, `c8d0effe3e56332e7819bfd94f3f4755369bcf1381a414914ae8193c397ea4de`, at 5,792 bytes. The same URL refused an unauthenticated request.

The raw replies, transcript, original workbook, source snapshots, request and accounting records, platform evidence and echo checks are under `runs/sim-dal-recovery-01/`. The owner-downloaded workbook was left as delivered, and the preserved authenticated copy was inspected read-only. No additional execution was admitted. Transfer the git-ignored evidence with the repository and check its hashes. [Evidence manifest](sim-dal-recovery-evidence.sha256)
