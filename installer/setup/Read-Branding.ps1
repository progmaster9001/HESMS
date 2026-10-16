<#
  The sidebar's current name and logo, for the setup's Sidebar page when it updates a server: from
  the install's config\branding (what the setup set), or else - an install from before the setup
  set them, when they were kept in the database - from the running app. Written to -OutDir as
  name.txt (UTF-8) and logo.<ext>; nothing written when there's nothing to read.

    powershell -File Read-Branding.ps1 -InstallDir C:\HHESMS -OutDir <folder>
#>
param(
  [Parameter(Mandatory = $true)][string]$InstallDir,
  [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($true) # with a BOM, for the setup to read
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$branding = Join-Path $InstallDir 'config\branding'

try {
  $nameFile = Join-Path $branding 'name.txt'
  if (Test-Path -LiteralPath $nameFile) {
    $name = [IO.File]::ReadAllText($nameFile).Trim()
    [IO.File]::WriteAllText((Join-Path $OutDir 'name.txt'), $name, $utf8)
    Get-ChildItem -LiteralPath $branding -Filter 'logo.*' | Select-Object -First 1 | Copy-Item -Destination $OutDir
    exit 0
  }

  # Older versions: the app hands them out (its own port, from backend\.env).
  $port = 5000
  $envFile = Join-Path $InstallDir 'backend\.env'
  if (Test-Path -LiteralPath $envFile) {
    $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*PORT\s*=\s*(\d+)' } | Select-Object -First 1
    if ($line -and $line -match '(\d+)\s*$') { $port = [int]$Matches[1] }
  }
  $data = (Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/settings/branding" -TimeoutSec 8).data
  [IO.File]::WriteAllText((Join-Path $OutDir 'name.txt'), ([string]$data.appName).Trim(), $utf8)
  if ([string]$data.logoImage -match '^data:image/([a-z0-9.+-]+);base64,(.+)$') {
    $ext = switch ($Matches[1]) { 'jpeg' { 'jpg' } 'svg+xml' { 'svg' } default { $Matches[1] } }
    [IO.File]::WriteAllBytes((Join-Path $OutDir "logo.$ext"), [Convert]::FromBase64String($Matches[2]))
  }
} catch {
  # Not running, or not reachable: the page starts empty, and an empty logo box keeps whatever is set.
}
exit 0
