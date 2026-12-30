# Windows PowerShell 5.1 or later. Installs only for the current Windows user.
[CmdletBinding()]
param([switch]$NoLaunch, [switch]$StartAtLogin)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest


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

# The app and its icon are self-contained. No browser extension is installed.
$version = '0.6.8'
$payload = @{}
foreach ($file in @($exeName, 'Uninstall.ps1', 'TouchGrass.ico')) {
    $payload[$file] = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot $file))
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

[IO.Directory]::CreateDirectory($root) | Out-Null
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
    DisplayVersion = $version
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
Write-Output "Installed $title $($version) in $root"
Write-Output "To limit sites, choose This browser > Enable without an extension in the dashboard."
if (!$NoLaunch) { Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden }
