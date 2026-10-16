<#
  HHESMS database backup: one full backup (every record, plus every uploaded document and
  picture) as a single compressed file, then old backups past -Keep are deleted.

  Run weekly by Task Scheduler (PRODUCTION.md, 1.6). Can also be run by hand:

    powershell -NoProfile -ExecutionPolicy Bypass -File C:\HHESMS\backend\scripts\backup-database.ps1

  Options (all optional):
    -BackupDir  where backups go                  (default D:\HHESMS-backups)
    -CopyDir    a second place to copy each one   (another drive or a shared folder; default none)
    -Keep       how many backups to keep in each  (default 4)
    -EnvFile    where MONGODB_URI is read from    (default backend\.env next to this folder)
    -MongoDump  the mongodump program             (default: mongodump on the PATH)

  Safety:
    - Nothing old is deleted unless the new backup finished and looks right, so a failed night
      never removes good copies.
    - The database password is never put on the command line: mongodump reads it from a
      temporary file that's removed straight after.
    - Every run adds a line to backup.log in -BackupDir. The script exits with 1 when the backup
      fails, so Task Scheduler's "Last Run Result" shows it.

  Each backup is named after the database (MONGODB_URI's, in backend\.env): <database>-2026-10-11_0200.archive.gz.
  Restore one with (PRODUCTION.md 1.6), <database> being that name:

    mongorestore --uri="mongodb://hhesms:PASSWORD@127.0.0.1:27017/?authSource=<database>" --gzip --archive="D:\HHESMS-backups\<database>-2026-10-11_0200.archive.gz" --nsInclude="<database>.*" --drop
#>
param(
  [string]$BackupDir = 'D:\HHESMS-backups',
  [string]$CopyDir = '',
  [int]$Keep = 4,
  [string]$EnvFile = '',
  [string]$MongoDump = 'mongodump'
)

$ErrorActionPreference = 'Stop'
# Set from the database's name once the connection string is read: "<database>-*.archive.gz".
$Pattern = $null
# A real backup is never this small: even an empty database is a few KB of collection info.
$MinBytes = 1024

if (-not $EnvFile) {
  $EnvFile = Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) '.env'
}
if ($Keep -lt 1) { $Keep = 1 }

function Write-Log([string]$Message) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Write-Output $line
  try { Add-Content -Path (Join-Path $BackupDir 'backup.log') -Value $line -Encoding UTF8 } catch { }
}

function Format-Size([long]$Bytes) {
  if ($Bytes -ge 1GB) { return '{0:N2} GB' -f ($Bytes / 1GB) }
  if ($Bytes -ge 1MB) { return '{0:N1} MB' -f ($Bytes / 1MB) }
  return '{0:N0} KB' -f ($Bytes / 1KB)
}

# Deletes the oldest backups in $Dir so that only the newest $Keep are left. Returns how many went.
function Remove-OldBackups([string]$Dir) {
  # Exactly "<database>-<date>_<time>.archive.gz": never another database's ("hhesms-test-…" for "hhesms").
  $exact = '^' + [regex]::Escape($database) + '-\d{4}-\d{2}-\d{2}_\d{4}\.archive\.gz$'
  $all = @(Get-ChildItem -Path $Dir -Filter $Pattern | Where-Object { -not $_.PSIsContainer -and $_.Name -match $exact } | Sort-Object Name -Descending)
  $old = @($all | Select-Object -Skip $Keep)
  foreach ($file in $old) { Remove-Item -LiteralPath $file.FullName -Force }
  return $old.Count
}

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

$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$partial = $null
$config = $null

try {
  if (-not (Test-Path -LiteralPath $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir | Out-Null }
  $uri = Read-MongoUri $EnvFile
  $database = Database-Of $uri
  $Pattern = "$database-*.archive.gz"
  $name = "$database-$stamp.archive.gz"

  $final = Join-Path $BackupDir $name
  $partial = "$final.partial"

  # mongodump reads the connection string (with its password) from this file instead of the
  # command line, where other programs on the PC could see it.
  $config = Join-Path ([IO.Path]::GetTempPath()) ("hhesms-backup-{0}.yaml" -f [guid]::NewGuid())
  Set-Content -LiteralPath $config -Value ('uri: "{0}"' -f $uri.Replace('"', '\"')) -Encoding ASCII

  # mongodump's own messages go to backup-last-run.txt (it hides the password in them); on a failure
  # its error lines go into backup.log too. Its error output isn't a failure by itself (it reports
  # progress there) - the exit code decides.
  $saved = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $output = @(& $MongoDump "--config=$config" "--archive=$partial" --gzip 2>&1 | ForEach-Object { "$_" })
  $code = $LASTEXITCODE
  $ErrorActionPreference = $saved
  Set-Content -LiteralPath (Join-Path $BackupDir 'backup-last-run.txt') -Value $output -Encoding UTF8
  if ($code -ne 0) {
    $why = @($output | Where-Object { $_ -match 'error|fail|denied|not authorized|unable' } | Select-Object -Last 3) -join ' / '
    if (-not $why) { $why = ($output | Select-Object -Last 2) -join ' / ' }
    throw "mongodump failed (exit code $code): $why"
  }

  $size = (Get-Item -LiteralPath $partial).Length
  if ($size -lt $MinBytes) { throw "The backup came out at only $size bytes; keeping the old ones." }
  Move-Item -LiteralPath $partial -Destination $final -Force
  $partial = $null

  $removed = Remove-OldBackups $BackupDir
  $message = "OK      $name  $(Format-Size $size)  (removed $removed old)"

  if ($CopyDir) {
    try {
      if (-not (Test-Path -LiteralPath $CopyDir)) { New-Item -ItemType Directory -Path $CopyDir | Out-Null }
      $copyPartial = Join-Path $CopyDir "$name.partial"
      Copy-Item -LiteralPath $final -Destination $copyPartial -Force
      Move-Item -LiteralPath $copyPartial -Destination (Join-Path $CopyDir $name) -Force
      $copyRemoved = Remove-OldBackups $CopyDir
      $message += "; copied to $CopyDir (removed $copyRemoved old)"
    } catch {
      # The backup itself is fine; say so, but still report the run as failed so it's noticed.
      Write-Log "$message; COPY FAILED to ${CopyDir}: $($_.Exception.Message)"
      exit 1
    }
  }

  Write-Log $message
  exit 0
} catch {
  Write-Log "FAILED  $name  $($_.Exception.Message)"
  exit 1
} finally {
  if ($config -and (Test-Path -LiteralPath $config)) { Remove-Item -LiteralPath $config -Force }
  if ($partial -and (Test-Path -LiteralPath $partial)) { Remove-Item -LiteralPath $partial -Force }
}
