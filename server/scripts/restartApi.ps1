$ErrorActionPreference = 'Stop'
$connection = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($connection) {
  Stop-Process -Id $connection.OwningProcess -Force
}
Set-Location 'H:\laragon\www\ai-voice-billing'
$env:PATH = 'H:\laragon\node20;' + $env:PATH
npm.cmd --prefix server run dev
