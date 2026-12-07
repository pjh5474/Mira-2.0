# ADR-72 Stage D corrections, faithful document preview and evaluation-first roadmap (owner decisions, 2026-12-07)

**Context.** Two independent reviews of `slice-2` at `c0b013b`, both kept unchanged:
- the [Stage D frontend acceptance review](../reviews/2026-12-07-stage-d-independent-frontend-acceptance-review.md) (Codex): **NO-GO** for a controlled company deployment of `/app-next`, with three blocking browser defects (SD-01 to SD-03), two workflow defects (SD-04, SD-05), one inherited limitation (SD-06) and a required generated blinded-draft browser verification (SD-V01);
- the [product strategy review](../reviews/2026-12-07-independent-product-strategy-review.md) (Grok, advisory): the architecture is sound, but engineering maturity is not evidence of product usefulness.

**Decision 1: correction pass, not a new increment.** The owner accepts the NO-GO. The Product, React, agent-boundary and Cloudflare architecture remain accepted. The pass covers only:
- the mandatory SD-01, SD-02, SD-03 and SD-V01;
- SD-04 and SD-05, in the same pass;
- recording SD-06 as a deferred single-organization pilot limitation.

The original findings and reproduction conditions are authoritative. Closure needs Codex's independent verification; developer verification is not acceptance.

**Decision 2: faithful document preview (OWN-01).** For CRA review, the document's visual form is a material requirement:
- tables, institutional forms, layout, checkboxes, headers, footers and signature areas.

Investigate the existing rendering and reuse it where a bounded integration allows:
- the visual preview becomes the primary view of a generated draft;
- extracted text stays as the second view;
- assessment, sources, formal review and DOCX export are unchanged.

The preview must correspond to the exact version, stay behind Product authorization, audit and revocation (SD-01), and must not act as export. LibreOffice is not claimed to reproduce Word pagination; the DOCX is the original. New infrastructure, image changes, a new persistence contract or material runtime cost would need a separate approval.

**Decision 3: evaluation before further product building.** Next sequence:
1. Stage D corrections and focused verification.
2. Independent closure verification.
3. Owner acceptance.
4. Separately authorized company React deployment.
5. Synthetic Echo runtime acceptance.
6. Separately authorized SIM-WREN live-model evaluation.
7. A product development decision based on that evidence.

The preview is not a prerequisite for the practical model evaluation.

**Decision 4: conditional post-evaluation roadmap.** Judge-assisted review, finding decisions, selective revision, re-review and release are **not** an automatically approved sequence. This changes steps 4–6 of the 2026-12-05 development sequence from planned next builds to candidates. The next priority follows the observed failure or value:

| Observed in the evaluation | Next priority considered |
|---|---|
| Discovery failure | Improve relevant document discovery |
| Wrong version or applicability | Improve temporal and source context |
| Missing required content | Investigate Think and Writer responsibilities |
| Unsupported claims | Improve source grounding and verification |
| High manual review effort | A minimal, explicitly requested Judge integration |
| Satisfactory document quality | The smallest project-continuity feature |

The project-continuity candidate:
- a person confirms the actionable follow-up items of a monitoring follow-up letter;
- the confirmed items keep their source and project and site scope;
- they can be retrieved in the next conversation or the next visit's preparation.

Draft content never becomes a confirmed operational fact automatically. This is a candidate, not an authorization.

Not started in this pass:
- a Monitoring Companion platform;
- a general operational record system;
- vector search;
- enterprise connectivity;
- a revision pipeline.

**Decision 5: SIM-WREN procedural clarifications.** These leave the scenario, sources, gold and critical criteria and the owner-held answer key unchanged:
- both systems complete the same supplied DOCX template;
- record the actual model, product and configuration;
- score the two letters without system labels where practical;
- record one-time setup apart from per-task effort;
- record interventions and actual correction time;
- keep discovery evidence, isolation checks and document quality distinct;
- do not attribute model-family differences entirely to Mira's architecture;
- do not claim general superiority from one synthetic scenario.

The clarifications are recorded in [the procedure](../experiments/follow-up-letter-comparison-procedure.md#7-procedural-clarifications-owner-2026-12-07).

**As implemented on `slice-2` (developer verified, 2026-12-07).** Details are in the Stage B record, [Stage D correction pass](../research/ui-ux-stage-b-design-discussion-2026-12-06.md#stage-d-correction-pass-2026-12-07).
- Frontend corrections for SD-01 to SD-05.
- The SD-V01 fixture and browser scenario.
- OWN-01 as a bounded reuse:
  - the Writer container already renders every DOCX deliverable with LibreOffice and stores the PDF bound to the artifact's SHA-256;
  - a new read-only Product route, `GET versions/<id>/preview`, serves that PDF under the review view's authorization and audit;
  - `/app-next` adds `frame-src blob:`, as Mira Studio already does.
- No schema, permission, persistence-contract, container-image or `wrangler.jsonc` change. Nothing deployed.

**Consequences.**
- Company React deployment waits for the independent closure verification, owner acceptance and the `/app-next` Access prerequisite ([checklist §C.5](../deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized)).
- What follows SIM-WREN is chosen from its evidence.
