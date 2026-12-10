# ADR-85 Persistent evidence references and claim-level citations (G3, G4, G5)

**Owner authorization (2026-12-10).** The [evidence traceability assessment](../research/evidence-traceability-gap-assessment.md) is accepted. Implement the smallest persistent evidence reference on the existing `think_reader` records and the source registry (G4), claim-level citations in Product conversations (G3), and precise references for approved required-content items (G5). Reuse the registry, Reader locations, turn evidence references, the required-content contract and Judge evidence; build no separate evidence-management framework or RAG citation system. No paid execution, provisioning, deployment or Production activation is authorized by this decision.

## Decision

**Reference (G4).**
- Every successful original selection read by Main Think (`readDocument`) or the procedural specialist (`specialistRead`) gets a reference `ev-NNNN`.
- The reference is unique within the conversation's ProjectAgent and never reused.
- It is stored as columns on the existing `think_reader` row of that run and ordinal (`src/agents/evidence-reference.ts`):
  - origin (turn or specialist);
  - document name, registry version ID and sha256;
  - the validated selection and the Reader's location;
  - limitations;
  - the SHA-256 and length of the returned text, and the Reader ID.
- The text itself is not stored. A `failure` or outline-only reading gets no reference.
- The tool result gives the reference to the model.
- The turn-local `source-XX-part-NN.txt` names remain for workbook quotes inside a turn. They are never resolved across turns; in a later reply they show as unavailable (`turn_local`).

**Citations (G3).**
- Product instructions ask for claim-by-claim citations in square brackets (`[ev-0007]`).
- They also ask for labels: (user-provided), (calculation) with its inputs, and (decision by <role>).
- `#workspaceTurn` returns `citations` for the reply. Each is resolved from the conversation's own records: document name, version ID, location, origin and limitations. Otherwise it is `unavailable` with a reason (`not_found`, `turn_local`).
- No run ID, grant, storage key or internal ID reaches the browser.
- The conversation view shows:
  - numbered inline chips, with unresolved chips visibly distinct;
  - a citation list with the document name and registry version label, location and origin;
  - an expandable excerpt, the limitations recorded at reading, and a link to open the authorized original at that exact version;
  - the stated note that the file does not open at the location.

**Excerpt on demand.**
- `GET /api/orgs/<org>/conversations/<id>/evidence/<ref>` re-reads the pinned original through a one-shot DocumentAgent `evidence-<uuid>`.
- Authorization is rechecked live: conversation access (`assistant.use`), `readVersion(view)` and the digest of the version.
- The read uses the same isolated Reader container and the same selection. It creates no `think_reader` row, books no request, uses no Reader allowance of any turn, makes no model call, and opens no execution contract. The container is stopped afterwards.
- The response distinguishes the **historical** record (location and limitations at reading) from the **new extraction**. `matchesCitation` compares the new text's digest and location with the recorded ones; a difference is shown.
- A current version is never substituted. A version that is no longer registered or accessible yields `not_registered` or `inaccessible`.
- Each excerpt is audited as `document.evidence_excerpt`. There is no cache: latency must be measured in a real container first.

**Required content (G5).**
- `RequiredItem.evidence` is an optional list of up to 8 references. `RequiredItem.sources` keeps its file-name meaning.
- At `proposeDocument`, each reference is resolved against the conversation's records. The cited document must be among the proposal's files by name and digest; otherwise the proposal is refused (`evidence_reference_unknown`, `evidence_not_given`).
- Resolved identities `{reference, name, versionId, sha256, location}` are stored on the proposal and included in its hash only when present. They are carried into the execution contract.
- The Writer gets a pointer line only when evidence exists.
- **Judge scope (clarified 2026-12-10, Codex review of `95156cc`).** The evidence identities are part of the execution contract, so a Studio Judge run that inherits a Writer's instructions sees them. Automatic handoff of the evidence contract from a Product run to a Judge is **not implemented**: the reachable Product review path is human review. Product-to-Judge integration is separate work.
- **Reply citations are bound to publication (F5, 2026-12-10).** A reply's reference resolves only to a reading by its own request or by a request booked before it. A reference that was unavailable when the reply was published stays unavailable, even if a later reading receives that identifier.
- The formal document is not changed: references stay in the production record, not in the output.

**Attribution (G6).** Only the reply labels above. No new structure.

**AI Search compatibility.** A retrieved chunk is a pointer. It becomes evidence only when the Reader reads the original and a reference is recorded.

## Consequences

- References survive continuation, compaction, working memory and the specialist, because they are conversation-scoped records rather than turn text. A reference from another conversation or an invented one is unavailable, never resolved to something else.
- References recorded before this change do not exist; earlier replies show their turn-local names as unavailable.
- Excerpt latency in the real Reader container is unmeasured. The local preview uses the Product DOCX text view as a labelled stand-in.
- The Reader's location string is English ("Page 4", "Body blocks 3–end") and is shown as is.
- Claim-level citation quality (support, quote fidelity, attribution) is instruction-level until the live evaluation; it is not proven semantic correctness.

## Verification (offline)

- Real-SDK suite 128/128, including `product-evidence.test.mjs`: a reference cited across turns, outline readings without references, and evidence identity carried into the brief.
- Product 68/68, including excerpt match, differs, not_found, invalid, not_registered, another user, digest mismatch, revoked site access, turn-reader refusal and audit.
- Browser check 309/309, including 9 citation checks and screenshots in [evidence citations](../features/evidence-citations/).
