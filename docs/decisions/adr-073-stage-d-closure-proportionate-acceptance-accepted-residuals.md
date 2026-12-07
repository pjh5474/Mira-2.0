# ADR-73 Stage D closure: proportionate acceptance, accepted residuals and the synthetic-pilot PDF-copy exception (owner decisions, 2026-12-07)

**Context.** The [independent closure verification](../reviews/2026-12-07-stage-d-closure-verification.md) (Codex) of `fe3084c` returned NO-GO. It found:
- SD-03 and SD-04 closed, and SD-06's deferral accepted;
- SD-01, SD-02, SD-05, SD-V01 and OWN-01 partially closed.

The review is kept unchanged.

The owner sets a general principle: development and acceptance criteria are proportionate to real CRA workflows, how often a case actually occurs, its operational impact and its security risk. The aim is practical evaluation, not an open-ended stabilization cycle.

These are **owner acceptance and risk-scope decisions**. They are not claims that every technical finding is fixed.

**Decision 1: finding dispositions.**

| Item | Disposition |
|---|---|
| SD-01 | Core corrections accepted. The residual in-session reauthorization edge cases are **accepted for the synthetic-data pilot** and deferred (Decision 2) |
| SD-02 | Small correction: consent is discarded for good when the identity changes |
| SD-03, SD-04 | Closed (independently verified) |
| SD-05 | Small correction: starting documents are dropped when the effective project changes |
| SD-06 | Deferral accepted |
| SD-V01 | The independently verified core authorization behavior is accepted. Its in-session cache edge case is deferred with SD-01 |
| OWN-01 | The rendered-preview implementation is accepted under the PDF-copy exception (Decision 3) |

**Decision 2: accepted SD-01 residual (synthetic pilot only).** A user's access can change elsewhere while that user is already viewing authorized content. In that case, content this browser already received may stay visible briefly while the page rechecks access. The review saw two cases:
- the draft title and embedded PDF during a focus-triggered recheck;
- a cached conversation title on Back into a conversation list while the denial was pending.

New entries, direct loads, Back into a draft, and every new request still wait for the server, and any denial removes the cached content.

Still enforced, and not weakened:
- server-authoritative authorization, and current authorization for every new document request;
- organization, project and site isolation, and blinding restrictions;
- exact-version authorization;
- denial of unauthorized text, preview and original export requests.

Not introduced: real-time permission synchronization, more authorization polling, a general cache-security framework, browser lifecycle state machines, or infrastructure for instant revocation.

This acceptance does **not** establish readiness for real clinical data.

**Decision 3: rendered PDF copy (exception to ADR-62 decision 4, synthetic pilot).** ADR-62 says drafts leave Mira only through the audited export, and gives reviewers without export permission a read-only text view. For the synthetic-data company pilot, a user authorized to review a draft (`draft.review` or `draft.export`, with the same site, blinding, scope and derivation checks) may receive its rendered PDF.
- The browser's viewer can save and print it. It is a **document copy**, not an enforceably read-only artifact, and is not described as one.
- The original DOCX stays behind `draft.export` and its audited export.
- The PDF delivery is audited as its own action, `draft.preview_pdf` (초안 PDF 사본 제공), with the version's SHA-256. The extracted-text view stays `draft.review_view`, whose recorded detail now says "extracted text view".
- No new role, permission type, DRM, custom rendering or download prevention.
- Document identity, scope, authorization and storage boundaries are unchanged.
- The document-copy policy for real clinical data needs separate acceptance.

**Decision 4: development priorities.** Going forward, these come first:
- actual document quality, accurate source discovery and clinical factual correctness;
- correct project and document context;
- ordinary CRA and PM workflows;
- less human review and correction effort;
- practical project awareness and continuity.

Rare frontend state transitions and non-critical edge cases are documented and deferred unless they present a demonstrated material security or correctness problem. Test counts and the elimination of theoretical edge cases do not measure product maturity.

**Next.**
- Focused verification of the SD-02, SD-05 and OWN-01 audit corrections against these criteria only.
- Then the ADR-72 sequence: owner acceptance, company React deployment (separately authorized, with `/app-next` Access coverage first), synthetic Echo acceptance and the SIM-WREN evaluation.
