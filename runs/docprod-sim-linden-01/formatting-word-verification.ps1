$ErrorActionPreference = 'Stop'
$folder = (Resolve-Path 'runs/docprod-sim-linden-01').Path
$artifacts = @(
    @{ Label = 'initial'; Name = 'draft-site-visit-follow-up.docx' },
    @{ Label = 'revised'; Name = 'formatting-site-visit-follow-up-revised.docx' }
)
$word = New-Object -ComObject Word.Application
$rows = @()
try {
    if ($word.Documents.Count -gt 0) { throw 'Word automation session already has open documents' }
    $word.DisplayAlerts = 0
    foreach ($a in $artifacts) {
        $source = Join-Path $folder $a.Name
        $before = (Get-FileHash -LiteralPath $source).Hash
        $copy = Join-Path $folder "formatting-word-$($a.Label)-editable-copy.docx"
        $pdf = Join-Path $folder "formatting-word-$($a.Label).pdf"
        if ((Test-Path -LiteralPath $copy) -or (Test-Path -LiteralPath $pdf)) { throw 'Word verification path already exists' }
        Copy-Item -LiteralPath $source -Destination $copy
        $opened = $word.Documents.Open($copy,$false,$false)
        try {
            if ($opened.ReadOnly -or $opened.ProtectionType -ne -1) { throw 'DOCX opens without editing permission' }
            $opened.Repaginate()
            $pages = $opened.ComputeStatistics(2)
            $opened.ExportAsFixedFormat($pdf,17)
            $marker = 'EDITABILITY CHECK DISPOSABLE COPY'
            $opened.Paragraphs.Item(1).Range.InsertBefore($marker)
            $opened.Save()
        } finally {
            $opened.Close(0)
        }
        $again = $word.Documents.Open($copy,$false,$true)
        try {
            if (!$again.Paragraphs.Item(1).Range.Text.StartsWith($marker)) { throw 'Native Word round trip did not preserve the edit' }
        } finally {
            $again.Close(0)
        }
        if ($before -ne (Get-FileHash -LiteralPath $source).Hash) { throw 'Source changed' }
        $rows += [pscustomobject]@{ version = $a.Label; pages = $pages; wordVersion = $word.Version; editableSaveAndReopen = $true; originalUnchanged = $true; pdf = [IO.Path]::GetFileName($pdf) }
    }
} finally {
    if ($word.Documents.Count -eq 0) { $word.Quit(0) }
}
$rows | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $folder 'formatting-word-verification.json') -Encoding utf8
$rows | ConvertTo-Json
