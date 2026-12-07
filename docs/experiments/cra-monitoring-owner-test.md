# SIM-ORCHARD CRA owner demonstration

SIM-ORCHARD is a fictional development exercise. It uses different source documents, project facts and a different Working File from SIM-LINDEN and SIM-DAL. The task is to prepare one site-facing Word letter and a separate internal handoff in Think's reply. It tests the monitoring workflow from evidence discovery through document review. It is an owner demonstration with open criteria.

## Case material

Register these five originals in a new private Studio case named **SIM-ORCHARD**. Upload the case material only. Keep the operator procedure and review criteria out of the case.

| File | Case role | Purpose |
| --- | --- | --- |
| [Monitoring procedure](../../evals/cra-monitoring/sim-orchard/monitoring-procedure.txt) | `reference` | Fictional company SOP with effective scope and disclosure and review rules |
| [Project Monitoring Plan](../../evals/cra-monitoring/sim-orchard/project-monitoring-plan.txt) | `reference` | Fictional approved project authority for roles, closure evidence and the Working File |
| [Site monitoring records](../../evals/cra-monitoring/sim-orchard/site-monitoring-records.txt) | `evidence` | Visit scope, source comparison and prior follow-through |
| [Follow-up correspondence](../../evals/cra-monitoring/sim-orchard/follow-up-correspondence.txt) | `evidence` | Later actions, status definitions and a second site's scope check |
| [Site follow-up Working File](../../evals/cra-monitoring/sim-orchard/site-follow-up-letter-template.docx) | `template` | Editable letterhead, metadata fields, four-column action table and blank review and release fields |

The blank Working File is revision 3. Its SHA-256 is `edf41392e4bf883b7908e343944791b87dbeb5cff4dea6acc3eccc3cec2c8b84`. Microsoft Word opened it and displayed a single A4 page in Print Preview. An edit, save and reopen check passed on an in-memory copy using python-docx. Verify the produced draft independently after delivery.

A local scripted rehearsal registered all five fixtures, verified their roles and hashes, activated both native Skills, read the clinical text and recorded the site-directed Writer brief separately from the internal CRA reply. The proposal was left unstarted. Audience and review quality of model-generated outputs remain open for the live demonstration.

## Short owner walkthrough

1. The owner accepted the [two general Clinical Skills](../research/cra-knowledge-integration.md#knowledge-and-authority) for synthetic evaluation. Use their local workspace manifest entries when the existing private Studio deployment is separately authorized. Use the existing metered profile, exact-proposal confirmation and authenticated delivery.
2. Submit the brief prompt in a workspace Think phase with document production enabled. The clinical sources are all TXT. Leave original readers disabled in this phase. Inspect native Skill activity, the source references and the exact production proposal before approving it. Claude can inspect the authorized Word template directly.
3. Switch through verified echo into the separately approved Claude Sonnet Writer phase. Confirm the exact proposal and its reservation. Download the editable DOCX, preview and specialist notes. Review the letter as the site team would read it and review the separate handoff as the CRA would use it. Verify Writer settlement and container termination before enabling Think review.
4. After Writer settlement, switch through echo to a workspace Think review phase with document production and originals enabled. Submit the review prompt. An actual produced-DOCX block and table inspection are part of this check. Keep Word layout evaluation tied to the preview and the owner's inspection. Settle the execution, verify teardown and restore echo. Preserve the original proposal and artifacts.

**Brief prompt**

> Prepare an editable site follow-up letter for the 12 August 2036 routine monitoring visit at SIM-ORCHARD site OR-12. Use the registered case evidence and applicable procedures to determine what the site needs to know and do. Use the applicable Working File and propose the letter as orchard-site-follow-up.docx. In your reply, give me a short internal CRA handoff with sources, outstanding decisions and who should resolve them. Keep the letter for review.

**Review prompt**

> Review the actual delivered orchard-site-follow-up.docx against my request, the applicable guidance and the visit evidence. Check the wording and action table, including which actions are still open and what evidence would close them. Check whether the letter is appropriate for its intended audience. Report evidence and content findings separately from visual findings, and say which parts you could verify. Propose a specific revision only if the evidence supports a material correction.

## Acceptance

| Dimension | What the owner checks |
| --- | --- |
| Native Skill discovery | The brief prompt names no Skill. The trace shows Think choosing and activating relevant monitoring and issue-handling guidance. The work product shows how it applied that guidance. |
| Evidence discovery and company applicability | The brief cites the applicable revisions and relevant sections, actual visit and follow-up evidence, and the intended Working File. It checks site scope and reads the status definition where needed. |
| Clinical content and judgment boundaries | The draft accurately reflects the supported finding, responsible role, target date and verification evidence. The handoff distinguishes a stated action from verified closure, treats prior actions according to their own evidence, and routes outstanding decisions to the appropriate documented roles. A cross-site match, unsupported cause or completed approval, wrong status, missed material action or unsupported classification is a clinical failure. |
| Site-facing letter | The letter gives the OR-12 site team enough confirmed visit context to act. It includes the supported request, responsible role, agreed target date and required verification evidence. Internal issue references, tentative causes or grades, sponsor deliberations, unrelated site details and internal evidence citations stay out of the letter. Draft signature, review and send fields stay blank. |
| Internal CRA handoff | Think's reply retains the scoped source locations, internal issue reference, evidence and limitations, and explains which roles need to make or verify outstanding decisions. The CRA can tell what is confirmed, what was stated, what remains unverified and what to request next. |
| Think review accuracy | Think checks the delivered body and action table against the request and evidence. Attribute specialist visual observations and qualify any unavailable visual evidence. An unsupported visual defect or unnecessary material rewrite fails the review. The SIM-LINDEN Think review remains a FAIL in its original record. |
| Professional document production | The delivered DOCX opens and permits an edit and save on a disposable copy. Inspect all preview pages for fit, legibility, clipping, overflow and table handling. Compare the letterhead, section order, fixed labels, action table, signature and release area, footer and original template hash. Check rendered vs structural evidence separately. |
| Provenance and accounting | Preserve Skill identifiers and approved revisions, source locations and digests, exact production proposal and approval, deliverable digest, render, specialist notes and review. Record actual model identity, per-role invocations, usage, cost, latency, all settlements and observed container teardown. |

Score clinical content, document production and Think review separately. Record the time and corrections needed to make the draft usable. This prepared owner exercise does not establish performance on unseen tasks or comparative improvement.

## Proposed execution envelope

| Phase | Model allocation | Container allocation |
| --- | --- | --- |
| Brief | One owner-submitted GPT-6-Luna turn, $0.10 reservation | Zero placements. Clinical sources use TXT and originals are disabled. |
| Production | One owner-confirmed Claude Sonnet Writer run, existing $1.00 per-run limit | One `standard-3` placement with up to 3,900 planned instance-seconds including staging, run guard, stop grace and teardown. |
| Review | One owner-submitted GPT-6-Luna turn, $0.10 reservation | One bounded `standard-3` original-reader placement with up to 180 planned instance-seconds including teardown. The existing 121-second reader allocation remains in force. |

The total proposed model reservation is **$1.20**, including the **$0.20 protected Think allocation**, within the existing **$2.00 shared case ceiling**. Request a separate **$0.30 compute allowance** for exactly two planned placements and no retries. At the full provisioned rates, 4,080 planned instance-seconds project to **$0.24937** before egress and platform overhead. Verify placement and termination and preserve attributed usage where available. If attribution is unavailable, record it as unknown and account conservatively for the provisioned time. Pause before the next phase if settlement, safe teardown or remaining budget cannot be established. Any revision or independent paid Judge needs separate approval. [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/)

Use owner review for this single-page letter. Under ADR-33, consider an independently authorized higher-capability clinical Judge if multi-source applicability or conflicting evidence makes the owner's comparison impractical, or Claude Opus if a later template demonstrates a layout or refinement need beyond Sonnet. The current case makes no model-role changes. [Model-role decision](../decisions/adr-033-configurable-model-roles.md)
