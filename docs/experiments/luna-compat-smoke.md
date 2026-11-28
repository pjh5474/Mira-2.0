# GPT-6-Luna compatibility smoke

The authorized smoke is complete. See the [CONDITIONAL PASS closure](luna-compat-results.md) for results and the remaining audit limitation. The commands below retain the operator procedure. A repeat needs separate authorization.

The local preflight is implemented. The owner must separately authorize the deployment, paid requests and echo redeployment. Use the [standing owner attestation](../development.md#standing-mira-dev-ai-gateway-attestation) for the existing private `mira-dev` Gateway and reopen it only if concrete evidence calls the configuration or routing into question. Record request-level enforcement of `cf-aig-no-wholesale: true` on the Workers binding path. Leave credentials and Gateway settings as found. Stop if BYOK-only routing cannot be established. [Cloudflare provider-credential enforcement](https://developers.cloudflare.com/ai-gateway/features/unified-billing/#prevent-unified-billing-fallback-for-byok-third-party-providers)

## Commands

Run the offline plan check at any time.

```powershell
node scripts/luna-compat-smoke.mjs --dry
```

Run the remaining commands only after authorization. Use a fresh experiment suffix on each approved run. Supply the existing alias name and the exact Worker version shown by the verified Think-mode deployment. The tools read the existing local admin and Studio tokens from the ignored `runs/` files.

```powershell
$env:MIRA_BASE = 'https://mira-dev.warwarsn.workers.dev'
npm run mode:status
$experiment = 'luna-compat-01'
$alias = '<existing-openai-byok-alias>'
npm run mode:think -- --confirm --experiment $experiment --cap-usd 0.09 --model openai/gpt-6-luna --byok-alias $alias
# Continue only if the command succeeds and prints the verified version.
$version = '<verified-worker-version-uuid>'
node scripts/luna-compat-smoke.mjs --confirm-experiment --experiment $experiment --version $version --out "runs/$experiment"
```

The first two requests use fresh empty cases and the same synthetic Korean prompt derived from M06. Its shared prefix makes a provider cache hit possible. Both replies must be Korean and fully accounted. The third uses T06 and its development fixture filenames as synthetic metadata. Exactly one valid inventory proposal must park for approval. Do not approve it. The runner makes at most three sequential asks, each with a $0.03 reservation, in a $0.09 experiment envelope. The per-case Think limit is $0.10. Each ask permits at most five model invocations, 16,000 estimated input tokens and 768 output tokens per invocation, with zero retries. Ledger amounts are Standard list-price estimates.

The runner records deployment and request identifiers, available gateway log and provider IDs, terminal status, numeric usage, the synthetic reply or proposal, and paired settlements in a new ignored directory. Use the gateway and OpenAI dashboards to corroborate provider, gateway and credential source with the captured identifiers where available. Record metadata only. Keep gateway payload logging off. A zero cache hit leaves cache reuse unverified and does not by itself fail compatibility. Confirm cache-write usage fields and the 30-minute Standard rate against the captured usage. Stop on provider rejection, unknown usage, mode drift, unexpected execution or an accounting discrepancy.

## Restore echo on success or stop

Check that submitted requests have settled in both ledgers. If polling was interrupted, recover the submission ID from the run directory or inspect the case’s Think requests as admin. Flush pending settlements through the existing admin route and preserve any unknown-spend records for audited reconciliation. The mode command checks the case ledgers and experiment ledger and refuses when their state cannot be established or while accounting is open.

```powershell
npm run mode:echo
npm run mode:status
```

Require two consecutive exact-version echo reads from the mode command. Confirm Think and paid Claude execution are both off. If restoration cannot be verified, stop the experiment and report the current version and accounting state to the owner. E1-L requires a separate authorization, compatibility results, independently held materials and its final freeze.

If normal restoration is blocked and emergency shutdown is explicitly authorized, run `node scripts/mode.mjs shutdown --confirm`. Keep the original experiment ID and evidence. This deploys echo with paid Claude and Think disabled and requires two exact-version status reads. It does not modify any ledger. If the status endpoint remains unavailable, treat runtime shutdown as unverified even if Wrangler reports deployment success. Recover open settlements and reconcile unknown spend against evidence through the original experiment ledger after intake is closed.
