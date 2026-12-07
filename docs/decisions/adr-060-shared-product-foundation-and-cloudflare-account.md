# ADR-60 Shared product foundation and Cloudflare account portability (owner constraints 2026-12-04)

**Sources:** two owner clarifications of 2026-12-04 to the approved Product Foundation implementation. Architectural and deployment constraints, not slice 1 scope.

1. **Shared foundation, not per-feature systems.** Vertical slices extend one product foundation. Knowledge and operational records added later must be reusable by existing features: for example, slice 3 contact logs, approved operational records, open issues and monitoring history become usable context for slice 1–2 document production and review; IRB Watch Institution Knowledge becomes usable by drafting, review, project Q&A and monitoring; future EDC, email and NAS integrations extend the information and tools available to existing capabilities.
   - Keep document-based knowledge and structured operational records distinct; do not force everything into documents, embeddings or one database.
   - Think discovers authorized information through extensible tools; Harness and Judge receive the relevant original sources or attributable structured evidence.
   - Common authorization, provenance, version identity and applicability contracts apply to every domain. Adding a domain or connector must not require redesigning existing features (source-specific tools and workflow validation may still be needed).
   - No future connectors, speculative abstractions or unavailable knowledge domains are implemented now. Slice 1 already routes every source through one registry identity (organization, document, immutable version, digest, scope, derivation) and one authorization check, which later domains reuse.
2. **Cloudflare account portability.** Mira will move to a company-owned Cloudflare account by a **fresh deployment**, not an automatic migration of historical Studio state.
   - No account ID, gateway ID, resource identifier, domain or authentication setting in application logic or the product domain model; account-specific configuration and credentials stay in Wrangler configuration, variables and secrets per environment.
   - Development, staging and production stay independently configurable; a fresh environment (Workers, Durable Objects, R2, Containers, AI Gateway, Access) must remain provisionable. Mira's user and organization identities are independent of the account and of the authentication configuration.
   - The resources to recreate are listed in [development.md](../development.md#fresh-environment-in-another-cloudflare-account-portability-inventory).
   - Historical evaluation evidence and existing development resources are preserved. No transfer, cross-account deployment, billing change, data deletion or credential rotation without separate authorization.
