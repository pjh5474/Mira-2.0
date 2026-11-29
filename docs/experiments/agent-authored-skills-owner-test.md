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

## Owner demonstration with Luna

After separate deployment and spending approval, use a fresh case and experiment on the existing Luna workspace route. Use a task and synthetic documents different from SIM-DAL. The owner submits both turns. Keep the expected answer and the Skill name out of the second prompt so natural discovery can be observed. Record the draft, exact approved hash, later native activation and substantive answer. For the illustrated receipt task, check whether the answer distinguishes receipt from fulfillment and whether Think consulted an available definition when needed. Score drafting and activation separately from task quality. One demonstration cannot establish general learning effectiveness. Verify paired ledgers and restore echo using the existing procedure.

## Scope and verification

- The drafting mode receives only the current feedback and native Skill catalog. It has no case-file, workbook, shell, general-write or execution tool. An ordinary turn receives neither the draft tool nor the draft exchange as carry-forward context. The same Luna admission, time, token and per-case and per-experiment execution limits apply.
- One immutable proposal per drafting run sits in the existing case ledger. Approved current revisions alone are projected as `SKILL.md` files into the native Workspace Skill source. Approval or rejection requires Studio authorization and the exact hash. Approval requires an answered, settled drafting run and the human review confirmation. Neither decision starts inference. The current Studio owner role is recorded using the existing shared Studio credential. There is no per-person identity in Studio.
- `user-` names, native parsing and a Markdown-only input keep this path away from bundled Skills and tool permissions. Revision proposals carry the previously approved revision ID and hash. A stale parent cannot be made active. Same-case reuse, one proposal per turn, up to six active Skills and the existing execution slots bound this version. A revision also needs an available workspace slot. When revising, name the approved Skill in the feedback and review the new hash.
- Keep user feedback general. The review requires the owner to exclude case-specific and confidential facts. This safeguard relies on source isolation, case scope and human review. It does not certify Markdown as de-identified for broader sharing.

Mira uses the pinned native Workspace Skill source. The Apache-2.0 Skill Creator was reviewed as a reference for concise instructions and scope. No upstream content or scripts are bundled for this workflow. [Cloudflare Workspace Skill source](https://developers.cloudflare.com/agents/skills/sources/computer/) · [Skill Creator license](https://github.com/openai/skills/blob/main/skills/.system/skill-creator/LICENSE.txt)
