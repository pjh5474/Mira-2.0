# User-facing evidence traceability: what exists, the gaps, and the smallest closing steps

**Status (2026-12-10, later):** accepted by the owner. G3, G4 and G5 are implemented offline as [ADR-85](../decisions/adr-085-persistent-evidence-references-and-citations.md). G1 and G2 are accepted as instruction-level, not proven semantic correctness. G6 is limited to reply labels.

**Date:** 2026-12-10. **Requirement:** the owner's "User-facing Evidence Traceability" direction.
- Material claims keep their exact source version, location, original excerpt, conditions and triggers, and any interpretation or calculation.
- This holds across Knowledge, Reader, Main Think, specialists, Memory, briefs, Writer and Judge, and survives delegation, continuation, compaction, memory and production.
- Claim-level citations, expandable excerpts and navigation to the authorized original.
- Formal deliverables stay clean: their evidence is shown in the review interface.

The approach is to reuse existing mechanisms and add only what closes a demonstrated gap.

## What already exists (reused, not rebuilt)

| Mechanism | Where | What it already preserves |
| --- | --- | --- |
| Pinned source identity | Booked catalog (`think_req.config` sources), `versionId` and `sha256` per file, the Organization source registry | Exact version and digest of every connected source; opening is append-only and never replaces a version (ADR-70). |
| Reader locations | `runtime/document-reader.ts`, `normalizeDocumentReading` | Page, table, DOCX block, XLSX sheet and cell range for every original reading, plus limitations. |
| Turn evidence references | `readDocument` registers `source-XX-part-NN.txt` with source, location, text and limitations (`WorkbookExcerpt`) | A citable unit of original text at an exact version and location. Workbooks verify each quote against the reading text and emit a Sources sheet with E1…En (name, digest, location, quote). |
| Required-content contract | `studio/required-content.ts` | Per item: basis (`specified`, `to_resolve_from_sources` and others), approved value and the sources that support it. The Writer reports per-source locations, and the platform text check separates reported claims from verified presence. |
| Judge findings | `studio/findings.ts` | Evidence items (file, location, quote, observation), SOP classification with source and location, and affected locations. The document review UI already shows Writer locations and citations (`frontend/.../assessment.tsx`). |
| Read and inspection records | `think_reader` (run, ordinal, source), `think_inspected`, Reader use audit | Which selections ran, in which turn, against which version. |

## Gaps found

| # | Gap | Evidence | Severity |
| --- | --- | --- | --- |
| G1 | **Specialist findings carried conclusions and a read list, not citable evidence.** | ADR-84 as first implemented: `readsPerformed` listed name, version and location only. | High. **Closed in this increment** (below). |
| G2 | **Compaction could drop attribution.** The summary prompt kept document names and versions but not locations, evidence references or claim types. | ADR-82 `COMPACTION_INSTRUCTIONS` | Medium. **Closed in this increment** (instruction). Fidelity is unevaluated. |
| G3 | **Conversation replies have no claim-level citations in the Product UI.** The thread shows only the names of consulted documents (`thread.tsx`, `read()`). This is exactly the "list of consulted documents" the requirement rules out. | `frontend/src/features/conversations/thread.tsx` | High. The main open gap. |
| G4 | **Evidence references do not outlive the turn.** `source-XX-part-NN.txt` and its location and text live in the turn's in-memory map. `think_reader` persists run, ordinal and source but not location or selection, so a reference in an earlier reply cannot be resolved later for the UI, continuation or a brief. | `project-agent.ts` (`excerpts` map, `think_reader` columns) | High. It is the prerequisite for G3 and for attribution across continuation. |
| G5 | **Required-content sources are file names.** `RequiredItem.sources` is `string[]` of file names. The version comes from the staged set, but the location and excerpt behind a `specified` value are not in the contract. Writer and Judge locations are reported claims, not a link to the reading that established the value. | `studio/required-content.ts` | Medium. |
| G6 | **Claim types are not structured.** The distinction between original evidence, interpretation, user-provided information, calculation, confirmed decision and unresolved information is instruction-level only: the clarification instructions, the specialist instructions (now) and the compaction prompt (now). | Prompts | Medium. Structure is needed only where the UI or a check must act on it. |

## Closed in this increment (within the approved N2 and Slice 4 scope)

- **Specialist evidence (G1).**
  - Each specialist read gets the same `source-XX-part-NN.txt` evidence reference that `readDocument` would give it. The child receives the reference and must cite it per statement, labeling each statement ORIGINAL, INTERPRETATION or CALCULATION and listing what is UNRESOLVED.
  - Main Think receives `evidence[]`: reference, document, version, digest, location and the original excerpt, up to 1,200 characters, with a truncation flag.
  - The readings join the turn's evidence references, so Main Think can quote and cite them exactly like its own. Workbook quote verification applies unchanged.
  - Tested: the finding carries its excerpt at the exact version and location, and a workbook citing the specialist's reference passes the existing quote check.
- **Compaction attribution (G2).** The summary instructions now require document names, version IDs, locations and evidence references to be copied verbatim with the statement they support. They also require deadline triggers and conditions to stay with their requirement, and claim kinds to stay distinguished.
- **Working memory.** The block description asks for evidence pointers (document, version, location), never a conclusion alone. Memory remains non-evidence.

## Smallest next steps (for approval; no new evidence infrastructure)

1. **Persist the reference, not a copy (G4).**
   - Add `location` and `selection` columns to `think_reader`, an in-place migration like earlier columns. Persist the evidence reference per executed selection.
   - A reference in any turn then resolves to run, version, digest, location and selection.
   - The excerpt is re-read on demand through the authorized Reader (`readOriginalForTurn` path, current authorization rechecked) rather than stored. Revocation therefore also hides the excerpt.
   - A bounded stored excerpt is the alternative if re-reading on view is too slow. It is a decision for the owner, because it stores clinical text again.
2. **Claim-level citations in replies (G3).**
   - Main Think cites `[source-XX-part-NN.txt]` inline, as specialist findings and workbooks already do.
   - The Product API resolves the turn's references (from step 1).
   - The thread renders each citation as a chip that expands to name, version, location and excerpt, and links to the original at that page or range through the existing authorized document view.
   - Uncited material statements stay visible as uncited. There is no new citation store.
3. **Brief and Writer linkage (G5).**
   - Allow `RequiredItem.sources` entries to name an evidence reference besides a file name. The approved value then links to the reading, version and location that established it.
   - Show it in the existing document review panel next to the Writer's reported location and the Judge's evidence.
   - Official documents stay clean: citations appear only in the review interface.
4. **Claim types (G6).** Keep them instruction-level until step 2 shows where a structured label is needed. Then use an optional label on a citation (original, interpretation, calculation, user, decision, unresolved) rather than a new schema.

## Evaluation

Add to the integrated live evaluation rubric:
- **Attribution correctness:** each cited reference supports its statement at the stated version and location, and no material claim is left uncited.
- **CRA verifiability:** the time and steps for a CRA to verify a deadline or requirement from the reply, from a specialist finding and from the review panel.
- **Survival across compaction:** the share of references and locations that survive compaction.
