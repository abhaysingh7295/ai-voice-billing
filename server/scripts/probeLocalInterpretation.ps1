$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$loginBody = @{ email = 'demo.owner@example.test'; password = 'DemoOwner123!' } | ConvertTo-Json -Compress
Invoke-RestMethod -Uri 'http://127.0.0.1:4001/api/auth/login' -Method Post -ContentType 'application/json' -Body $loginBody -WebSession $session | Out-Null
$body = @{ transcript = 'Do kilo basmati rice aur ek litre mustard oil add karo' } | ConvertTo-Json -Compress
$result = Invoke-RestMethod -Uri 'http://127.0.0.1:4001/api/voice/interpret' -Method Post -ContentType 'application/json' -Body $body -WebSession $session
$result | ConvertTo-Json -Depth 8 -Compress
