# Rebuild the Chrome extension icons from a simple 128-unit drawing.
# Run from the repository root with:
# powershell -NoProfile -ExecutionPolicy Bypass -File icons/generate-icons.ps1

Add-Type -AssemblyName System.Drawing

$iconDirectory = $PSScriptRoot
$masterSize = 1024
$ink = [System.Drawing.ColorTranslator]::FromHtml('#4A2E27')
$paper = [System.Drawing.ColorTranslator]::FromHtml('#FFF8ED')
$glass = [System.Drawing.ColorTranslator]::FromHtml('#E57A3B')

function New-RoundedPath([single]$x, [single]$y, [single]$width, [single]$height, [single]$radius) {
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $diameter = 2 * $radius
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc($x + $width - $diameter, $y, $diameter, $diameter, 270, 90)
    $path.AddArc($x + $width - $diameter, $y + $height - $diameter, $diameter, $diameter, 0, 90)
    $path.AddArc($x, $y + $height - $diameter, $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    return $path
}

$master = [System.Drawing.Bitmap]::new($masterSize, $masterSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$drawing = [System.Drawing.Graphics]::FromImage($master)
$drawing.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$drawing.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$drawing.Clear([System.Drawing.Color]::Transparent)
$drawing.ScaleTransform($masterSize / 128, $masterSize / 128)

$inkBrush = [System.Drawing.SolidBrush]::new($ink)
$paperBrush = [System.Drawing.SolidBrush]::new($paper)
$glassBrush = [System.Drawing.SolidBrush]::new($glass)

try {
    # The dark tile keeps the small icon visible on light and dark Chrome themes.
    $tile = New-RoundedPath 2 2 124 124 27
    $drawing.FillPath($inkBrush, $tile)
    $tile.Dispose()

    # One sheet, one heavy headline, and a few short lines read as a newspaper.
    $sheet = New-RoundedPath 18 17 86 91 4
    $drawing.FillPath($paperBrush, $sheet)
    $sheet.Dispose()
    $drawing.FillRectangle($inkBrush, 29, 30, 62, 8)
    $drawing.FillRectangle($inkBrush, 29, 48, 30, 3)
    $drawing.FillRectangle($inkBrush, 29, 58, 25, 3)
    $drawing.FillRectangle($inkBrush, 29, 68, 22, 3)
    $drawing.FillRectangle($inkBrush, 29, 78, 22, 3)
    $drawing.FillRectangle($inkBrush, 29, 88, 26, 3)

    # Cover the small print with clean paper, then draw only enlarged lines.
    $lens = [System.Drawing.RectangleF]::new(51, 48, 54, 54)
    $drawing.FillEllipse($paperBrush, $lens)
    $drawing.FillRectangle($inkBrush, 63, 65, 30, 6)
    $drawing.FillRectangle($inkBrush, 62, 78, 25, 6)

    # Rounded handle and a thick ring remain distinct at 16 pixels.
    $handle = [System.Drawing.Pen]::new($glass, 10)
    $handle.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $handle.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $ring = [System.Drawing.Pen]::new($glass, 8)
    $drawing.DrawLine($handle, 96, 94, 116, 115)
    $drawing.DrawEllipse($ring, 51, 48, 54, 54)
    $ring.Dispose()
    $handle.Dispose()

    foreach ($size in @(16, 32, 48, 128)) {
        $icon = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $graphics = [System.Drawing.Graphics]::FromImage($icon)
        try {
            $graphics.Clear([System.Drawing.Color]::Transparent)
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $graphics.DrawImage($master, 0, 0, $size, $size)
            $icon.Save((Join-Path $iconDirectory "icon$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $graphics.Dispose()
            $icon.Dispose()
        }
    }
} finally {
    $paperBrush.Dispose()
    $inkBrush.Dispose()
    $glassBrush.Dispose()
    $drawing.Dispose()
    $master.Dispose()
}
