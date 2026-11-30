# Agent-authored Skills live demonstration

**PASS on the two-turn owner demonstration.** GPT-6-Luna drafted a reusable Skill, the owner approved its exact revision in Studio, and a later turn selected it autonomously and answered the synthetic task accurately. Comparative learning effectiveness remains unmeasured.

## Evidence

- The owner ran experiment `skills-owner-01` in Studio case `SIM_SKILLS` (`case-4e049227-c362-4b97-af8b-921f3ba7db6e`). The verified live Worker version was `011245ca-5938-4c1f-a51d-ac24510f2318` at implementation checkout `67aeced`.
- Draft run `think-07aab231-0f79-42ad-a504-5bd69bf3800e` received only the feedback and the native Skill catalog. It activated `clinical-core` and proposed `user-reply-evidence-triage`. The full Markdown distinguishes reply receipt from requirement fulfillment, directs searches of nearby authorized evidence, distinguishes uninspected evidence from information absent in reviewed material, and preserves clinical judgment for human review. The owner accepted its scope and compatibility with clinical-core.
- Studio recorded approval by `studio-owner` on the same proposal. The saved Markdown independently recomputes to `4e858a786cdf07463358c45027ac29cc571db3959975af828bdd3a23ede0bd14`. The approval preceded the follow-up booking. This was the sole active revision of that Skill.
- Follow-up run `think-d5b116da-4700-45f7-a9d7-03ca3b73a0bf` activated `clinical-core` and `user-reply-evidence-triage` via the native tool. The prompt named neither Skill. Think read the source catalog and original TXT file `decision-note.txt` as `source-01.txt`. The consulted file hash matches the prepared bytes at `25cca1be3e7e0355f8d710e04c3b74d2791f63adb5d2e9df122edf197735339b`.
- The reply cited lines 1–2. Line 1 confirms receipt and supports closing the administrative action. Line 2 defines `Held` as supporting confirmation outstanding. The reply correctly kept the underlying requirement open and said that the note did not specify which confirmation was needed.

## Accounting and observations

| Turn | Duration | Luna invocations | Input / output tokens | Charge in each ledger |
| --- | ---: | ---: | ---: | ---: |
| Draft | 12.300 s | 4 | 8,225 / 701 | $0.000850 |
| Follow-up | 12.389 s | 8 | 28,222 / 354 | $0.000932 |

All twelve calls recorded terminal provider usage. The matching case and experiment settlements represent the same $0.001782 estimated spend. Both $0.10 reservations closed as answered. The draft ledger amount includes a late usage update. Both requests acknowledged both ledgers, with no uncertain or unreconciled spend. Originals and paid Claude were disabled, both request records have zero document reader operations, and the activity shows native TXT access. Document container usage for this demonstration was zero.

One exploratory `ls` and one `read` were recorded as unsuccessful. Both recovered within the follow-up turn. The owner also reported an execution-limit UI message and a displayed `null`. The recorded outcome is answered with eight invocations, a final reply, and no terminal notice. These are nonblocking observations. The run records do not establish the UI cause.

Full Markdown, the approved revision, Studio history and transcript, the source, provider usage, and paired ledger receipts are preserved in `runs/skills-owner-01/`.

## Echo restoration

`mira-dev` was restored to echo serving version `fe4c2904-56de-4292-b0e6-cdb275d627d6`. The mode command verified the exact version twice. Paid Claude, Think, workspace, originals and Timeline are disabled, and the experiment is disarmed. A fresh authenticated read after restoration returned the same approved revision and both unchanged turns. [Evidence hashes](agent-authored-skills-live-evidence.sha256)
