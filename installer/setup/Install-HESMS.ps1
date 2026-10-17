<#
  HESMS setup: does what PRODUCTION.md Parts 1-4 describe, one step at a time. HESMS-Setup.exe
  (installer/HESMS.iss) copies the files, then runs this once per step, showing each step's name:

    powershell -NoProfile -ExecutionPolicy Bypass -File Install-HESMS.ps1 -Settings <file.json> -Step <step>

  Steps, in order: check, mongodb, tools, database, services, admin, firewall, backup, finish.
  Every step can run again safely (a repeated setup, or an update over an existing install).

  The settings file (written by the setup wizard, deleted by it afterwards):
    InstallDir, SourceDir (the folder HESMS-Setup.exe was started from), Upgrade (true/false),
    Address, TailscaleAddress, DeviceAddresses (comma-separated), AdminUsername, AdminName,
    AdminPassword, BackupDir, CopyDir, WeeklyBackup (true/false), BackupDay (Monday..Sunday),
    BackupTime (HH:mm, 24-hour), StartManager (true/false)

  Everything is logged to <InstallDir>\logs\install.log. Exit code 0 = done, anything else = the
  step failed (the log's last lines say why).

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
param(
  [Parameter(Mandatory = $true)][string]$Settings,
  [Parameter(Mandatory = $true)]
  [ValidateSet('check', 'mongodb', 'tools', 'database', 'services', 'admin', 'firewall', 'backup', 'finish')]
  [string]$Step
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # Invoke-WebRequest is many times faster without its progress bar
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$S = Get-Content -LiteralPath $Settings -Raw -Encoding UTF8 | ConvertFrom-Json
$Root = $S.InstallDir.TrimEnd('\')
$Backend = Join-Path $Root 'backend'
$Runtime = Join-Path $Root 'runtime'
$Config = Join-Path $Root 'config'
$Logs = Join-Path $Root 'logs'
$CaddyData = Join-Path $Root 'caddy-data'
$Node = Join-Path $Runtime 'node\node.exe'
$Caddy = Join-Path $Runtime 'caddy\caddy.exe'
$ServiceHost = Join-Path $Runtime 'HESMS.ServiceHost.exe'
$Downloads = Join-Path $env:ProgramData 'HESMS\downloads'
$Ini = Join-Path $Root 'hesms.ini'
$EnvFile = Join-Path $Backend '.env'
# What the app was named before (HHESMS): an update from then takes these down, the HESMS ones
# replacing them.
$LegacyServices = 'HHESMS-Web', 'HHESMS-API'
$LegacyTasks = 'HHESMS weekly backup', 'HHESMS log cleanup', 'HHESMS Server Manager', 'HHESMS Tailscale certificate'
$Versions = Import-PowerShellDataFile (Join-Path $PSScriptRoot 'versions.psd1')

New-Item -ItemType Directory -Force -Path $Logs, $Config | Out-Null

function Log([string]$Message) {
  $line = '{0}  [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Step, $Message
  # Write-Host, not Write-Output: what a function writes to its output becomes part of what it
  # returns, so a log line would end up in, say, the path a function hands back.
  Write-Host $line
  Add-Content -LiteralPath (Join-Path $Logs 'install.log') -Value $line -Encoding UTF8
}

function Fail([string]$Message) { throw $Message }

# Something the person installing should act on: logged, and listed on the setup's last page
# (logs\install-notes.txt, started afresh by the check step).
function Note([string]$Message) {
  Log "Note: $Message"
  Add-Content -LiteralPath (Join-Path $Logs 'install-notes.txt') -Value $Message -Encoding ASCII # no BOM for the setup to show
}

function Random-Text([int]$Bytes) {
  $buffer = New-Object byte[] $Bytes
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
  # Letters and digits only: safe inside a connection address and a .env line.
  return ([Convert]::ToBase64String($buffer) -replace '[^A-Za-z0-9]', '')
}

function Write-Utf8([string]$Path, [string]$Text) {
  [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false)))
}

# hesms.ini: what this install was set up with (the setup wizard reads it back on updates, and
# HESMS Manager reads it). Plain key=value lines.
function Read-Ini {
  $values = @{}
  if (Test-Path -LiteralPath $Ini) {
    foreach ($line in Get-Content -LiteralPath $Ini -Encoding UTF8) {
      if ($line -match '^\s*([^=#;\[]+?)\s*=\s*(.*)$') { $values[$Matches[1]] = $Matches[2] }
    }
  }
  return $values
}

function Get-Setting([string]$Name, $Default = '') {
  $value = $S.$Name
  if ($null -eq $value) { return $Default }
  return $value
}

# The app's database, as backend\.env has it (MONGODB_URI's path): named on a new install, kept by updates.
function Database-Name {
  if (-not (Test-Path -LiteralPath $EnvFile)) { return '' }
  $line = Get-Content -LiteralPath $EnvFile -Encoding UTF8 | Where-Object { $_ -match '^\s*MONGODB_URI\s*=' } | Select-Object -First 1
  if ($line -match '^\s*MONGODB_URI\s*=\s*"?mongodb(\+srv)?://[^/]+/([^/?"]+)') { return $Matches[2] }
  return ''
}

function Wait-Until([scriptblock]$Condition, [int]$Seconds, [string]$What) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if (& $Condition) { return }
    Start-Sleep -Milliseconds 500
  }
  Fail "Timed out waiting for $What."
}

function Mongod-Path {
  $service = Get-CimInstance Win32_Service -Filter "Name='MongoDB'" -ErrorAction SilentlyContinue
  if (-not $service) { return $null }
  if ($service.PathName -match '^"([^"]+)"' -or $service.PathName -match '^(\S+)') { return $Matches[1] }
  return $null
}

function Mongod-Version([string]$Exe) {
  $text = Version-Text $Exe
  if ($text -match 'db version v(\d+)\.(\d+)\.(\d+)') { return [version]('{0}.{1}.{2}' -f $Matches[1], $Matches[2], $Matches[3]) }
  return $null
}

function Mongodump-Path {
  $found = Get-ChildItem -Path "$env:ProgramFiles\MongoDB\Tools\*\bin\mongodump.exe" -ErrorAction SilentlyContinue |
    Sort-Object { $_.VersionInfo.FileVersion } -Descending | Select-Object -First 1
  if ($found) { return $found.FullName }
  $onPath = Get-Command mongodump.exe -ErrorAction SilentlyContinue
  if ($onPath) { return $onPath.Source }
  return $null
}

# A MongoDB installer: the copy next to HESMS-Setup.exe if there is one, otherwise downloaded.
# Either way it must match the checksum in versions.psd1 and carry MongoDB's valid signature.
function Get-Installer($Item) {
  $local = Join-Path (Get-Setting 'SourceDir') $Item.File
  if (Test-Path -LiteralPath $local) {
    Log "Using $($Item.File) from beside the setup."
    $path = $local
  } else {
    New-Item -ItemType Directory -Force -Path $Downloads | Out-Null
    $path = Join-Path $Downloads $Item.File
    $ok = (Test-Path -LiteralPath $path) -and ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -eq $Item.Sha256)
    if (-not $ok) {
      Log "Downloading $($Item.Url) ..."
      try {
        Invoke-WebRequest -Uri $Item.Url -OutFile "$path.partial" -UseBasicParsing
      } catch {
        Fail ("Couldn't download $($Item.File): $($_.Exception.Message). If this PC can't reach the internet, " +
          "copy $($Item.File) into the folder HESMS-Setup.exe is in, and run the setup again.")
      }
      Move-Item -LiteralPath "$path.partial" -Destination $path -Force
    }
  }
  $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
  if ($hash -ne $Item.Sha256) {
    Fail "$($Item.File) isn't the expected file (its checksum doesn't match versions.psd1). Delete it and run the setup again."
  }
  $signature = Get-AuthenticodeSignature -LiteralPath $path
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'MongoDB') {
    Fail "$($Item.File) doesn't carry MongoDB's valid digital signature ($($signature.Status))."
  }
  return $path
}

function Install-Msi([string]$Path, [string]$Arguments, [string]$LogName) {
  $msiLog = Join-Path $Logs $LogName
  $process = Start-Process msiexec.exe -Wait -PassThru -ArgumentList "/i `"$Path`" /qn /norestart $Arguments /l*v `"$msiLog`""
  if ($process.ExitCode -ne 0 -and $process.ExitCode -ne 3010) {
    Fail "The installer $([IO.Path]::GetFileName($Path)) failed (exit code $($process.ExitCode)); see $msiLog."
  }
}

# Runs a program and logs what it prints. Windows PowerShell treats a program's error output as a
# failure when errors stop the script, so here it's only collected; the exit code decides.
function Run-Logged([string]$Exe, [string[]]$Arguments) {
  $saved = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = @(& $Exe @Arguments 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $saved
  }
  $output | ForEach-Object { Log $_ }
  return [pscustomobject]@{ Code = $code; Output = $output }
}

# What a program prints for --version, with its error output ignored.
function Version-Text([string]$Exe) {
  $saved = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { return ((& $Exe --version 2>$null) -join ' ') } finally { $ErrorActionPreference = $saved }
}

function Health-Ok {
  try {
    $response = Invoke-WebRequest -Uri 'http://127.0.0.1:5000/api/health' -UseBasicParsing -TimeoutSec 3
    return $response.StatusCode -eq 200
  } catch { return $false }
}

function Addresses {
  $list = @()
  foreach ($a in @((Get-Setting 'Address'), (Get-Setting 'TailscaleAddress'))) {
    if ($a -and $a.Trim()) { $list += $a.Trim() }
  }
  return $list
}

try {
  switch ($Step) {

    'check' {
      Remove-Item -LiteralPath (Join-Path $Logs 'install-notes.txt') -ErrorAction SilentlyContinue
      $os = [Environment]::OSVersion.Version
      if ($os.Major -lt 10) { Fail 'HESMS needs Windows 10 or 11, or Windows Server 2016 or later.' }
      Add-Type -Namespace Hesms -Name Cpu -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool IsProcessorFeaturePresent(uint feature);'
      if (-not [Hesms.Cpu]::IsProcessorFeaturePresent(39)) {
        Fail "This PC's processor lacks AVX, which MongoDB 5.0 and later need. Use a newer PC as the server."
      }
      $drive = Get-PSDrive -Name $Root.Substring(0, 1)
      if ($drive.Free -lt 3GB) { Fail ("Only {0:N1} GB free on drive {1}; at least 3 GB is needed." -f ($drive.Free / 1GB), $drive.Name) }
      foreach ($port in 443, 5000) {
        $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($listener) {
          $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
          $path = if ($process) { $process.Path } else { '' }
          if (-not $path -or -not $path.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase)) {
            $name = if ($process) { $process.ProcessName } else { "process $($listener.OwningProcess)" }
            Fail "Port $port is already used by $name. Stop it (or uninstall it) and run the setup again."
          }
        }
      }
      Log 'This PC can run HESMS.'
    }

    'mongodb' {
      $want = [version]$Versions.MongoDB.Version
      $exe = Mongod-Path
      if ($exe -and (Test-Path -LiteralPath $exe)) {
        $have = Mongod-Version $exe
        Log "MongoDB $have is already installed."
        if (-not $have) { Fail "Couldn't tell which MongoDB version $exe is." }
        if ($have -lt [version]'4.4') { Fail "MongoDB $have is too old for HESMS (4.4 or later). Upgrade it first (PRODUCTION.md 1.7)." }
        if ($have.Major -eq $want.Major -and $have.Minor -eq $want.Minor -and $have -lt $want) {
          Log "Updating it to $want (same major version: bug and security fixes only)."
          Install-Msi (Get-Installer $Versions.MongoDB) 'ADDLOCAL="ServerService" SHOULD_INSTALL_COMPASS="0"' 'mongodb-install.log'
        } elseif ($have.Major -ne $want.Major -or $have.Minor -ne $want.Minor) {
          Log "Left as it is: moving between major versions is a separate, step-by-step upgrade (PRODUCTION.md 1.7)."
        }
      } else {
        Log "Installing MongoDB $want ..."
        Install-Msi (Get-Installer $Versions.MongoDB) 'ADDLOCAL="ServerService" SHOULD_INSTALL_COMPASS="0"' 'mongodb-install.log'
      }
      # A new log each time MongoDB starts (the old one kept as mongod.log.<date>, removed after 30
      # days by Clean-Logs.ps1) - as installed, it would add to one log forever.
      $mongoService = Get-CimInstance Win32_Service -Filter "Name='MongoDB'"
      if ($mongoService.PathName -match '--config\s+"?([^"]+\.cfg)"?') {
        $cfgPath = $Matches[1]
        $cfgText = Get-Content -LiteralPath $cfgPath -Raw
        if ($cfgText -match '(?m)^(\s*)logAppend\s*:\s*true\s*$') {
          Set-Content -LiteralPath $cfgPath -Value ($cfgText -replace '(?m)^(\s*)logAppend\s*:\s*true\s*$', '${1}logAppend: false') -NoNewline -Encoding ASCII
          Log 'MongoDB now starts a new log file each time it starts.'
          if ((Get-Service MongoDB).Status -eq 'Running') { Restart-Service MongoDB -Force }
        }
      }
      Set-Service -Name MongoDB -StartupType Automatic
      if ((Get-Service MongoDB).Status -ne 'Running') { Start-Service MongoDB }
      Wait-Until { (Get-Service MongoDB).Status -eq 'Running' } 60 'the MongoDB service to start'
      Log 'MongoDB is running.'
    }

    'tools' {
      $have = Mongodump-Path
      $want = [version]$Versions.MongoTools.Version
      $haveVersion = $null
      if ($have -and (Version-Text $have) -match 'version:?\s*(\d+\.\d+(\.\d+)?)') { $haveVersion = [version]$Matches[1] }
      if ($have -and $haveVersion -and $haveVersion -ge $want) {
        Log "MongoDB Database Tools $haveVersion are already installed."
      } else {
        Log "Installing MongoDB Database Tools $want ..."
        Install-Msi (Get-Installer $Versions.MongoTools) '' 'mongodb-tools-install.log'
        if (-not (Mongodump-Path)) { Fail "mongodump wasn't found after installing the Database Tools." }
      }
    }

    'database' {
      $addresses = Addresses
      if (-not $addresses) { Fail 'No server address was given.' }
      $clientUrl = ($addresses | ForEach-Object { "https://$_" }) -join ','

      if (Test-Path -LiteralPath $EnvFile) {
        # An update, or setting up again: keep its passwords and secret; the addresses the app accepts
        # follow the install's addresses (hesms.ini on updates - e.g. a Tailscale address added there).
        $lines = Get-Content -LiteralPath $EnvFile -Encoding UTF8 | Where-Object { $_ -notmatch '^\s*CLIENT_URL\s*=' }
        Write-Utf8 $EnvFile (((@($lines) + "CLIENT_URL=$clientUrl") -join "`n") + "`n")
        Log "Kept backend\.env; addresses: $clientUrl."
        break
      }

      # A new install: the database (the name given on the Database page - required) and the two
      # MongoDB accounts (PRODUCTION.md 1.4), then password checks on.
      $dbName = ([string](Get-Setting 'DatabaseName' '')).Trim()
      if (-not $dbName) { Fail 'No database name was given.' }
      if ($dbName -notmatch '^[A-Za-z0-9_-]{1,38}$' -or @('admin', 'local', 'config') -contains $dbName.ToLower()) {
        Fail "`"$dbName`" can't be the database's name: use letters, numbers, _ or -."
      }
      $adminPassword = Random-Text 24
      $appPassword = Random-Text 24
      $env:DB_ADMIN_PASSWORD = $adminPassword
      $env:DB_APP_PASSWORD = $appPassword
      $env:DB_NAME = $dbName
      Push-Location $Backend
      try {
        $code = (Run-Logged $Node @('scripts\setupDatabase.js', 'mongodb://127.0.0.1:27017')).Code
      } finally {
        Pop-Location
        Remove-Item Env:DB_ADMIN_PASSWORD, Env:DB_APP_PASSWORD, Env:DB_NAME -ErrorAction SilentlyContinue
      }
      if ($code -eq 3) {
        Fail ("MongoDB on this PC was set up before and asks for a password, but backend\.env is missing. " +
          "Put back the backend\.env from that install (or from where you keep it safe) and run the setup again.")
      }
      if ($code -ne 0) { Fail "Setting up the database accounts failed (exit code $code)." }

      $service = Get-CimInstance Win32_Service -Filter "Name='MongoDB'"
      if ($service.PathName -notmatch '--config\s+"?([^"]+\.cfg)"?') { Fail "Can't find MongoDB's settings file (mongod.cfg)." }
      $cfg = $Matches[1]
      $text = Get-Content -LiteralPath $cfg -Raw
      if ($text -notmatch 'authorization\s*:\s*enabled') {
        if ($text -match '(?m)^security\s*:') { Fail "$cfg already has a security: section; add 'authorization: enabled' under it by hand." }
        Add-Content -LiteralPath $cfg -Value "`r`nsecurity:`r`n  authorization: enabled`r`n"
        Log 'Password checks switched on in mongod.cfg.'
      }
      Restart-Service MongoDB
      Wait-Until { (Get-Service MongoDB).Status -eq 'Running' } 60 'MongoDB to restart'

      $secret = Random-Text 48
      $envText = @(
        '# Written by the HESMS setup. Keep a private copy of this file: it is needed to restore or reinstall.',
        'NODE_ENV=production',
        'PORT=5000',
        "MONGODB_URI=mongodb://hesms:$appPassword@127.0.0.1:27017/$($dbName)?authSource=$dbName",
        "CLIENT_URL=$clientUrl",
        "SESSION_SECRET=$secret",
        'TRUST_PROXY=1',
        ''
      ) -join "`n"
      Write-Utf8 $EnvFile $envText
      Write-Utf8 (Join-Path $Config 'database-admin.txt') (@(
        'MongoDB administrator account (PRODUCTION.md 1.4), made by the HESMS setup.',
        'Keep this somewhere safe and private, then you may delete this file.',
        '',
        'User:     dbadmin',
        "Password: $adminPassword",
        'Address:  mongodb://dbadmin:<password>@127.0.0.1:27017/?authSource=admin',
        '',
        "The app's database: $dbName"
      ) -join "`r`n")
      Log "Wrote backend\.env and config\database-admin.txt (database: $dbName)."
    }

    'services' {
      $apiService = @(
        'Name=HESMS-API',
        "Exe=$Node",
        'Args=src\server.js',
        "WorkDir=$Backend",
        "Log=$Logs\api.log",
        'Env.STOP_ON_STDIN_CLOSE=1'
      ) -join "`r`n"
      $webService = @(
        'Name=HESMS-Web',
        "Exe=$Caddy",
        "Args=run --config `"$Config\Caddyfile`" --adapter caddyfile",
        "WorkDir=$Config",
        "Log=$Logs\web.log",
        "Env.XDG_DATA_HOME=$CaddyData",
        "Env.XDG_CONFIG_HOME=$CaddyData"
      ) -join "`r`n"
      Write-Utf8 (Join-Path $Config 'api.service') $apiService
      Write-Utf8 (Join-Path $Config 'web.service') $webService

      # The Caddyfile of PRODUCTION.md 3.4 / 5.3, for this install's folders and addresses.
      $headers = @'
        header {
            Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
            X-Content-Type-Options nosniff
            X-Frame-Options DENY
            Referrer-Policy same-origin
            Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
            -Server
        }
'@
      $snippet = @"
(hesms) {
    request_body {
        max_size 600MB
    }

    handle /api/* {
        reverse_proxy 127.0.0.1:5000 {
            flush_interval -1
        }
    }

    handle {
        root * "$Root\frontend\dist"
        encode gzip
$headers
        try_files {path} /index.html
        file_server
    }
}
"@
      # Addresses Caddy makes its own certificate for (IPs and plain names), and *.ts.net names,
      # whose real certificate comes from the Tailscale running on this PC: fetched here with
      # `tailscale cert` and handed to Caddy as files (`tls <cert> <key>`), so Caddy never asks Let's
      # Encrypt itself - which can't reach a private server, and soon refuses after failed tries.
      $internal = @(Addresses | Where-Object { $_ -notmatch '\.ts\.net$' })
      $tailnet = @(Addresses | Where-Object { $_ -match '\.ts\.net$' })
      $certDirTs = Join-Path $CaddyData 'tailscale-certs'
      foreach ($name in $tailnet) {
        $tailscaleExe = Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'
        if (-not (Test-Path -LiteralPath $tailscaleExe)) { Fail "Tailscale isn't installed on this PC, so there's no certificate for $name." }
        New-Item -ItemType Directory -Force -Path $certDirTs | Out-Null
        $got = Run-Logged $tailscaleExe @('cert', '--cert-file', (Join-Path $certDirTs "$name.crt"), '--key-file', (Join-Path $certDirTs "$name.key"), $name)
        if ($got.Code -ne 0) {
          Fail ("Tailscale couldn't issue a certificate for ${name}: $(($got.Output | Select-Object -Last 2) -join ' '). " +
            'In the Tailscale admin console, turn on MagicDNS and HTTPS Certificates, and check the name is this PC''s.')
        }
        Log "Got the certificate for $name from Tailscale."
      }
      # Renewed by Renew-TailscaleCert.ps1 at every start and weekly - only while a *.ts.net name is used.
      $renewTask = 'HESMS Tailscale certificate'
      Unregister-ScheduledTask -TaskName $renewTask -Confirm:$false -ErrorAction SilentlyContinue
      if ($tailnet.Count -gt 0) {
        $renewAction = New-ScheduledTaskAction -Execute 'powershell.exe' `
          -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$Root\installer\Renew-TailscaleCert.ps1`" -InstallDir `"$Root`""
        Register-ScheduledTask -TaskName $renewTask -Action $renewAction `
          -Trigger @((New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Tuesday -At '9:00AM')) `
          -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest) `
          -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)) `
          -Description 'Renews the Tailscale name''s certificate for the HESMS web server.' | Out-Null
      }
      $sites = @()
      if ($internal.Count -gt 0) {
        $sites += "$(($internal | ForEach-Object { "https://$_" }) -join ', ') {`r`n    tls internal`r`n    import hesms`r`n}"
      }
      foreach ($name in $tailnet) {
        $sites += "https://$name {`r`n    tls `"$certDirTs\$name.crt`" `"$certDirTs\$name.key`"`r`n    import hesms`r`n}"
      }
      $global = "{`r`n    admin off`r`n}"
      Write-Utf8 (Join-Path $Config 'Caddyfile') (($global, $snippet) + $sites -join "`r`n`r`n")
      Log 'Wrote config\Caddyfile and the two .service files.'

      # From when the app was named HHESMS: its services go (web first: it depends on the API).
      foreach ($old in $LegacyServices) {
        if (-not (Get-Service -Name $old -ErrorAction SilentlyContinue)) { continue }
        Stop-Service -Name $old -Force -ErrorAction SilentlyContinue
        $removed = Run-Logged 'sc.exe' @('delete', $old)
        if ($removed.Code -ne 0) { Fail "Couldn't remove the old $old service (sc.exe delete: $($removed.Code))." }
        Log "Removed the old $old service."
      }

      $definitions = @(
        @{ Name = 'HESMS-API'; Display = 'HESMS API'; File = 'api.service'; DependsOn = 'MongoDB'
           Description = 'HESMS app server (node.exe), behind HESMS Web.' },
        @{ Name = 'HESMS-Web'; Display = 'HESMS Web (Caddy)'; File = 'web.service'; DependsOn = 'HESMS-API'
           Description = 'HESMS web server (Caddy): https, the screens, and the app server behind them.' }
      )
      foreach ($d in $definitions) {
        $binPath = "`"$ServiceHost`" `"$Config\$($d.File)`""
        if (Get-Service -Name $d.Name -ErrorAction SilentlyContinue) {
          # Through WMI rather than sc.exe, which can't be handed a path with quotes in it reliably.
          $existing = Get-CimInstance Win32_Service -Filter "Name='$($d.Name)'"
          $change = Invoke-CimMethod -InputObject $existing -MethodName Change -Arguments @{
            PathName = $binPath; DisplayName = $d.Display; StartMode = 'Automatic'; ServiceDependencies = [string[]]@($d.DependsOn)
          }
          if ($change.ReturnValue -ne 0) { Fail "Couldn't update the $($d.Name) service (code $($change.ReturnValue))." }
        } else {
          New-Service -Name $d.Name -BinaryPathName $binPath -DisplayName $d.Display -StartupType Automatic -DependsOn $d.DependsOn | Out-Null
        }
        Run-Logged 'sc.exe' @('description', $d.Name, $d.Description) | Out-Null
        # If the service host itself ever stops unexpectedly, Windows starts it again.
        Run-Logged 'sc.exe' @('failure', $d.Name, 'reset=', '86400', 'actions=', 'restart/5000/restart/10000/restart/30000') | Out-Null
      }

      Restart-Service HESMS-API -Force -ErrorAction SilentlyContinue
      if ((Get-Service HESMS-API).Status -ne 'Running') { Start-Service HESMS-API }
      Wait-Until { Health-Ok } 90 "the app server to answer (see $Logs\api.log)"
      Log 'The app server is running.'

      Restart-Service HESMS-Web -Force -ErrorAction SilentlyContinue
      if ((Get-Service HESMS-Web).Status -ne 'Running') { Start-Service HESMS-Web }
      $rootCert = Join-Path $CaddyData 'caddy\pki\authorities\local\root.crt'
      if ($internal.Count -gt 0) {
        Wait-Until { Test-Path -LiteralPath $rootCert } 60 "the web server's certificate (see $Logs\web.log)"
        # This PC trusts it (PRODUCTION.md 3.5); a copy for the other devices goes in certificate\.
        Import-Certificate -FilePath $rootCert -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
        $certDir = Join-Path $Root 'certificate'
        New-Item -ItemType Directory -Force -Path $certDir | Out-Null
        Copy-Item -LiteralPath $rootCert -Destination (Join-Path $certDir 'HESMS-certificate.crt') -Force
        Log 'The web server is running; its certificate is trusted here and copied to certificate\HESMS-certificate.crt.'
      } else {
        Log 'The web server is running.'
      }
    }

    'admin' {
      $username = Get-Setting 'AdminUsername'
      if ($S.Upgrade -or -not $username) { Log 'No new Admin account requested.'; break }
      $env:ADMIN_PASSWORD = Get-Setting 'AdminPassword'
      Push-Location $Backend
      try {
        $result = Run-Logged $Node @('scripts\createAdmin.js', "--username=$username", "--name=$(Get-Setting 'AdminName' $username)")
      } finally {
        Pop-Location
        Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
      }
      if ($result.Code -ne 0) {
        if (($result.Output -join ' ') -match 'already taken') { Log "An account named $username already exists; left as it is."; break }
        Fail "Creating the Admin account failed (exit code $($result.Code))."
      }
    }

    'firewall' {
      Get-NetFirewallRule -DisplayName 'HESMS *' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
      Get-NetFirewallRule -DisplayName 'HHESMS *' -ErrorAction SilentlyContinue | Remove-NetFirewallRule # the app's name before
      New-NetFirewallRule -DisplayName 'HESMS web (443)' -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow -Profile Domain, Private | Out-Null
      $devices = @((Get-Setting 'DeviceAddresses') -split '[,;\s]+' | Where-Object { $_ })
      if ($devices.Count -gt 0) {
        New-NetFirewallRule -DisplayName 'HESMS devices (5000)' -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Domain, Private -RemoteAddress $devices | Out-Null
        Log "Port 443 open; port 5000 open to the devices $($devices -join ', ') only."
      } else {
        New-NetFirewallRule -DisplayName 'HESMS devices (5000)' -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Domain, Private | Out-Null
        Log 'Ports 443 and 5000 open on the local network.'
      }
      if (Get-Setting 'TailscaleAddress') {
        if (Get-NetAdapter -Name 'Tailscale' -ErrorAction SilentlyContinue) {
          New-NetFirewallRule -DisplayName 'HESMS web (Tailscale)' -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow -InterfaceAlias Tailscale | Out-Null
          Log 'Port 443 open on Tailscale.'
        } else {
          Note 'Tailscale is not connected on this PC yet, so its firewall rule was not added: connect Tailscale, then turn remote access on in the Server Manager (Addresses).'
        }
      }
      $profiles = Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' }
      foreach ($p in $profiles) {
        Note ("This PC's network '$($p.Name)' is set to Public, where Windows doesn't apply the firewall rules: other PCs and " +
          'the devices cannot reach HESMS. Set it to Private: Settings > Network & internet > (the connection) > Private network.')
      }
    }

    'backup' {
      $task = 'HESMS weekly backup'
      Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
      if (-not $S.WeeklyBackup) { Log 'No weekly backup (not chosen).'; break }
      $backupDir = Get-Setting 'BackupDir' 'C:\HESMS-backups'
      $copyDir = Get-Setting 'CopyDir'
      $mongodump = Mongodump-Path
      $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$Backend\scripts\backup-database.ps1`" -BackupDir `"$backupDir`" -MongoDump `"$mongodump`""
      if ($copyDir) { $arguments += " -CopyDir `"$copyDir`"" }
      $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments
      # The day and time chosen in the setup; if the PC is off then, it runs at its next start (below).
      $day = Get-Setting 'BackupDay' 'Sunday'
      $time = Get-Setting 'BackupTime' '02:00'
      if ([Enum]::GetNames([DayOfWeek]) -notcontains $day) { Fail "'$day' isn't a day of the week." }
      if ($time -notmatch '^([01]\d|2[0-3]):[0-5]\d$') { Fail "'$time' isn't a time (HH:mm, 24-hour)." }
      $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $day -At ([datetime]::ParseExact($time, 'HH:mm', $null))
      $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
      $options = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 4)
      Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Principal $principal -Settings $options `
        -Description 'Full HESMS database backup, keeping the newest 4 (PRODUCTION.md 1.6).' | Out-Null
      try {
        New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
        $probe = Join-Path $backupDir 'hesms-write-test.tmp'
        Set-Content -LiteralPath $probe -Value 'test'
        Remove-Item -LiteralPath $probe
      } catch {
        Fail ("Can't write to the backups folder $backupDir ($($_.Exception.Message)). It must be on a hard drive, not a " +
          "DVD/CD drive or a read-only one. Run the setup again and choose another folder.")
      }
      Log "Weekly backup every $day at $time into $backupDir$(if ($copyDir) { ", copied to $copyDir" })."
      if ($copyDir -like '\\*') { Note 'The backup copy goes to another PC: the weekly backup must run as a Windows account that can write there (PRODUCTION.md 1.6).' }
    }

    'finish' {
      $old = Read-Ini
      $version = (Get-Content -LiteralPath (Join-Path $Backend 'package.json') -Raw | ConvertFrom-Json).version
      $values = [ordered]@{
        Version          = $version
        InstallDir       = $Root
        Address          = Get-Setting 'Address' $old['Address']
        TailscaleAddress = Get-Setting 'TailscaleAddress' $old['TailscaleAddress']
        DeviceAddresses  = Get-Setting 'DeviceAddresses' $old['DeviceAddresses']
        BackupDir        = Get-Setting 'BackupDir' $old['BackupDir']
        CopyDir          = Get-Setting 'CopyDir' $old['CopyDir']
        WeeklyBackup     = [string][bool]$S.WeeklyBackup
        BackupDay        = Get-Setting 'BackupDay' $old['BackupDay']
        BackupTime       = Get-Setting 'BackupTime' $old['BackupTime']
        MongoDump        = Mongodump-Path
        Database         = Database-Name
        Updated          = (Get-Date -Format 'yyyy-MM-dd HH:mm')
      }
      $text = @('[HESMS]') + ($values.Keys | ForEach-Object { "$_=$($values[$_])" })
      Write-Utf8 $Ini ($text -join "`r`n")

      # The sidebar's name and logo (the setup's Sidebar page): config\branding, which the app reads
      # (BRANDING_DIR in backend\.env) and can't change. The logo: the one chosen, else - unless the
      # app's own icon was asked for - the current one (an update), else none.
      $brandDir = Join-Path $Config 'branding'
      New-Item -ItemType Directory -Force -Path $brandDir | Out-Null
      Write-Utf8 (Join-Path $brandDir 'name.txt') ([string]$S.SidebarName).Trim()
      $logo = if ($S.SidebarLogo) { [string]$S.SidebarLogo } elseif ($S.ResetLogo) { '' } else { [string]$S.CurrentLogo }
      $keep = Join-Path $env:TEMP "hesms-logo-$PID$([IO.Path]::GetExtension($logo))"
      if ($logo) { Copy-Item -LiteralPath $logo -Destination $keep -Force } # it may be the very file replaced below
      Get-ChildItem -LiteralPath $brandDir -Filter 'logo.*' | Remove-Item -Force
      if ($logo) {
        Move-Item -LiteralPath $keep -Destination (Join-Path $brandDir ('logo' + [IO.Path]::GetExtension($logo).ToLower())) -Force
        Log "Sidebar: `"$(([string]$S.SidebarName).Trim())`" with a logo."
      } else {
        Log "Sidebar: `"$(([string]$S.SidebarName).Trim())`" with the app's own icon."
      }
      $lines = Get-Content -LiteralPath $EnvFile -Encoding UTF8 | Where-Object { $_ -notmatch '^\s*BRANDING_DIR\s*=' }
      Write-Utf8 $EnvFile (((@($lines) + "BRANDING_DIR=$brandDir") -join "`n") + "`n")

      # Old logs cleared away whenever Windows starts, and weekly (Clean-Logs.ps1).
      $cleanupTask = 'HESMS log cleanup'
      Unregister-ScheduledTask -TaskName $cleanupTask -Confirm:$false -ErrorAction SilentlyContinue
      $cleanupAction = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$Root\installer\Clean-Logs.ps1`" -InstallDir `"$Root`""
      $cleanupTriggers = @((New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At '9:00AM'))
      Register-ScheduledTask -TaskName $cleanupTask -Action $cleanupAction -Trigger $cleanupTriggers `
        -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest) `
        -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)) `
        -Description 'Removes HESMS logs older than 30 days (MongoDB) and trims the setup log.' | Out-Null

      # The Server Manager in the tray whenever an administrator signs in (elevated, without a prompt).
      $managerTask = 'HESMS Server Manager'
      Unregister-ScheduledTask -TaskName $managerTask -Confirm:$false -ErrorAction SilentlyContinue
      if ($S.StartManager) {
        $action = New-ScheduledTaskAction -Execute (Join-Path $Root 'manager\HESMS Manager.exe') -Argument '--tray'
        $trigger = New-ScheduledTaskTrigger -AtLogOn
        $principal = New-ScheduledTaskPrincipal -GroupId 'S-1-5-32-544' -RunLevel Highest
        $options = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
        Register-ScheduledTask -TaskName $managerTask -Action $action -Trigger $trigger -Principal $principal -Settings $options `
          -Description 'HESMS Server Manager in the tray, for administrators.' | Out-Null
        Log 'The Server Manager starts in the tray when an administrator signs in.'
      }

      # From when the app was named HHESMS: its tasks, settings file, certificate copy and download
      # folder - and, when the update moved the install (C:\HHESMS -> C:\HESMS), the old folder.
      foreach ($old in $LegacyTasks) { Unregister-ScheduledTask -TaskName $old -Confirm:$false -ErrorAction SilentlyContinue }
      Remove-Item -LiteralPath (Join-Path $Root 'hhesms.ini'), (Join-Path $Root 'certificate\HHESMS-certificate.crt') -Force -ErrorAction SilentlyContinue
      Remove-Item -LiteralPath (Join-Path $env:ProgramData 'HHESMS') -Recurse -Force -ErrorAction SilentlyContinue
      $oldRoot = [string](Get-Setting 'OldInstallDir' '')
      if ($oldRoot -and (Test-Path -LiteralPath $oldRoot) -and ($oldRoot.TrimEnd('\') -ne $Root)) {
        try {
          Remove-Item -LiteralPath $oldRoot -Recurse -Force
          Log "Removed the old folder $oldRoot (everything kept is in $Root)."
        } catch {
          Note "The old folder $oldRoot couldn't be removed completely; everything it held is in $Root now, so delete it once nothing is using it."
        }
      }

      # Only Administrators and Windows itself (the services) may read the install: backend\.env holds
      # the database password and the session secret.
      $acl = Run-Logged 'icacls.exe' @($Root, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', '/Q')
      if ($acl.Code -ne 0) { Note 'Could not limit who may read the install folder (icacls): only Administrators should be able to open C:\HESMS.' }
      # Left stopped: the setup's last page starts them ("Start HESMS now"), or Windows does at its next
      # start. (MongoDB keeps running.)
      Stop-Service -Name HESMS-Web, HESMS-API -Force -ErrorAction SilentlyContinue
      Log "HESMS $version is set up."
    }
  }
  exit 0
} catch {
  Log "FAILED: $($_.Exception.Message)"
  exit 1
}
