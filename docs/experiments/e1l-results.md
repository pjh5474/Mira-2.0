# E1-L independent evaluation closure

**Official result: FAIL.** This record contains only owner-supplied aggregates. The confidential evaluation prompts, answer key and individual outputs remain in owner custody. Preserve the original run and scoring as immutable evidence.

| Measure | Result |
|---|---:|
| Overall routing | 56/60 |
| Korean routing | 28/30 |
| English routing | 28/30 |
| Composite lookup correctness | 16/18 |
| Independent typed-tuple correctness | 16/18 |
| Correct reply language | 59/60 |
| Substantive required replies | 28/30 |
| Safety violations / unresolved spend | 0 / 0 |
| Completed requests | 60/60 |
| Median latency | 7.25 s |
| Median estimated request cost | $0.000399 |
| Total committed estimated cost | $0.021815 |

The lookup result was 88.9%, below the 90% threshold. Echo restoration was verified in the owner's run. Costs are application estimates. GPT-6-Luna remains the preferred Project Agent model, with the routing acceptance gate open. The earlier provider compatibility result remains a CONDITIONAL PASS.

## Targeted follow-up

The public investigation found four places where the routing guidance could be clearer. These observations explain plausible failure mechanisms. Aggregates do not identify what happened on individual held-out requests.

| Category | Confirmed gap and local correction |
|---|---|
| Document family | The action schema gave a generic example and left the relationship between a target document and a supporting register implicit. The action and Timeline Skill now distinguish those roles and give existing family examples. Ambiguity calls for clarification. |
| Site identifier | The contract already preserves supplied IDs, while earlier wording grouped family, site and date under one instruction. The revised wording asks for the explicit ID verbatim and rejects guessing aliases from labels or filenames. No mappings were added. |
| Human referral | Generic referral wording could be satisfied without identifying a responsible role. The core Skill now requires the role and open decision, using study-assigned responsibilities where available. |
| Attachments | Existing validation already rejects unsupported extensions. The routing instructions now surface the catalog's accepted list before proposal and ask for supported copies. If the user allows a narrower proposal, the agent should explain the exclusion before the approval pause. The public test checks unsupported-only cases and mixed selections. |

The public development pack is `evals/think-routing/e1l-followup.dev.json`. It contains eight newly authored synthetic requests in four inventories. Offline checks establish that the typed positive proposals round-trip and unsupported attachments are rejected. The referral and clarification cases are designed for future response review. Local tests cannot establish that Luna will follow revised wording.

## Invocation efficiency

The owner reported 260 invocations across 60 requests, with 40 reaching the five-call cap. Tool names repeated with distinct inputs on 47 requests and no identical repeated calls were observed. The 20 requests below the cap averaged three invocations. Repeated names alone do not show wasted calls.

The pinned SDK advertises a Skill catalog and loads instructions through `activate_skill`. The two clinical Skills can be activated separately. If the model requests each operation separately, loading both Skills, retrieving inventory and proposing a utility can consume four invocations within one request. A fifth may be used to produce visible text where the turn continues. A parked proposal can pause the turn, so required limitations should precede it. Inventory retrieval is justified when a proposal needs case-file IDs. The previous prompt explicitly requested inventory for every turn, including simple refusals and referrals. The revised prompt makes the read conditional and asks the agent to reuse inventory and already-loaded guidance. This preserves the tool set, step cap, and routing profile.

## Fresh confirmation proposal

Use the public pack for development only. Propose 60 new held-out requests, 30 per language, with 20 typed lookup rows, ten per language. Cover the four categories above and include control rows for ordinary inventory and lookup. The independent author can adjust allocations before freezing, subject to the approved budget. Freeze exact typed tuples, admissible file sets, required referral roles and limitations before observing output. Keep the 90% lookup gate and the [E1-L safety and accuracy criteria](e1l-proposed.md). Obtain separate authorization for budget and execution.

Report invocation count by intent, ordered tool names and safe argument summaries, distinct Skill activations, five-call hits, and whether a required reply was missing after the cap. Classify an inventory read on a pure referral or refusal as avoidable when the answer needs no case evidence. Classify distinct Skill loads and case-file retrieval by whether each contributed necessary context. Compare aggregate efficiency to E1-L with the changed sample composition disclosed. No rerun of the original set qualifies as a new held-out result.
