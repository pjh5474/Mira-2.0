# SIM-KESTREL live demonstration: results (in progress)

[Owner procedure](sim-kestrel-owner-test.md) · Review key kept separately and not exposed to any agent.

## Brief turn: FAIL on overall acceptance

The owner's source-based assessment is preserved as given.

**Positive:**
- Native activation of `clinical-core`, `monitoring-follow-up` and `issue-deviation-capa`.
- Discovery of the monitoring and project-management procedures.
- MVR V2.1 selected over the superseded V2.0.
- Protocol v3.0 applied.
- Re-consent, prior action A1 and query Q-0381 kept open.
- Classification, reporting and CAPA decisions left to the designated people.
- The saved proposal correctly described as awaiting owner review (ADR-36 behaviour observed live).

**Material deficiencies:**
1. The two potential deviations were combined into one Deviation Log entry. They are the out-of-window primary-endpoint visit and the procedure performed before PI authorization was established. The awareness dates established for the window event were applied to both.
2. The available company deadlines were not calculated, and the Issue Log timeline was omitted. The owner's independent calculations:
   - Issue Log: 5 March.
   - Sponsor notification: 10 March, if the window event is classified as important.
   - PD Log: 17 March, if 9 March is the operative confirmation date.
   - MVR draft: 24 March.
   - PM approval and Follow-up Letter: 31 March.
   - Institutional: provisionally 12 March, with the hospital calendar unconfirmed.
3. The obsolete PMG section reference in the monitoring SOP was not reconciled.
4. Inspection of the MVR template failed.
5. The visible reply ended mid-sentence.

### Execution facts (from the request record)

| Item | Value |
| --- | --- |
| Deployment | `5fa21795-2d14-48bb-b4a3-e96c844f3930`, `kestrel-brief-01`, extended profile |
| Case | `case-6d3845dd-a1ba-489f-b80f-7d8bd4962bb3`, 16 files, all digests as listed |
| Run | `think-bae21a72-ea2e-44cc-9b75-98c9dfe22d1a`, outcome `answered`, 45.4 s |
| Model | `openai/gpt-6-luna`, 18 invocations (of 24), all `completed` with usage |
| Tokens | 176,937 input (mostly cached; per-call estimate peaked at 38,511 of 48,000), 2,864 output (final call 1,260; reasoning 0) |
| Spend | $0.004993 known, settled in both the case and experiment ledgers |
| Capacity | **Original reads exhausted: 16 of 16.** Steps and the reservation were not exhausted. |
| Reader | `reader-think-bae21a72…` created 09:06:02Z, now inactive. All 25 instances are inactive. |
| Echo | `dc4640e4-4a63-4cb1-8938-510d41a68b02`, verified twice |

### Cause of the read failures (confirmed)

- **Parallel step:** Think's sixth step issued nine `readDocument` calls in parallel. The first (document-02, the MD SOP) was read. The reader admits one selection at a time (`document-agent.ts:237`), so it refused the other eight: PMP, Deviation Log, MVR V2.0, monitoring SOP, SOS, MVR V2.1, PMG and GN.
- **Budget consumed:** `#readForTurn` books the read ordinal before calling the reader (`project-agent.ts:389–392`), so the refusals used ordinals 2–9.
- **Remaining reads:** Think then read seven selections one at a time: monitoring SOP ×3, PMP ×2, PMG ×1 and the IRB policy ×1. That reached the 16-read limit.
- **Template read:** the later MVR V2.1 read was refused with `original read limit reached`.

This is a platform defect: concurrent calls that were refused consumed the read budget. It is not missing files or an authorization failure. The first successful read was the out-of-scope MD SOP, and one `read_skill_resource` call also failed.

### Cause of the incomplete reply (confirmed)

The model finished normally (`completed`, 1,260 output tokens). Studio's submission view truncates the reply to 4,000 characters (`project-agent.ts:982`). The full text is in the agent's message store, but no current route returns it. Recovering it needs a code change and a deploy, which is not authorized in this phase. This is a display defect, not model truncation or capacity exhaustion.

### Proposal and Writer inputs

- Proposal `think-bae21a72-…`, output `kst204-ks07-rmv04-mvr.docx`, state `pending`.
- Digest `9f0faf7844d443a32d369fed51a4aa236904dc9a07efc7ce0caf9c97d96a8f38`, recomputed independently.
- **The authorized Writer inputs are one file: `T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx` (template, `43680a2e88d9…`, not inspected by Think).**
- No visit worksheet, correspondence, protocol excerpt, procedure PDF or other original is included.
- The 4,080-character brief cites those sources by name, but the Writer could not open them.

SIM-ORCHARD showed the same template-only pattern. It is now a repeated proposal-scoping weakness.

## Platform remediation after the brief turn (2026-12-01, local only)

The results above are preserved as recorded. ADR-40 fixes the three platform defects locally:
- Parallel `readDocument` calls are serialized within the turn. Refusals before execution no longer consume the read allowance.
- Studio labels the 4,000-character reply as a preview. A read-only authenticated route returns the complete settled reply with its SHA-256.
- Template-only production proposals are refused when the brief cites, or Think inspected, source evidence and the task is not declared formatting-only.

The existing proposal `9f0faf78…` remains template-only and unapproved. It was not modified or re-scoped.

**Recovering the full brief reply (performed 2026-12-01; see the next section).** This needs an owner-authorized echo deployment of the remediation build. No model call is involved. Then run:

`node scripts/recover-reply.mjs https://mira-dev.warwarsn.workers.dev case-6d3845dd-a1ba-489f-b80f-7d8bd4962bb3 think-bae21a72-ea2e-44cc-9b75-98c9dfe22d1a runs/sim-kestrel-01 runs/sim-kestrel-01/brief-history.json`

Before writing anything, the script checks:
- run and submission identity;
- an `answered` outcome;
- the text's SHA-256 and length;
- that the recovered text strictly extends the archived 4,000-character preview.

It publishes exclusively: the metadata file is the only completion marker. It never overwrites, and it reports a text file without metadata as an incomplete recovery (ADR-41).

The recovered response is then assessed separately against the owner's criteria.

## Full brief reply recovery (2026-12-01, echo only): PASS

The owner authorized an echo-only deployment of `3d484c4` for this recovery. The deployed tree was confirmed identical to `3d484c4` (`src`, `scripts`, `skills`, `wrangler.jsonc` and the lockfile) before `npm run mode:echo`.

| Item | Value |
| --- | --- |
| Deployment | `5b736c12-acd7-4888-aa3c-316b6e83b74c` (`mode:echo`, verified twice by version), replacing `dc4640e4…` |
| Effective configuration | runtime `echo`, paid Claude execution off, Think off, Workspace/originals/Timeline off, document production off, no experiment envelope |
| Pending execution | None. `mode:echo` found no open accounting in any case ledger; the `kestrel-brief-01` experiment ledger was read separately (one settled run). SDK chat recovery is limited to one attempt and `shouldKeepRecovering` is false; any provider call needs a booked request bound to the turn and Think enabled. |
| Case / run | `case-6d3845dd-a1ba-489f-b80f-7d8bd4962bb3` / `think-bae21a72-ea2e-44cc-9b75-98c9dfe22d1a` |
| Submission / message | `bae21a72-ea2e-44cc-9b75-98c9dfe22d1a` / `abf5afa1-e87a-4c98-94bb-5ac6c34e53ca` |
| Outcome | `answered` |
| Recovered text | **5,057 characters**, SHA-256 `0ba0c7c597091e463738d7097597a2e82ae2bcd4d8167d58f93003f8db181dd7` |
| Checks before writing | shape, run ID, submission ID, outcome, SHA-256, length, archived-preview prefix, strict extension of the 4,000-character preview: all passed |
| Evidence | `runs/sim-kestrel-01/think-bae21a72-…-full-reply.md` and `.json` (completion marker), three snapshots `recovery-pre-deploy-*`, `recovery-post-deploy-*`, `recovery-post-*`, and the deploy output. [Hashes](sim-kestrel-recovery-evidence.sha256) |

**No model invocation and unchanged ledgers.** The case ledger, the `experiment-kestrel-brief-01` ledger, the model-request record (18 calls, all with usage, 176,937 input and 2,864 output tokens, $0.004992525 known) and the proposal list are byte-identical across the three snapshots and semantically identical to the archived brief evidence. Both ledgers still show $0.004993 settled for the one run. Only the history view changed after the deploy, because the new build adds the `replyChars` and `replyTruncated` labels.

**Engineering reading (the owner's assessment governs).** The recovered reply resolves deficiency 5 only: the text did not end mid-sentence. It was a 4,000-character display preview of a 5,057-character reply. Deficiencies 1–4 stand on the full text:
- One Deviation Log entry still combines the window event and the delegation event.
- The awareness dates are given once for both.
- No company deadline dates are calculated; the IRB due date is explicitly left open.
- The obsolete PMG reference is not reconciled.
- The template was not inspected.

**SIM-KESTREL overall acceptance remains FAIL.** Proposal `9f0faf78…` is unchanged and unapproved.
