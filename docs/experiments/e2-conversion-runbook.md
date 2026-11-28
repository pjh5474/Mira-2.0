# E2 conversion operator runbook

**Authorization gate.** Contact Cloudflare only in a separately authorized session. Use the existing account and a pre-existing account-scoped API token confirmed by the owner to cover these endpoints. The API reference lists Workers AI Read and Write among the accepted alternative permissions for both endpoints. A successful supported-formats read alone does not establish permission to submit a conversion. [Supported-formats API](https://developers.cloudflare.com/api/resources/ai/subresources/to_markdown/methods/supported/), [Transform API](https://developers.cloudflare.com/api/resources/ai/subresources/to_markdown/methods/transform/)

## Preflight

1. Confirm the plan, available Workers AI allowance, how conversion charges can be attributed, and an owner-approved upper bound within the **$0.05 provisional envelope**. This is an operator stop limit. Public docs describe most conversions as free and list neuron pricing, but give no account-specific charge guarantee for these inputs. Response token counts are content counts. Stop before upload if spend cannot be bounded. Record starting usage counters and UTC time. [Conversion pricing](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/), [Workers AI pricing and counters](https://developers.cloudflare.com/workers-ai/platform/pricing/)
2. Supply the already authorized account ID and API credential through the existing operator process. The commands below pass the authorization header to curl through stdin, preserve raw responses, and use no redirects or retries. Run from the repo root. Use one operator and one evidence directory for the entire authorization.
3. Verify the frozen bytes and check advertised MIME types using the read-only supported-formats endpoint.

~~~powershell
$ErrorActionPreference = 'Stop'
if ($env:CLOUDFLARE_ACCOUNT_ID -notmatch '^[0-9a-fA-F]{32}$' -or
    $env:CLOUDFLARE_API_TOKEN -notmatch '^[A-Za-z0-9_-]+$') {
    throw 'Existing account ID or token is unavailable in the operator process.'
}
$base = "https://api.cloudflare.com/client/v4/accounts/$env:CLOUDFLARE_ACCOUNT_ID/ai/tomarkdown"
$auth = 'header = "Authorization: Bearer ' + $env:CLOUDFLARE_API_TOKEN + '"'
$inputs = (Resolve-Path -LiteralPath 'evals/e2-conversion').Path
$out = (New-Item -ItemType Directory -Path 'runs/e2-conversion-01').FullName
$snapshot = (New-Item -ItemType Directory -Path (Join-Path $out 'inputs')).FullName
$manifestPath = Join-Path $inputs 'source-landmarks.json'
$manifest = Get-Content -Encoding UTF8 -Raw -LiteralPath $manifestPath | ConvertFrom-Json
foreach ($entry in $manifest.files) {
    $file = Get-Item -LiteralPath (Join-Path $inputs $entry.filename)
    if ($file.Length -ne $entry.sizeBytes -or
        (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -ine $entry.sha256) {
        throw "Frozen fixture mismatch for $($entry.filename)"
    }
    Copy-Item -LiteralPath $file.FullName -Destination $snapshot
}
Copy-Item -LiteralPath $manifestPath -Destination $snapshot
$supportedFile = Join-Path $out 'supported.json'
$http = $auth | curl.exe --disable --config - --silent --show-error --retry 0 --max-time 20 --output $supportedFile --write-out '%{http_code}' "$base/supported"
if ($LASTEXITCODE -ne 0 -or $http -ne '200') { throw 'Supported-formats preflight failed.' }
$support = Get-Content -Encoding UTF8 -Raw -LiteralPath $supportedFile | ConvertFrom-Json
if ($support.success -ne $true) { throw 'Supported-formats response was unsuccessful.' }
foreach ($entry in $manifest.files) {
    if ($entry.mimeType -notin $support.result.mimeType) { throw "Missing advertised format $($entry.mimeType)" }
}
~~~

## Make one conversion at a time

Use one Markdown conversion per fixture. Allow a text conversion for that fixture only when the Markdown result leaves a specific representation question unresolved. Stop at **six total attempts**, including timeouts and rejections. After each attempt, inspect the response and usage evidence before deciding to continue. Stop on provider errors, unexpected format, missing output, unknown or unbounded spend, or possible budget overrun. Do not retry the same option after an error.

The feature guide documents multipart `files` uploads with a JSON `conversionOptions` field. The generated API schema omits that field and renders a different body example. Use the feature guide wire shape below and stop on rejection or an unexpected format. [REST feature guide](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/rest-api/), [Conversion options](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/conversion-options/)

~~~powershell
function Invoke-E2Fixture([string]$Name, [ValidateSet('markdown','text')][string]$Format) {
    $entry = @($manifest.files | Where-Object filename -ceq $Name)
    if ($entry.Count -ne 1) { throw 'Input must be one of the frozen fixtures.' }
    $file = Get-Item -LiteralPath (Join-Path $snapshot $Name)
    if ($file.Length -ne $entry[0].sizeBytes -or
        (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -ine $entry[0].sha256) {
        throw "Fixture changed: $Name"
    }
    $attempts = @(Get-ChildItem -LiteralPath $out -Directory -Filter 'attempt-*')
    if ($attempts.Count -ge 6) { throw 'Six attempts already recorded.' }
    if (@($attempts | Where-Object Name -like "*-$Name-$Format").Count) { throw 'That option was already attempted.' }
    if ($Format -eq 'text' -and !(@($attempts | Where-Object Name -like "*-$Name-markdown").Count)) {
        throw 'Run the Markdown pass first.'
    }
    $attempt = (New-Item -ItemType Directory -Path (Join-Path $out ('attempt-{0:D2}-{1}-{2}' -f ($attempts.Count + 1),$Name,$Format))).FullName
    $optionsFile = Join-Path $attempt 'options.json'
    $raw = Join-Path $attempt 'response.json'
    $options = @{output=@{format=$Format}}
    if ($file.Extension -eq '.pdf') { $options.pdf = @{metadata=$false} }
    [IO.File]::WriteAllText($optionsFile, ($options | ConvertTo-Json -Compress -Depth 4))
    [IO.File]::WriteAllText((Join-Path $attempt 'submitted-at.txt'), [DateTime]::UtcNow.ToString('o'))
    $metrics = $auth | curl.exe --disable --config - --silent --show-error --retry 0 --max-time 90 --request POST --form "files=@$($file.FullName);type=$($entry[0].mimeType)" --form "conversionOptions=<$optionsFile" --output $raw --write-out '%{http_code} %{time_total}' $base
    $curlExit = $LASTEXITCODE
    [IO.File]::WriteAllText((Join-Path $attempt 'transport.txt'), "curlExit=$curlExit httpStatus latencySeconds=$metrics")
    if ($curlExit -ne 0 -or $metrics -notmatch '^200 ') { throw 'Conversion did not complete successfully. Preserve evidence and stop.' }
    $response = Get-Content -Encoding UTF8 -Raw -LiteralPath $raw | ConvertFrom-Json
    $result = @($response.result)
    if ($response.success -ne $true -or $result.Count -ne 1 -or $result[0].name -cne $Name -or
        $result[0].format -cne $Format -or [string]::IsNullOrWhiteSpace($result[0].data)) {
        throw 'Unexpected or unusable conversion response. Preserve evidence and stop.'
    }
    [IO.File]::WriteAllText((Join-Path $attempt 'converted.txt'), $result[0].data)
    $result[0] | Select-Object id,name,mimeType,format,tokens
}

# Run one line at a time and record usage and review before the next line.
Invoke-E2Fixture 'sim-orbit-ko.pdf' markdown
Invoke-E2Fixture 'sim-polar-register.docx' markdown
Invoke-E2Fixture 'sim-ember-sites.xlsx' markdown
# Diagnostic example, only when needed after a successful Markdown pass.
# Invoke-E2Fixture 'sim-orbit-ko.pdf' text
~~~

## Review and close

Compare each format to its [manifest](../../evals/e2-conversion/source-landmarks.json). Record literal fidelity, structural and semantic association, and source-location availability separately. Use `preserved`, `lost` or `unavailable` per dimension, with an exact converted excerpt or explicit reason. Record formula presence separately from the displayed result and blank cells separately from missing rows. Retain the actual output markers or excerpts. Keep the original response alongside before/after usage and per-format dispositions.

When conversion loses required associations, compare existing readers in a follow-up. Poppler can provide page-aware PDF text while manual PDF review retains visual context. Word or an existing DOCX reader can retain merged tables and footnote references. Excel or an existing spreadsheet reader can preserve sheet names, coordinates, typed values and formulas. A format with unavailable locations can be suitable for limited text reuse if its required associations survive. Any future use that requires original locations needs a reader or review that can establish them.
