# Synthetic call for au-live-1: local Windows voices (no network). Each line is written at its own sample rate; the CRC lines are rendered
# at 19 kHz and later read at 16 kHz (lower, slower voice) so the two Korean speakers sound different. Synthetic content only.
param([string]$Dir)
Add-Type -AssemblyName System.Speech
$lines = Get-Content -Encoding UTF8 (Join-Path $Dir "script.tsv")
$i = 0
foreach ($l in $lines) {
  $p = $l -split "`t"; $who = $p[0]; $text = $p[2]
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  if ($who -eq "mm") { $s.SelectVoice("Microsoft Zira Desktop") } else { $s.SelectVoice("Microsoft Heami Desktop") }
  $rate = if ($who -eq "crc") { 19000 } else { 16000 }
  $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo($rate, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  $s.SetOutputToWaveFile((Join-Path $Dir ("part-{0:D2}.wav" -f $i)), $fmt)
  $s.Speak($text); $s.Dispose(); $i++
}
