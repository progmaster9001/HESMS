<#
  Draws HHESMS's icons into Windows .ico files with the usual sizes. Used by build.ps1:

    powershell -NoProfile -File installer\New-AppIcon.ps1 -Path out\hhesms.ico                   # the app
    powershell -NoProfile -File installer\New-AppIcon.ps1 -Path out\manager.ico -Style Manager   # Server Manager

  App: the sign-in page's logo - a white calendar with a plus on a green rounded square
  (frontend/public/brand/logo.svg) - for the setup and the service host.
  Manager: the same green square with a white server rack, so the Server Manager is told apart.

  With -Source, a picture is scaled into the icon instead (centred, its proportions kept, the rest
  see-through) - build.ps1 passes the web app's logo, frontend\public\logo.png, when there is one:

    powershell -NoProfile -File installer\New-AppIcon.ps1 -Path out\hhesms.ico -Source frontend\public\logo.png

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
param(
  [Parameter(Mandatory = $true)][string]$Path,
  [ValidateSet('App', 'Manager')][string]$Style = 'App',
  [string]$Source
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$picture = if ($Source) { [Drawing.Image]::FromFile((Resolve-Path -LiteralPath $Source).Path) } else { $null }

function Rounded([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

# One size, drawn on the logo's 64-unit grid scaled to fit.
function Draw([int]$Size) {
  $bitmap = New-Object Drawing.Bitmap $Size, $Size, ([Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode = 'AntiAlias'
  $g.PixelOffsetMode = 'HighQuality'
  if ($picture) {
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.CompositingQuality = 'HighQuality'
    $scale = [math]::Min($Size / $picture.Width, $Size / $picture.Height)
    $pw = $picture.Width * $scale; $ph = $picture.Height * $scale
    $g.DrawImage($picture, [float](($Size - $pw) / 2), [float](($Size - $ph) / 2), [float]$pw, [float]$ph)
    $g.Dispose()
    $stream = New-Object IO.MemoryStream
    $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
    return , $stream.ToArray()
  }
  $s = $Size / 64.0
  $g.ScaleTransform($s, $s)
  $green = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(12, 166, 120))
  $g.FillPath($green, (Rounded 0 0 64 64 16))
  # Small sizes get thicker lines so the calendar still reads.
  $width = if ($Size -le 24) { 6 } elseif ($Size -le 48) { 5 } else { 4 }
  $pen = New-Object Drawing.Pen ([Drawing.Color]::White), $width
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
  if ($Style -eq 'Manager') {
    # A server rack: two units, each with a status light and a drive slot.
    $white = New-Object Drawing.SolidBrush ([Drawing.Color]::White)
    foreach ($top in 13, 35) {
      $g.DrawPath($pen, (Rounded 13 $top 38 16 4))
      $g.FillEllipse($white, [float]18.5, [float]($top + 5.5), [float]5, [float]5)
      if ($Size -ge 24) { $g.DrawLine($pen, [float]30, [float]($top + 8), [float]44, [float]($top + 8)) }
    }
  } else {
    $g.DrawPath($pen, (Rounded 14 17 36 33 6))
    $g.DrawLine($pen, 14, 27, 50, 27)
    $g.DrawLine($pen, 23, 12, 23, 21)
    $g.DrawLine($pen, 41, 12, 41, 21)
    if ($Size -ge 32) {
      $g.DrawLine($pen, 32, 32, 32, 44)
      $g.DrawLine($pen, 26, 38, 38, 38)
    }
  }
  $g.Dispose()
  $stream = New-Object IO.MemoryStream
  $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  return , $stream.ToArray()
}

$sizes = 16, 20, 24, 32, 40, 48, 64, 256
$images = foreach ($size in $sizes) { , (Draw $size) }
if ($picture) { $picture.Dispose() }

# ICO: a header, one 16-byte entry per image, then the images (PNG data, which Windows accepts).
$out = New-Object IO.MemoryStream
$w = New-Object IO.BinaryWriter $out
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $dim = if ($sizes[$i] -ge 256) { 0 } else { $sizes[$i] }
  $w.Write([byte]$dim); $w.Write([byte]$dim); $w.Write([byte]0); $w.Write([byte]0)
  $w.Write([uint16]1); $w.Write([uint16]32)
  $w.Write([uint32]$images[$i].Length); $w.Write([uint32]$offset)
  $offset += $images[$i].Length
}
foreach ($image in $images) { $w.Write($image) }
$w.Flush()
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path) | Out-Null
[IO.File]::WriteAllBytes($Path, $out.ToArray())
