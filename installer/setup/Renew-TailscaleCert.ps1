<#
  Keeps the Tailscale name's certificate (e.g. hhesms-server.tail1234.ts.net) current. Run by the
  "HHESMS Tailscale certificate" task (made by the setup when the Tailscale address is a *.ts.net
  name) whenever Windows starts, and weekly.

  The certificate comes from the Tailscale running on this PC (`tailscale cert`), which gets it
  from Let's Encrypt for the tailnet - the web server only reads the two files (config\Caddyfile:
  `tls <cert> <key>`), so it never asks Let's Encrypt itself (which can't reach a private server).
  Tailscale renews it when it's within a month of expiring; when the files change, the web server is
  restarted to load them.

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
param([string]$InstallDir = (Split-Path -Parent $PSScriptRoot))

$ErrorActionPreference = 'Continue'
$Root = $InstallDir.TrimEnd('\')
$name = ''
foreach ($line in Get-Content -LiteralPath (Join-Path $Root 'hhesms.ini') -ErrorAction SilentlyContinue) {
  if ($line -match '^\s*TailscaleAddress\s*=\s*(.+?)\s*$') { $name = $Matches[1] }
}
if ($name -notmatch '\.ts\.net$') { exit 0 }

$tailscale = Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'
$dir = Join-Path $Root 'caddy-data\tailscale-certs'
$cert = Join-Path $dir "$name.crt"
$key = Join-Path $dir "$name.key"
$before = if (Test-Path -LiteralPath $cert) { (Get-FileHash -LiteralPath $cert).Hash } else { '' }

& $tailscale cert --cert-file $cert --key-file $key $name 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { exit 1 }

if ((Get-FileHash -LiteralPath $cert).Hash -ne $before -and (Get-Service HHESMS-Web -ErrorAction SilentlyContinue).Status -eq 'Running') {
  Restart-Service HHESMS-Web -Force
}
exit 0
