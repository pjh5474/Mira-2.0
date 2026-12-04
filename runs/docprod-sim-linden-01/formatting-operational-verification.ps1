$ErrorActionPreference = 'Stop'
$dir = 'runs/docprod-sim-linden-01'
$record = Get-Content "$dir/formatting-writer-run.json" -Raw | ConvertFrom-Json
$originalTimes = Get-Content "$dir/formatting-compute-admission.json" -Raw | ConvertFrom-Json
$admin = (Get-Content runs/.admin-token -Raw).Trim()
$renderName = $record.artifacts | Where-Object { $_.name -eq 'r.pdf' -and $_.kind -eq 'intermediate' } | Select-Object -First 1
if ($renderName) {
    $preview = "$dir/formatting-specialist-render.pdf"
    if (Test-Path -LiteralPath $preview) { throw 'Specialist render already saved' }
    Invoke-WebRequest -Uri "https://mira-dev.warwarsn.workers.dev/api/tasks/$($record.runId)/artifacts/$($renderName.name)" -Headers @{ Authorization = "Bearer $admin" } -UseBasicParsing -TimeoutSec 15 -OutFile $preview
    if ((Get-FileHash -LiteralPath $preview).Hash -ne $renderName.sha256) { throw 'Specialist render did not match the recorded hash' }
}
$app = 'a37f9877b2fe4248b2017440765a52f5'
$inventory = npx wrangler containers instances $app --env dev --per-page 25 --json | Out-String
if ($LASTEXITCODE -ne 0) { throw 'Cloudflare instance list failed' }
$verified = $inventory | ConvertFrom-Json
$last = @($verified.instances | Where-Object name -eq $record.runId)
if ($last.Count -ne 1 -or $last[0].state -ne 'inactive') { throw 'Revision placement has not been verified inactive in the cloud inventory' }
$caseNames = @($originalTimes.placements.name) + @($record.runId)
$caseOnly = @($verified.instances | Where-Object { $caseNames -contains $_.name })
if ($caseOnly.Count -ne 4 -or @($caseOnly | Where-Object state -ne inactive).Count) { throw 'The four known case placements are not all inactive' }
$config = Join-Path $env:APPDATA 'xdg.config\.wrangler\config\default.toml'
$token = [regex]::Match((Get-Content -LiteralPath $config -Raw), '(?m)^\s*oauth_token\s*=\s*"([^"]+)"').Groups[1].Value
if (!$token) { throw 'Current Wrangler authentication unavailable' }
$cf = Invoke-RestMethod -Uri "https://api.cloudflare.com/client/v4/accounts/ad95030aaf195c40a1c92eb93783824a/containers/applications/$app/instances/$($last[0].id)" -Headers @{ Authorization="Bearer $token" } -TimeoutSec 15
if ($cf.result.status.state -notin @('stopped', 'failed')) { throw 'Fourth placement lacks terminal lifecycle evidence' }
$s = [Math]::Ceiling(([datetimeoffset]$cf.result.status.updated_at - [datetimeoffset]$last[0].created).TotalSeconds)
if ($s -le 0) { throw 'Fourth placement duration is inconclusive' }
[pscustomobject]@{
    instances = $caseOnly
    writerTerminal = $cf.result.status
    fourthPlacementSeconds = $s
    priorPlacementSeconds = $originalTimes.priorSeconds
    totalProvisionedSeconds = $originalTimes.priorSeconds + $s
    conservativeComputeEstimateUsd = [Math]::Round(($originalTimes.priorSeconds + $s) * $originalTimes.rateUsdPerSecond, 8)
    attribution = 'Actual provider-attributed compute remains unknown. Estimate uses full provisioned rate and verified creation-to-terminal intervals.'
} | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath "$dir/formatting-final-compute.json" -Encoding utf8
Get-Content "$dir/formatting-final-compute.json" -Raw
