param(
  [Parameter(Mandatory=$true)][string]$Release,
  [string]$Root = 'C:\Users\zhangxing\momo-math',
  [string]$BindAddress = '100.80.120.2',
  [int]$Port = 4318
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$taskName = 'MomoMathClassroom'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$Release = (Resolve-Path $Release).Path
if (-not $Release.StartsWith((Join-Path $Root 'releases') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Release must be within this application releases directory.' }
$manifest = Get-Content (Join-Path $Release 'release-manifest.json') -Raw | ConvertFrom-Json
foreach ($item in $manifest.files) {
  $actual = (Get-FileHash -Algorithm SHA256 (Join-Path $Release $item.path)).Hash.ToLower()
  if ($actual -ne $item.sha256) { throw "Release hash mismatch: $($item.path)" }
}
$old = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($old) {
  Stop-ScheduledTask -TaskName $taskName
  if (Test-Path (Join-Path $Root 'node.pid')) {
    $savedPid = [int](Get-Content (Join-Path $Root 'node.pid'))
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $savedPid"
    if ($proc -and $proc.Name -eq 'node.exe' -and $proc.CommandLine.Contains((Join-Path $Root 'releases'))) { Stop-Process -Id $savedPid -Force }
  }
}
$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($listener) { throw "Port $Port is occupied; refusing to replace an unrelated listener." }
New-Item -ItemType Directory -Path $Root,(Join-Path $Root 'data'),(Join-Path $Root 'logs') -Force | Out-Null
if (Test-Path (Join-Path $Root 'current.json')) { Copy-Item (Join-Path $Root 'current.json') (Join-Path $Root 'previous.json') -Force }
Copy-Item (Join-Path $Release 'scripts\run-windows.ps1') (Join-Path $Root 'run-windows.ps1') -Force
[pscustomobject]@{release=$Release;version=$manifest.version;host=$BindAddress;port=$Port;node=$node} | ConvertTo-Json | Set-Content (Join-Path $Root 'current.json') -Encoding UTF8
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + (Join-Path $Root 'run-windows.ps1') + '" -Root "' + $Root + '"') -WorkingDirectory $Root
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Private Tailscale Momo math classroom, persistent JSON records.' -Force | Out-Null
$ruleName = 'MomoMathClassroom-Tailscale'
Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -Name $ruleName -DisplayName 'Momo Math - Tailscale only' -Direction Inbound -Action Allow -Protocol TCP -LocalAddress $BindAddress -LocalPort $Port -RemoteAddress '100.64.0.0/10' -Program $node -Profile Any | Out-Null
Start-ScheduledTask -TaskName $taskName
[pscustomobject]@{task=$taskName;release=$Release;version=$manifest.version;url="http://${BindAddress}:$Port";data=(Join-Path $Root 'data');hashesVerified=$manifest.files.Count} | ConvertTo-Json
