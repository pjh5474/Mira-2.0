# Session handoff

## Baseline and deployment

- **Originals baseline** The owner-approved local milestone is `9ed9f9901c8d283bf596014487286e8de02f5e73`. The HTTP diagnostic correction is `2006514970b7e9ff2e93c95f1112cd27d5f22731`. The prebuilt reader is implemented at `9a775a2`, the Linux process status correction at `c619b7c`, and the deployed image pin at `75f9f2259222ccfd1d3afc91e7714b0839ede958`.
- **Latest verified deployment** `mira-dev` version `d64836c2-b9c5-41ed-a3e1-57e5ebbefd41` serves the approved Luna originals workspace for `sim-dal-originals-01`. The exact version, digest `sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee` and effective limits were verified twice. Runtime is echo, with paid Claude, Timeline and the diagnostic disarmed. The image diagnostic passed on echo version `1652d782-9916-4f2a-835b-45a8a68bef70`. The historical snapshot failure and echo restoration remain under `runs/sim-dal-originals-01/`.
- **Gateway** Use the standing owner attestation. Reopen it only on concrete evidence of a configuration change, credential failure or provider routing mismatch. The known management API HTTP 403 and missing per-call credential metadata require no action. [Standing attestation](development.md#standing-mira-dev-ai-gateway-attestation)

## Milestones and evidence

| Milestone | Status and evidence |
|---|---|
| Independent E1-L | **Official FAIL**, 16/18 lookup correctness against the 90% gate. Confidential materials remain with the owner. [E1-L result](experiments/e1l-results.md) |
| First live Think Timeline | **Official FAIL**. Think read four sources and staged an XLSX. The final continuation was refused before dispatch at the estimated input limit. Both ledgers settled. The unchanged workbook was recovered from private R2 and is preserved under `runs/timeline-demo-01/`. [Result](experiments/think-timeline-first-live-results.md) · [Hashes](experiments/think-timeline-first-live-evidence.sha256) |
| Timeline engineering confirmation | **PASS** on the same frozen synthetic task. Final reply and authenticated XLSX delivery are Cloudflare runtime verified, with paired settlement and echo restoration. Originals are under `runs/timeline-demo-02/`. [Result](experiments/think-timeline-engineering-confirmation.md) · [Hashes](experiments/think-timeline-engineering-confirmation.sha256) |
| Interactive Studio | Implemented at `584ded9` and remediated at `910c6d5`. The owner confirmed all eight items on the local usability checklist before the live test. [Local procedure and reliability checks](experiments/clinical-workspace-owner-test.md) |
| SIM-HARBOR owner test | Two owner-submitted Studio turns are Cloudflare runtime verified and paid model verified using prepared readings. All eleven workbook evidence quotations matched the registered representations. Both ledgers settled known usage, and an authenticated download after echo matched the original workbook hash. Original replies, tracker and operational records are under `runs/workspace-owner-01/`. [Closure and artifact links](experiments/clinical-workspace-owner-test-results.md) · [Hashes](experiments/clinical-workspace-owner-test-evidence.sha256) |
| SIM-DAL original-document access | **Local owner PASS and image preflight PASS.** Cloudflare runtime verified all five selections across four originals using one no-egress placement, with baked identity, parser privilege reduction, staged hashes and independent termination verified. Initialization was 7.706 seconds and the placement ran 5.757 seconds. Actual billing usage is unknown, with 121 seconds accounted under the approved synthetic policy. Preserve `image-diagnostic-record.json`, `image-placement-and-usage-final.json`, `image-engineering-acceptance.json` and `image-luna-ready.json` under `runs/sim-dal-originals-01/`. Owner-submitted Luna turns and workbook delivery remain open. [Local acceptance and live procedure](experiments/original-document-owner-test.md#local-acceptance) |

The Timeline confirmation and SIM-HARBOR owner test establish the behavior of those bounded live workflows. Independent clinical quality on unseen tasks remains open. Preserve the original E1, E1-L, E2, E3, Timeline and Studio evidence. The git-ignored `runs/` files transfer byte-for-byte, including the Gate 2 hash list. Preserve the `gate2-baseline` tag and the review files. Run `npm run verify:e1-evidence` and `npm run test:e1-preservation` after transferring the evidence. Missing evidence leaves preservation unverified. [E1 evidence manifest](experiments/e1-evidence.sha256) · [E2 conversion results](experiments/e2-conversion-results.md) · [E3 Timeline record](experiments/e3-document-timeline.md)

## Active design and open items

Think with GPT-6-Luna is the working agent. It chooses Skills, discovers evidence and decides how to answer and organize an artifact within the case. The optional Claude Code Harness remains available for specialist workflows. Use mature document tools and appropriately licensed Skills. Keep technical document guidance separate from clinical workflow judgment. The new bounded reader runs existing libraries directly through the case-scoped container boundary without using a second model. [Architecture](architecture.md) · [ADR-26 through ADR-28](decisions.md#adr-26-private-clinical-workspace)

The one-shot image diagnostic established real parser execution, Korean source fidelity, startup, reuse and termination for these synthetic fixtures. Attributed container usage and the Luna owner workflow remain open. Native Office rendering and editing, OCR and complex layout are deferred. Studio carries one eligible prior exchange. Broader conversation and CRA knowledge, company SOPs, Skill authoring and promotion, and wider independent clinical evaluation remain open. [Limitations](limitations.md)

## Next session

The approved SIM-DAL experiment uses the already registered three originals and separate PDF table appendix. The owner approved one image build using existing approved Linux capacity, one push and echo deployment, one diagnostic, and conditional Luna activation for two owner turns. The approved compute plan is 484 instance-seconds including the failed historical allocation. The allowances remain $0.20 in Luna reservations and $0.05 in container compute. [ADR-29](decisions.md#adr-29-prebuilt-document-reader-on-the-existing-container-binding) · [Approved limits](experiments/original-document-owner-test.md#approved-limits-and-synthetic-compute-policy)

1. The owner submits turn 1 in the existing SIM-DAL case. Hold turn 2 until the source-linked reply, both ledger settlements, image placement and termination are verified. Keep F2 without a stored result and G2 blank in the evidence interpretation. The historical and image diagnostics account for 242 of 484 planned seconds, leaving 242 for the two owner turns. [Owner turns](experiments/original-document-owner-test.md#owner-turns-and-acceptance-evidence)
2. After the second owner turn, preserve the original responses, workbook and execution/accounting evidence, restore echo and verify the exact restored version twice. Stop and close intake if a hold condition fails. [Closure procedure](experiments/original-document-owner-test.md#stop-and-restore-echo)

```powershell
npm run typecheck
node --import ./scripts/shim/register.mjs --test scripts/test-original-reader.mjs
npm run test:think-safety
node --test --test-timeout=180000 scripts/think-rt/workspace.test.mjs scripts/think-rt/timeline.test.mjs
node scripts/think-rt/workspace-preview.mjs --originals
```

Use a real Python 3 for local checks. Run `npm run test:think-rt` after SDK changes. For setup, the test matrix and porting evidence, see [development](development.md).

## Authorization boundary

Use synthetic data and the existing local setup. Deployments, paid calls, chargeable container work, new resources, dependency installs or changes, and credential changes require separate owner approval. Keep echo defaults, paired accounting, authorization and artifact integrity controls. Do not add automatic retries, put sealed evaluation material in the workspace or push without owner approval. [Shared project rules](../AGENTS.md)
