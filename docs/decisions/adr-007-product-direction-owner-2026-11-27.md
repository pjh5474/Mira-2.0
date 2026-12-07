# ADR-7 Product direction (owner, 2026-11-27)

Mira is a clinical-research agent platform, not a fixed pipeline. Priorities: output quality, practical speed, sustainable cost, demonstrable advantage over direct ChatGPT/Claude, CRA workflow specialization; existing implementation choices yield to these. Specialization lives in Skills and scoped context, not hardcoded clinical logic. Think need not sit in front of explicit document tasks. Details and roadmap: `docs/architecture.md` "Direction". Nothing in ADR-7 authorizes building RAG, caches, Judge or project management now; synthetic data only.
Verified pricing (platform pricing page, 2026-11-27): claude-sonnet-5-5 $2/MTok input, $10 output, $2.50 cache write (5m), $4 (1h), $0.10 cache read; no long-context surcharge.
