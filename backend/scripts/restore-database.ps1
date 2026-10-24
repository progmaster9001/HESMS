<#
  HESMS database restore: replaces ALL the app's data (every record, uploaded document and picture)
  with what's in one backup made by backup-database.ps1. The HESMS Server Manager's Backups tab runs
  it (Restore...); it can also be run by hand, as Administrator:

    powershell -NoProfile -ExecutionPolicy Bypass -File C:\HESMS\backend\scripts\restore-database.ps1 -Archive "D:\HESMS-backups\hesms-2026-10-11_0200.archive.gz"

  Options (all optional but -Archive):
    -Archive      the backup to restore                       (required)
    -BackupDir    where the backups are; the current data is   (default D:\HESMS-backups)
                  saved to its before-restore folder first, and
                  backup.log gets a line
    -EnvFile      where MONGODB_URI is read from               (default backend\.env next to this folder)
    -MongoDump    the mongodump program; mongorestore is        (default: the installed Database Tools,
                  looked for next to it                          or the PATH)
    -Node         node.exe, to clear the database               (default: runtime\node\node.exe of the
                                                                  install, or node on the PATH)

  In order:
    1. The backup is checked: named after this database ("<database>-....archive.gz") and really a
       mongodump archive. Nothing is changed if it isn't.
    2. The app server (HESMS-API, and the web server in front of it) is stopped, so nothing is
       written meanwhile.
    3. The current data is backed up to <BackupDir>\before-restore (the newest 3 are kept there), so
       a restore can be undone by restoring that. If this fails, nothing is changed.
    4. The database is cleared and the backup restored. If that fails, the data from step 3 is put
       back.
    5. The services that were running are started again; the app brings an older backup's records
       up to date with this version as it starts (its data migrations).

  Exit codes: 0 restored; 1 not restored, the data is as it was; 2 not restored AND putting the data
  back failed - restore the before-restore backup named in the output.
  The database password is never put on a command line.
#>
param(
  [Parameter(Mandatory = $true)][string]$Archive,
  [string]$BackupDir = 'D:\HESMS-backups',
  [string]$EnvFile = '',
  [string]$MongoDump = '',
  [string]$Node = ''
)

$ErrorActionPreference = 'Stop'
$Backend = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Root = Split-Path -Parent $Backend
# A real backup is never this small: even an empty database is a few KB of collection info.
$MinBytes = 1024
# How many before-restore backups are kept.
$KeepSafety = 3
# The app server first; the web server depends on it, so it stops along with it.
$Services = @('HESMS-API', 'HESMS-Web')

if (-not $EnvFile) { $EnvFile = Join-Path $Backend '.env' }

function Write-Log([string]$Message) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Write-Output $line
  try { Add-Content -Path (Join-Path $BackupDir 'backup.log') -Value $line -Encoding UTF8 } catch { }
}

# Progress, shown but never part of a function's result.
function Say([string]$Message) { Write-Host $Message }

# The connection string from backend\.env (MONGODB_URI=...), quotes allowed.
function Read-MongoUri([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { throw "Can't find $Path (set -EnvFile)." }
  foreach ($line in Get-Content -LiteralPath $Path) {
    if ($line -match '^\s*MONGODB_URI\s*=\s*(.+?)\s*$') { return $Matches[1].Trim('"', "'") }
  }
  throw "No MONGODB_URI in $Path."
}

# The database in a connection string (mongodb://user:pw@host:port/<database>?...).
function Database-Of([string]$Uri) {
  if ($Uri -match '^mongodb(\+srv)?://[^/]+/([^/?]+)') { return $Matches[2] }
  throw "MONGODB_URI names no database."
}

# A Database Tools program: next to -MongoDump, then the installed Tools (newest), then the PATH.
function Tool-Path([string]$Name) {
  if ($MongoDump) {
    $next = Join-Path (Split-Path -Parent $MongoDump) "$Name.exe"
    if (Test-Path -LiteralPath $next) { return $next }
  }
  $found = Get-ChildItem -Path "$env:ProgramFiles\MongoDB\Tools\*\bin\$Name.exe" -ErrorAction SilentlyContinue |
    Sort-Object { $_.VersionInfo.FileVersion } -Descending | Select-Object -First 1
  if ($found) { return $found.FullName }
  $onPath = Get-Command "$Name.exe" -ErrorAction SilentlyContinue
  if ($onPath) { return $onPath.Source }
  throw "Can't find $Name.exe (MongoDB Database Tools)."
}

# True when the file is a gzipped mongodump archive (it starts with the archive format's magic number).
function Test-Archive([string]$Path) {
  $stream = [IO.File]::OpenRead($Path)
  try {
    $gzip = New-Object IO.Compression.GZipStream($stream, [IO.Compression.CompressionMode]::Decompress)
    $head = New-Object byte[] 4
    $read = 0
    while ($read -lt 4) {
      $n = $gzip.Read($head, $read, 4 - $read)
      if ($n -le 0) { break }
      $read += $n
    }
    return $read -eq 4 -and $head[0] -eq 0x6D -and $head[1] -eq 0xE2 -and $head[2] -eq 0x99 -and $head[3] -eq 0x81
  } catch {
    return $false
  } finally {
    $stream.Dispose()
  }
}

# Runs a Database Tools program with the connection string in a temporary config file (never on the
# command line, where other programs on the PC could see it). Returns its output lines; throws on
# a non-zero exit code.
function Invoke-Tool([string]$Exe, [string[]]$Arguments, [string]$What) {
  $config = Join-Path ([IO.Path]::GetTempPath()) ("hesms-restore-{0}.yaml" -f [guid]::NewGuid())
  Set-Content -LiteralPath $config -Value ('uri: "{0}"' -f $uri.Replace('"', '\"')) -Encoding ASCII
  try {
    # The tools report progress on their error output: that isn't a failure by itself, the exit code decides.
    $saved = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $output = @(& $Exe "--config=$config" @Arguments 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    $ErrorActionPreference = $saved
    if ($code -ne 0) {
      $why = @($output | Where-Object { $_ -match 'error|fail|denied|not authorized|unable' } | Select-Object -Last 3) -join ' / '
      if (-not $why) { $why = ($output | Select-Object -Last 2) -join ' / ' }
      throw "$What failed (exit code $code): $why"
    }
    return $output
  } finally {
    Remove-Item -LiteralPath $config -Force -ErrorAction SilentlyContinue
  }
}

# Drops every collection in the database, so only what's restored is left (no collection newer
# than the backup lingers). node.exe reads the connection string from the environment.
function Clear-Database {
  $script = Join-Path $Backend 'scripts\clearDatabase.js'
  $env:MONGODB_URI = $uri
  try {
    $saved = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    Push-Location $Backend
    try { $output = @(& $nodeExe $script 2>&1 | ForEach-Object { "$_" }) } finally { Pop-Location }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $saved
    $output | ForEach-Object { Say "   $_" }
    if ($code -ne 0) { throw "Clearing the database failed: $(($output | Select-Object -Last 1))" }
  } finally {
    Remove-Item Env:\MONGODB_URI -ErrorAction SilentlyContinue
  }
}

# Clears the database and restores $Path into it; throws unless it restored something.
function Restore-From([string]$Path) {
  Clear-Database
  $output = Invoke-Tool $mongorestore @('--gzip', "--archive=$Path", "--nsInclude=$database.*", '--drop') 'mongorestore'
  $summary = $output | Where-Object { $_ -match '(\d+) document\(s\) restored successfully\. (\d+) document\(s\) failed' } | Select-Object -Last 1
  if ($summary -and $summary -match '(\d+) document\(s\) restored successfully\. (\d+) document\(s\) failed') {
    $restored = [long]$Matches[1]
    $failed = [long]$Matches[2]
    if ($failed -gt 0) { throw "$failed record(s) couldn't be restored." }
    if ($restored -eq 0) { throw "Nothing in it was for the '$database' database." }
    return "$restored records"
  }
  return 'done'
}

$name = Split-Path -Leaf $Archive
$stopped = @()
$safety = $null
$exitCode = 1

try {
  $uri = Read-MongoUri $EnvFile
  $database = Database-Of $uri

  # 1. The backup.
  if (-not (Test-Path -LiteralPath $Archive -PathType Leaf)) { throw "There's no file $Archive." }
  $Archive = (Resolve-Path -LiteralPath $Archive).Path
  $exact = '^' + [regex]::Escape($database) + '-.+\.archive\.gz$'
  if ($name -notmatch $exact) { throw "$name isn't a backup of the '$database' database (its backups are named $database-<date>.archive.gz)." }
  if ((Get-Item -LiteralPath $Archive).Length -lt $MinBytes -or -not (Test-Archive $Archive)) {
    throw "$name isn't a complete backup (not a mongodump archive, or damaged)."
  }
  $mongodump = if ($MongoDump -and (Test-Path -LiteralPath $MongoDump)) { $MongoDump } else { Tool-Path 'mongodump' }
  $mongorestore = Tool-Path 'mongorestore'
  if ($Node) { $nodeExe = $Node }
  elseif (Test-Path -LiteralPath (Join-Path $Root 'runtime\node\node.exe')) { $nodeExe = Join-Path $Root 'runtime\node\node.exe' }
  else { $nodeExe = 'node' }
  Say "Restoring $name into the '$database' database."

  # 2. Stop the app (and the web server in front of it).
  $running = @(Get-Service -Name $Services -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' })
  if (-not (Get-Service -Name $Services[0] -ErrorAction SilentlyContinue)) {
    Say "No $($Services[0]) service on this PC: make sure the app server isn't running."
  }
  foreach ($service in $running) {
    Say "Stopping $($service.Name)..."
    Stop-Service -Name $service.Name -Force
    $stopped += $service.Name
  }

  # 3. The current data, so this can be undone.
  $safetyDir = Join-Path $BackupDir 'before-restore'
  if (-not (Test-Path -LiteralPath $safetyDir)) { New-Item -ItemType Directory -Path $safetyDir | Out-Null }
  $safety = Join-Path $safetyDir ("$database-{0}.archive.gz" -f (Get-Date -Format 'yyyy-MM-dd_HHmmss'))
  Say "Backing up the current data to $safety ..."
  try {
    Invoke-Tool $mongodump @("--archive=$safety.partial", '--gzip') 'Backing up the current data' | Out-Null
    if ((Get-Item -LiteralPath "$safety.partial").Length -lt $MinBytes) { throw 'The backup of the current data came out empty.' }
    Move-Item -LiteralPath "$safety.partial" -Destination $safety -Force
  } catch {
    Remove-Item -LiteralPath "$safety.partial" -Force -ErrorAction SilentlyContinue
    $safety = $null
    throw "$($_.Exception.Message) Nothing was changed."
  }

  # 4. Clear and restore; on a failure, put the current data back.
  Say 'Restoring...'
  try {
    $result = Restore-From $Archive
  } catch {
    $why = $_.Exception.Message
    Say "Restoring failed: $why"
    Say 'Putting the data back as it was...'
    try {
      Restore-From $safety | Out-Null
    } catch {
      $exitCode = 2
      throw "$why Putting the data back ALSO failed ($($_.Exception.Message)): restore $safety."
    }
    throw "$why The data was put back as it was."
  }

  # Keep the newest before-restore backups (never the one just restored, if it was one).
  $pattern = '^' + [regex]::Escape($database) + '-\d{4}-\d{2}-\d{2}_\d{6}\.archive\.gz$'
  Get-ChildItem -LiteralPath $safetyDir | Where-Object { -not $_.PSIsContainer -and $_.Name -match $pattern -and $_.FullName -ne $Archive } |
    Sort-Object Name -Descending | Select-Object -Skip $KeepSafety | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }

  Write-Log "RESTORE $name  ($result; the data before it: before-restore\$(Split-Path -Leaf $safety))"
  $exitCode = 0
} catch {
  $message = $_.Exception.Message
  Write-Log "RESTORE FAILED  $name  $message"
} finally {
  # 5. Start again what was running (the app server before the web server).
  foreach ($service in $Services) {
    if ($stopped -contains $service) {
      try { Say "Starting $service..."; Start-Service -Name $service } catch { Say "Couldn't start ${service}: $($_.Exception.Message)" }
    }
  }
}
exit $exitCode
