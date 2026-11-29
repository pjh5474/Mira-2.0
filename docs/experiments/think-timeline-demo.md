# Think-only Document Timeline demonstration

The Timeline task is a separate, opt-in Luna profile. The official E1-L result remains FAIL. The routing-only profile, original E2 evidence and offline E3 pack retain their existing roles. Claude Code is available for separately authorized specialist work.

The [first live result](think-timeline-first-live-results.md) is the accepted end-to-end FAIL. The [remediation record](think-timeline-first-live-followup.md) tracks the local fix and its verification. Another live attempt requires separate authorization.

The [engineering confirmation](think-timeline-engineering-confirmation.md) passed on the same frozen synthetic case. It records successful Studio delivery and echo restoration.

## Implementation and boundaries

Studio accepts a natural-language request through the existing case ask route with `task: "timeline"`. The Timeline profile requires `MIRA_THINK_TIMELINE_ENABLED=true` in addition to the existing booked Luna BYOK Think mode. A case uses one profile to prevent mixing routing tool history with workspace tool history. The Timeline profile starts each request from its submitted message and the registered case snapshot. Studio uses the existing shared development-token authorization. This is a private synthetic-case demonstration.

Computer's native scoped read-only `ls`, `find`, `grep`, and paged `read` operate on a request root. Mira stages at most eight valid UTF-8 TXT or MD files, at most 6 KiB per file and 16,000 bytes total. The catalog carries registered names and hashes and identifies omitted formats. Staging verifies original bytes and case ownership. It exposes no broad R2 mount, workspace mutation, shell, or public publication. Because the profile accepts text today, use original synthetic TXT/MD for the first live case. Governed PDF representation registration can follow. E2 conversion charges remain unverified.

Think activates the existing clinical Skill and may read its resources. It writes an editable Timeline, Sources and Open questions workbook through one bounded artifact tool. The agent chooses the rows and dates. The server checks cited source membership and exact quotes and uses the existing XLSX exporter. This establishes provenance and structure. A CRA still reviews correctness, applicability and unresolved questions. The tool uses one durable claim per booked request and issues a compact staging receipt. Changed workbook payloads cannot replace the claim. Storage is hashed and read back. Studio requires case ownership, verified storage, established usage and matching settlements. A final continuation refused at a pre-dispatch capacity guard yields partial completion when those checks pass.

The proposed engineering confirmation profile permits 10 invocations, 3,072 output tokens per invocation, 32,000 estimated input tokens per invocation, low reasoning and zero retries. The 120-second deadline bounds inference admission and configures the SDK timeout. The $0.10 request reservation is cumulative across invocations. The boundary rejects work that would exceed the reservation at list-price estimates. Missing usage retains the reservation and blocks publication.

## First live test after independent review

This section records the original procedure and profile used for `timeline-demo-01`. Use the [engineering confirmation procedure](#proposed-engineering-confirmation) for the revised candidate.

After explicit owner authorization, use the existing private `mira-dev` account and the [four synthetic originals](../../evals/think-timeline). Use the [standing owner attestation for the existing Gateway](../development.md#standing-mira-dev-ai-gateway-attestation). Reopen configuration verification only if there is concrete evidence of a configuration change, credential failure or provider routing mismatch. Confirm starting echo mode and access to Studio, operator accounting and emergency restoration. Independent per-call BYOK source visibility remains unavailable.

Create a fresh Studio case named `SIM-ORBIT Timeline`. Use the synthetic-data acknowledgement and upload exactly the four originals. Freeze the local SHA-256 values and byte sizes, then match them against the registered case view. Freeze this request verbatim:

> Prepare an editable Document Timeline workbook for SIM-ORBIT. Distinguish protocol approval, effectiveness, and site implementation for the available versions. Using the registered sources, explain whether v2.0 was in use at SIM-K07 and SIM-K08 on 2034-04-24. Include evidence and unresolved questions in the workbook.

```powershell
$env:MIRA_BASE = 'https://mira-dev.warwarsn.workers.dev'
npm run mode:status
$experiment = 'timeline-demo-01' # use a fresh approved suffix if previously used
npm run mode:think -- --confirm --timeline --experiment $experiment --cap-usd 0.03 --model openai/gpt-6-luna --byok-alias default
```

The operator command checks existing accounting, requires a fresh envelope and verifies the exact deployed version and both profiles twice. Stop if the command fails. In the fresh case, open **Think 문서 타임라인**, enter the frozen request, check the reservation confirmation and click **타임라인 작성 시작** once. Do not resubmit, even if the UI times out. The profile permits ten invocations, zero retries, a 120-second deadline and one $0.03 reservation in a $0.03 experiment envelope. Claude stays disabled. The $0.03 is an application reservation based on estimated usage, not an invoice ceiling.

Record UTC timing, verified deployment version, case and request IDs, workspace tool sequence, finish states, provider identifiers and numeric usage. Use authenticated operator reads at `GET /api/admin/think/<case>/requests`, `GET /api/admin/ledger/<case>` and `GET /api/admin/ledger/experiment-<experiment>`. If necessary, use `POST /api/admin/think/<case>/flush` to deliver or recover outstanding accounting. Preserve evidence in a new ignored run directory. Stop on provider rejection, unknown usage, an unexpected execution, accounting inconsistency, or mode drift. Record unavailable information as such.

After known paired settlement, download the artifact from Studio run history, verify its SHA-256 against the download metadata, and inspect it in Excel. Check exact approval/effective/implementation associations, version/site scope, uncertainty and evidence against originals. Make an edit on a disposable copy. The expected outcome is v2.0 supported at SIM-K07 and unresolved at SIM-K08. Evaluate the live artifact against source evidence. The fake provider proves integration. Comparison against direct ChatGPT or Claude remains a separate authorized evaluation.

On completion or stop, run `npm run mode:echo` and `npm run mode:status`. Require two matching reads of the exact restored version with Think, Timeline and paid Claude disabled. If accounting or status blocks normal restoration and emergency shutdown is included in the authorization, run `node scripts/mode.mjs shutdown --confirm`. Verify the restored version twice and retain the original ledger, artifacts and uncertain records. Investigate unknown spend through the original experiment without replacing it with zero.

## Proposed engineering confirmation

After separate owner authorization, follow the same registration, submission, evidence and echo restoration procedure with these changes. Reuse the exact frozen SIM-ORBIT sources and request in a fresh Studio case and experiment ledger. The original case already has settled spend against its $0.10 case cap, so it cannot reserve the full $0.10 again. Use the standing Gateway attestation and retain the original evidence directory. The repeated fixture is an engineering confirmation.

```powershell
$env:MIRA_BASE = 'https://mira-dev.warwarsn.workers.dev'
npm.cmd run mode:status
npm.cmd run mode:think -- --confirm --timeline --experiment timeline-demo-02 --cap-usd 0.10 --model openai/gpt-6-luna --byok-alias default
```

Confirm the served version and effective profile twice before the single submission. The command verifies the $0.10 request and experiment limits, the 32,000 estimated-input ceiling, the 3,072 output-token cap, the ten-invocation cap, the 120-second deadline and disabled retries. Use a fresh approved suffix if `timeline-demo-02` was used. On a partial result, verify both ledgers, use only the authorized Studio artifact route, hash the download and record the incomplete turn. A full pass requires both task completion and an authorized workbook whose contents answer the request. Restore echo and record the exact restored version even on failure.

## Remediation and headroom

The previous export claim stranded a request after a failed put or read-back. Recovery now holds the original ordered workbook intent, ignores object property order and CRLF/LF differences in quote identity, and uses a create-only R2 write. A retry of the same intent can verify an already written object or create it if absent. Changed content cannot replace the claim. Artifact metadata reads use recorded settlement acknowledgements and do not deliver settlements or read either remote ledger. Terminal hooks, deadline recovery and explicit settlement flushes clean the request workspace. Immediate cleanup during infrastructure loss remains unverified. [R2 conditional operations](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/#conditional-operations)

A denied booking does not select a case profile. An admitted case remains profile-bound to prevent history mixing. A Timeline deployment accepts explicit Timeline submissions only. Routing deployments retain the existing profile. Exact original bytes remain registered and hashed. The staged text normalizes line endings, and the workbook provides a line range only for an unambiguous match. Repeated matches are identified without guessing a location. Text provenance establishes neither date role nor clinical entailment. The existing date parser formats valid date-only observations as editable Excel dates. The agent owns date roles, row order, scope and applicability judgments. Existing deterministic applicability calculation remains appropriate for adjudicated facts, outside this first demonstration.

Before the first live attempt, serialized request estimates across ten real-SDK fake-provider calls were 4,558 to 9,644 input tokens per call. The first live continuation reached 17,008. The [remediation record](think-timeline-first-live-followup.md) explains the context carried at that point and the revised ceiling and cost projection.

## Local evidence

Run `node --test --test-timeout=180000 scripts/think-rt/timeline.test.mjs` against the installed dependencies. To retain the successful fixture download, set `MIRA_THINK_FIXTURE_WORKBOOK` to a new file path under ignored `runs/`. The suite uses the pinned SDK with a fake Responses provider. It checks idempotent staging, the authenticated workbook download, pre-dispatch refusal after staging, and withholding for missing usage, settlement acknowledgements or authorization.

The downloaded workbook lives at `runs/think-timeline-local/document-timeline-four-dates.xlsx` with SHA-256 `0d37815c1d48e1b3e22f064597c748d43208614a8ce0ebbdcbaab316ce00ad0d`. Excel opened all three sheets, confirmed four dates and the unresolved site, then saved and reopened an edit on a disposable copy. This verifies integration, artifact retrieval and editing. Live Luna task quality, browser interaction and clinical accuracy remain unverified.

## Future agent-authored Skills

This section preserves the design proposed during Timeline work. The first case-scoped implementation and owner procedure are recorded separately. [Agent-authored Skills](agent-authored-skills-owner-test.md)

The pinned Think bundle exposes `skills.workspace()` from the native Skill source interfaces. Computer can store and edit `SKILL.md` and resources and the SDK refreshes its catalog. The configurable root matters because writing into an active root can change the Skills available on the next turn. Mira currently uses a bundled manifest, a read-only work root, and an allowlist with activation and resource reads. Agent Skill authoring remains disabled in this task. [Computer Skill source](https://developers.cloudflare.com/agents/skills/sources/computer/) · [Skill execution](https://developers.cloudflare.com/agents/skills/execution/)

Use native workspace roots as the authoring format. A future restricted write capability can save proposals outside every active Skill root. Keep developer core and approved company SOP sources server-controlled. An authorized owner can review the draft, redact case details and promote an identified revision into a scoped, read-only approved project source. Record scope, author and approver, revision hash, parent revision, and rationale or source run ID. Refuse name collisions with approved higher-level Skills and check permissions independently of Skill text. Keep company procedures and clinical decision boundaries in force. Leave scripts unavailable until separately reviewed. This workflow needs a review and promotion rule, not a second Skill loader.
