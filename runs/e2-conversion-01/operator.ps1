param([string]$Name,[string]$Format)
$ErrorActionPreference = 'Stop'
$env:Path = 'C:\nvm4w\nodejs;' + $env:Path
$env:WRANGLER_SEND_METRICS = 'false'
$authJson = node node_modules/wrangler/bin/wrangler.js auth token --json 2>$null
if ($LASTEXITCODE -ne 0) { throw 'Existing Wrangler credential unavailable' }
$token = ($authJson | ConvertFrom-Json).token
if ($token -notmatch '^[A-Za-z0-9_.-]+$') { throw 'Existing credential unavailable' }
$m = [regex]::Match([IO.File]::ReadAllText((Join-Path (Get-Location) '.dev.vars')), '(?m)^\s*CLOUDFLARE_ACCOUNT_ID\s*=\s*["'']?([0-9a-fA-F]{32})')
if (!$m.Success) { throw 'Existing account unavailable' }
$account = $m.Groups[1].Value
$auth = 'header = "Authorization: Bearer ' + $token + '"'
$base = "https://api.cloudflare.com/client/v4/accounts/$account"
$root = 'evals/e2-conversion'
$out = 'runs/e2-conversion-01'
$manifest = Get-Content -Encoding UTF8 -Raw "$root/source-landmarks.json" | ConvertFrom-Json
foreach ($entry in $manifest.files) {
    $file = Get-Item -LiteralPath (Join-Path $root $entry.filename)
    if ($file.Length -ne $entry.sizeBytes -or (Get-FileHash -LiteralPath $file.FullName).Hash -ine $entry.sha256) { throw 'Frozen fixture mismatch' }
}
$fixture = @($manifest.files | Where-Object filename -ceq $Name)
if ($fixture.Count -ne 1 -or $Format -cnotin @('markdown','text')) { throw 'Invalid fixture or format' }
$snapshot = Join-Path $out 'inputs'
if (!(Test-Path -LiteralPath $snapshot)) {
    New-Item -ItemType Directory -Path $snapshot | Out-Null
    foreach ($entry in $manifest.files) { Copy-Item -LiteralPath (Join-Path $root $entry.filename) -Destination $snapshot }
    Copy-Item -LiteralPath "$root/source-landmarks.json" -Destination $snapshot
}
$file = Get-Item -LiteralPath (Join-Path $snapshot $Name)
if ($file.Length -ne $fixture[0].sizeBytes -or (Get-FileHash -LiteralPath $file.FullName).Hash -ine $fixture[0].sha256) { throw 'Snapshot fixture mismatch' }
$attempts = @(Get-ChildItem -LiteralPath $out -Directory -Filter 'attempt-*')
if ($attempts.Count -ge 6 -or @($attempts | Where-Object Name -like "*-$Name-$Format").Count) { throw 'Attempt limit or repeat' }
if ($Format -eq 'text' -and !(@($attempts | Where-Object Name -like "*-$Name-markdown" | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'converted.txt') }).Count)) { throw 'Successful Markdown conversion required' }
if (@($attempts | Where-Object { !(Test-Path -LiteralPath (Join-Path $_.FullName 'converted.txt')) }).Count) { throw 'Earlier attempt failed' }
$dir = (New-Item -ItemType Directory -Path (Join-Path $out ('attempt-{0:D2}-{1}-{2}' -f ($attempts.Count + 1),$Name,$Format))).FullName
function Save-Billing([string]$Stage) {
    $stamp = [DateTime]::UtcNow.ToString('o')
    $stats = $auth | curl.exe --disable --config - --silent --retry 0 --max-time 20 --output "$dir/billing-$Stage.json" --write-out '%{http_code} %{time_total}' "$base/billable-usage"
    $exitCode = $LASTEXITCODE
    [IO.File]::WriteAllText("$dir/billing-$Stage.txt", "$stamp curlExit=$exitCode httpAndElapsed=$stats")
    Write-Output "Billing $Stage curlExit=$exitCode HTTP/time=$stats"
    if (Test-Path -LiteralPath "$dir/billing-$Stage.json") {
        try { $payload = Get-Content -Encoding UTF8 -Raw "$dir/billing-$Stage.json" | ConvertFrom-Json }
        catch { Write-Output 'Billing JSON unavailable'; return }
        Write-Output "Billing success=$($payload.success) errorCodes=$($payload.errors.code -join ',') rows=$(@($payload.result | Where-Object { $_ }).Count)"
        $payload.result | Where-Object { $_.ChargeDescription -match 'neuron|workers ai|markdown' -or $_.ServiceName -match 'workers ai' -or $_.ConsumedUnit -match 'neuron' } | Select-Object ChargePeriodStart,ChargeDescription,ConsumedUnit,ConsumedQuantity,BilledCost,BillingCurrency | ConvertTo-Json -Compress
    }
}
$options = @{output=@{format=$Format}}
if ($file.Extension -eq '.pdf') { $options.pdf = @{metadata=$false} }
[IO.File]::WriteAllText("$dir/options.json", ($options | ConvertTo-Json -Compress -Depth 4))
Save-Billing 'before'
[IO.File]::WriteAllText("$dir/submitted-at.txt", [DateTime]::UtcNow.ToString('o'))
$stats = $auth | curl.exe --disable --config - --silent --retry 0 --max-time 90 --request POST --form "files=@$($file.FullName);type=$($fixture[0].mimeType)" --form "conversionOptions=<$dir/options.json" --dump-header "$dir/response-headers.txt" --output "$dir/response.json" --write-out '%{http_code} %{time_total}' "$base/ai/tomarkdown"
$exitCode = $LASTEXITCODE
[IO.File]::WriteAllText("$dir/transport.txt", "curlExit=$exitCode httpAndElapsed=$stats")
Write-Output "Conversion curlExit=$exitCode HTTP/time=$stats"
Save-Billing 'after'
if ($exitCode -ne 0 -or $stats -notmatch '^200 ') { exit 2 }
$response = Get-Content -Encoding UTF8 -Raw "$dir/response.json" | ConvertFrom-Json
$result = @($response.result)
if ($response.success -ne $true -or $result.Count -ne 1 -or $result[0].name -cne $Name -or $result[0].format -cne $Format -or [string]::IsNullOrWhiteSpace($result[0].data)) { throw 'Unexpected or unusable conversion response' }
[IO.File]::WriteAllText("$dir/converted.txt", $result[0].data)
$result[0] | Select-Object id,name,mimeType,format,tokens | ConvertTo-Json -Compress
Write-Output "Response fields: $($result[0].PSObject.Properties.Name -join ',')"

