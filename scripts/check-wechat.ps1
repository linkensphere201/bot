# Environment-only preflight. Does not read chats, activate windows, or send messages.
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$processes = @(Get-Process Weixin -ErrorAction SilentlyContinue)
$exe = $processes | Where-Object { $_.Path } | Select-Object -First 1 -ExpandProperty Path
$version = if ($exe) { (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion } else { $null }
$backend = $null
$runtimePath = Join-Path $projectRoot '.local\runtime.json'
if (Test-Path -LiteralPath $runtimePath) {
    try {
        $runtime = Get-Content -LiteralPath $runtimePath -Raw | ConvertFrom-Json
        $state = Invoke-RestMethod -Uri "http://127.0.0.1:$($runtime.port)/api/state" -Headers @{ Authorization = "Bearer $($runtime.token)" } -TimeoutSec 5
        $backend = @{ status = $state.health.status; thread_id = $state.threadId }
    } catch { $backend = @{ status = 'unreachable' } }
}
$result = [ordered]@{
    checked_at = (Get-Date).ToString('o')
    wechat_running = $processes.Count -gt 0
    wechat_path = $exe
    wechat_version = $version
    process_window_handle_present = @($processes | Where-Object { $_.MainWindowHandle -ne 0 }).Count -gt 0
    wxauto_free_documented_maximum = '4.1.8.107'
    compatibility = if ($version -eq '4.1.8.107') { 'listed_in_documentation_not_runtime_verified' } else { 'not_runtime_verified' }
    documentation = 'https://docs.wxauto.org/docs/install.html'
    backend = $backend
    login_verified = $false
    receive_verified = $false
    send_verified = $false
}
$localDir = Join-Path $projectRoot '.local'
New-Item -ItemType Directory -Path $localDir -Force | Out-Null
$result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $localDir 'wechat-preflight.json') -Encoding utf8
$result | ConvertTo-Json -Depth 5
