# Session handoff

## Baseline and deployment

- **Local implementation baseline** Agent-authored Skills at `6fb8768f0d391e92eccb0e7c8665b1da56fb2fcc`. The original-document access milestone closed at `f6eab8b`. Agent-authored Skills are local only.
- **Latest verified deployment** `mira-dev` was restored to echo version `80e8d83d-f4bb-4f61-8434-65b8a01421da` after recovery. The serving version matched Cloudflare's 100% deployment and two authenticated status checks. Think, workspace, originals, Timeline and paid Claude were disabled, with no active Think experiment. Recovery ran at live version `dbd27f5a-b277-4265-a25e-1fbdc62bfa9f` on `8904b96` with reader digest `sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee`.
- **Gateway** Use the standing owner attestation. Reopen it only on concrete evidence of a configuration change, credential failure or provider routing mismatch. The known management API HTTP 403 and missing per-call credential metadata require no action. [Standing attestation](development.md#standing-mira-dev-ai-gateway-attestation)

## Milestones and evidence

| Milestone | Status and evidence |
|---|---|
| Independent E1-L | **Official FAIL**, 16/18 lookup correctness against the 90% gate. Confidential materials remain with the owner. [E1-L result](experiments/e1l-results.md) |
| First live Think Timeline | **Official FAIL**. Think read four sources and staged an XLSX. The final continuation was refused before dispatch at the estimated input limit. Both ledgers settled. The unchanged workbook was recovered from private R2 and is preserved under `runs/timeline-demo-01/`. [Result](experiments/think-timeline-first-live-results.md) · [Hashes](experiments/think-timeline-first-live-evidence.sha256) |
| Timeline engineering confirmation | **PASS** on the same frozen synthetic task. Final reply and authenticated XLSX delivery are Cloudflare runtime verified, with paired settlement and echo restoration. Originals are under `runs/timeline-demo-02/`. [Result](experiments/think-timeline-engineering-confirmation.md) · [Hashes](experiments/think-timeline-engineering-confirmation.sha256) |
| Interactive Studio | Implemented at `584ded9` and remediated at `910c6d5`. The owner confirmed all eight items on the local usability checklist before the live test. [Local procedure and reliability checks](experiments/clinical-workspace-owner-test.md) |
| SIM-HARBOR owner test | Two owner-submitted Studio turns are Cloudflare runtime verified and paid model verified using prepared readings. All eleven workbook evidence quotations matched the registered representations. Both ledgers settled known usage, and an authenticated download after echo matched the original workbook hash. Original replies, tracker and operational records are under `runs/workspace-owner-01/`. [Closure and artifact links](experiments/clinical-workspace-owner-test-results.md) · [Hashes](experiments/clinical-workspace-owner-test-evidence.sha256) |
| SIM-DAL original-document access | **Milestone complete. Local owner PASS, image preflight PASS, first live workflow FAIL.** The first live test admitted the same readiness prompt twice. Each run performed eight successful reads and stopped at the ten-step limit before a final reply or workbook. Both ledgers settled the same $0.001817 total estimated model spend, both readers terminated and echo was restored. The synthetic policy accounts for all 484 planned instance-seconds, including the two diagnostic allocations. [First live result](experiments/sim-dal-first-live-results.md) · [Evidence hashes](experiments/sim-dal-first-live-evidence.sha256) |
| SIM-DAL engineering recovery | **Turn 1 PASS. Overall acceptance FAIL.** The 16-step, 12-read profile delivered the readiness brief and an authenticated tracker. The agent stopped short of checking the adjacent register header and omitted the required typed target date. Both ledgers settled the same $0.003973 total estimated model spend, both readers terminated and echo was restored. Full allocations account for 242 planned instance-seconds under the synthetic policy. [Recovery result](experiments/sim-dal-recovery-results.md) · [Evidence hashes](experiments/sim-dal-recovery-evidence.sha256) |
| Agent-authored Skills | Implemented at `6fb8768` and locally exercised with the pinned Think SDK and a scripted Responses provider. Ten Studio workspace tests passed, along with typecheck, Responses and mode safety checks, E1 preservation checks and SIM-DAL evidence hashes. Live Luna drafting, natural Skill selection and improvement on a different task remain unverified. [Local verification](development.md#local-verification-and-owner-previews) · [Owner procedure](experiments/agent-authored-skills-owner-test.md) |

These bounded demonstrations establish observed engineering behavior. Independent clinical quality on unseen tasks remains open. Preserve original E1, E1-L, E2, E3, Timeline, Studio and SIM-DAL evidence. Transfer git-ignored `runs/` evidence byte-for-byte and preserve the `gate2-baseline` tag, hash lists and review files. Verify both E1 checks and the applicable manifests after transfer. [E1 evidence manifest](experiments/e1-evidence.sha256) · [E2 conversion results](experiments/e2-conversion-results.md) · [E3 Timeline record](experiments/e3-document-timeline.md)

## Active design and open items

Think with GPT-6-Luna is the primary working agent. It discovers evidence, selects Skills and produces the work product. The optional Claude Code Harness remains available for specialists. Build on authorized project context, clinical and SOP knowledge, reusable tools and owner-reviewed Skills. Demonstrate a practical advantage over using ChatGPT or Claude directly. [Product direction and roadmap](architecture.md#product-direction) · [Shared development principles](../AGENTS.md#principles)

SIM-DAL initially lacked a bounded no-model path to the private reader. The first operator POST rejected a zero-byte request with a body stream before allocation. The corrected POST reached snapshot setup-marker verification and failed before staging. The exact marker failure remains unresolved. The digest-pinned image replaced snapshot initialization for the Think reader and retained the optional specialist harness. Cloudflare runtime verification covered PDF page and table reads, Korean DOCX and XLSX handling, baked toolchain identity, non-root parser privileges, SHA-256 source integrity, container reuse and termination. Recovery also verified authenticated workbook delivery after echo. Actual attributed compute for these placements remains unknown. [Reader decision](decisions.md#adr-29-prebuilt-document-reader-on-the-existing-container-binding) · [Limitations](limitations.md)

Current Skill authoring starts from explicit natural-language feedback. The owner reviews Markdown, case scope and the revision SHA-256. Drafts stay outside native discovery until approval, revisions keep their parent identity and approval grants no runtime permissions. Protected core Skills retain precedence. Company-wide, project-wide and personal knowledge management remain future scope. [Skill layers](architecture.md#skill-layers) · [Owner procedure](experiments/agent-authored-skills-owner-test.md#scope-and-verification)

## Next session

Start with the **Agent-authored Skills local owner demonstration** using the installed Node runtime and the existing checkout.

```powershell
node scripts/think-rt/workspace-preview.mjs --skills
```

1. Create a fresh synthetic case.
2. Enter the example feedback and request a Skill draft.
3. Review the complete Markdown, scope and SHA-256.
4. Approve that exact revision.
5. Upload the new synthetic decision note.
6. Submit the follow-up task with drafting cleared.
7. Verify native Skill activation and the source read in Studio's tool activity. [Prompts and owner procedure](experiments/agent-authored-skills-owner-test.md#run-the-local-studio-preview)

After the owner confirms the scripted workflow, prepare a separately authorized live Luna demonstration on a different task and documents from SIM-DAL. Record drafting and activation separately from actual answer and artifact quality. Use the preserved date omission as an example of a general evidence-discovery lesson. Reopen SIM-DAL or the reader preflight only for a concrete new reason. Follow the [live owner procedure](experiments/agent-authored-skills-owner-test.md#owner-demonstration-with-luna) and the [roadmap](architecture.md#roadmap).

## Authorization boundary

Use synthetic data and the existing local setup. Deployments, paid calls, chargeable container work, new resources, dependency installs or changes, and credential changes require separate owner approval. Keep echo defaults, paired accounting, authorization and artifact integrity controls. Do not add automatic retries, put sealed evaluation material in the workspace or push without owner approval. [Shared project rules](../AGENTS.md)
