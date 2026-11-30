param([string]$Root = 'C:\Users\zhangxing\momo-math')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$config = Get-Content (Join-Path $Root 'current.json') -Raw | ConvertFrom-Json
$env:HOST = $config.host
$env:PORT = [string]$config.port
$env:DATA_DIR = Join-Path $Root 'data'
$env:APP_VERSION = $config.version
New-Item -ItemType Directory -Path $env:DATA_DIR,(Join-Path $Root 'logs') -Force | Out-Null
# Tailscale can become available after Task Scheduler's startup trigger.
while (-not (Get-NetIPAddress -IPAddress $env:HOST -ErrorAction SilentlyContinue)) { Start-Sleep -Seconds 5 }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = Join-Path $Root "logs\$stamp-stdout.log"
$err = Join-Path $Root "logs\$stamp-stderr.log"
$child = Start-Process -FilePath $config.node -ArgumentList ('"' + (Join-Path $config.release 'server.mjs') + '"') -WorkingDirectory $config.release -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
$child.Id | Set-Content (Join-Path $Root 'node.pid') -Encoding ascii
$child.WaitForExit()
exit 1 # A listener exit should be restarted by the dedicated scheduled task.
