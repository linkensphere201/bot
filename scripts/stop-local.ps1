$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$metadataPath = Join-Path $projectRoot '.local\runtime.json'
if (-not (Test-Path -LiteralPath $metadataPath)) { Write-Output 'No runtime metadata.'; exit 0 }
$runtime = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$($runtime.port)/api/shutdown" -Headers @{ Authorization = "Bearer $($runtime.token)" } -TimeoutSec 5 | Select-Object stopping
