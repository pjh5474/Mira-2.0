# Container Billing Reconciliation (read-only, company account, 2026-12-11)

Source: the `containersUsageAdaptiveGroups` analytics dataset (allocated memory, byte-seconds), read with the company Wrangler login; `usage.mjs` (daily, per application) plus an hourly query. Rate $0.0000025 per GiB-second; 25 GiB-hours a month included. Nothing was changed.

| Date (UTC) | Production `company-dev` | `company-test` |
|---|---|---|
| 12-07 | 228.3 GiB-h ($2.05) | — |
| 12-08 | 208.6 GiB-h ($1.88) | 598.3 GiB-h ($5.39) |
| 12-09 | 84.3 GiB-h ($0.76) | 660.0 GiB-h ($5.94) |
| 12-10 | — | 463.9 GiB-h ($4.17) |
| 12-11 | — | 19.0 GiB-h ($0.17) |
| **Total** | **521.2 GiB-h ($4.69)** | **1,741.2 GiB-h ($15.67)** |

All usage: 2,262.5 GiB-h, $20.36 at list price; less the 25 GiB-h inclusion ($0.23) = **$20.14**, against the $19.96 shown (the difference is within the dashboard's daily lag and rounding). The account has only these two container applications; nothing else is billed.

**Attribution.**
- **Production** (12-07 to 12-09, none since): the two orphaned containers found on 12-11 (about 50 h and 17 h at 8 GiB, estimated 536 GiB-h) account for it. Production has run no containers since 12-09.
- **company-test**: the hourly series is flat at 32, then 24, then 16 GiB-hours per hour, from 12-08 until 12-11 01:00 UTC, then about 0. That is four, then three, then two idle 8 GiB containers running continuously (pre-fix orphans and 30-minute idle tails at the old 8 GiB size), not test work. It stopped when the orphans were stopped and the lifecycle fix (stop on finish, 3 GiB) took effect; nothing has run since.

**Conclusion.** The increase is the delayed billing of orphaned pre-fix containers, now stopped; there is no ongoing leak. Remaining risks are unchanged: Production still runs the pre-fix code (inactive; deploy the fix before using containers there), and why idle timeouts did not stop the Dec-8 orphans is still unexplained (mitigated by stop-on-finish and the sweep).
