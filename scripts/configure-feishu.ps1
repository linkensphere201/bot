param(
    [string]$AppId,
    [string]$OwnerOpenId,
    [string[]]$GroupChatIds,
    [string[]]$TaskReadGroupIds,
    [switch]$ReplaceSecret,
    [switch]$Disable,
    [switch]$ShowIds,
    [switch]$Reload
)
$ErrorActionPreference='Stop'
if ($PSVersionTable.PSEdition -eq 'Desktop') { $env:PSModulePath=Join-Path $PSHOME 'Modules' }
$root=Split-Path -Parent $PSScriptRoot
$dir=Join-Path $root '.local'
$file=Join-Path $dir 'feishu.json'
$runtime=Join-Path $dir 'runtime.json'
if ($ShowIds) {
    $ids=Join-Path $dir 'feishu-discovery.jsonl'
    if (Test-Path -LiteralPath $ids) { Get-Content -LiteralPath $ids -Encoding UTF8 -Tail 10 }
    else { Write-Output 'No /id requests yet.' }
    exit 0
}
if (-not $Reload) {
    $config=[PSCustomObject]@{enabled=$false;appId='';secretDpapi='';ownerOpenId='';groupChatIds=@()}
    if(Test-Path -LiteralPath $file){$config=Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json}
    if(-not $config.PSObject.Properties['taskReadGroupIds']){Add-Member -InputObject $config -NotePropertyName taskReadGroupIds -NotePropertyValue @()}
    if(-not $Disable){
        if(-not $AppId -and -not $ReplaceSecret){$AppId=$config.appId}
        if(-not $AppId){$AppId=Read-Host 'Feishu App ID'}
        if($AppId -cnotmatch '^cli_[0-9a-fA-F]{16}$'){throw 'Invalid App ID'}
        if($AppId -cne $config.appId){
            $config.appId=$AppId
            $config.ownerOpenId=''
            $config.groupChatIds=@()
            $config.taskReadGroupIds=@()
            $config.secretDpapi=''
        }
        if($ReplaceSecret -or -not $config.secretDpapi){
            $key=Read-Host 'Feishu App Secret (hidden)' -AsSecureString
            if($key.Length -eq 0){throw 'Empty App Secret'}
            $config.secretDpapi=ConvertFrom-SecureString -SecureString $key
            $key.Dispose()
        }
        if($PSBoundParameters.ContainsKey('OwnerOpenId')){
            if($OwnerOpenId -and $OwnerOpenId -cnotmatch '^ou_[\w-]+$'){throw 'Invalid owner open_id'}
            $config.ownerOpenId=$OwnerOpenId
        }
        if($PSBoundParameters.ContainsKey('GroupChatIds')){
            foreach($id in $GroupChatIds){if($id -cnotmatch '^oc_[\w-]+$'){throw 'Invalid group chat_id'}}
            $config.groupChatIds=@($GroupChatIds)
            $config.taskReadGroupIds=@($config.taskReadGroupIds | Where-Object { $config.groupChatIds -ccontains $_ })
        }
        if($PSBoundParameters.ContainsKey('TaskReadGroupIds')){
            foreach($id in $TaskReadGroupIds){if($config.groupChatIds -cnotcontains $id){throw 'Group not authorized'}}
            $config.taskReadGroupIds=@($TaskReadGroupIds)
        }
    }
    $config.enabled=-not $Disable
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $file -Encoding UTF8
    Write-Output "Saved local Feishu settings. Enabled: $($config.enabled). Owner set: $([bool]$config.ownerOpenId). Groups: $($config.groupChatIds.Count)"
}
if(Test-Path -LiteralPath $runtime){
    try{
        $meta=Get-Content -LiteralPath $runtime -Raw -Encoding UTF8 | ConvertFrom-Json
        [System.Net.WebRequest]::DefaultWebProxy=[System.Net.GlobalProxySelection]::GetEmptyWebProxy()
        Invoke-RestMethod -Uri "http://127.0.0.1:$([int]$meta.port)/api/feishu/reload" -Method Post -Headers @{Authorization="Bearer $($meta.token)"} -TimeoutSec 5 | Out-Null
        Write-Output 'Reload requested. Check the server logs for connection status.'
    }catch{Write-Warning 'Not reloaded. Start the service or retry with -Reload when idle.'}
}
