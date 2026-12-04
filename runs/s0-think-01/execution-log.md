# S0 execution log

## Pre-deploy checks (2026-12-02)

- Fixtures 16 of 16 OK. Code unchanged since `37787f6`; working tree clean.
- Starting deployment: echo `c1aeb6f7`.

## Envelope A deployed

- **Version:** `926ded61-5357-43bd-9786-15b335e46cc5`, experiment `s0-think-a`, cap $0.30.
- **Verified from the deployed status:**

  | Setting | Value |
  | --- | --- |
  | Model | `openai/gpt-6-luna` |
  | Profile | extended: 24 steps, 16 original reads, 80,000 estimated input tokens per call, 240 s |
  | Requests and budget | 2 requests; $0.10 reservation each; $0.30 per case |
  | Runtime and paid execution | runtime echo, paid execution off |
  | Document production | off |
  | Originals | on |
  | Tools | `ls`, `find`, `grep`, `read`, `activate_skill`, `read_skill_resource`, `buildWorkbook`, `readDocument` |
- S0-A upload check: 16/16 names, roles and SHA-256 OK (recorded, downloaded, fixture manifest).

## Envelope A executed

- Case `case-aa339633-4096-45b9-9980-ddc78d392f40` (S0-A).
- Two turns answered, $0.002879 in total, settled in both ledgers; no container was left live.
- Echo restored at `ce2521d8`, verified.
- Assessment: `a-assessment.md`.

## Envelope B deployed

- Version `34055e47-dafd-4b3a-8b16-fe221ad79f54`, experiment `s0-think-b`, cap $0.30.
- Verified as identical to envelope A: same model, extended profile, limits and 8 tools; document production off, paid execution off, originals on.
- S0-B upload check: case-86027c24-b054-42fe-a7cb-b9806d83f5c4, 16/16 names, roles and SHA-256 OK; 0 runs.

## Envelope B executed

- Case `case-86027c24-b054-42fe-a7cb-b9806d83f5c4` (S0-B).
- Two turns answered, $0.003526 in total, settled in both ledgers; no container was left live.
- Echo restored at `ad7915fe`, verified.
- Assessment: `b-assessment.md`.

## Envelope C deployed

- Version `b249e22a-b2c4-414e-a461-2da5d5a03009`, experiment `s0-think-c`, cap $0.30.
- Verified as identical to envelopes A and B: same model, profile, limits and tools; document production off, paid execution off.
- S0-C upload check: case-974e35e0-e02b-4311-9aaa-84aefcfb2a09, 16/16 names, roles and SHA-256 OK; 0 runs.

## Envelope C executed

- Case `case-974e35e0-e02b-4311-9aaa-84aefcfb2a09` (S0-C).
- Two turns answered, $0.005019 in total, settled in both ledgers; no container was left live.
- Echo restored at `e89a5f0e`, verified.
- Assessment: `c-assessment.md`.

## S0 complete

- Six turns, all answered. Total spend $0.011424 (estimated), well under the $0.90 authorized.
- No refusals, retries or limit hits.
- Final state: echo `e89a5f0e`, Think off, paid execution off.
