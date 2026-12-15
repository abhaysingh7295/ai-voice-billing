$ErrorActionPreference = 'Stop'
$key = (Get-Clipboard -Raw).Trim()
if (-not $key.StartsWith('sk-')) {
  throw 'Clipboard does not contain an OpenAI secret key.'
}

$envPath = Join-Path $PSScriptRoot '..\.env'
$lines = Get-Content -LiteralPath $envPath
$updated = $lines | ForEach-Object {
  if ($_ -match '^OPENAI_API_KEY=') {
    'OPENAI_API_KEY=' + $key
  } elseif ($_ -match '^OPENAI_TRANSCRIPTION_ENABLED=') {
    'OPENAI_TRANSCRIPTION_ENABLED=true'
  } else {
    $_
  }
}
Set-Content -LiteralPath $envPath -Value $updated -Encoding UTF8
Write-Output 'OpenAI API key stored privately in server/.env; key value was not printed.'
