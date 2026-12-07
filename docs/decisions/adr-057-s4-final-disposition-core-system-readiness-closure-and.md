# ADR-57 S4 final disposition, Core System readiness closure and Product Foundation transition (owner decisions 2026-12-04)

**Sources:** the independent S4 evaluation and two-evaluator adjudication (developer-shareable summary outside the repository, `Mira-S4-Independent-Report-2026-12-04/developer-summary.md`; owner-only report, answer keys and sealed scoring material not accessed), the [S4 record §14](../experiments/s4-integrated-evaluation-record.md#14-final-disposition-owner-2026-12-04), and the independently verified readiness corrections (limitations).

1. **Company Knowledge: adopted for the tested uploaded-document Judge path only.**
   - Both knowledge-enabled runs found 4/4 grounded procedural defects; both controls found 0/4.
   - All four runs kept factual and unsupported-item coverage. Both evaluators counted fewer false confirmed defects in every cross-arm comparison.
   - The tested combination is preserved as a whole: original Company Knowledge sources, task-specific source roles (C3), requirement elements and the improved review guidance.
   - No independent causal effect is claimed for any single component. No validated Company Knowledge use is claimed for other workflows.
   - No separate Clinical Core Skill or Think Consultation experiments.
2. **Overall S4 acceptance: WITHHELD.**
   - The VEILWATER required reply-route omission and the unmet DUSKMARSH selection requirement stand.
   - Owner adjudication of DUSKMARSH:
     - four distinct findings approved for change, plus two accepted without change;
     - six authorized locations correctly modified, unrelated content preserved;
     - findings accepted without edits do not count toward the six-to-ten changed-finding requirement.
   - Successful execution of the actually authorized revision scope is recognized, without acceptance credit for the selection requirement.
   - S4 is not rerun and its criteria are not relaxed.
3. **Core System readiness: closed.**
   - F1 (cancellation race; final correction `e645b88`), F2 (elements) and F3 (revision binding) were independently verified and closed.
   - Deployed echo version: `0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`.
   - Product Foundation and feature development are approved with synthetic data in an internal testing environment, with human evidence review, approval and release checks.
   - Real clinical data and production use remain unauthorized.
   - Standing prerequisites:
     - the template-seeding activation prerequisite (`MIRA_SEED_SETUP` stays disabled);
     - the `agents` 0.34.1 launch-record upgrade verification;
     - the ADR-53 §6 real-data prerequisites.
4. **Evaluation limitations preserved:**
   - partial blinding;
   - deployment identity from capture time, not run start;
   - the four unexercised planned paths;
   - no same-input direct-model comparator;
   - L12's deviation (D2);
   - L13 diagnostic only;
   - all frozen scoring criteria and historical evidence.
5. **Required-content carry-forward.** The VEILWATER omission is a concrete document-production quality issue. The evidence-based diagnosis and the reusable correction (required-content contract, Writer rule, completeness ledger) are in the [Product Foundation plan §11](../research/product-foundation-implementation-plan.md#11-required-content-correction-s4-veilwater-carry-forward). They go into the first document-production vertical slice, with focused acceptance.
6. **Transition.**
   - Core System correction work ends here.
   - Product Foundation proceeds as cohesive, user-facing vertical slices. The [implementation plan](../research/product-foundation-implementation-plan.md) is proposed for owner approval before any implementation.
   - Studio remains the developer and evaluation environment.
