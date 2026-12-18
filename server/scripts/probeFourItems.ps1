$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$loginBody = @{ email = 'demo.owner@example.test'; password = 'DemoOwner123!' } | ConvertTo-Json -Compress
Invoke-RestMethod -Uri 'http://127.0.0.1:4001/api/auth/login' -Method Post -ContentType 'application/json' -Body $loginBody -WebSession $session | Out-Null
$body = @{ transcript = '2 kg past materialize add 1 liter mustard oil add 1 packet tea add 2 kg toor dal' } | ConvertTo-Json -Compress
$result = Invoke-RestMethod -Uri 'http://127.0.0.1:4001/api/voice/interpret' -Method Post -ContentType 'application/json' -Body $body -WebSession $session
$result | ConvertTo-Json -Depth 8 -Compress
