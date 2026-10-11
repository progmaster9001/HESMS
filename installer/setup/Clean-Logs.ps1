<#
  Keeps HHESMS's logs from growing without end. Run by the "HHESMS log cleanup" task (made by the
  setup) whenever Windows starts, and weekly:

    - MongoDB's own log: MongoDB starts a new mongod.log each time it starts (the setup sets
      logAppend: false) and keeps the old one as mongod.log.<date>; those older than 30 days go.
    - logs\install.log (the setup's, also the Server Manager's Remote access): trimmed to its last
      2,000 lines once past 5 MB.

  The app server's and web server's logs (api.log, web.log) need nothing here: the service host
  starts a new file past 10 MB and keeps the last 5.

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
param([string]$InstallDir = (Split-Path -Parent $PSScriptRoot))

$ErrorActionPreference = 'Continue'
$cutoff = (Get-Date).AddDays(-30)

# MongoDB's log folder, from the settings file its service starts with.
$service = Get-CimInstance Win32_Service -Filter "Name='MongoDB'" -ErrorAction SilentlyContinue
if ($service -and $service.PathName -match '--config\s+"?([^"]+\.cfg)"?' -and (Test-Path -LiteralPath $Matches[1])) {
  $logLine = Get-Content -LiteralPath $Matches[1] | Where-Object { $_ -match '^\s*path\s*:\s*(.+\.log)\s*$' } | Select-Object -First 1
  if ($logLine -match '^\s*path\s*:\s*(.+\.log)\s*$') {
    $log = $Matches[1].Trim().Trim('"', "'")
    Get-ChildItem -Path "$log.*" -ErrorAction SilentlyContinue |
      Where-Object { -not $_.PSIsContainer -and $_.LastWriteTime -lt $cutoff } |
      Remove-Item -Force -ErrorAction SilentlyContinue
  }
}

$install = Join-Path $InstallDir 'logs\install.log'
if ((Test-Path -LiteralPath $install) -and (Get-Item -LiteralPath $install).Length -gt 5MB) {
  $last = Get-Content -LiteralPath $install -Tail 2000 -Encoding UTF8
  Set-Content -LiteralPath $install -Value $last -Encoding UTF8
}
exit 0
