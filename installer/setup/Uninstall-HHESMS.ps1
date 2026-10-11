<#
  Run by HHESMS's uninstaller before it deletes the program files: removes the two HHESMS services,
  their firewall rules, the weekly backup task and the web server's certificate from this PC's
  trusted list.

  Kept on purpose: MongoDB with all the data, the backups, and in the install folder backend\.env
  and config\ (the database passwords - needed to reinstall over the same database). Uninstall
  MongoDB separately (Settings > Apps) only if the data is no longer wanted.

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
param([Parameter(Mandatory = $true)][string]$InstallDir)

$ErrorActionPreference = 'Continue'
$Root = $InstallDir.TrimEnd('\')
$log = Join-Path $Root 'logs\install.log'

function Log([string]$Message) {
  $line = '{0}  [uninstall] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  # Write-Host, not Write-Output: what a function writes to its output becomes part of what it
  # returns, so a log line would end up in, say, the path a function hands back.
  Write-Host $line
  try { Add-Content -LiteralPath $log -Value $line -Encoding UTF8 } catch { }
}

foreach ($name in 'HHESMS-Web', 'HHESMS-API') {
  $service = Get-Service -Name $name -ErrorAction SilentlyContinue
  if ($service) {
    if ($service.Status -ne 'Stopped') { Stop-Service -Name $name -Force -ErrorAction SilentlyContinue }
    & sc.exe delete $name | Out-Null
    Log "Removed the $name service."
  }
}

Get-NetFirewallRule -DisplayName 'HHESMS *' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Log 'Removed the firewall rules.'

Unregister-ScheduledTask -TaskName 'HHESMS weekly backup' -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'HHESMS Server Manager' -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'HHESMS log cleanup' -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'HHESMS Tailscale certificate' -Confirm:$false -ErrorAction SilentlyContinue
Get-Process -Name 'HHESMS Manager' -ErrorAction SilentlyContinue | Stop-Process -Force
Log 'Removed the weekly backup task and the Server Manager sign-in task.'

$cert = Join-Path $Root 'certificate\HHESMS-certificate.crt'
if (Test-Path -LiteralPath $cert) {
  $thumbprint = (New-Object Security.Cryptography.X509Certificates.X509Certificate2 $cert).Thumbprint
  Get-ChildItem Cert:\LocalMachine\Root | Where-Object { $_.Thumbprint -eq $thumbprint } | Remove-Item
  Log 'Removed the web server certificate from the trusted list.'
}
exit 0
