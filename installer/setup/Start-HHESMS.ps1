<#
  Starts HHESMS - the web server, and through it the app server and MongoDB - and waits until the
  app answers, so a browser opened right after finds it ready. Run by the setup's last page
  ("Start HHESMS now"); the services also start by themselves whenever Windows starts.

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
$ErrorActionPreference = 'Continue'
Start-Service -Name HHESMS-Web # Windows starts what it depends on first: HHESMS-API, then MongoDB
$deadline = (Get-Date).AddSeconds(90)
while ((Get-Date) -lt $deadline) {
  try {
    if ((Invoke-WebRequest -Uri 'http://127.0.0.1:5000/api/health' -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200) { exit 0 }
  } catch { }
  Start-Sleep -Seconds 1
}
exit 1
