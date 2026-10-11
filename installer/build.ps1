<#
  Builds HHESMS-Setup-<version>.exe from this repository (on the development PC, not the server).

    powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1            # the setup (~100 MB)
    powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1 -Offline   # plus MongoDB's installers beside it

  Needs: internet (Node.js, Caddy and the backend's packages are downloaded - and checked against
  versions.psd1), Node.js/npm (already used for development), and Inno Setup 6 (free,
  jrsoftware.org/isinfo.php) to make the .exe. The C# parts are compiled with the compiler that
  comes with Windows.

  Output, in installer\out\:
    HHESMS-Setup-<version>.exe              - downloads MongoDB during setup when it isn't beside it
    HHESMS-<version>-offline\               - with -Offline: the setup and both MongoDB installers
                                              (~800 MB), for a server without internet; copy the
                                              whole folder over.

  The version is backend\package.json's "version": raise it for every release, so the server's
  Programs list and the Server Manager show which one is installed.

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
param(
  [switch]$Offline,
  [switch]$SkipFrontendBuild
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Installer = $PSScriptRoot
$Repo = Split-Path -Parent $Installer
$Out = Join-Path $Installer 'out'
$Staging = Join-Path $Out 'staging'
$Cache = Join-Path $Installer 'downloads'
$Versions = Import-PowerShellDataFile (Join-Path $Installer 'versions.psd1')
$Version = (Get-Content -LiteralPath (Join-Path $Repo 'backend\package.json') -Raw | ConvertFrom-Json).version
$Csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'

function Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }

# Runs a program; stops the build if it fails. (Error output alone isn't a failure: npm writes notices there.)
function Run([string]$Exe, [string[]]$Arguments, [string]$In = $null) {
  if ($In) { Push-Location $In }
  $saved = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host "   $_" }
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $saved
    if ($In) { Pop-Location }
  }
  if ($code -ne 0) { throw "$Exe $($Arguments -join ' ') failed (exit code $code)." }
}

# A download from versions.psd1, kept in installer\downloads and checked against its checksum.
function Get-Verified($Item) {
  New-Item -ItemType Directory -Force -Path $Cache | Out-Null
  $path = Join-Path $Cache $Item.File
  $algorithm = if ($Item.Sha512) { 'SHA512' } else { 'SHA256' }
  $expected = if ($Item.Sha512) { $Item.Sha512 } else { $Item.Sha256 }
  $isGood = { (Test-Path -LiteralPath $path) -and ((Get-FileHash -LiteralPath $path -Algorithm $algorithm).Hash -eq $expected) }
  if (-not (& $isGood)) {
    Write-Host "   downloading $($Item.Url)"
    Invoke-WebRequest -Uri $Item.Url -OutFile "$path.partial" -UseBasicParsing
    Move-Item -LiteralPath "$path.partial" -Destination $path -Force
    if (-not (& $isGood)) {
      Remove-Item -LiteralPath $path -Force
      throw "$($Item.File) doesn't match its checksum in versions.psd1 - not used. (A corrupted download, or versions.psd1 needs updating.)"
    }
  }
  Write-Host "   $($Item.File) - checksum OK"
  return $path
}

function Find-Iscc {
  $candidates = @(
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
    "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
  )
  foreach ($key in 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Inno Setup 6_is1',
                   'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Inno Setup 6_is1',
                   'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Inno Setup 6_is1') {
    $location = (Get-ItemProperty -Path $key -ErrorAction SilentlyContinue).InstallLocation
    if ($location) { $candidates += (Join-Path $location 'ISCC.exe') }
  }
  return $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
}

function Compile([string]$Target, [string]$OutFile, [string[]]$Extra, [string]$Source) {
  Run $Csc (@('-nologo', "-target:$Target", '-optimize+', "-out:$OutFile") + $Extra + @($Source))
}

Write-Host "Building HHESMS $Version setup" -ForegroundColor Green
$iscc = Find-Iscc
if (-not $iscc) { throw 'Inno Setup 6 is needed to make the .exe: install it from jrsoftware.org/isinfo.php (free), then run this again.' }
if (-not (Test-Path -LiteralPath $Csc)) { throw "The C# compiler that comes with Windows wasn't found ($Csc)." }

Step 'Fresh staging folder'
if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Staging -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $Staging | Out-Null
foreach ($dir in 'backend', 'frontend', 'runtime\node', 'runtime\caddy', 'installer', 'manager') {
  New-Item -ItemType Directory -Force -Path (Join-Path $Staging $dir) | Out-Null
}

Step 'Frontend (the screens)'
$frontend = Join-Path $Repo 'frontend'
if (-not $SkipFrontendBuild) {
  if (-not (Test-Path -LiteralPath (Join-Path $frontend 'node_modules'))) { Run 'npm.cmd' @('ci') $frontend }
  Run 'npm.cmd' @('run', 'build') $frontend
} else {
  # Reusing frontend\dist is only safe when it was built after every change to the screens' source -
  # otherwise the setup would carry the previous version's screens.
  $built = Join-Path $frontend 'dist\index.html'
  if (-not (Test-Path -LiteralPath $built)) { throw 'frontend\dist has not been built: run without -SkipFrontendBuild.' }
  $builtAt = (Get-Item -LiteralPath $built).LastWriteTime
  $sources = @(Get-ChildItem -Path (Join-Path $frontend 'src'), (Join-Path $frontend 'public') -Recurse -File) +
    @(Get-Item -LiteralPath (Join-Path $frontend 'index.html'), (Join-Path $frontend 'package.json'))
  $newer = @($sources | Where-Object { $_.LastWriteTime -gt $builtAt })
  if ($newer.Count -gt 0) {
    throw ("frontend\dist is older than its source ($($newer[0].FullName.Substring($frontend.Length + 1)) and " +
      "$($newer.Count - 1) more changed since): run without -SkipFrontendBuild.")
  }
  Write-Host '   reusing frontend\dist (up to date with its source)'
}
Copy-Item -LiteralPath (Join-Path $Repo 'frontend\dist') -Destination (Join-Path $Staging 'frontend') -Recurse

Step 'Backend (the app server), with production packages only'
$backend = Join-Path $Staging 'backend'
foreach ($item in 'src', 'scripts', 'package.json', 'package-lock.json', '.env.example') {
  Copy-Item -LiteralPath (Join-Path $Repo "backend\$item") -Destination $backend -Recurse
}
Run 'npm.cmd' @('ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund') $backend

Step "Node.js $($Versions.Node.Version)"
$nodeZip = Get-Verified $Versions.Node
$unpack = Join-Path $Out 'unpack'
Remove-Item -LiteralPath $unpack -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive -LiteralPath $nodeZip -DestinationPath $unpack
Copy-Item -Path (Join-Path $unpack "$($Versions.Node.Folder)\*") -Destination (Join-Path $Staging 'runtime\node') -Recurse

Step "Caddy $($Versions.Caddy.Version)"
$caddyZip = Get-Verified $Versions.Caddy
Expand-Archive -LiteralPath $caddyZip -DestinationPath (Join-Path $unpack 'caddy')
Copy-Item -Path (Join-Path $unpack 'caddy\*') -Destination (Join-Path $Staging 'runtime\caddy') -Recurse
Remove-Item -LiteralPath $unpack -Recurse -Force

Step 'Icon, service host and Server Manager'
$icon = Join-Path $Staging 'hhesms.ico'
$managerIcon = Join-Path $Out 'manager.ico'
# Your own icons, if you put them in installer\branding\ (BRANDING.md); otherwise made from the web
# app's logo (frontend\public\logo.png), so the setup, the app server and the Server Manager wear the
# same picture as the browser tab; without either, drawn here.
$logo = Join-Path $Repo 'frontend\public\logo.png'
foreach ($pair in @(@($icon, 'hhesms.ico', 'App'), @($managerIcon, 'manager.ico', 'Manager'))) {
  $custom = Join-Path $Installer "branding\$($pair[1])"
  if (Test-Path -LiteralPath $custom) {
    Copy-Item -LiteralPath $custom -Destination $pair[0] -Force
    Write-Host "   using installer\branding\$($pair[1])"
  } elseif (Test-Path -LiteralPath $logo) {
    Run 'powershell.exe' @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Installer 'New-AppIcon.ps1'), '-Path', $pair[0], '-Source', $logo)
    Write-Host "   $($pair[1]) from frontend\public\logo.png"
  } else {
    Run 'powershell.exe' @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Installer 'New-AppIcon.ps1'), '-Path', $pair[0], '-Style', $pair[2])
  }
}
Compile 'exe' (Join-Path $Staging 'runtime\HHESMS.ServiceHost.exe') @('-r:System.ServiceProcess.dll', "-win32icon:$icon") (Join-Path $Installer 'servicehost\ServiceHost.cs')
Compile 'winexe' (Join-Path $Staging 'manager\HHESMS Manager.exe') @(
  '-r:System.ServiceProcess.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', '-r:System.Core.dll',
  "-win32icon:$managerIcon", "-win32manifest:$(Join-Path $Installer 'manager\app.manifest')"
) (Join-Path $Installer 'manager\Manager.cs')

Step "What's new (CHANGELOG.md)"
# The setup shows the sections newer than the installed version when it updates a server. Every
# version needs its section: the build stops without one, so no release goes out unexplained.
$changelog = Get-Content -LiteralPath (Join-Path $Repo 'CHANGELOG.md') -Encoding UTF8
$notes = @()
$inSection = $false
foreach ($line in $changelog) {
  if ($line -match '^##\s+(\d+\.\d+\.\d+)[^\w]*(.*)$') {
    $inSection = $true
    $notes += "## $($Matches[1]) $($Matches[2])".TrimEnd()
  } elseif ($line -match '^#\s') {
    $inSection = $false
  } elseif ($inSection -and $line.Trim()) {
    $notes += ($line.TrimEnd() -replace '`', '')
  }
}
if (-not ($notes -match "^## $([regex]::Escape($Version))(\s|$)")) {
  throw "CHANGELOG.md has no section for ${Version}: add '## $Version - <date>' with what changed, then build again."
}
# Plain Windows text for the setup to read.
[IO.File]::WriteAllLines((Join-Path $Staging 'whats-new.txt'), [string[]]$notes, [Text.Encoding]::Default)
Write-Host "   $(($notes | Where-Object { $_ -like '## *' }).Count) version(s) of notes"

Step 'Setup scripts'
Copy-Item -Path (Join-Path $Installer 'setup\*.ps1') -Destination (Join-Path $Staging 'installer')
Copy-Item -LiteralPath (Join-Path $Installer 'versions.psd1') -Destination (Join-Path $Staging 'installer')

Step 'HHESMS-Setup.exe (Inno Setup)'
Run $iscc @('/Q', "/DAppVersion=$Version", "/DStaging=$Staging", "/DOutputDir=$Out", (Join-Path $Installer 'HHESMS.iss'))
$setup = Join-Path $Out "HHESMS-Setup-$Version.exe"
Write-Host ("   {0} ({1:N0} MB)" -f $setup, ((Get-Item -LiteralPath $setup).Length / 1MB))

if ($Offline) {
  Step 'Offline package (with the MongoDB installers)'
  $folder = Join-Path $Out "HHESMS-$Version-offline"
  Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  Copy-Item -LiteralPath $setup -Destination $folder
  foreach ($item in $Versions.MongoDB, $Versions.MongoTools) { Copy-Item -LiteralPath (Get-Verified $item) -Destination $folder }
  Write-Host "   $folder"
}

Remove-Item -LiteralPath $Staging -Recurse -Force
Write-Host "`nDone." -ForegroundColor Green
