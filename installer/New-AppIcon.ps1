<#
  Draws HHESMS's icon (the sign-in page's logo: a white calendar with a plus on a green rounded
  square, frontend/public/brand/logo.svg) into a Windows .ico with the usual sizes, for the setup
  and the Server Manager. Used by build.ps1:

    powershell -NoProfile -File installer\New-AppIcon.ps1 -Path installer\out\hhesms.ico

  Plain ASCII only in this file: Windows PowerShell 5.1 reads scripts in the PC's own code page.
#>
param([Parameter(Mandatory = $true)][string]$Path)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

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
  $s = $Size / 64.0
  $g.ScaleTransform($s, $s)
  $green = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(12, 166, 120))
  $g.FillPath($green, (Rounded 0 0 64 64 16))
  # Small sizes get thicker lines so the calendar still reads.
  $width = if ($Size -le 24) { 6 } elseif ($Size -le 48) { 5 } else { 4 }
  $pen = New-Object Drawing.Pen ([Drawing.Color]::White), $width
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
  $g.DrawPath($pen, (Rounded 14 17 36 33 6))
  $g.DrawLine($pen, 14, 27, 50, 27)
  $g.DrawLine($pen, 23, 12, 23, 21)
  $g.DrawLine($pen, 41, 12, 41, 21)
  if ($Size -ge 32) {
    $g.DrawLine($pen, 32, 32, 32, 44)
    $g.DrawLine($pen, 26, 38, 38, 38)
  }
  $g.Dispose()
  $stream = New-Object IO.MemoryStream
  $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  return , $stream.ToArray()
}

$sizes = 16, 20, 24, 32, 40, 48, 64, 256
$images = foreach ($size in $sizes) { , (Draw $size) }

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
