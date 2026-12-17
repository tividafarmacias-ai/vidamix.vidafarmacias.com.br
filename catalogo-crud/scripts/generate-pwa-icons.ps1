# Run from any directory with Windows PowerShell. Copies the supplied StudioVida artwork.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$projectRoot = Split-Path -Parent $PSScriptRoot
$sourceRoot = Split-Path -Parent $projectRoot
$iconDirectory = Join-Path $projectRoot 'public/pwa-icons'
$legacyIconDirectory = Join-Path $projectRoot 'public/icons'
$brandingDirectory = Join-Path $projectRoot 'public/branding'
New-Item -ItemType Directory -Force -Path $iconDirectory, $legacyIconDirectory, $brandingDirectory | Out-Null

$logoVariants = @(
    @{ Source = 'logotipo com fundo branco horizontal.png'; Destination = 'studiovida-horizontal.png' },
    @{ Source = 'logotipo branco sem fundo.png'; Destination = 'studiovida-horizontal-dark.png' },
    @{ Source = 'logotipo preto sem fundo.png'; Destination = 'studiovida-vertical.png' },
    @{ Source = 'logotipo branco sem fundo.png'; Destination = 'studiovida-vertical-dark.png' },
    @{ Source = 'logotipo com fundo branco vertical.png'; Destination = 'studiovida-vertical-white-background.png' }
)
foreach ($logo in $logoVariants) {
    Copy-Item -LiteralPath (Join-Path $sourceRoot $logo.Source) -Destination (Join-Path $brandingDirectory $logo.Destination)
}
Copy-Item -LiteralPath (Join-Path $sourceRoot 'favicon.png') -Destination (Join-Path $projectRoot 'public/favicon.png')

$sourceIcon = [System.Drawing.Image]::FromFile((Join-Path $sourceRoot 'favicon.png'))
try {
    $variants = @(
        @{ Name = 'icon-192.png'; Size = 192; Scale = 1.0 },
        @{ Name = 'icon-512.png'; Size = 512; Scale = 1.0 },
        @{ Name = 'apple-touch-icon.png'; Size = 180; Scale = 1.0 },
        @{ Name = 'icon-maskable-512.png'; Size = 512; Scale = 0.8 }
    )
    foreach ($variant in $variants) {
        $size = $variant.Size
        $canvas = [System.Drawing.Bitmap]::new($size, $size)
        $graphics = [System.Drawing.Graphics]::FromImage($canvas)
        try {
            $graphics.Clear([System.Drawing.Color]::White)
            $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $ratio = $size * $variant.Scale / [Math]::Max($sourceIcon.Width, $sourceIcon.Height)
            $width = [int][Math]::Round($sourceIcon.Width * $ratio)
            $height = [int][Math]::Round($sourceIcon.Height * $ratio)
            $bounds = [System.Drawing.Rectangle]::new([int](($size - $width) / 2), [int](($size - $height) / 2), $width, $height)
            $graphics.DrawImage($sourceIcon, $bounds)
            $destination = Join-Path $iconDirectory $variant.Name
            $canvas.Save($destination, [System.Drawing.Imaging.ImageFormat]::Png)
            Copy-Item -LiteralPath $destination -Destination (Join-Path $legacyIconDirectory $variant.Name)
        } finally {
            $graphics.Dispose()
            $canvas.Dispose()
        }
    }
} finally {
    $sourceIcon.Dispose()
}
foreach ($appleIconName in @('apple-touch-icon.png', 'apple-touch-icon-precomposed.png')) {
    Copy-Item -LiteralPath (Join-Path $iconDirectory 'apple-touch-icon.png') -Destination (Join-Path $projectRoot "public/$appleIconName")
}
Write-Output 'Logotipos StudioVida e ícones PWA atualizados em public/.'
