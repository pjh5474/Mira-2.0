# Session handoff

## Baseline and deployment

- **Originals baseline** The owner-approved local milestone is `9ed9f9901c8d283bf596014487286e8de02f5e73`. The HTTP diagnostic correction is `2006514970b7e9ff2e93c95f1112cd27d5f22731`. The prebuilt reader is implemented at `9a775a2`, the Linux process status correction at `c619b7c`, and the deployed image pin at `75f9f2259222ccfd1d3afc91e7714b0839ede958`.
- **Latest verified deployment** `mira-dev` is restored to echo version `80e8d83d-f4bb-4f61-8434-65b8a01421da`, verified twice after SIM-DAL recovery. Think, workspace, originals, Timeline and paid Claude are disabled. Recovery ran at live version `dbd27f5a-b277-4265-a25e-1fbdc62bfa9f` on implementation `8904b96dbba067261f4cc28d125454fe4349ee7b` with image digest `sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee`. The passed image diagnostic and historical snapshot failure remain under `runs/sim-dal-originals-01/`.
- **Gateway** Use the standing owner attestation. Reopen it only on concrete evidence of a configuration change, credential failure or provider routing mismatch. The known management API HTTP 403 and missing per-call credential metadata require no action. [Standing attestation](development.md#standing-mira-dev-ai-gateway-attestation)

## Milestones and evidence

| Milestone | Status and evidence |
|---|---|
| Independent E1-L | **Official FAIL**, 16/18 lookup correctness against the 90% gate. Confidential materials remain with the owner. [E1-L result](experiments/e1l-results.md) |
| First live Think Timeline | **Official FAIL**. Think read four sources and staged an XLSX. The final continuation was refused before dispatch at the estimated input limit. Both ledgers settled. The unchanged workbook was recovered from private R2 and is preserved under `runs/timeline-demo-01/`. [Result](experiments/think-timeline-first-live-results.md) · [Hashes](experiments/think-timeline-first-live-evidence.sha256) |
| Timeline engineering confirmation | **PASS** on the same frozen synthetic task. Final reply and authenticated XLSX delivery are Cloudflare runtime verified, with paired settlement and echo restoration. Originals are under `runs/timeline-demo-02/`. [Result](experiments/think-timeline-engineering-confirmation.md) · [Hashes](experiments/think-timeline-engineering-confirmation.sha256) |
| Interactive Studio | Implemented at `584ded9` and remediated at `910c6d5`. The owner confirmed all eight items on the local usability checklist before the live test. [Local procedure and reliability checks](experiments/clinical-workspace-owner-test.md) |
| SIM-HARBOR owner test | Two owner-submitted Studio turns are Cloudflare runtime verified and paid model verified using prepared readings. All eleven workbook evidence quotations matched the registered representations. Both ledgers settled known usage, and an authenticated download after echo matched the original workbook hash. Original replies, tracker and operational records are under `runs/workspace-owner-01/`. [Closure and artifact links](experiments/clinical-workspace-owner-test-results.md) · [Hashes](experiments/clinical-workspace-owner-test-evidence.sha256) |
| SIM-DAL original-document access | **Local owner PASS, image preflight PASS, live workflow FAIL.** Actual source reading was Cloudflare runtime verified in both owner runs and Luna usage was paid model verified. The identical readiness prompt was admitted twice. Each run performed eight successful reads, stopped at the ten-step limit and left no reply or workbook. Both ledgers settled $0.001817 total estimated model spend and both readers terminated. Full allocations account for all 484 seconds under the synthetic policy. [Live result](experiments/sim-dal-first-live-results.md) · [Evidence hashes](experiments/sim-dal-first-live-evidence.sha256) |
| SIM-DAL engineering recovery | **Overall acceptance FAIL.** The readiness brief passed. Direct original-document access and authenticated tracker delivery were Cloudflare runtime verified, and Luna usage was paid model verified. The tracker omitted the required typed target date. Both ledgers settled $0.003973 total estimated model spend and both readers terminated. Full allocations account for 242 seconds under the synthetic policy. [Recovery result](experiments/sim-dal-recovery-results.md) · [Evidence hashes](experiments/sim-dal-recovery-evidence.sha256) |

The Timeline confirmation and SIM-HARBOR owner test establish the behavior of those bounded live workflows. Independent clinical quality on unseen tasks remains open. Preserve the original E1, E1-L, E2, E3, Timeline and Studio evidence. The git-ignored `runs/` files transfer byte-for-byte, including the Gate 2 hash list. Preserve the `gate2-baseline` tag and the review files. Run `npm run verify:e1-evidence` and `npm run test:e1-preservation` after transferring the evidence. Missing evidence leaves preservation unverified. [E1 evidence manifest](experiments/e1-evidence.sha256) · [E2 conversion results](experiments/e2-conversion-results.md) · [E3 Timeline record](experiments/e3-document-timeline.md)

## Active design and open items

Think with GPT-6-Luna is the working agent. It chooses Skills, discovers evidence and decides how to answer and organize an artifact within the case. The optional Claude Code Harness remains available for specialist workflows. Use mature document tools and appropriately licensed Skills. Keep technical document guidance separate from clinical workflow judgment. The new bounded reader runs existing libraries directly through the case-scoped container boundary without using a second model. [Architecture](architecture.md) · [ADR-26 through ADR-28](decisions.md#adr-26-private-clinical-workspace)

The image diagnostic established real parser execution, Korean source fidelity, startup, reuse and termination. Recovery exercised live retrieval of the original files, persisted replies and an authenticated editable workbook with verified evidence links. Clinical acceptance failed because the requested date was absent from the tracker. Native Office edit-and-save behavior, OCR, complex layout, broader conversation and CRA knowledge, company SOPs and independent clinical evaluation remain open. [Limitations](limitations.md)

## Next session

Both SIM-DAL experiments are closed. Preserve their original failures, replies, source snapshots, accounting records and the unchanged recovery workbook. The next milestone is **Agent-authored Skills**.

1. Start with the pinned native Skill interfaces. Establish a bounded proposal workflow that writes drafts outside every active Skill root. Keep current clinical and technical Skills read-only to the agent. [Draft and promotion design](experiments/think-timeline-demo.md#future-agent-authored-skills)
2. Define owner review and promotion of an identified revision into a scoped, read-only project source. Preserve author, approver, scope, provenance and revision hash. Verify locally that draft text cannot activate itself or override a higher-authority Skill.
3. Carry the missing target date as a candidate Skill example. When an authorized nearby heading can resolve uncertainty about a requested output field, consult it before handing the issue to the CRA. Keep the historical tracker and its result as delivered. [Recovery result](experiments/sim-dal-recovery-results.md#accepted-behavior-and-the-missing-date)

Use a real Python 3 for local checks. Run `npm run test:think-rt` after SDK changes. For setup, the test matrix and porting evidence, see [development](development.md).

## Authorization boundary

Use synthetic data and the existing local setup. Deployments, paid calls, chargeable container work, new resources, dependency installs or changes, and credential changes require separate owner approval. Keep echo defaults, paired accounting, authorization and artifact integrity controls. Do not add automatic retries, put sealed evaluation material in the workspace or push without owner approval. [Shared project rules](../AGENTS.md)
