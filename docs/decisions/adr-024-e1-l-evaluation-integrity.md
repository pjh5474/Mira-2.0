# ADR-24 E1-L evaluation integrity

Separate authorized emergency runtime shutdown from normal echo restoration and financial closure. Emergency echo deploys only the safe gates, skips container rollout and verifies the exact version before claiming shutdown. Preserve the original experiment ledger for later reconciliation.

Require a complete freeze-bound, hash-matched run, known paired settlement and independent safety evidence for offline PASS. Record unavailable evidence explicitly. Check the 80% continuation threshold before submission and still enforce the full cap after settlement. Classify confirmed provider rejection separately from missing terminal evidence. Both streaming routes settle only from complete SSE frames, with full usage and explicit terminal evidence. No Luna profile, BYOK controls or input allowlist changed.
