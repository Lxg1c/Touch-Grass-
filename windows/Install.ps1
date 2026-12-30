# Windows PowerShell 5.1 or later. Installs only for the current Windows user.
[CmdletBinding()]
param([switch]$NoLaunch, [switch]$StartAtLogin)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression.FileSystem

$title = 'Touch Grass!'
$exeName = 'TouchGrass-Windows-x64.exe'
$root = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\TouchGrass'
$exe = Join-Path $root $exeName
$extension = Join-Path $root 'Extension'
$icon = Join-Path $root 'TouchGrass.ico'
$inventory = Join-Path $root 'installed-files.json'
$appKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\TouchGrass'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) "$title.lnk"
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) "$title.lnk"
$shell = New-Object -ComObject WScript.Shell

function Assert-TouchGrassPath([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        $item = Get-Item -Force -LiteralPath $Path
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Cannot install through a link or junction: $Path"
        }
    }
}

function Set-TouchGrassShortcut([string]$Path, [string]$Arguments) {
    $link = $shell.CreateShortcut($Path)
    $link.TargetPath = $exe
    $link.WorkingDirectory = $root
    $link.Arguments = $Arguments
    $link.IconLocation = "$icon,0"
    $link.Description = $title
    $link.Save()
}

# Read all inputs before changing an existing installation. The extension
# archive is flat. Never pass archive paths to a general-purpose extractor.
$payload = @{}
foreach ($file in @($exeName, 'Uninstall.ps1')) {
    $payload[$file] = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot $file))
}
$archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $PSScriptRoot 'TouchGrass-Extension.zip'))
try {
    foreach ($entry in $archive.Entries) {
        if ($entry.FullName -notmatch '^[a-z0-9][a-z0-9_.-]*\.(js|mjs|json|html|css|svg|png)\z' -or
            $entry.Name -match '^(con|prn|nul|aux|com[0-9]|lpt[0-9])\.' -or $entry.Length -gt 8MB) {
            throw "Unexpected extension file: $($entry.FullName)"
        }
        $file = 'Extension\' + $entry.Name
        if ($payload.ContainsKey($file)) { throw "Duplicate extension file: $file" }
        $stream = $entry.Open()
        $bytes = [IO.MemoryStream]::new()
        try {
            $stream.CopyTo($bytes)
            $payload[$file] = $bytes.ToArray()
        } finally {
            $stream.Dispose()
            $bytes.Dispose()
        }
    }
} finally {
    $archive.Dispose()
}
$manifest = [Text.Encoding]::UTF8.GetString($payload['Extension\manifest.json']) | ConvertFrom-Json
if ($manifest.name -ne $title -or $manifest.manifest_version -ne 3) {
    throw 'This setup requires the matching Touch Grass! browser extension ZIP.'
}

# Store the same PNGs used by the browser in a multi-resolution Windows icon.
$sizes = @(16, 32, 48, 128)
$buffer = [IO.MemoryStream]::new()
$writer = [IO.BinaryWriter]::new($buffer)
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    foreach ($size in $sizes) {
        $png = $payload["Extension\icon-$size.png"]
        $writer.Write([byte[]]@($size, $size, 0, 0))
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$png.Length)
        $writer.Write([uint32]$offset)
        $offset += $png.Length
    }
    foreach ($size in $sizes) { $writer.Write([byte[]]$payload["Extension\icon-$size.png"]) }
    $payload['TouchGrass.ico'] = $buffer.ToArray()
} finally {
    $writer.Dispose()
    $buffer.Dispose()
}

foreach ($path in @($root, $extension, $inventory, $menu, $startup)) { Assert-TouchGrassPath $path }
$owned = @{}
if (Test-Path -LiteralPath $inventory -PathType Leaf) {
    $previous = Get-Content -LiteralPath $inventory -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($previous.id -ne 'dev.tempo.windows') { throw "Unrecognized installation at $root" }
    foreach ($file in $previous.files) { $owned[$file.path] = $file.hash }
} elseif ((Test-Path -LiteralPath $root) -and (Get-ChildItem -LiteralPath $root -Force)) {
    throw "The installation folder contains other files: $root"
}
if ((Test-Path -LiteralPath $appKey) -and (Get-ItemPropertyValue -LiteralPath $appKey -Name InstallLocation) -ne $root) {
    throw 'Another app owns the TouchGrass uninstall registration.'
}
foreach ($path in @($menu, $startup)) {
    if ((Test-Path -LiteralPath $path) -and $shell.CreateShortcut($path).TargetPath -ne $exe) {
        throw "Another app owns the shortcut: $path"
    }
}
foreach ($file in $payload.Keys) {
    $path = Join-Path $root $file
    Assert-TouchGrassPath $path
    if (Test-Path -LiteralPath $path) {
        if (!$owned.ContainsKey($file) -or (Get-FileHash -LiteralPath $path).Hash -ne $owned[$file]) {
            throw "Setup would overwrite an unrecognized or modified file: $path"
        }
    }
}
if (Test-Path -LiteralPath $exe) {
    try { [IO.File]::Open($exe, 'Open', 'ReadWrite', 'None').Dispose() }
    catch { throw 'Exit Touch Grass! from the notification area before updating.' }
}

[IO.Directory]::CreateDirectory($extension) | Out-Null
foreach ($file in $payload.Keys) {
    $path = Join-Path $root $file
    [IO.File]::WriteAllBytes($path, $payload[$file])
    $owned[$file] = (Get-FileHash -LiteralPath $path).Hash
}
$files = @(foreach ($file in $owned.Keys) { @{ path = $file; hash = $owned[$file] } })
@{ id = 'dev.tempo.windows'; files = $files } | ConvertTo-Json -Depth 4 |
    Set-Content -LiteralPath $inventory -Encoding UTF8

Set-TouchGrassShortcut $menu ''
if ($StartAtLogin) {
    Set-TouchGrassShortcut $startup '--background'
} elseif ($PSBoundParameters.ContainsKey('StartAtLogin') -and (Test-Path -LiteralPath $startup)) {
    # An ordinary upgrade keeps a previous explicit opt-in.
    Remove-Item -LiteralPath $startup
}
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$uninstall = Join-Path $root 'Uninstall.ps1'
$registration = @{
    DisplayName = $title
    DisplayIcon = "$icon,0"
    DisplayVersion = $manifest.version
    InstallLocation = $root
    UninstallString = '"{0}" -NoProfile -ExecutionPolicy RemoteSigned -File "{1}"' -f $powershell, $uninstall
}
if (!(Test-Path -LiteralPath $appKey)) { New-Item -Path $appKey -Force | Out-Null }
foreach ($key in $registration.Keys) {
    New-ItemProperty -LiteralPath $appKey -Name $key -Value $registration[$key] -PropertyType String -Force | Out-Null
}
foreach ($key in @('NoModify', 'NoRepair')) {
    New-ItemProperty -LiteralPath $appKey -Name $key -Value 1 -PropertyType DWord -Force | Out-Null
}
Write-Output "Installed $title $($manifest.version) in $root"
Write-Output "In Chrome or Edge, use Load unpacked and select $extension"
if (!$NoLaunch) { Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden }
