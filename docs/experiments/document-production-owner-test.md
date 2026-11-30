# Delegated document production owner test

The handoff uses Think for evidence and the existing Claude Code Writer for editable DOCX production. The new path is local until a separate deployment and spending authorization.

## Synthetic case

Create **SIM-LINDEN** and upload the [Word template](../../evals/document-production/site-visit-follow-up-template.docx) with role `template`, plus the [visit evidence](../../evals/document-production/visit-evidence.txt) with role `evidence`. The template contains fixed headings, a header, a footer, editable fields, a styled action table and a blank human-review section.

## Owner sequence

1. In the Think brief phase, submit the first prompt below. In Studio, review the proposed instructions, selected sources and SHA-256.
2. After the operator switches to the approved Writer phase, reload Studio and confirm the reviewed proposal and reservation. Download the DOCX and inspect the rendered preview and `notes.md`. Open the DOCX in Word and confirm that text and table cells are editable. Use a disposable copy for any sample edit. Preserve the downloaded original.
3. In the Think review phase, submit the second prompt below. Verify that Think reads the actual draft body and action table and binds the revision to the prior proposal. In the final Writer phase, confirm the reviewed revision. Compare both versions and confirm that the targeted formatting change leaves the rest intact.

**Brief prompt**

> Use the visit evidence and the uploaded Word template to propose an editable site monitoring follow-up named site-visit-follow-up.docx. Fill the applicable fields and action table. Preserve the template's fixed text, header, footer, and human-review section. Keep any unverified item open.

**Review and revision prompt**

> Read the delivered Word draft, including its action table, and review it against my request and the visit evidence. Report source accuracy separately from layout and structural findings. Propose a targeted revision of this exact draft named site-visit-follow-up-revised.docx. Make the open disposition bold without changing its wording. Preserve everything else unless you identify a specific issue and explain the correction before proposing it.

For visual acceptance, compare every page with the template and between versions. Check page flow, headings, table geometry, wrapping and readability, header and footer, and blank signature and review date. Record structural checks, page inspection and editability separately. Verify the original template SHA-256 before and after and preserve both draft digests.

For clinical content, check the difference between receipt of the updated register and confirmation of training completion. Locate the owner and target date in the action tracker, and check that unresolved confirmation and the limits of the evidence are stated. Layout approval and substantive approval are separate human decisions.

Keep the two mode gates mutually exclusive, preserve each accounting record, then restore and verify echo at closure.

## Proposed live allocation

- One fresh synthetic SIM-LINDEN case on the existing private `mira-dev` deployment. Two owner-submitted Luna turns, one per phase. Use `docprod-brief-01` with `--workspace --document-production` and `docprod-review-01` with `--workspace --document-production --originals`. Reserve $0.10 per turn under the existing $0.30 Think case and experiment ceilings. The brief uses TXT evidence and leaves actual Word template inspection to the Writer.
- One initial Claude Writer run and one targeted revision, each separately confirmed in Studio. The proposed Writer allocation remains up to $2.00, with up to $1.00 per run. The existing shared case ceiling remains $2.00 for all model spend. Admission protects $0.20 for the planned Luna turns, so Writer admission has at most $1.80 of usable capacity in the fresh case. Think spend reduces the protected remainder as it is recorded in the same ledger. The 30-turn lean Writer profile, 30-minute watchdog and stop grace remain in force. Reservations and watchdog limits use estimates. If actual spend exceeds a reservation, pause if the next phase cannot be admitted.
- Plan up to three `standard-3` placements, two Writers and one bounded Think reader in review. Allow up to 4,400 planned instance-seconds including guard and termination allowance. At full provisioned CPU, memory and disk rates that projects to about $0.27 before egress and platform overhead. Request a separate $0.30 compute allowance and account for observed placements and termination. [Cloudflare container pricing](https://developers.cloudflare.com/containers/platform/pricing/)
- Settle each phase before switching through verified echo. Stop on unknown spend, an unexpected placement, or a failed approval or safety gate. Use the existing accounting and teardown procedure, then verify the restored echo version twice.

Studio offers a manual retry after affirmative zero-spend, pre-dispatch settlement. Review and confirm the same brief again. Retries get distinct run IDs and the same retry action recovers one attempt. At most three attempts are recorded per proposal. Any compute placement still counts against the approved demonstration allocation.

The Writer accepts up to 50 MiB per selected case file or delivered artifact and 100 MiB combined input. Think can inspect an emitted DOCX up to 8 MiB in a phase with originals enabled. Larger drafts remain available through the authenticated download. Input inspection labels report observed tool access, which can cover only part of a file. The owner reviews clinical claims against the cited locations.

## Local handoff check

```powershell
node --test --test-timeout=180000 --test-name-pattern "document production" scripts/think-rt/workspace.test.mjs
```

The local Workerd fixture passed using the real Think SDK and Studio routes with scripted model and specialist results. It exercised source scope, exact owner confirmation, duplicate-start recovery, byte-verified editable artifact delivery, unchanged template bytes, production findings, draft inspection and revision lineage. All 54 Think runtime tests passed. The template was independently opened with python-docx and checked for editable fields, table geometry, header and footer, and blank signing fields. Page rendering and the quality of a live specialist-produced draft remain to be verified.
