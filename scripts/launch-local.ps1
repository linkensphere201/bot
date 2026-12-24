param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$metadata = Join-Path $root '.local\runtime.json'
[System.Net.WebRequest]::DefaultWebProxy = [System.Net.GlobalProxySelection]::GetEmptyWebProxy()

function Get-BotAgentEndpoint {
    try {
        $runtime = Get-Content -LiteralPath $metadata -Raw -Encoding UTF8 | ConvertFrom-Json
        $url = "http://127.0.0.1:$([int]$runtime.port)/"
        $state = Invoke-RestMethod -Uri "${url}api/state" -Headers @{ Authorization = "Bearer $($runtime.token)" } -MaximumRedirection 0 -TimeoutSec 2
        if ($state.health.status) {
            return @{ Url = $url; Status = $state.health.status }
        }
    } catch { return $null }
}

$endpoint = Get-BotAgentEndpoint
if (-not $endpoint) {
    & (Join-Path $PSScriptRoot 'start-local.ps1')
}
$deadline = [DateTime]::UtcNow.AddSeconds(25)
while ((-not $endpoint -or $endpoint.Status -eq 'starting') -and [DateTime]::UtcNow -lt $deadline) {
    Start-Sleep -Milliseconds 350
    $endpoint = Get-BotAgentEndpoint
}
if (-not $endpoint) { throw 'Web service did not respond within 25 seconds.' }
Write-Output "Bot Agent $($endpoint.Url) Codex: $($endpoint.Status)"
if (-not $NoBrowser) { Start-Process -FilePath $endpoint.Url }
