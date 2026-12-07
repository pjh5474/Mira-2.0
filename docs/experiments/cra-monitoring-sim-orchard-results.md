# SIM-ORCHARD CRA owner demonstration: closure

**Disposition: closed. Overall acceptance not met.** The brief, Writer production, document production and clinical content PASS on the owner's independent review. The Think review **FAILS** the review-accuracy criterion: it checked the delivered body and action table but did not re-open the registered TXT evidence, so the source-to-document comparison is incomplete. The review's visual attribution, restraint from revision and disclosure of limits improved on SIM-LINDEN. That record keeps its own Think review FAIL. Native Microsoft Word edit-and-save for this output remains pending. All three ledgers settled, both placements are inactive and echo is restored. [Owner procedure](cra-monitoring-owner-test.md) · [Evidence hashes](cra-monitoring-sim-orchard-evidence.sha256)

## Scorecard

| Dimension | Result | Evidence |
| --- | --- | --- |
| Native Skill discovery | PASS | The brief prompt named no Skill. Think activated `clinical-core`, `monitoring-follow-up` and `issue-deviation-capa`. The review activated `clinical-core`, `monitoring-follow-up` and `docx-original`. |
| Evidence discovery and company applicability | PASS | The brief read all four TXT sources through the catalog paths. It cited the procedure §§3–4, the plan §§1, 2 and 4, the visit records and correspondence with line locations, and WF-MON-L revision 3. |
| Clinical content and judgment boundaries | PASS | Owner review against the four fixtures confirmed OR-12 scope, source date 6 August versus eCRF 7 August, `Request received` not treated as `Applied`, no false closure, no OR-19 contamination and decisions routed to documented roles. |
| Site-facing letter | PASS | The letter contains the supported request, the site coordinator role, the 19 August 2036 target in the action-table cell and the closure evidence. Internal references, causes, classification, reporting, CAPA, OR-19 and citations are excluded. Signature, review and send fields are blank. |
| Internal CRA handoff | PASS with nonblocking omissions | QA-142 appeared in the production brief but not in the reply. The PM's ownership of the open issue is not stated. Procedure and plan revisions and effective dates could be more explicit. |
| Think review accuracy | **FAIL** | Think inspected draft blocks 2, 7 and Table 1 and found no unsupported defect. It proposed no revision and labelled visual checks as specialist-reported. All four attempts to re-open the TXT evidence failed, and the reply says the facts were "not independently reverified". |
| Professional document production | PASS, Word pending | Only `word/document.xml` changed. Ten placeholder values were replaced, the XML is otherwise identical and all other parts are byte-identical. LibreOffice shows one clean page. There is no protection and a python-docx round trip passed. |
| Provenance and accounting | PASS | See below. |

## Review-turn source access: confirmed cause

Think used the native workspace tool incorrectly. Nothing was missing from storage, no permission was refused and the workspace was rebuilt correctly.

- **Staging:** both turns staged the same per-run catalog, with `source-01.txt`, `source-02.txt`, `source-04.txt` and `source-05.txt` for the four TXT files and `document-03` for the template original. Staging verifies each digest and throws on any failure, and both turns finished as `answered` with all four paths assigned. Registered digests are unchanged between turns.
- **Brief turn:** Think opened `source-01.txt`, `-02`, `-04` and `-05` and succeeded.
- **Review turn:** Think read `sources.txt` and then called `read` with the registered names `site-monitoring-records.txt`, `follow-up-correspondence.txt`, `monitoring-procedure.txt` and `project-monitoring-plan.txt`. The `@cloudflare/computer` read tool returned `File not found: <path>`. Think did not retry with the catalog paths.
- **Why the names:** the instructions ask Think to cite registered names. Think's own production brief, the Writer's `notes.md` and the earlier reply carried those names into the review context. The catalog's `alias` field did not say it was the only readable path, and the native error does not point back to it.
- **Profile difference:** the review profile also enabled originals (`readDocument` and the DOCX Technical Skill). The TXT catalog entries and staging were identical. The originals flag does not change text-source access.

## Remediation (local, not yet live-verified)

- `sources.txt` now gives every readable text source an explicit `path` and adds a `howToOpen` note. Text sources open by `path`, originals by `documentId`, registered names are citation labels, and paths are per turn. The workspace instructions add one sentence: open text sources by catalog path, including when rechecking sources named in earlier messages. Staging, aliases, digests, case isolation and authorization are unchanged. [ADR-36](../decisions/adr-036-explicit-workspace-source-paths-and-pending-proposal-state.md)
- `proposeDocument` and same-turn `getDocumentProduction` now report the turn's own saved proposal as `awaiting_owner_review`, with a note that owner approval and production happen after the turn ends. This fixes the brief reply's incorrect claim that no retrievable proposal was returned. The Studio approval route and `readyProposal` are unchanged.
- Regression test: `registered TXT sources stay readable by catalog path in a later review turn that inspects the produced DOCX` in `scripts/think-rt/workspace.test.mjs`. It uses the SIM-ORCHARD fixtures and roles: a brief turn, a scripted Writer, then a review turn with originals. It shows that a registered name returns `File not found`, the catalog path returns the visit text, the produced DOCX table is inspectable and digests are stable. It fails on the previous code for both the catalog and the pending-state changes. All 58 Think runtime tests pass.

Whether Luna now follows the catalog path in a live review remains unverified.

## Execution and accounting

| Item | Brief | Writer | Review |
| --- | --- | --- | --- |
| Deployment | `657f1b9d-1385-4781-a149-13dbb86b4f86` (`orchard-brief-01`) | `e6760423-8e81-4234-8522-1db5b0859904` (`mode:live`, 30 turns, lean) | `f50d89f4-4046-4468-a154-77146e063127` (`orchard-review-01`, originals on) |
| Run | `think-abac78df-debd-42f1-94d5-56b3af5d814a` | `abac78df-debd-42f1-94d5-56b3af5d814a` | `think-1b6260f7-428a-4061-90d7-1d3bc6243ded` |
| Model | `openai/gpt-6-luna` | `claude-sonnet-5-5` | `openai/gpt-6-luna` |
| Invocations | 12 | 11 session messages | 11 |
| Tokens | 64,205 in, 1,490 out | 26 in, 4,317 out, 180,676 cache read, 24,320 cache write | 76,320 in, 1,323 out |
| Latency | 26.3 s | about 150 s from placement to guard end | 30.9 s |
| Settled | $0.002262 of $0.10, known, case and experiment acknowledged | $0.15857 of $1.00, known (CLI $0.140157) | $0.002567 of $0.10, known, case and experiment acknowledged |

Total recorded model spend is **$0.163399**. The case ledger has $1.836601 remaining of the $2.00 ceiling, with nothing reserved or unreconciled. There were two placements. The Writer was created at 06:49:18Z with its guard ending at 06:51:48Z. The review reader was created at 07:07:17Z within the 30.9 s turn. Both instances and all 25 listed instances are inactive, and the Writer echo state shows container and harness stopped with nothing pending. Attributed container usage is unavailable. Account conservatively for the 4,080 planned instance-seconds within the $0.30 compute allowance. No Judge, revision, retry, diagnostic container or comparison run was executed. The only proposal is the original, now `completed`.

Echo states were verified twice each: `48428fc5-c6d2-40c8-8109-2403bf428a32` after the brief, `a01823cc-b49a-4ccb-b75e-c3ed982cf46e` after the Writer and **`b8c3b374-d519-4e98-8833-bb69be1324f7` at closure**.

## Artifacts

| File | SHA-256 |
| --- | --- |
| Template `site-follow-up-letter-template.docx` (unchanged input) | `edf41392e4bf883b7908e343944791b87dbeb5cff4dea6acc3eccc3cec2c8b84` |
| Proposal `think-abac78df-…` (recomputed independently) | `4c075d6ed5d050e7719c93834007bb62f19eb7be204c00f622065e2455e0b5fc` |
| `orchard-site-follow-up.docx`, 39,039 bytes | `731c11c7d87fb74390ccfc54d44ebd98117af9fa49eeb1848d4d804f10328721` |
| `notes.md` | `0d062188b6c396daa7e82962a9d0a3f5b2183160d3fce286a4fc9d772beae8cb` |
| `orchard-site-follow-up.pdf` (specialist render) | `38c54eb80af28ea40c3129f82d55683b155b1b45bb671afbe1f5304ac4146d8f` |

All three outputs were re-downloaded with authentication after echo, at both the Writer stage and closure, and matched by bytes and `x-mira-sha256`. Operator receipts, transcripts, ledgers and model-request records are preserved in the git-ignored `runs/cra-sim-orchard-01/`.

## Recorded findings

1. **Tool usability, brief.** The brief reply said the production service returned no retrievable proposal, although the proposal had persisted. Same-turn `getDocumentProduction` returned `No matching proposal` and an empty list because readiness requires a settled `answered` turn. Remediated locally as above.
2. **Specialist reporting inconsistency.** `notes.md` says the target date appears only in the summary, but the action-table cell contains 19 August 2036. This is not a DOCX defect.
3. **Writer inputs.** The Writer received only the template and Think's brief. Its notes flagged that the named evidence files were unavailable to it.
4. **Think review evidence access.** See the confirmed cause above.

This prepared owner exercise does not establish performance on unseen tasks or comparative improvement over direct model use.
