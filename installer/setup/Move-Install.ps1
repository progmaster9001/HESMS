<#
  An update from when the app was named HHESMS, installed in a folder of that name: copies what the
  install keeps to the new folder (C:\HHESMS -> C:\HESMS) before the setup copies the new files in -
  the settings (hhesms.ini, as hesms.ini), backend\.env (the database password and the session
  secret), config\, logs\, certificate\ and caddy-data\ (the web server's own certificate authority,
  which the other devices already trust). Copies, not moves: the old folder stays whole until the
  setup has finished, whose last step removes it. Exits 1 (with the reason) when it can't.

    powershell -File Move-Install.ps1 -From C:\HHESMS -To C:\HESMS
#>
param(
  [Parameter(Mandatory = $true)][string]$From,
  [Parameter(Mandatory = $true)][string]$To
)

$ErrorActionPreference = 'Stop'
try {
  New-Item -ItemType Directory -Force -Path $To, (Join-Path $To 'backend'), (Join-Path $To 'logs') | Out-Null
  $log = Join-Path $To 'logs\install.log'

  # The settings first: with them in the new folder, running the setup again carries on as an update.
  $oldIni = Join-Path $From 'hhesms.ini'
  $newIni = Join-Path $To 'hesms.ini'
  if ((Test-Path -LiteralPath $oldIni) -and -not (Test-Path -LiteralPath $newIni)) {
    $text = [IO.File]::ReadAllText($oldIni)
    $text = $text -replace '(?m)^\[HHESMS\]', '[HESMS]'
    $text = $text -replace '(?m)^InstallDir=.*$', ('InstallDir=' + $To.Replace('$', '$$'))
    [IO.File]::WriteAllText($newIni, $text, (New-Object Text.UTF8Encoding($false)))
  }

  # backend\.env: only if the new folder hasn't one yet (a setup run again keeps what it has).
  $envFile = Join-Path $From 'backend\.env'
  $newEnv = Join-Path $To 'backend\.env'
  if ((Test-Path -LiteralPath $envFile) -and -not (Test-Path -LiteralPath $newEnv)) { Copy-Item -LiteralPath $envFile -Destination $newEnv }

  foreach ($dir in 'config', 'caddy-data', 'certificate', 'logs') {
    $source = Join-Path $From $dir
    if (-not (Test-Path -LiteralPath $source)) { continue }
    $target = New-Item -ItemType Directory -Force -Path (Join-Path $To $dir)
    Copy-Item -Path (Join-Path $source '*') -Destination $target.FullName -Recurse -Force
  }

  $line = '{0}  [move] Copied the settings, backend\.env, config, logs, certificate and caddy-data from {1}.' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $From
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
  exit 0
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
