# Future research: Specialist Consultation and Context Enrichment (note, 2026-12-08)

**Status.** Research note only. Nothing is designed, authorized or implemented. Recorded at the owner's request alongside the production/test separation ([ADR-77](../decisions/adr-077-production-test-separation-and-continuous-pilot.md)); the sub-agent architecture investigation is a separate, read-only task and does not change the environment separation.

**Questions to study later.**
- **Specialist Consultation.** Could Think ask a narrowly scoped specialist (for example a regulatory, monitoring-procedure or document-format specialist) for a bounded answer, instead of carrying every skill in one context? What is the unit: a Skill loaded on demand, a separate model call, or a sub-agent with its own context and budget?
- **Context Enrichment.** Could a cheap pre-step assemble the relevant project documents, SOP passages and prior decisions before Think or the Writer starts, so the primary model reads less and cites better? How would enrichment stay inside the conversation's authorized sources and the existing Reader?

**Constraints any design must keep.** Every model call through the metered boundary (`getAIBinding()`), booked in the conversation ledger and the pilot envelope; no unmetered handle, fallback model or automatic retry; organization authorization and conversation source scoping; audit and version identity; explicit paid approval for the Writer; measurable benefit against SIM-WREN-style evaluations before adoption (governance questions in the [decision index](../decisions/README.md)).

**Inputs.** SIM-WREN Round 1 findings ([results](../experiments/sim-wren-eval-1-results.md)); [direct evidence and context augmentation](direct-evidence-and-context-augmentation.md); [CRA knowledge integration](cra-knowledge-integration.md).
