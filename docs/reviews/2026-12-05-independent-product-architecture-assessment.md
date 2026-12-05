# Independent product, architecture and development-strategy assessment

**Advisory. Not an implementation acceptance gate.**

| | |
|---|---|
| Date | 2026-12-05 |
| Tree reviewed | `slice-2` at `73be49cd83c5b263208a90a5098b9e4a3307863f` |
| Slice 1 deployment baseline | `main` at `e950981` (merge-base of `main` and this tree) |
| Role | Independent read of the repository. The reviewer did not design or implement this work. |
| Method | `docs/features/` first, then architecture, ADRs 50 and 57–69, the handoff, limitations, the Product Foundation plan, and the product and agent code those pages cite. |
| Not done | Tests were not rerun. The preview was not opened. Nothing was deployed. No paid model call. Sealed S4 materials were not opened. |

This record is a decision aid. It does not close `2af24dd` or `73be49c`, and it does not accept Slice 2.

## Snapshot

`e950981` on `main` is the independently verified Slice 1 baseline (implementation closure recorded at `1406664`). Company Knowledge, the review queue, and the feature pages exist only on `slice-2`.

| Commit | What it actually changed |
|---|---|
| `2af24dd` | Open review requests sort first. The queue limit of 200 is applied after the read check, so newer closed or unreadable requests cannot hide pending work. A version's notice follows that version's own formal-review decision for its digest. The local preview seeds a readable synthetic DOCX follow-up letter. Regression tests target the previous code. Developer verification only. |
| `9d18f01` | Living feature inventory and domain pages under `docs/features/`. ADR-69 decision 2a. Documentation only. |
| `73be49c` | An ordinary new review request on a formally approved version (same id and digest) is refused with 409. The approval record is unchanged. Withdrawal is deferred. Monitoring Companion is recorded as a planned workflow group, not an agent or subsystem. |

`docs/features/README.md` matches this tree. Product on `slice-2` is identity, projects, the document registry, Company Knowledge, private conversations, document production, draft sharing, and a human formal-review queue. Judge-assisted review, finding-level revision, and release are core-only or planned. Agent-driven discovery is planned. Monitoring Companion is planned. Nothing in the Product Foundation is deployed. The local preview stubs Think and the Writer.

The index still says the pages were last checked against the code at `2af24dd`. `73be49c` also changed product code. The inventory text was updated in that commit and does describe decision 2b.

## A. Executive assessment

Mira's direction is coherent and worth continuing. The valuable product is a project-scoped CRA assistant that reads the original protocol, visit record, and SOP, drafts a site-facing document, and leaves approval to a person. The current foundation can support that. The product a CRA can open today cannot.

What exists in Product is tenancy, permissions, an immutable document registry, Company Knowledge as ordinary documents, private conversations, a proposal-and-approval path into a separate Writer, a required-content ledger, and a human formal-review queue. What does the clinical work, Think and the Writer, is stubbed in the local preview and is not deployed. Judge, revision, and release exist only in Studio. A conversation cannot start unless the user has already chosen 1–30 documents, and those documents stay fixed for the life of the conversation.

The earlier deterministic-pipeline failure has been correctly diagnosed. ADR-50, ADR-65, and ADR-69 point the right way: agents interpret, software authorizes, and manual document picking is temporary. The present risk is different. Slice 1's review cycle (PF-01 through PF-11, then ADR-62 through ADR-67) produced a large control plane before anyone has used the assistant as a CRA. Stacking Judge, finding decisions, revision, re-review, release, Contact Log, tasks, and Monitoring Companion before one follow-up letter has been produced and compared with a general-purpose model will repeat that pattern.

Continue this architecture. Do not redesign it. The next build should be one closed CRA loop: discover the relevant documents, draft the letter, let a reviewer accept or reject findings, and revise that exact version. Defer everything that is not on that loop.

## B. Evidence and review limitations

| Kind | What it covers |
|---|---|
| Code read | `createConversation` and `agentAccess` in `src/product/organization.ts`; the product ask path in `src/product/api.ts`; Think's workspace prompt and tools in `src/agents/project-agent.ts`; source catalog staging in `src/studio/think-sources.ts`. No `judge` route exists under `src/product/`. |
| Docs treated as current | `docs/features/README.md` and the feature pages, ADR-57, ADR-68, ADR-69, the handoff resume point of 2026-12-05. |
| Developer-reported, not re-executed | Slice 1 independent closure at `1406664`. Slice 2 `test:product` 58/58 and the HTTP preview check after `2af24dd`. |
| Independently verified, per the records | Slice 1 implementation. Company Knowledge stale-picker and calendar-date corrections (`a317c38`). The review-queue design, with two findings corrected in `2af24dd` and not re-verified. |
| Recorded quality evidence, not re-scored | E1-L 16/18 lookup, below the 90% gate. SIM-LINDEN and SIM-ORCHARD Think reviews failed. SIM-DAL recovery omitted a required date. S4 acceptance withheld (ADR-57): VEILWATER reply-route omission; DUSKMARSH selection requirement unmet. Company Knowledge on the uploaded-document Judge path: 4/4 grounded procedural defects with knowledge, 0/4 without, on that one comparison only. |
| Not inspected | Sealed S4 keys and reports. A running preview or Cloudflare deployment. Paid product Writer behaviour. Container egress, session purge, and deploy-during-run behaviour beyond what `docs/limitations.md` records. |

Two documentation drifts can mislead the next session. `docs/architecture.md` still describes Slice 1 closure corrections as pending verification, while the handoff records independent PASS at `1406664`. The older "Company knowledge" section of `docs/limitations.md` still says a shared library does not exist, and the Slice 2 increment 1 note still says the review workflow is not built. Where those disagree with `docs/features/`, the feature pages and ADR-69 match this tree. `docs/handoff.md` is a long stack of superseded resume points. `docs/features/` is the usable current picture.

## C. Strongest aspects

**The responsibility split matches the failures already paid for.** Think plans and proposes. A separate Writer reads sources and produces the DOCX. A separate Judge reviews. Software pins versions, checks permissions, meters spend, and refuses to treat a model result as approval. VEILWATER is the evidence: Think had not read sources 09–15, turned that into a hard instruction, and the Writer obeyed it and left the reply route out (Product Foundation plan §11). A single agent that both plans and grades its own letter would hide that class of error. The required-content contract (`owner_reserved`, `to_resolve_from_sources`, `specified`) plus a platform text check is a proportionate fix. It checks presence of declared strings. It does not claim to check clinical correctness.

**Company Knowledge is documents, not an applicability engine.** ADR-68 stores SOPs, working files, and templates as registry versions with a free-text applicability statement and an effective date. Agents are expected to read them. That is the right rejection of the earlier rule-engine direction.

**Formal approval is a human act on one digest, and it is distinct from release.** ADR-69 decision 2, the queue correction in 2a, and the refusal of a new request on an already approved version (2b, `73be49c`) are the right workflow atoms. `decideReview` in `OrganizationStore` and the draft notice keep content review, formal approval, and issuance apart. Approval does not issue, release, or transmit the document. No release step exists.

**The product boundary is the right shape for a small CRO.** One organization Durable Object decides authorization. Documents are immutable R2 versions. Conversations are private. Studio credentials cannot reach product cases. Default deny, site scope, and blinding are server controls. The feature pages are a reliable base for a later visual redesign: each page separates workflow, as-built behaviour, API, frontend hooks, and what is only planned. Current styling is temporary and was not reviewed.

**"Simplify before correcting" is operating.** ADR-65 through ADR-67 removed paths (pre-submit RPC, registry-byte reads at admission, Think reading its own drafts) instead of wrapping them in more checks. That discipline should govern the next increments.

## D. Most important weaknesses

Ordered by what a CRA would feel.

**1. The assistant cannot see the project.** A conversation is created only with a caller-supplied list of 1–30 versions. Company documents must be the current version. Every selected file is stored as `template` or `reference` at that moment. Later turns cannot add a source.

```text
createConversation (src/product/organization.ts)
  refuses an empty selection ("choose 1-30 documents")
  stores role "template" or "reference" before the model reads the file
```

The product ask then marks every pinned file as designated and runs the Studio `workspace` task (`src/product/api.ts`, `task: "workspace"`). Think can choose what to open inside that closed catalog (`sources.txt`, `readDocument`). It cannot list the registry, search Company Knowledge, or notice a protocol amendment that nobody ticked. ADR-69 decision 1 describes the opposite experience, and the feature page is honest that discovery is planned. The example "review last week's follow-up letter against unresolved findings and SOP-MON-01" cannot be done.

**2. Nobody has used this product as a CRA, and the preview cannot show the assistant.** Slice 1 is independently verified and not deployed. Slice 2 is developer-verified. `npm run product:preview` stubs Think and the Writer. The handoff says the owner has not clicked through the preview. Paid Writer checks in Product are not authorized. The quality record that does exist is Studio synthetic work, and several of those runs failed the clinical criterion even when the engineering criterion passed.

**3. Product Think is still the synthetic Studio agent.** `WORKSPACE_INSTRUCTIONS` in `src/agents/project-agent.ts` begins "You are Mira for one synthetic clinical study." Product turns use that prompt. It tells the model to discover files inside a case workspace. It does not say that the turn is inside one organization, that Company Knowledge labels carry applicability and effective dates, or that a pinned set may be incomplete. E1-L already missed the routing gate (16/18). That prompt will be asked to do a harder routing job once discovery exists.

**4. The producing conversation cannot inspect the draft it just created.** ADR-66 is in force: in a Product case, Think sees production status only. The user reviews the draft in the document view. A revision is a new brief without the earlier draft. That is a sound isolation choice. It also means CRA self-review has no agent path. The required-content table checks exact strings. It does not read the letter for omitted findings or SOP breaches. Those are Judge jobs, and Judge is not in Product.

**5. Known agent-quality failures are still the open product risk.** They are recorded and were not re-run here, which is appropriate. They are not closed by the new control plane:

- Think did not reopen registered evidence in SIM-ORCHARD because it used registered names instead of catalog paths.
- Think inferred a visual problem from an incomplete outline in SIM-LINDEN.
- The recovery workbook omitted a required typed date (SIM-DAL).
- Judge runs labelled unsupported statements as confirmed defects (SIM-ALDER) and asserted a collective omission while part of the content was present (Stage 1 F2).
- Task roles are not carried into revision or re-review. End-to-end Company Knowledge lifecycle coverage is explicitly not demonstrated (`docs/limitations.md`).

A product Judge that starts from a review request will inherit these behaviours unless the first product trial is scored on them.

**6. Complexity has moved from clinical rules into lifecycle machinery.** `document-agent.ts` and `project-agent.ts` are about 116 KB and 115 KB. `organization.ts` is about 89 KB and owns membership, documents, knowledge, conversations, drafts, and reviews. `scripts/test-product.mjs` is about 162 KB. That test mass matches a real authorization surface. The disproportionate part is the number of states a CRA never sees: permanent conversation lock on any source becoming unreadable, execution generations, delivery fences, four distinct approvals, and a handoff that still narrates the failed closure rounds. For a small internal CRO this is survivable. It becomes harmful if the next features add another state machine per workflow.

**7. Status pages will drift unless `docs/features/` stays the only status surface.** The pages are good. Architecture, limitations, and the handoff each still contain a previous generation of status.

## E. Clinical workflow assessment

For each scenario: what should be true, then what this tree does.

### Scenario A — Monitoring preparation

The CRA should say "prepare me for the next visit at site 01." Mira should list, from records the CRA may read, open actions from the last follow-up letter, unanswered items, the current monitoring plan, and the SOP sections that govern the visit. It should separate confirmed open items from items only implied by a letter. The CRA decides what is actually open and what to check on site. Preserve the source version, the excerpt, and the CRA's confirmation.

Today the CRA must already know which notes, plan, and SOP to tick. There are no task or issue records (Slice 3, planned). Think can summarize the pinned files only when a paid turn is running, which the preview does not do. The current architecture can support a preparation brief once discovery and one authorized Think turn exist. Contact logs, a task register, and a Monitoring Companion implementation are not required for a useful first brief.

### Scenario B — Follow-up letter without manual roles

The CRA should name the visit and ask for the letter. Mira should find the visit notes, the previous letter, the current company template, and SOP-MON-01 when its applicability text and effective date fit this study. It should decide which file is the template, which is evidence, and which is a requirement, and put that decision in the proposal. The CRA approves execution. The Writer fills the template and leaves a placeholder only where a value is owner-reserved or unverified. Preserve the proposal, the execution-contract digest, the draft version, and the required-content ledger.

Today this is the Slice 1 workflow with the documents pre-selected, and only in a deployed or paid environment that does not exist yet. `createConversation` already forces the template-versus-reference choice from the document's kind, before the agent has read anything. A company template is staged as a template. A SOP and a visit note are both `reference`, so the clinical role is still inferred inside a set the user assembled. The Writer path and the required-content ledger are the right production mechanism. The missing piece is discovery.

### Scenario C — CRA self-review before formal review

The CRA should ask, on the draft they just wrote, what is factually wrong, missing, or out of line with the SOP. Mira should read that exact version and the same evidence and SOP, and return findings with locations and citations. Unsupported claims should be labelled unverified. The CRA decides what to fix. Nothing here is formal approval.

Today the CRA can read the DOCX text, see the required-content table, and record a content-review note. That note is explicitly not approval. Think cannot open the draft. There is no product Judge. Self-review and formal review should use the same Judge capability. They should not share a queue, a decision record, or the authority to authorize edits. Self-review findings stay advice until a person promotes the draft to formal review.

### Scenario D — Reviewer-assisted formal review

The reviewer should open one shared draft version and an optional scope sentence. Mira should attach Judge output for that digest: project facts, omissions, and SOP points, each with a source version and a location, plus an explicit "not checked" list. The reviewer accepts, rejects, or defers each finding, and only then approves the version or requests changes. Approval remains a human act on that digest. It does not issue the letter.

Today the queue, the scope sentence, the single decision, and the version-specific notice are built and match this human half. The seeded preview letter (an action item missing the due date SOP-MON-01 requires) is a good acceptance fixture for that human half. Judge is Studio-only. Starting a Judge run from every review request would spend a container on requests the reviewer only wanted to read. The reviewer should start the Judge run. The request itself stays the human workflow token.

### Scenario E — Possible protocol deviation

The CRA should describe what they saw. Mira should find the protocol section and the SOP that defines a deviation, quote them, and list what is confirmed, what is missing, and which document would record it. The CRA confirms that a deviation occurred. Mira may draft the form. Classifying the event as a reportable deviation stays a human decision.

Nothing in Product represents a deviation, an issue, or a decision. Think could do this reasoning over pinned protocol and SOP text. The current architecture supports it as a conversation plus an optional draft. A deviation workflow engine would be the old failure mode returning. Operational records, when they come, should be created only from items a person has confirmed.

Across A–E, the architecture can carry the work once three holes are filled: the agent can see authorized metadata and read chosen versions, product turns use a product prompt, and Judge runs on a registered version at a person's request. Contact Log, tasks, IRB Watch, and enterprise connectors are later inputs to the same loop.

## F. Agent architecture and knowledge discovery

Keep Think, the Reader, the Writer, and the Judge as four execution roles.

- Think is the conversational layer.
- The Reader is the only way original PDF, DOCX, and XLSX bytes are opened, under a digest check and an authorization re-check.
- The Writer exists because template-faithful DOCX work failed when it was left to the planner (VEILWATER, SIM-LINDEN).
- The Judge exists because review quality moved when Company Knowledge was supplied, and because the authoring agent must not be the approving agent.

Merging them would save orchestration and lose the separation those failed runs needed. Do not add a discovery agent, a knowledge agent, or a Monitoring Companion agent. The missing behaviour is a tool on Think, and later the same tool on the Judge run.

### Smallest discovery design for this stage

Discovery should be tool-driven over the registry. The model decides what to open. A vector index is unnecessary while a CRO's library is tens or hundreds of documents with titles, kinds, sites, effective dates, and a short applicability statement.

1. `listAccessible` returns metadata for documents the caller can read now in this project, plus Company Knowledge: title, kind, scope, site, version id, digest, effective date, applicability text. No bytes.
2. `readVersion` checks current access, records the version on the turn (and, if the user keeps the conversation, on the conversation), then uses the existing Reader. The code already caps a conversation at 30 sources.
3. The model states, in the proposal or the finding, the task role it used: requirement, evidence, template, or target. That role is not a column on the document. The existing `conversation_sources.role` of `template` or `reference` can remain a staging hint.
4. Conflicts, missing documents, and superseded versions are sentences in the reply, with the versions named. A newer SOP does not silently replace a pinned one. The agent reports both and asks when the task depends on which one governs.
5. A conversation may start with an empty selection. The picker remains for when the CRA wants to force a source.

That is a change to `createConversation`, a new authorized list on `OrganizationStore`, and a Think tool that calls it. It reuses `agentAccess` and the Reader.

Context between plan, write, review, and revision should travel as records: the proposal and its digest, the pinned version list, the required-content ledger, the finding id, and the accepted-location set. Studio already does this. Carrying the whole Think transcript into the Writer or the Judge is how a planner's guess becomes an instruction, which is the VEILWATER failure.

Two restrictions belong with this design. Product turns need a product system prompt: organization scope, Company Knowledge labels, "a filename is not evidence," "if you did not read it, say so," and "do not turn a gap in your own reading into an owner reservation." Self-review uses Judge on the registered draft. Think still does not read the draft bytes inside the producing turn (ADR-66 stays).

## G. Complexity reduction

| Issue | Recommendation | Why | Cost |
|---|---|---|---|
| Conversation requires a preselected set and stores a clinical-looking role | Allow an empty start. Add the catalog tool. Keep `template` / `reference` as staging only. | This is the difference between the product and the stated product. | Medium. One increment. |
| Product prompt is the synthetic workspace prompt | Replace the product-task instructions. Leave the Studio prompt alone. | The model is being asked to do CRA work under a case-demo identity. | Small. |
| Judge on every review request, plus a new evidence-inspector subsystem and task-role inheritance | The reviewer starts Judge. Show findings beside the draft. Defer partial finding validation and role inheritance. | Studio's all-or-nothing validator and the missing role lifecycle are real limitations. They are not what makes the first review useful. | Avoids a large build. |
| Formal review on every document | Use the queue only for shared drafts the author marks for formal review. Personal notes stay personal. | A small team will route around a system that demands Reviewer/QA for every working file. The share-before-request rule already exists (409). | Small. |
| Release as a transmission workflow | When a version is approved, a later explicit "mark issued" changes the notice and drops the `DRAFT - ` export prefix. Mira still does not send email. | Issuance is a record. A connector is a different project. | Small, after one letter is approved. |
| Monitoring Companion, Contact Log, tasks, calendar, portfolio | Defer until one visit letter has been drafted, reviewed, and revised in Product. | The definition in `73be49c` is enough. An implementation now becomes a second product. | Avoids a large build. |
| Permanent conversation lock when any source becomes unreadable | Preserve for membership loss and blinding. Validate with the owner whether a site reassignment should lock history or only refuse the now-forbidden source. | The lock is a reviewed confidentiality control (PF-03). The usability cost is real and untested. | Decision, until the owner has hit it once. |
| Think forbidden to read product drafts | Preserve. | It prevents the planner from repairing its own omission inside one turn. Self-review belongs to Judge. | None. |
| Required-content exact string match | Preserve, and watch false alarms on the first paid letter. | Paraphrases fail closed. The UI reports a missing string. Do not add a semantic matcher. | None. |
| Studio case engine behind every product conversation | Preserve. | Replacing it is a rewrite of metering, proposals, and the Reader. | None. |
| Superseded status in architecture, limitations, and the handoff | Keep `docs/features/` as the status source. Correct the stale paragraphs in the same change that touches them. | The next implementer will otherwise rebuild from the wrong baseline. | Small, ongoing. |
| More product-contract tests before any CRA session | Add contract tests for the discovery and Judge paths that are actually built. | `test:product` already matches the authorization surface. It does not answer whether the letter is any good. | Saves time. |

Container egress, conversation purge, and tracked development credentials stay as recorded prerequisites before real clinical data. They are not reasons to add defensive product features now. Synthetic internal use is the only authorized mode (ADR-57).

## H. Alternative architecture

Starting today, under the same constraints (small CRO, synthetic data only, no replacement of CTMS or the TMF, human approval of anything that leaves the building), the thinner system on this same substrate would be:

**Retain.** Cloudflare Access bound to stable user ids. One organization Durable Object as the authorization point. Immutable versions in R2. Private conversations. Separate metering for Think and for Claude document runs. A Writer path with an explicit execution approval and a required-content ledger. A Judge path that cannot approve or edit. Company procedures as versioned documents with applicability text. Four human acts kept distinct: run approval, content note, formal approval, issuance.

**Leave out.** A stored clinical role on the file. Any applicability or SOP rules engine. A second product UI in which the CRA workflow is invented and then reimplemented. Cross-cutting programs that are not a tool: Interactive Task Resolution as a framework, Evidence Intelligence as a platform, Document Intelligence as a connector program. Those architecture sections describe good properties. Implementing them as workstreams is how the previous Mira became large.

**Simplify to.** One conversation that can see the project catalog. The user message is the task. The agent reads a few documents and proposes a draft or a finding list. The user approves spend, then approves findings, then approves the version. Revision is "apply these accepted locations and produce a new version," which Studio already demonstrated on DUSKMARSH.

**Build first.** Identity, one project, document versions, Company Knowledge upload, the letter conversation, the Writer, human review of that letter.

**Defer.** IRB Watch, NAS and email connectors, tasks and calendars, the clinical toolkit, custom roles, portfolio analytics.

**Do not rewrite Mira to get there.** The product store, the gates, the Reader, and the Writer are the expensive parts and they are the right parts. A rewrite would discard the Slice 1 review record and rebuild the same authorization bugs. The migration from this tree is the catalog tool, a product prompt, and a product Judge call on a registered version.

The cost of staying is that every product turn still tunnels through the Studio case engine (`engine()` to a product case, `task: "workspace"`). New contributors have to learn both. That cost is lower than a second implementation of ledgers and container admission.

## I. Recommended roadmap

**Immediately**

1. Owner browser pass on the existing preview, as the synthetic Reviewer/QA and CRA, on the seeded follow-up letter. This validates the human queue only.
2. Keep `e950981` as the account-bring-up baseline until the deploy candidate is meant to include the review queue. Deploying `main` proves Access and a fresh account. It does not show the workflow that exists only on `slice-2`. An echo deploy is not product acceptance.
3. An independent re-check of `2af24dd` and `73be49c` is worth doing because the queue bug was about whose work a reviewer can see. It should not block the next increment.
4. Build discovery as specified in section F, and give product turns their own instructions. Acceptance is Scenario B on synthetic data: the owner does not tick SOP-MON-01, and the proposal either cites it or says it could not find a governing SOP and names what it searched.

**One quality comparison, before Judge is productized**

One authorized paid letter, on a fresh synthetic fixture, with a planted omission. The seeded preview letter is the right human fixture for the queue and the wrong fixture for this comparison, because the planted missing due date is already known. Score the new letter against the same person doing it with the same files in a general-purpose model: time to a reviewable draft, unsupported statements, missed SOP items, template damage. This is one task. Do not rerun S4.

**Then Judge-assisted review, as a thin use of the existing Judge**

The reviewer opens the registered draft and starts the run. The run's sources are the draft plus versions the catalog tool selected, recorded on the run. Findings show kind, location, citation, and whether the claim is a defect, a gap, or unverified. The reviewer accepts or rejects each finding. Accepted findings with locations become the revision instruction. Revision creates a new registered version. A second Judge run on that version is the re-review. Formal approval stays the separate button `73be49c` protected.

Use that same Judge for CRA self-review. Self-review results do not enter the queue and cannot authorize a revision.

Skip for this increment: automatic Judge on request creation, reviewer assignment, notifications, partial JSON salvage, task-role inheritance, an Evidence Inspector beyond links to the version and the cited location, and any claim that approval means the document is complete.

**After the owner has reacted to that letter**

Contact Log and tasks, fed only by items the CRA confirms from the letter. Monitoring preparation (Scenario A) as a conversation over those confirmed items plus the last letter. A "mark issued" act with no outbound send.

**Leave unscheduled**

Monitoring Companion as a build. A full calendar, portfolio analytics, Clinical Toolkit utilities, Communication Intelligence, IRB Watch integration, and NAS or EDC connectors. IRB Watch remains a separate system until Mira's own letter loop is something a CRA prefers to a blank document and a chat window.

**Validate with use before widening scope**

Whether formal review is too heavy for anything except site-facing letters. Whether the permanent conversation lock surprises people. Whether exact-string required-content flags help or train people to ignore the panel. Whether the reviewer wants Judge before they read, or only after.

## J. Decision matrix

| Recommendation | Class | Evidence | Benefit | Complexity |
|---|---|---|---|---|
| Think / Reader / Writer / Judge split, human approval, version digests, org-scoped authorization | Preserve | VEILWATER, ADR-57 Judge comparison, ADR-58, Slice 1 closure | Review stays independent of drafting; access and spend stay enforceable | Already paid for |
| Company Knowledge as versioned documents with free-text applicability | Preserve | ADR-68 | SOP changes do not require a rules release | Already built |
| Formal review queue, version-specific notice, no new request on an approved version | Preserve | ADR-69, `2af24dd`, `73be49c` | Reviewers have a queue without an issuance claim | Already built |
| Required-content ledger and "Think cannot read the product draft" | Preserve | Plan §11, ADR-66 | Stops an unread gap from becoming a silent omission or a self-repair | Already built |
| Feature pages as the status and redesign contract | Preserve | `docs/features/` checked against the product API and `app.js.txt` | A later visual redesign can keep the workflows | Maintenance only |
| Monitoring Companion definition, with no new agent or store | Preserve as a definition | `73be49c`, `docs/features/operational-records.md` | Names the monitoring cycle without creating a subsystem | Already recorded |
| Catalog tool, optional empty conversation, product prompt | Change now | `createConversation` requires 1–30 ids; workspace prompt is a synthetic-study prompt; ADR-69 decision 1 | The CRA can delegate a task | Medium |
| Owner preview pass, then one paid letter versus a general-purpose model | Change now | Preview stubs Think; no paid product Writer check; S4 withheld | Shows whether the next increment should be Judge or a writing fix | Small, plus one authorized paid run |
| Company echo deploy of `e950981` | Validate separately | Slice 1 not deployed; Slice 2 not re-verified | Proves Access and the fresh account. Does not accept the CRA workflow | Separate authorization |
| Independent re-check of `2af24dd` and `73be49c` | Validate, do not block | Developer verification only; queue visibility is user-facing | Closes the two queue findings without a new program | Small |
| Judge on a registered draft, started by the reviewer; same Judge for self-review, without queue authority | Next, after the letter comparison | No product Judge route; Studio Judge and the S4 path exist | Reviewers get evidence without new infrastructure | Medium |
| Finding accept/reject, revision to a new version, second Judge pass | Immediately after the first useful Judge run | Studio revision exists; product revision does not | Closes "changes requested" into a new draft | Medium |
| "Mark issued" without sending | Defer until one approval exists | Release is planned only; export stays `DRAFT - ` | Makes approval and issuance different in the file a site would receive | Small |
| Formal review only when the author shares a draft for it | Keep | Personal drafts must already be shared before a request | Keeps Mira off reviewing every note | Already true |
| Permanent lock behaviour | Validate with users | PF-03 | Avoids either a confidentiality hole or a lock the team will work around | Decision |
| Contact Log, tasks, monitoring preparation pack | Defer | Operational records page: nothing built | Useful once letters and confirmed items exist | Large if started now |
| Monitoring Companion implementation, IRB Watch, NAS, email, EDC, Clinical Toolkit, vector search, SOP engine | Defer | ADR-59 and ADR-60 are direction; the library size does not justify an index | Protects the team from a second platform | Large if started |
| Stale status in architecture, limitations, handoff | Correct on the next edit that touches them | Contradictions in section B | Stops the next session acting on a closed baseline | Small |
| Another S4 rerun, finding-schema salvage, task-role inheritance machinery | Reconsider | ADR-57 says S4 is not rerun; limitations already defer partial validation and role inheritance | Those programs measure the platform. They do not produce the letter | Large |

## Direct answer

Mira is moving toward a valuable, maintainable CRA assistant, and it is one wrong increment away from becoming another document-control platform.

The foundation, the approval split, and the refusal to encode SOPs as software are the right bets. The assistant itself is not in the product yet: it cannot find documents, it still introduces itself as a synthetic-study demo, and neither the owner nor a CRA has watched it draft and defend a letter. `73be49c` is the right baseline for the human half of review-before-issue. It is the wrong place to start Judge, discovery, and Monitoring Companion together.

Build the letter loop next. Treat Judge as a step inside that loop. Leave tasks, IRB Watch, and connectors until a person prefers the letter Mira drafted to the letter they would have written with the same files in a general chat window.
