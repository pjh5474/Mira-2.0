# Native Think and Agents SDK capability audit

**Audit date:** 2026-12-08. **Tree:** `develop` at `2d812ca`. **Status:** accepted by the owner on 2026-12-10 as a living architectural reference, with adjustments. Corrections from that review are marked "(corrected 2026-12-10)". N1 is implemented under [ADR-81](../decisions/adr-081-native-product-conversation-history.md); N2 and N3 are scoped in [native foundation N1–N3](native-foundation-n1-n3.md). This audit does not itself authorize implementation, a dependency upgrade, a deployment, or a paid model call.

Installed and verified with `npm ls`:

| Package | Declared and installed |
| --- | --- |
| `@cloudflare/think` | 0.24.0 |
| `agents` | 0.34.1 |
| `ai` | 7.0.183 |
| `@ai-sdk/openai` | 4.0.125 |
| `@ai-sdk/provider` | 4.0.39 |
| `@cloudflare/computer` | 0.10.0 |

The authoritative API surface is the installed type declarations, chiefly `node_modules/@cloudflare/think/dist/index-DIQ9oY1t.d.ts` and `node_modules/@cloudflare/think/dist/think.d.ts`, plus `node_modules/agents/package.json` exports. The [Cloudflare Agents documentation index](https://developers.cloudflare.com/agents/llms.txt) was read on the same day. Where a documented feature is not in those declarations or exports, it is marked as a different or newer surface, not as an installed capability. Think remains an experimental harness in the current docs.

Governing records: [ADR-50](../decisions/adr-050-native-capability-first-and-capability-based-architecture.md), [ADR-78](../decisions/adr-078-clinical-intelligence-progressive-integration.md), [ADR-79](../decisions/adr-079-pre-approval-clarification-continuity.md), and the [native context reconciliation](native-think-context-reconciliation.md). This audit places that reconciliation in the full SDK surface. It does not reopen Slices 1–3, the Judge baseline, or the security remediation.

## How to read the status

1. Native capability actively used.
2. Native capability partially used.
3. Native capability available but unused.
4. Native capability deliberately restricted.
5. Native capability potentially duplicated by custom implementation.
6. Native capability available only in a different SDK version.
7. Not applicable to Mira.
8. Insufficient evidence.

"Unused" is not the same as "defaulted." Think enables session persistence, hydration, read-time truncation, workspace storage, Skills catalog refresh, chat recovery fibers, and message queueing unless Mira overrides them. A row below says which of those is inherited.

Disposition words used later: **Keep**, **Adopt now**, **Simplify**, **Enable after verification**, **Evaluate later**, **Leave disabled**.

## 1–3. Inventory, installed availability, and Mira use

### A. Session, context, and memory

Think 0.24.0 splits storage policy from prompt policy.

- `configureSession(session)` runs once in `onStart`. It is the place for `onCompaction`, `compactAfter`, and `onCompactionError`. `withContext()` and `withCachedPrompt()` still exist and are deprecated. The frozen system prompt is persisted by default; `withCachedPrompt()` without a custom store is a no-op.
- `configureContext()` returns prompt blocks. A block with no provider is stored in the agent's SQLite. A writable provider exposes `set_context` to the model. Read-only providers do not. After startup, `this.context` can add, remove, and refresh blocks, and `this.context.reminder()` supplies the turn reminder.
- `ThinkSession` wraps `agents/sessions`. Installed reads: `history`, `historyBatches`, `getHistory`, `getRecentHistory`, `getMessage`, `getLatestLeaf`, `getBranches`, `search`. Writes: `appendMessage`, `updateMessage`, `upsertMessage`, `importMessage`, `deleteMessages`, `clearMessages`. Compaction: `addCompaction`, `getCompactions`, `compact`. Search takes a query and a limit. It is storage search, not model retrieval.

| Capability | Installed API | Mira | Status |
| --- | --- | --- | --- |
| Durable agent identity | `Agent` / `getByName`. Product uses `env.ProjectAgent.getByName(caseId)`. | One Durable Object per conversation case. | 1 |
| Session identity | Default session key is empty inside that object. `new ThinkSession(this.sessions.session(), …)` at startup. | Product does not select another session per turn. | 1 |
| Message persistence and hydration | Session append plus `this.messages`. `hydrationByteBudget` defaults to 32 MiB and never deletes storage. | Inherited. Product also keeps its own request, usage, and acknowledgement rows. | 2 |
| Native history selection | `_assembleModelMessages` reads the active path, repairs the provider transcript, and truncates at read time. Recent full-fidelity window is 4 messages (`MODEL_RECENT_WINDOW`). `truncationStep` defaults to 8, so the full-fidelity span grows up to 11 messages between cuts. | Document turns replace this with `messages: tools.messages` in `beforeTurn`. Since N1, Product reads that text from the canonical session (`historyBatches`, leaf path, overlays applied), admits only booked-request messages, and applies native `truncateOlderMessages` and `convertToModelMessages`. `_assembleModelMessages` itself stays bypassed: it is private and has no eligibility hook. (corrected 2026-12-10) | 2 for Product; 5 for Studio |
| Read-time truncation | Default, non-destructive. `truncationStep = Infinity` turns it off. | Bypassed on document turns because the override never passes the assembled history. Still applies to any turn that does not override `messages`. | 4 on document turns |
| Automatic and explicit compaction | `onCompaction` + `compactAfter`, or `session.compact()`. Non-destructive: summaries are overlays. `contextOverflow.reactive` / `.proactive` are off unless set. `defaultContextOverflowClassifier` is opt-in. | `configureSession` and `contextOverflow` are left at defaults, so no compactor runs. Since 2026-12-10 (ADR-82): `onCompaction` only, with an explicit threshold-triggered `session.compact()` inside the booked, metered turn; `compactAfter` and overflow recovery stay off. | 1 for the overlay store; 2 for Mira's eligibility check of overlays |
| Context-overflow recovery | Requires a compactor and `classifyChatError`. A reactive retry reruns the turn. | Unset. An overflow ends through Mira's terminal recovery copy. | 4 |
| Full-text session search | `session.search(query, { limit })`: FTS5 over every text part of every message, failed turns included. Storage search only. The model-accessible native route is a context block with a `search()` provider, for which Think adds `search_context`. (corrected 2026-12-10) | Since 2026-12-10 (ADR-82): a search-only `conversation_search` block whose provider filters native hits to admitted messages. `search_context` is re-declared with a strict schema for the request check. | 1, with a 2 filter |
| Context blocks and providers | `configureContext`, `this.context.*`. | Not overridden. The document path appends its own reminder string onto `instructions` and also calls `this.context.reminder()`. | 3 for blocks; 2 for the default reminder |
| Writable agent memory | A block without a read-only provider. The model gets `set_context`. The default SQLite provider writes immediately, even from a turn that later fails. | Since 2026-12-10 (ADR-83): one 1,500-token `working_memory` block, `whenChanged: "remind"`, provider publishing only writes of eligible turns. `set_context` is re-declared with a strict schema. | 1, with a 2 publication rule |
| Cached system prompt | Frozen prompt is stored automatically. | `getSystemPrompt()` returns Mira instructions. `beforeTurn` then string-replaces them. `skipCache: true` is set on the Gateway model. | 4 for provider cache; 2 for Think's own frozen prompt |
| Branching and regeneration | Session tree, `getBranches`, regeneration that answers the parent and omits the sibling. | Not exposed in Product. | 3 |
| Isolation, deletion, export | Separate object names isolate sessions. `clearMessages` / `deleteMessages` exist. | Isolation is the case object plus Product authorization. There is no product export of the raw Think transcript as the clinical record. | 2 |
| External session storage | Sessions live in the Durable Object. Docs also describe other harness stores. | Mira's clinical record is the case ledger, R2 artifacts, and Product rows. | 7 as a replacement for the DO session |

The four-message native window is not Mira's four-exchange clarification window. They count different units. [Reconciliation](native-think-context-reconciliation.md) remains the detailed record of the override.

### B. Model and agent intelligence

| Capability | Installed API | Mira | Status |
| --- | --- | --- | --- |
| Model configuration | `getModel()`, `resolveModel()`, string slugs or a `LanguageModel`. `createAI` from `agents/models/ai-sdk`. | `ProjectAgent.getModel()` returns a Workers AI id or a Gateway Responses model. The binding is `getAIBinding()`, not `env.AI`. | 1 |
| Provider routing | Gateway options via `createAI({ binding, id, skipCache, byokAlias })`. | Unified Billing or BYOK follows ADR-74 / ADR-77. Payload logging header is forced off. | 1 |
| System prompt | `getSystemPrompt()` is first, then context blocks, Skills, and extensions. | Overridden, then replaced again per task inside `beforeTurn`. The default workspace-file invitation line is stripped. | 2 |
| Agentic tool loop | `streamText` inside Think. `maxSteps` defaults to 10. | Document and ordinary turns set `maxSteps` from `THINK_PROFILE` (5), `TIMELINE_PROFILE` (10), or the workspace profile. | 1, with a lower cap |
| Dynamic configuration | `beforeTurn` and `beforeStep` may change model, tools, messages, and provider options. | Both hooks are overridden. | 1 as the extension point; 5 where they replace history |
| Agent Skills | `getSkills()`: `skills.manifest`, `skills.workspace`, `skills.r2`. Catalog reloads each turn. First source wins. | Code manifests plus, when the workspace flag is on, approved revisions from `CaseLedger.skillRevisions()`. `activate_skill` is on the ordinary allowlist. | 1 |
| On-demand skill activation and resources | Native skill tools and workspace files. | Used for clinical and document skills. Drafting uses a custom `proposeSkill` tool instead of letting the model write the skill tree freely. | 2 |
| Skill script execution | `getSkillScriptRunner()`, marked experimental in the installed types. | Not overridden. Shell execution is not enabled on the Think workspace. | 4 |
| Gateway response caching | AI Gateway can replay a stored response when `skipCache` is false. | `skipCache: true` under the standing Gateway attestation. (corrected 2026-12-10: separated from provider prompt caching) | 4 |
| Provider prompt caching | Provider-side prefix reuse, independent of the Gateway cache. Stepped truncation and the frozen prompt keep the prefix stable. | Not disabled by `skipCache`. Usage records the provider's cached input tokens (`cachedTok`). N1 keeps history chronological and truncation stepped, so the prefix changes only when exchanges drop or a step cuts. | 2 |
| Tool discovery | `getTools()`, `activeTools`, MCP auto-merge when `includeMcpTools` is true (the default). | Explicit allowlists: `ACTIVE_TOOLS`, `TIMELINE_TOOLS`, `workspaceTools(...)`. No MCP servers are connected, so the default merge adds nothing. | 4 |

`THINK_PROFILE.maxRetries` is 0. Think forwards that to the AI SDK call. There is no hidden model retry on the ordinary profile.

### C. Workspace and tools

Think's `workspace` defaults to a `@cloudflare/computer` `Workspace` on the Durable Object, with no execution backends. File tools are not all mounted until a turn asks for them. `fetchTools` defaults to `false`. `createExecuteTool` / Code Mode is a separate import from `@cloudflare/think/tools/execute`. Browser and sandbox tools are separate exports and are not constructed by `ProjectAgent`.

| Capability | Installed API | Mira | Status |
| --- | --- | --- | --- |
| Workspace files | `this.workspace`. Host methods `_hostReadFile`, `_hostWriteFile`, `_hostListFiles`. | Document turns call `createAITools({ workspace, root: timelineRoot(runId), readonly: true, read: { maxLines: 120, maxBytes: 6500 } })` from `@cloudflare/computer`. | 2 |
| Read, write, edit, search, shell | Computer AI SDK tools. Shell needs a backend. | Readonly read tools for originals. Write, edit, and shell are not on the document allowlist. Ordinary turns do not advertise the workspace invitation. | 4 |
| Custom tools | `getTools()`. | `listCaseFiles`. Document turns add workbook and Product tools in `#documentTools`. | 1 |
| Extensions | `getExtensions()` plus `extensionLoader`. | Not set. | 3 |
| MCP client | `includeMcpTools`, `this.mcp`, `agents/mcp/client`. | No server is added. | 3 |
| Code Mode | `@cloudflare/think/tools/execute`, `this.codemode`. | Not constructed. | 3 |
| Sandbox and browser | `@cloudflare/think/tools/sandbox`, `@cloudflare/think/tools/browser`. | Not constructed. Document execution uses `agents/harness/container` on `DocumentAgent`, which is a different runtime from Think's workspace. | 7 for Think; the container harness is the Writer and Judge path |

The container harness is already the native execution environment ADR-50 selected for document creation and review. Replacing it with Think's shell or Code Mode would be a second execution stack.

### D. Interactive intelligence

| Capability | Installed API | Mira | Status |
| --- | --- | --- | --- |
| Native chat turn | `chat()`, persisted user message, streaming loop. | Server-side. Product enters through HTTP `/ask`, which calls `submitMessages`. | 2 |
| Client tools | Think can leave tools without `execute` for the browser. | Not used. Tools run on the server. | 7 for the current Product UI |
| Human-in-the-loop actions | `action()`, `getActions()`, approval descriptor, `authorizeTurn`, `authorizeAction`. | `startUtility` is an action with `approvalSummary`, an idempotency key, and `authorizeAction`. Product document approval is a separate Product contract, not a Think action. | 2 |
| Durable pause and continuation | Action pause, then a later turn resumes. Chat recovery fibers also continue a stalled stream. | Utility approval uses the action. Document approval is the Product proposal and execution digest. `chatRecovery` is narrowed so an interrupted Think turn is not silently rerun. | 2 for utilities; 4 for automatic chat continuation |
| Idempotency | Action `idempotencyKey` and the action ledger. `submitMessages({ idempotencyKey, submissionId })`. | Both are used. Utility keys hash the normalized inputs. Ask keys bind the booked request. | 1 |
| Structured user interaction | Schemas on tools and actions. Channels can carry richer client interactions. | Clarification is ordinary user text plus the proposal card. No Think client-tool questionnaire. | 2 |

Against [ADR-79](../decisions/adr-079-pre-approval-clarification-continuity.md) and the accepted clarification design: the native session already holds the whole clarification. The model-facing limit is Mira's eligibility projection (up to four settled exchanges and 12,000 characters before the first approvable proposal, then the older one-exchange rule) and the reuse of `REPLY_PREVIEW_CHARS` (4000) as prompt text. Native Actions are the right shape for a utility that must pause. They are the wrong shape for a clinical approval, which must bind an exact proposal digest. Interview-style questioning does not need a new interaction runtime. It needs the same booked turn, with eligible prior text taken from the native session instead of from the UI preview.

### E. Specialist collaboration

Installed on `Agent` in agents 0.34.1: `subAgent(cls, name)` (marked `@deprecated` in favor of `this.dynamicAgents.get()`; corrected 2026-12-10), `abortSubAgent`, `deleteSubAgent`, and the agent-as-tool path `runAgentTool(cls, { input, signal, detached?, eventDelivery? })`, `agentTool(...)`, `cancelAgentTool`, `onAgentToolStart` / `onAgentToolFinish` and `maxConcurrentAgentTools`. `subAgent` / `dynamicAgents` return an RPC stub to a child facet. `runAgentTool` runs a chat-capable child turn on such a facet, with run identity, events and recovery. The Slice 4 adapter uses `runAgentTool`. Think also documents child `chat()`, joined and detached turns, and agent-as-tool streaming. A child is a separate Durable Object with its own session. Hooks around delegation exist on the agent-tool path in `agents/chat` (progress, cancellation, recovery classification). Mira's workerd probe already required an explicit parent-request identity because a child does not inherit the parent's authorization. Implemented offline under [ADR-84](../decisions/adr-084-joined-procedural-specialist.md) (2026-12-10): `runAgentTool` with a durable parent grant, child inference and reads mediated by the parent. Two installed-SDK findings: the child resolves its root by constructor name (`ctx.exports[name]`), and the SDK's own `set_context` / `search_context` schemas lack `additionalProperties: false`, so Mira re-declares them strictly.

| Capability | Installed | Mira | Status |
| --- | --- | --- | --- |
| Sub-agent RPC and agent-as-tool | `subAgent`, Think child `chat` / agent tools. | Not on the Product path. The bounded adapter is proposed and not approved for implementation. | 3 |
| Joined versus detached, independent context | Child storage is separate. The parent chooses what to pass. | The proposed adapter passes a bounded question and a per-run evidence lease. The parent transcript must not become an implicit child capability. | 8 until that adapter is exercised on the real Reader |
| Parallel delegation, progress, cancellation | Supported by the SDK primitives. | Not used. | 3 |
| Parent and child execution boundary | Separate objects, separate sessions, separate meters unless the app shares a binding. | Must stay separate. A child call still has to pass `getAIBinding()` or it is an unmetered side path. | 4 until the meter is proven |

### F. Autonomous and long-running execution

| Capability | Installed API | Mira | Status |
| --- | --- | --- | --- |
| One-shot and recurring schedules | `Agent.schedule`, `scheduleEvery`, cron. Timezone-aware Think DSL: `getScheduledTasks()`, `ThinkWallClockSchedule`, `getScheduledTasksScope`. | Not overridden. Nothing is scheduled. | 3 |
| Programmatic submissions | `submitMessages` is durable, idempotent, inspectable, and cancellable. `saveMessages` and `continueLastTurn` exist. | `ProjectAgent` books a request, then `submitMessages`. This is the Product and Studio entry. | 1 |
| Autonomous turns | A schedule or `saveMessages` can start a turn without a user message. | No such caller. | 3 |
| Durable fibers | Chat turns run in `runFiber` (`CHAT_FIBER_NAME`). `this.stash()` is available during the turn. | Inherited for the chat fiber. Recovery policy is then tightened. | 2 |
| Built-in queue | `Agent.queue()` and Think `messageConcurrency`, default `"queue"`. | Inherited. Mira does not replace the queue. | 1 as the SDK default |
| Workflows | `ThinkWorkflow` / `step.prompt()` from `@cloudflare/think/workflows`. `AgentWorkflow` from `agents/workflows`. | Not registered. | 3 |
| Event-driven execution | Webhooks, messengers, email routing. | Not registered on Think. | 3 |

ADR-50 already says proactive CRA support is scheduled Think plus project context, with scheduled kept apart from completed, inferred apart from confirmed, and proposed apart from authorized. The installed scheduler is sufficient for that composition. A workflow engine is not required for a daily briefing or a visit-prep reminder.

### G. Communication and product UX

| Capability | Installed | Mira | Status |
| --- | --- | --- | --- |
| WebSocket chat and resumable streams | `AIChatAgent` / Think streaming, `agents/client`, `agents/react`. | The server runtime streams inside the Durable Object. The Product UI polls `/ask/request-status` and history over HTTP (`src/product/api.ts`). | 2 on the server; 3 for the client SDK |
| State sync | `setState` and `useAgent`. | Product state is the case and conversation API, not Think `setState`. | 3 |
| HTTP and SSE | `onRequest`, route helpers. | Product and Studio HTTP adapters. | 1 as the product surface |
| Channels and messengers | `getChannels`, `getMessengers`, Telegram export. | Not configured. Implicit web channel only. | 3 |
| Email, webhooks, push | `agents/email`, `agents/experimental/channels/*`, webhook and push docs. | Not connected to Think. | 3 |

Replacing Product polling with `useAgent` would be a frontend migration. It does not fix context quality. It stays out of the current milestone.

### H. Reliability and observability

| Capability | Installed | Mira | Status |
| --- | --- | --- | --- |
| Chat recovery | `chatRecovery = true` by default, evaluated before `onStart`. Stream-stall watchdog and interrupted-tool repair are in the Think recovery docs and in `agents/chat`. | Class field: `maxAttempts: 1`, `maxInterruptedAttempts: 1`, `shouldKeepRecovering: () => false`, terminal text "The request was interrupted and was not retried." | 4 |
| SDK `maxRetries` | Per-turn `TurnConfig.maxRetries`. | Set to 0 on Think profiles. | 4 |
| Cancellation | `cancelSubmission`, abort signals, `activeTurn`. | Booked-request cancellation and the document-turn checks in `#checkDocumentTurn`. | 1 |
| Message concurrency | Default `"queue"`. | Inherited. | 1 |
| Lifecycle hooks | `beforeTurn`, `beforeStep`, `beforeToolCall`, `afterToolCall`, `onStepEnd`, `onChunk`, `onChatResponse`, `onChatError`. | (corrected 2026-12-10) `beforeTurn` sets profile, tools and eligible history. `beforeStep` rewrites invalid workbook tool errors and clears tools on the last workspace step. `beforeToolCall` registers in-flight source inspections. `afterToolCall` records tool activity and finishes inspections. `onChatResponse` finalizes and settles the bound request. `onChatError` finalizes it as an error. `authorizeAction` validates `startUtility`. `onStepEnd`, `onChunk` and `authorizeTurn` are not overridden. | 1 |
| Tracing and diagnostics | `storeMessages`, `storeTools`, `agents/observability`, diagnostics channels. OTel is a dependency of `agents`. | No subscriber in Mira. Gateway payload logging is explicitly off. | 4 for payload traces; 8 for whether Workers traces already emit chat spans in deployment |
| Execution records | Think submissions and the action ledger. | Mira SQL for requests, calls, usage, acknowledgements, and artifacts. Usage comes from the provider terminal event. Missing usage is unknown spend. | 1 for Mira's ledger; 2 for Think submissions |
| On-start degradation | `getOnStartDegradations()` after a failed hydration or similar. | Not surfaced in Product status. | 3 |

### I. Adjacent Cloudflare products

These are not turned on by extending `Think`.

| Product | Relation to the installed SDK | Mira today | Disposition |
| --- | --- | --- | --- |
| AI Gateway | `createAI` can target a gateway id. | Think and Writer use the company gateways decided in ADR-74 and ADR-77. Cache and payload logging stay off. | Keep |
| AI Search | Documented agent tool. Not imported. | Case evidence is authorized originals, not a search index. | Leave disabled |
| MCP | `agents/mcp` client and server, including a deprecated `McpAgent`. | No clinical MCP server. | Leave disabled |
| Code Mode | Package export and Think tool. | Would bypass the tool allowlist and the approval digest unless every call is wrapped. | Leave disabled |
| Containers and Sandbox | `agents/harness/container` is installed and used. Think sandbox tools are a different API. | Writer, Judge, and Revision use the container harness. The original reader uses the same image family. | Keep the harness |
| Browser Rendering | `agents/browser` is an export. Docs mark browser tools experimental. | No product use. | Leave disabled |
| Workflows | Separate binding and class. | Not in `wrangler` as a Think workflow. | Evaluate later |
| Queues | Cloudflare Queues are a platform binding. The agent FIFO queue is in-process. | Think uses the in-process queue only. | Keep |
| R2 | Platform binding. | `MIRA_FILES` holds artifacts and staged originals. It is not a Think skill source. | Keep |
| Email and event ingress | `agents/email`, experimental channel packages. | IRB Watch and mailbox ingestion are future Institution Data, not a Think messenger. [ADR-59](../decisions/adr-059-irb-watch-integration-direction-and-authentication-provider.md). | Evaluate later |

Pi, Codex, OpenCode, Nanocode, and Claude Code are other harnesses in the docs and, for several of them, in the `agents` 0.34.1 exports (`agents/harness/pi`, `agents/harness/opencode`, `agents/harness/container`). They are not drop-in replacements for `ProjectAgent`. Mira already runs Claude through the container harness.

## 4. What Mira's configuration suppresses

| Mechanism | What the model no longer gets | Why it is there |
| --- | --- | --- |
| `beforeTurn` returns `messages: tools.messages` on timeline and workspace tasks | Native path selection, read-time truncation, and historical tool results. The stored session still has the full transcript. | Introduced with the Timeline workbook (`54705ef`) and extended to Studio (`584ded9`). Tightened by settlement, acknowledgement, and partial-publication checks. ADR-79 added the four-exchange pre-approval window. |
| `#workspaceTurn` preview sliced at `REPLY_PREVIEW_CHARS` | Full assistant text, even when `fullReply()` can read it. | The UI cap was reused as prompt text (`625fbb3`). |
| `activeTools` allowlists | Workspace write, shell, MCP, fetch, Code Mode, and any tool not named for that task. | Clinical scope, blinding, and spend. Ordinary chat must not invite workspace editing. |
| `getModel` / `getAIBinding` | Any call that does not pass the metered binding. | ADR-19 through ADR-21, ADR-46, ADR-74. Unknown usage is never treated as zero. |
| `maxRetries: 0` and `chatRecovery.shouldKeepRecovering: () => false` | AI SDK retries and Think's compact-and-retry or stall continuation. | A retry is a second billed call. The ledger books one request. |
| `skipCache: true` and the logging header | Gateway response cache and stored payloads. | Standing gateway attestation. |
| Readonly `createAITools` and a per-run root | A durable writable Think workspace shared across requests. | Originals are versioned inputs. The run root is `timelineRoot(row.run_id)`. |
| `submitMessages` only after a booked request | `saveMessages` or a schedule that could call the model without a reservation. | Admission is per request. |
| Product status polling | Resumable browser streams and `useAgent` state. | The product contract is HTTP. The server-side Think stream still runs. |
| No `configureContext` memory block | `set_context` and a durable agent-written memory. | No write policy yet distinguishes learned inference from evidence. |

`beforeStep` does not replace history. It redacts one class of workbook schema error and empties `activeTools` on the last workspace step so the model stops calling tools and answers. That is a small, task-specific override. Think's `StepConfig` type is narrower than the object Mira returns; the installed runtime still forwards `messages` and `activeTools`.

## 5. Justified restrictions and unnecessary duplication

**Keep as deliberate restrictions.**

- The metered binding, one booked model, no fallback route, and no automatic retry.
- Tool allowlists, readonly originals, and the refusal to mount shell, browser, fetch, or Code Mode on Think.
- Action authorization and idempotency for `startUtility`.
- Product proposal digests and execution approval, which are stricter than a generic Think approval summary.
- Gateway payload logging off.
- Tenant, project, site, and blinding checks before any prior text or source is reread.
- Writer and Judge remaining on the container harness.

**The custom history selection is only partly justified.**

The eligibility rules are necessary: settled usage, both acknowledgements, live authorization, no raw tool payloads, no unpublished artifacts, no cross-conversation leakage. The implementation that rebuilds those turns from a 4,000-character preview, and that stops at four exchanges even when the booked input budget could hold more, is not required by the SDK. The session already stored the canonical text. Native truncation and the per-call token ceiling already bound the prompt. This is the duplication the reconciliation proposed to replace, and this audit confirms it is still the highest-leverage gap.

**Not duplication.**

- Mira's request ledger is not a second copy of Think's message log. It is the spend, acknowledgement, and artifact record.
- The container harness is not a reimplementation of Think tools. It is the document executor.
- Clarification prompts inside `PRODUCT_INSTRUCTIONS` are clinical policy. They are not a second chat runtime.

## 6. Custom code that can shrink later

Only after the reconciliation's offline checks pass:

- The preview-to-prompt path in `#workspaceTurn` / `REPLY_PREVIEW_CHARS` for model input. The preview stays for display.
- The hand-built prior-exchange transcript inside `#documentTools`, replaced by a projection over `historyBatches({ leafId, newestFirst: true })` that still drops ineligible rows.
- The compatibility fallback that slices the booked native user message to 4,000 characters when `#workspaceRequestText` is missing. The booked request text should be the stored request.

Do not delete `beforeTurn`. It remains the eligibility and allowlist boundary. Native read options do not accept Mira's admission predicate.

Leave these custom pieces in place:

- `getAIBinding` and the dispatch row.
- `getActions` / `authorizeAction` for utilities.
- `beforeStep` workbook error rewrite and the final-step tool clear.
- Skill proposal going through `CaseLedger.proposeSkill` rather than an open workspace write.
- Product HTTP status. It is a client choice, not a broken server capability.

## 7. Product opportunities, without a new backlog

Each item is a composition of an installed capability and a boundary Mira already has. None of them is a commitment.

| Opportunity | Native piece | Boundary that must stay |
| --- | --- | --- |
| Long project conversations and same-task clarification | Session history plus the eligibility projection | Reauthorize sources. Omit unsettled, failed, and out-of-scope turns. Keep the proposal digest exact. |
| Working memory for the current task | One writable context block, or a read-only block Mira itself writes | The block is not evidence. It cannot satisfy a required fact or approve a document. |
| Specialist consultation | Child `chat` or `subAgent` | New object, leased sources, its own booked call, no parent-transcript inheritance. |
| Monitoring Visit Report, follow-up letter, amendment impact, prior-draft revision | Skills and the existing Writer handoff | Think proposes. Writer executes in the container. Humans approve. |
| Visit preparation, readiness, open issues, daily or weekly briefings | `getScheduledTasks` firing `submitMessages` | Output is advisory. It does not complete an obligation or send mail. A schedule needs its own reservation cap. |
| IRB Watch, EDC, mailbox, calendar | A future ingress that calls `submitMessages` or writes a project record | Not a Think email channel until the Institution Data Service exists. External content is untrusted input. |

## 8. Recommendations

| Change | Disposition |
| --- | --- |
| Eligibility projection over native session text, preview kept for UI only | Enable after verification. This is the reconciliation prototype, not a new design. |
| `configureSession` compaction and `contextOverflow` | N2 (owner, 2026-12-10: a core capability). Explicit, threshold-triggered `session.compact()` inside the booked turn, with `onCompaction` only. Leave `compactAfter`, `contextOverflow.proactive` (it rebuilds the head from the raw session mid-turn) and `.reactive` off. [Scope](native-foundation-n1-n3.md#n2-minimum-scope-compaction-and-eligible-session-retrieval) |
| Writable `set_context` memory | N3 (owner, 2026-12-10: a core capability, not to be replaced by read-only context). One bounded, conversation-scoped block, with writes committed only on a settled answered turn. [Scope](native-foundation-n1-n3.md#n3-minimum-scope-writable-working-memory) |
| Specialist child agent | Enable after verification of the existing adapter proposal. Do not add a general delegation framework. |
| `skipCache: true` | Keep until the history prefix is stable, then measure cache safety under the current gateway attestation. |
| Tool allowlists, readonly workspace, no shell, no Code Mode, no MCP, no browser | Leave disabled. |
| Chat recovery reruns and AI SDK retries | Leave disabled. |
| `getScheduledTasks` for an advisory briefing | Evaluate later. One schedule, one reservation, no external send. |
| Product WebSocket client | Evaluate later. Independent of context quality. |
| Think workflows, email messengers, AI Search | Leave disabled. |
| Writer and Judge container harness | Keep. |
| Dependency upgrade to chase newer docs | Leave disabled for this audit. |

### Five highest-value moves for the current milestone

These five are the whole recommendation. They are ordered. Later rows in the table above are explicitly not this milestone.

1. **Run the already specified native-history prototype** in the local real-SDK harness. Join native message ids to the booked request. Admit eligible exchanges from canonical session text. Keep revocation, isolation, unsettled-usage, and exact-approval assertions. Disposition: Enable after verification.
2. **Stop feeding the UI preview to the model** as part of that same change. `REPLY_PREVIEW_CHARS` remains a display cap. `fullReply()` is not a substitute for session text, because it is still a second reconstruction. Disposition: Simplify, inside item 1.
3. **Do not enable compaction or overflow retry in that change.** A compactor is another model call. The prototype must show zero compaction dispatches. Disposition: Leave disabled.
4. **Keep the specialist on the bounded adapter**, with a child session and a leased read, rather than designing sub-agent infrastructure around the SDK's full hook surface. Disposition: Enable after verification, and only if that work is separately approved. It does not block item 1.
5. **Leave scheduling, channels, MCP, Code Mode, and the chat client untouched.** The current milestone gains more from a correct Think prompt than from a new runtime. Disposition: Evaluate later or leave disabled, as in the table.

## 9. Smallest slices

**Slice A, context projection (offline, no paid call).** Implement only the Product pre-approval arm described in the reconciliation. Compare scripted model inputs before and after. Required failures: revoked source, other conversation, unsettled usage, unpublished artifact, raw tool payload, stale execution digest. Required survivals: early clarification, source-version pointer, long reply past 4,000 characters, restart of the same Durable Object.

**Slice B, specialist feasibility (separate approval).** One child object, one synthetic question, one leased fixture, one metered scripted call, cancellation that cannot spend after abort. No parallel fan-out and no shared parent history.

**Not a slice.** Compaction, memory blocks, schedules, and cache re-enablement wait until Slice A has a recorded result. They need their own booking tests and are not implied by Slice A.

## 10. Owner decisions and uncertainties

**Decisions already standing, restated so this audit does not reopen them.**

- Slices 1 and 3 stay as accepted offline behavior until Slice A passes.
- Slice 2, the Judge baseline, and credential remediation stay on their own gates.
- Writer and Judge stay on the container harness.
- No dependency upgrade is part of adopting native history. The needed reads exist in Think 0.24.0.

**Decisions this audit asks the owner to confirm.**

- Approve or defer Slice A. Deferring leaves the preview-based prompt in place on purpose.
- Confirm that specialist work may proceed only as the bounded adapter, not as an open sub-agent feature.
- Confirm that proactive schedules are out of scope until a reservation design exists.

**Technical uncertainties.**

- Workers trace content for Think chat spans was not inspected in a live deployment. Payload logging must stay off either way.
- `beforeStep`'s structural typing is narrower than the object Mira returns. Behavior was taken from the reconciliation and the installed runtime comment in `ProjectAgent`. A Think upgrade could stop forwarding those extra fields.
- Default `includeMcpTools: true` is harmless only while no MCP connection exists. A later connection would inject tools into the turn unless Mira sets the flag false.
- Documentation at `developers.cloudflare.com/agents/llms.txt` describes Lifecycle capabilities, Pi, and Computer skill sources in the present tense. The matching exports exist in agents 0.34.1, but this audit did not execute those packages. Think behavior above was checked against 0.24.0 declarations and the cited `think.js` constants (`MODEL_RECENT_WINDOW = 4`, `MODEL_TRUNCATION_STEP = 8`, default `maxSteps = 10`, `messageConcurrency = "queue"`, `chatRecovery = true`).
- Session search ranking and compaction token estimates were not measured on a clinical transcript.

## Relationship to current work

This document is a map. The native-context reconciliation remains the implementation note for Slice A. The SDK's automatic `compactAfter` stays unconfigured; Mira's threshold compaction is ADR-82. The specialist adapter remains a separate proposal. Nothing here blocks the document-production workstream or the accepted offline slices.
