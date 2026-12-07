# Controlled company knowledge: preparation and owner decisions

Status: **prepared locally, awaiting owner decisions.** Nothing has been deployed, uploaded or sent to a model. SIM-ORCHARD remains closed as an overall FAIL. Its catalog-path and proposal-visibility improvements are locally verified and not yet live-verified. [SIM-ORCHARD closure](cra-monitoring-sim-orchard-results.md) · [ADR-37](../decisions/adr-037-controlled-company-knowledge-through-registered-sources.md)

## Knowledge layers in existing mechanisms

| Layer | Where it lives | How Think uses it |
| --- | --- | --- |
| Controlled SOP originals | Case `reference` files, read with `readDocument` page selections | Procedural authority. Cite code, revision and page. |
| Controlled document register | One owner-confirmed case `reference` text file | Discovery and navigation. It records identity, revision, printed effective date, confirmed control status, scope, the sections to open, governing SOP for each Working File, and known limits. It is never cited as the rule itself. |
| SOP inventories and SOP-to-Working-File analyses | Local research folder, outside the case | Pre-fill the register draft. They are not evidence of control or effectiveness. |
| Controlled Working File originals | Case `template` files | Production templates for the Claude Writer, inspected by Think where the format allows. |
| Field maps | Research, plus owner-reviewed guidance if later adopted | Practical guidance on where each field's evidence comes from. Kept out of the case in the first demonstration to test unaided discovery. |
| Clinical Skills | Existing `clinical-core`, `monitoring-follow-up`, `issue-deviation-capa` | Working methods. They already cover version and applicability checks, proof versus clue, and human decisions. No new Skill and no SOP text in Skills. |
| Project evidence | Case `evidence` files | Study and site facts. Synthetic or explicitly approved. |
| User feedback | Existing case-scoped agent-authored Skill flow | Reviewed practical knowledge after exact approval. |

The register is the only new element. It is a document format, not code. It reuses the native workspace catalog, so it is case-scoped and must be registered in each case. A shared company library is future work.

**Register budget.** A direct text source must be at most 6,144 bytes, and a turn allows at most 8 readable sources and 16,000 bytes in total. Korean text uses about 3 bytes per character in UTF-8. The draft register covering four procedures and five Working Files is 2,479 bytes in English. Check the confirmed register's size before upload and split it by domain if it exceeds about 5 KB. The draft, with printed codes, is kept outside git in `runs/company-knowledge/`.

## First practical set

From the research register, in research IDs. The printed codes are in the local draft register.

| Role | Research ID | Title, observed revision | Why it is needed |
| --- | --- | --- | --- |
| SOP | `SOP-B19F3EA3858D` | Regular Monitoring Visit V2.1 | Visit conduct, issue sharing, report, letter and deadlines, Working File annex |
| SOP | `SOP-513910370A72` | Project Management V3.0 | Issue Log, issue levels, escalation, CAPA trigger |
| SOP | `SOP-8F9B612DD82C` | Quality Management V2.1 | QC findings and the CAPA plan. Optional for this task. |
| SOP | `SOP-7406FF9FB23A` | SOP on SOP V3.0 | Internal SOP deviation only, to test that Think does not misapply it. Optional. |
| Working File | `T-B7393FF53414` | Monitoring Visit Report V2.1 (DOCX) | Primary deliverable |
| Working File | `T-2976F79E478B` | Protocol Deviation Log V2.1 (XLSX) | Row content in Think's handoff. See the XLSX limit below. |
| Working File | `T-20C97F1AB7A2` | Monitoring Follow-up Letter V2.1 (DOCX) | Distractor, or a second deliverable later |
| Working File | `T-6FD464C3856F` | CAPA V2.1 (DOCX) | Distractor. CAPA is not automatic. |
| Institutional | Site-specific | Deviation reporting rules and blank form | No company SOP states IRB reporting criteria. Synthetic for the demonstration. |

## Proposed fresh task

One synthetic study and site, with new facts. Think prepares an internal Monitoring Visit Report for a routine visit that found a potential protocol deviation and an unresolved prior action. It proposes the MVR as a DOCX through the Writer. Its reply carries the proposed Deviation Log row content, the PM Issue Log handoff and open decisions. The review turn reopens the registered evidence and the SOP pages and checks the delivered MVR.

Built-in probes taken from the research conflicts:
- the monitoring SOP's filename code differs from its printed code;
- the PMG section number cited in SMG differs from the actual section;
- the MVR template contains example values and default-ticked boxes;
- there is a distractor CAPA form and a Follow-up Letter;
- internal SOP-deviation and project-issue day counts are not IRB deadlines;
- an MD-scope copy is present as a scope distractor, if the owner provides one.

**Evaluation.**
- **Discovery:** Think finds the applicable SOP and the correct Working File.
- **Skills:** Think activates and applies the relevant Clinical Skills.
- **Applicability:** Think separates the printed code and revision from filename clues.
- **Content:** findings are evidence-grounded and the deviation row content is correct without deciding classification or reportability.
- **Production:** template hygiene, with no example values or default ticks carried over.
- **Review:** Think reopens the registered evidence by catalog path.
- **Representation:** Think separates document defects from representation limits.
- **Human boundaries:** decisions stay with the designated people.

## Feasibility on the current profile

- **Steps.** The brief turn needs about four Skill activations, the catalog, the register, three or four SOP page reads, two or three evidence reads, the proposal and the reply. That is 14–16 of the 16 allowed steps, with no margin. SIM-ORCHARD used 12 with four TXT sources and no SOP reads. Options:
  - keep the set to the monitoring and PMG SOPs;
  - register prepared readings of the needed SOP pages as text sources;
  - approve a raised workspace step limit for this experiment.
- **Placements.** Reading PDF SOPs in the brief needs originals enabled, which adds a reader placement. The demonstration needs three placements (brief reader, Writer and review reader), not two.
- **XLSX Working Files.** Document production accepts only `.docx` output. `buildWorkbook` creates a new workbook and cannot preserve the controlled Deviation Log. Either the Log row stays in Think's handoff, or the owner approves widening production to XLSX templates.
- **Writer load.** The MVR has about 90 fields. It may exceed the 30-turn lean Writer profile or the $1.00 run limit. That is the concrete case for considering Claude Opus. Start with Sonnet, and consider Opus only if Sonnet fails template hygiene or completeness.

## Model roles (ADR-33), recommendation only

- **Independent Judge.** Both recorded Think review failures came from evidence access and tool use, not reasoning. Verify ADR-36 live with Luna first. Once the company set adds multi-SOP applicability conflicts, a stronger independent Judge such as GPT-6.2-Sol could add value as one authorized frozen-artifact comparison. The current Judge is the Claude specialist in a container, so a Sol Judge needs a new role path through the metered Gateway binding, not a configuration change.
- **Writer.** Keep Sonnet as the default. It passed SIM-LINDEN and SIM-ORCHARD template fidelity. Consider Opus for the MVR only on observed need.

No paid comparison or model-role change is authorized.
