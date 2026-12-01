# Task A comparison, first attempt: GPT-6-Luna and GPT-6.2-Sol (2026-12-01)

Owner-approved scope: per arm, one Think submission and up to two initial Sonnet Writer runs. Limits:
- up to $6.10 in model reservations;
- case budgets of $2.20 (Luna) and $6.00 (Sol), set by a temporary `wrangler.jsonc` `env.dev` override that was reverted at closure;
- a $1.10 compute planning allowance.

The owner operated Studio: case, packet upload, one exact Task A request per arm. Arm order: Luna, then Sol.

**Result: neither arm produced a Writer-ready proposal, so no Writer ran and no document was produced.** Both first attempts are preserved as recorded. Model spend was $0.080405, all known and settled in both ledgers. Both readers stopped. Echo was restored at the $2.00 default.

## Common setup

- **Code:** `99f582d`, whose `src` is identical to `2fa7062`.
- **Profile:** extended (24 steps, 16 original reads, 48,000 estimated input and 4,096 output tokens per call, 240 s, effort `low`, no retries). Originals reader and production proposals on.
- **Packet:** 24 originals; the two Working Files `A-16g-wf-let-01.docx` and `A-16h-wf-ho-02.docx` as `template`, the other 22 as `reference`. Writer `claude-sonnet-5-5` (not reached).

## Luna (`taska-luna-01`)

| Item | Value |
| --- | --- |
| Deployments | Think `1fa7d571-9429-4c06-9afa-6e0d5d3ee008`; echo `033b21d6-90dc-45b7-9cfb-9bf1d16439bf` (case budget $2.20 throughout) |
| Case / run | `case-f0bbb968-2539-4b25-b12a-448911ef2bd9` (SIM-TASKA-LUNA) / `think-5bb29410-247c-4eee-953a-e599dea046fc` |
| Terminal | `failed` after 46.7 s. Ten calls completed with usage; the eleventh was refused before dispatch: `inference refused: input too large (about 52810 tokens; limit 48000)`. |
| First reply | "I'll inspect the visit scope, governing requirements, templates and only the records needed to support the confirmed sample. Then I'll prepare two reviewable drafts, preserving any unknowns rather than filling them by inference." |
| Reads | 16 executed (allowance exhausted) and 8 refused before execution, uncharged. The reason is `read_limit`, inferred from the reader record and code path because the read-only routes do not expose tool outputs. |
| Proposals | None saved. Both `proposeDocument` calls failed the existing 8-file input limit: the letter named 17 files and the handoff 21. |
| Spend | $0.003988 known (87,412 input, 2,175 output tokens). Case and experiment ledgers: reserved $0.10, settled, `error`, no uncertainty. |
| Reader | `reader-think-5bb29410…` inactive; all instances inactive |
| Writer | Not deployed: no eligible proposal |

## Sol (`taska-sol-01`)

| Item | Value |
| --- | --- |
| Deployment | Think `a2675916-cb74-4c93-be35-2fb90701db03` (case budget $6.00) |
| Case / run | `case-d227e84f-731f-43d1-90e1-cd30802a7647` (SIM-TASKA-SOL) / `think-13250d88-53d9-4b6c-8876-0b07dc38099b`. One request was booked; there was no follow-up or active request. |
| Terminal | `failed` after 92.7 s, with an empty reply. Five calls completed with usage; the sixth was refused before dispatch: `inference refused: input too large (about 53072 tokens; limit 48000)`. |
| Reads | 16 executed, none failed. 5 were refused before execution, uncharged: A-10, A-12, A-13, A-14 and A-00. The reason is `read_limit`, inferred as for Luna. |
| Proposals | Two saved, each with 8 files: the template plus 3 inspected and 4 uninspected references. 11 inspected sources were withheld, and the scope annotation shows them. |
| Letter proposal | `think-13250d88-53d9-4b6c-8876-0b07dc38099b`, output "NLX-441-202 Site 104 - Site follow-up letter - DRAFT.docx", SHA-256 `8d7b86c98cb228b23a21809ce47b2ff27ccd3537f664d72480b5ba27ee680f50` |
| Handoff proposal | `think-13250d88-53d9-4b6c-8876-0b07dc38099b-p2`, output "NLX-441-202 Site 104 - Internal CRA handoff - DRAFT.docx", SHA-256 `a24a9cd87494d099716540984dbbc98063b0edbad4cd7cf4e2c43259dc12bdb9` |
| Eligibility | **Neither proposal is eligible (Studio: "제안 실행 불가").** Writer admission (`readyProposal`) requires the proposing turn to settle as `answered`. This turn settled as `error`, because its final call was refused at the input limit. Both proposals are preserved unchanged. |
| Spend | $0.076417 known (46,559 input, 2,854 output tokens). Case and experiment ledgers: reserved $2.00, settled, `error`, no uncertainty. The Gateway confirms `openai/gpt-6.2-sol` through BYOK (final call log `01a230c0-315d-7569-a4c7-080c8e51952b`). |
| Reader | `reader-think-13250d88…` inactive; all 69 instances inactive |
| Writer | Not deployed: no eligible proposal |

## Closure

- **Final echo:** `ccb321b6-da3f-4966-85e3-a2f00daa58ca`, verified twice by version. Case budget is back to $2.00 and `wrangler.jsonc` matches the committed file.
- **Ledgers and proposals:** unchanged after echo.
- **Compute (estimated; attributed placement usage unavailable):** two reader placements at 300 planned instance-seconds each, about $0.037 at the SIM-ORCHARD rate, within the $1.10 allowance. No Writer placements.
- **Out of scope:** no review, revision, retry or replacement.

## First-attempt findings (operational, not a quality score)

- **Both arms stopped at the 48,000-token per-call input limit** after spending all 16 reads, before writing a final reply. Luna reached it on call 11, Sol on call 6.
- **Each arm hit a proposal limit:**
  - **Luna** proposed both deliverables but exceeded the 8-file proposal limit (17 and 21 files), so neither was saved.
  - **Sol** saved both deliverables within the limit. They became ineligible only because the turn did not end as `answered`.
- **Turn eligibility predates this comparison.** It was listed in the handoff as an unchecked review item ("proposals from turns that settle other than `answered`").

Evidence is in `runs/taska-luna-01/` and `runs/taska-sol-01/` (git-ignored). [Hashes](taska-first-attempt-evidence.sha256)
