$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$localDir = Join-Path $projectRoot '.local'
$metadataPath = Join-Path $localDir 'runtime.json'
if (Test-Path -LiteralPath $metadataPath) {
    $previous = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
    try {
        $state = Invoke-RestMethod -Uri "http://127.0.0.1:$($previous.port)/api/state" -Headers @{ Authorization = "Bearer $($previous.token)" } -TimeoutSec 3
        Write-Output "Already running: http://127.0.0.1:$($previous.port) ($($state.health.status))"
        exit 0
    } catch { }
}
New-Item -ItemType Directory -Force -Path $localDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stdoutPath = Join-Path $localDir "server-$stamp.stdout.log"
$stderrPath = Join-Path $localDir "server-$stamp.stderr.log"
$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
$entry = Join-Path $projectRoot 'src\server.mjs'
$process = Start-Process -FilePath $nodePath -ArgumentList "`"$entry`"" -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru
@{ pid = $process.Id; command = $nodePath; entry = $entry; cwd = $projectRoot; started_at = (Get-Date).ToString('o'); stdout = $stdoutPath; stderr = $stderrPath } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $localDir 'background.json') -Encoding utf8
Write-Output "Started PID $($process.Id). Logs: $stdoutPath ; $stderrPath"
