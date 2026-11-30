# Agent-authored Skills owner demonstration

Mira turns explicit feedback into a reusable Markdown Skill proposal. Think can inspect existing Skills while drafting. An owner reviews the complete `SKILL.md` and either approves that exact hash or rejects it. A later workspace turn can discover and activate the approved Skill through the native catalog. This is case-scoped instruction reuse.

## Run the local Studio preview

```powershell
node scripts/think-rt/workspace-preview.mjs --skills
```

1. Open the printed loopback Studio URL, sign in with the printed preview token and create a fresh synthetic case. Select **스킬 초안 요청** in the Think composer. Submit the feedback below. The ordinary confirmation control still applies and the local provider is scripted.
2. In **케이스 스킬**, open the pending revision. Read its complete Markdown, case scope and SHA-256. Confirm the content is generalized and select **이 버전 승인**. Reload the case and confirm the same hash is approved. The preview uses two execution slots, so start it fresh if you want to exercise rejection instead.
3. Create a local UTF-8 file called `decision-note.txt` with the two lines below and upload it as synthetic evidence in the same case. Submit the follow-up with **스킬 초안 요청** cleared. Confirm **도구 활동** shows native activation of the approved Skill and a read of the new note. A preview with the scripted provider demonstrates the workflow and exact revision reuse. Its wording cannot establish model learning or clinical quality.

**Feedback to supply**

> Draft a reusable Skill from my review. Receiving a decision may close the action of obtaining a reply. It does not establish acceptance, compliance or satisfaction of the underlying requirement. When an uncertainty can reasonably be resolved from nearby authorized evidence, check it before handing the question to the CRA. Distinguish evidence you have not inspected from evidence missing in the material you reviewed. Use generic guidance with no case details.

**New synthetic source**

```text
Response received. Status: Held.
Legend: Held means supporting confirmation is outstanding.
```

**Follow-up request**

> Review the new decision note. Which follow-up action can close, and what remains unresolved about the underlying requirement? Cite the source and the status definition.

## Local owner result

**PASS, 2026-11-30.** The owner completed both scripted turns in Studio at checkout `67aeced`. The case `case-317ce925-5b2c-4fd6-8637-b79705cdd028` contained one proposal. The stored Markdown for `user-decision-follow-up` gives reusable guidance on separating receipt from a substantive decision and checking nearby evidence. It contains no case-specific facts.

- Draft run `think-9a5f039f-8921-4085-8b2b-5e93ce33bbb4` successfully proposed the Skill. The stored Markdown recomputed to SHA-256 `a2fee658c2ed72dbd936b2178ac0f734883f5974d5333cf6f1f5a6ad60b0537f`. The case ledger recorded `studio-owner` approval on that exact revision after the drafting run settled.
- Follow-up run `think-04f2c136-b72c-4816-95ce-a4d7d7e997da` successfully activated the sole approved Skill through `activate_skill`, then read `source-01.txt`. That path corresponds to the booked `decision-note.txt`, whose saved bytes matched the registered SHA-256 `b37cdc4cd7cc29d37889d075d4db435509d164172ebafc88267a36ca5404cab8`.
- Both runs recorded `answered` and settled in the case and experiment ledgers. The owner confirmed both expected replies. The scripted provider establishes local workflow acceptance. Live drafting, autonomous selection and task quality require a live demonstration.

## Owner demonstration with Luna

The two-turn run is closed. [Verified live result](agent-authored-skills-live-results.md)

**Proposed, pending deployment and spending authorization.** Use the existing private `mira-dev` Studio and Luna workspace profile, one fresh synthetic case named **SIM-SKILLS**, and the fresh experiment ID `skills-owner-01`. Allocate two owner-submitted turns at $0.10 reserved per turn, $0.20 in planned reservations, with the existing $0.30 case and experiment ceilings. Keep the 16-step and 120-second limits and the existing no-retry policy. Keep originals, Timeline and paid Claude disabled. Use native TXT workspace tools and zero document container placements.

1. With **스킬 초안 요청** selected, submit the example feedback above. Inspect the complete Luna-generated Markdown in Studio for reusable guidance on receipt, fulfillment and nearby authorized evidence. The owner approves the exact SHA-256 only if the scope and content pass review. Reload and confirm the approved digest before the second turn.
2. Upload the prepared UTF-8 `decision-note.txt` shown above as synthetic evidence in the same case. Its SHA-256 is `25cca1be3e7e0355f8d710e04c3b74d2791f63adb5d2e9df122edf197735339b`. Clear **스킬 초안 요청** and submit the prompt below.

> Review the new decision note. What can I close, and what remains open? Cite the source for your answer.

Verify the native activation of the approved Skill and a successful read of the note in tool activity. Score the answer against both lines of the note. Receipt closes the action of obtaining a reply. The legend defines `Held` as supporting confirmation outstanding, so the underlying requirement stays unresolved. Record the exact Markdown and approved digest, both prompts and replies, source hash, ordered tool activity, provider usage and paired ledger settlements. Report drafting, approval, activation and answer quality separately. A single source-grounded answer establishes performance on this task. Measuring improvement requires a comparison.

After authorization, use the workspace mode command, which verifies the exact serving version and effective profile twice.

```powershell
npm.cmd run mode:think -- --confirm --workspace --experiment skills-owner-01 --cap-usd 0.30 --model openai/gpt-6-luna --byok-alias default
```

At completion or on failure, follow the existing accounting and echo restoration procedure. Verify the exact restored version twice. [Existing workspace operation and closure](clinical-workspace-owner-test.md#recorded-live-procedure)

## Scope and verification

- The drafting mode receives only the current feedback and native Skill catalog. It has no case-file, workbook, shell, general-write or execution tool. An ordinary turn receives neither the draft tool nor the draft exchange as carry-forward context. The same Luna admission, time, token and per-case and per-experiment execution limits apply.
- One immutable proposal per drafting run sits in the existing case ledger. Approved current revisions alone are projected as `SKILL.md` files into the native Workspace Skill source. Approval or rejection requires Studio authorization and the exact hash. Approval requires an answered, settled drafting run and the human review confirmation. Neither decision starts inference. The current Studio owner role is recorded using the existing shared Studio credential. There is no per-person identity in Studio.
- `user-` names, native parsing and a Markdown-only input keep this path away from bundled Skills and tool permissions. Revision proposals carry the previously approved revision ID and hash. A stale parent cannot be made active. Same-case reuse, one proposal per turn, up to six active Skills and the existing execution slots bound this version. A revision also needs an available workspace slot. When revising, name the approved Skill in the feedback and review the new hash.
- Keep user feedback general. The review requires the owner to exclude case-specific and confidential facts. This safeguard relies on source isolation, case scope and human review. It does not certify Markdown as de-identified for broader sharing.

Mira uses the pinned native Workspace Skill source. The Apache-2.0 Skill Creator was reviewed as a reference for concise instructions and scope. No upstream content or scripts are bundled for this workflow. [Cloudflare Workspace Skill source](https://developers.cloudflare.com/agents/skills/sources/computer/) · [Skill Creator license](https://github.com/openai/skills/blob/main/skills/.system/skill-creator/LICENSE.txt)
