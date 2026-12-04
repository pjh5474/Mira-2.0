$ErrorActionPreference = 'Stop'
$env:Path = 'C:\nvm4w\nodejs;' + $env:Path
$env:MIRA_BASE = 'https://mira-dev.warwarsn.workers.dev'
$env:WRANGLER_SEND_METRICS = 'false'
$runDir = 'runs/timeline-demo-01'

function Invoke-Mode([string]$LogName, [string[]]$ModeArgs) {
    $log = Join-Path $runDir $LogName
    cmd.exe /d /c ('node scripts\mode.mjs ' + ($ModeArgs -join ' ') + ' 2>&1') | Tee-Object -FilePath $log
    $script:modeExit = $LASTEXITCODE
}

if (!(Test-Path -LiteralPath "$runDir/case-registered.json")) {
    throw 'Register and verify the four sources before enabling paid Think.'
}
if (!(Test-Path -LiteralPath "$runDir/provider-confirmation.json")) {
    throw 'Current provider-only routing and OpenAI default alias are required.'
}
if (Test-Path -LiteralPath "$runDir/think-enable-attempt.txt") {
    throw 'This run already attempted Timeline activation.'
}
$provider = Get-Content -Raw -LiteralPath "$runDir/provider-confirmation.json" | ConvertFrom-Json
if ($provider.byokOnly -ne $true -or $provider.openAiDefault -ne $true) {
    throw 'The provider configuration failed preflight.'
}
[IO.File]::WriteAllText("$runDir/think-enable-attempt.txt", [DateTime]::UtcNow.ToString('o'))
$starting = Get-Content -Raw -LiteralPath "$runDir/starting-echo.json" | ConvertFrom-Json
$restoreNeeded = $true
$runExit = 1
try {
    Invoke-Mode 'timeline-enable.log' @('think', '--confirm', '--timeline', '--experiment', 'timeline-demo-01', '--cap-usd', '0.03', '--model', 'openai/gpt-6-luna', '--byok-alias', 'default')
    if ($modeExit -ne 0) {
        $state = Get-Content -Raw -LiteralPath "$runDir/timeline-enable.log"
        if ($state -notmatch 'Current Version ID|Uploaded mira-dev|Deployed mira-dev') {
            & node "$runDir/studio.mjs" restored $starting[0].body.version
            if ($LASTEXITCODE -eq 0) { $restoreNeeded = $false }
        }
        throw 'Timeline activation failed. The Studio request was not sent.'
    }
    $state = Get-Content -Raw -LiteralPath "$runDir/timeline-enable.log"
    $deployed = [regex]::Match($state, 'verified: version=([0-9a-f-]{36}), runtime=echo, paid Claude execution=off, Think=ON')
    if (!$deployed.Success) { throw 'Verified Think version could not be established.' }
    & node "$runDir/studio.mjs" run $deployed.Groups[1].Value
    $runExit = $LASTEXITCODE
} finally {
    if ($restoreNeeded) {
        Invoke-Mode 'echo-restore.log' @('echo')
        $restoreLog = 'echo-restore.log'
        if ($modeExit -ne 0) {
            Invoke-Mode 'echo-emergency.log' @('shutdown', '--confirm')
            $restoreLog = 'echo-emergency.log'
        }
        $restored = [regex]::Match((Get-Content -Raw -LiteralPath "$runDir/$restoreLog"), 'verified: version=([0-9a-f-]{36}), runtime=echo, paid Claude execution=off, Think=off')
        if ($modeExit -ne 0 -or !$restored.Success) { throw 'Echo restoration is unverified.' }
        Invoke-Mode 'echo-status.log' @('status')
        & node "$runDir/studio.mjs" restored $restored.Groups[1].Value
        if ($LASTEXITCODE -ne 0) { throw 'Exact restored version was not verified in two independent reads.' }
    }
}
exit $runExit
