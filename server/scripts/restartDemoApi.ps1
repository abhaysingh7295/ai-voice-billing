$ErrorActionPreference = 'Stop'
$connections = Get-NetTCPConnection -LocalPort 4001 -State Listen -ErrorAction SilentlyContinue
foreach ($connection in $connections) {
  Stop-Process -Id $connection.OwningProcess -Force -ErrorAction SilentlyContinue
}
Set-Location 'H:\laragon\www\ai-voice-billing'
$env:PATH = 'H:\laragon\node20;' + $env:PATH
$env:DB_NAME = 'voice_ledger_demo'
$env:PORT = '4001'
$env:AUTH_ALLOWED_ORIGINS = 'http://127.0.0.1:5174,http://localhost:5174,http://127.0.0.1:5175,http://localhost:5175'
$envFile = 'H:\laragon\www\ai-voice-billing\server\.env'
foreach ($line in Get-Content -LiteralPath $envFile) {
  if ($line -match '^OPENAI_API_KEY=(.*)$') { $env:OPENAI_API_KEY = $Matches[1].Trim() }
  if ($line -match '^OPENAI_TRANSCRIPTION_ENABLED=(.*)$') { $env:OPENAI_TRANSCRIPTION_ENABLED = $Matches[1].Trim() }
  if ($line -match '^OPENAI_INTERPRETATION_ENABLED=(.*)$') { $env:OPENAI_INTERPRETATION_ENABLED = $Matches[1].Trim() }
  if ($line -match '^OPENAI_TRANSCRIPTION_MODEL=(.*)$') { $env:OPENAI_TRANSCRIPTION_MODEL = $Matches[1].Trim() }
  if ($line -match '^OPENAI_INTERPRETATION_MODEL=(.*)$') { $env:OPENAI_INTERPRETATION_MODEL = $Matches[1].Trim() }
}
npm.cmd --prefix server run dev
