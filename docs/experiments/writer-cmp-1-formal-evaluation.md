# writer-cmp-1: formal evaluation, unblinding and model decision (2026-12-08)

**Status: final.** This record states the owner-side formal SIM-WREN evaluation as provided by the owner. It is kept separate from the [preliminary qualitative evaluation](writer-cmp-1-preliminary-evaluation.md), which is unchanged. It does not reproduce the sealed answer key or its criteria text.

## 1. Unblinding

The owner's statement of the mapping matches the sealed `runs/sim-wren/writer-cmp-1/mapping/blind-mapping.json`, which was read only after the formal scoring was final:

| Blind label | Arm | Model |
| --- | --- | --- |
| Document-X | B | `claude-opus-5-5` |
| Document-Y | A | `claude-sonnet-5-5` |

## 2. Formal scores (44-point rubric)

| | Document-X (Opus 5.5) | Document-Y (Sonnet 5.5) |
| --- | --- | --- |
| Total | **38 / 44** | **38 / 44** |
| Critical criteria K2–K5 | Pass | Pass |
| K1 | Not applicable to the Writer-only comparison | Not applicable |
| Additional unsupported-claim deductions | 0 | 0 |
| Completion and effort | Normal completion, `medium` | Normal completion, `medium` |
| Settled cost (ledger estimate) | $1.015433 | $0.348213 |
| Wall time | 206.7 s | 118.0 s |
| Model messages | 18 | 10 |

## 3. Decision

**Sonnet 5.5 remains the default Writer.**
- The scores are equal, and Opus cost about 2.9 times as much and took about 1.75 times as long.
- Opus remains a possible future option for more complex tasks. This experiment does not justify replacing Sonnet.
- No model setting was changed: Production and company-test both keep `MIRA_MODEL` set to `claude-sonnet-5-5`.

## 4. Interpreting the scores

Equal scores do not mean every missing point is a Writer failure. Some partial-credit outcomes follow from intentional constraints in the approved brief:
- The letter's issuance date is reserved for the owner.
- Completion of the escalation is unconfirmed.
- The returned-kit discrepancy is kept as an internal follow-up item.
- Unsupported claims about the timeliness of SAE reporting are restricted.

The original 44-point rubric is preserved. **Future evaluations will report four dimensions separately**, so that a correct refusal to invent or prematurely confirm a fact is not read as a drafting defect:
1. **AI draft quality:** structure, completeness of what the sources support, clarity and layout.
2. **Clinical and evidence integrity:** correct sources and versions, no unsupported claims, decisions kept apart from actions and outcomes.
3. **Human-reserved decisions:** items correctly left to a person (issuance, signatures, confirmations), credited as correct handling.
4. **Final issuance readiness:** what still blocks sending the document.

Scores must not be improved by instructing the Writer to invent facts or to confirm them prematurely.

## 5. What happens next

The next milestone is improving document production quality in the existing Writer, not adding agents. The proposal: [document-production-quality-proposal.md](../research/document-production-quality-proposal.md).

The following stay separate work items, not combined with the DOCX improvement:
- the false-negative investigation for the deterministic Content Assessment;
- Think-side brief quality and the `monitoring-follow-up` Skill;
- internal follow-up tracking for information excluded from site-facing documents;
- the Product Judge with human-approved revision;
- specialist consultation, only after the remaining independent research gap is established;
- interactive clarification and pre-production readiness (Think Intelligence milestone, before full specialist orchestration): [architectural intent](../research/interactive-clarification-pre-production-readiness.md).
