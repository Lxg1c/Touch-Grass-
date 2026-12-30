# Remove only this user's known installation. Pairing keys and usage data live
# in a separate directory and are never touched here.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\TouchGrass'
$exe = Join-Path $root 'TouchGrass-Windows-x64.exe'
$extension = Join-Path $root 'Extension'
$inventory = Join-Path $root 'installed-files.json'
$appKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\TouchGrass'

function Assert-TouchGrassPath([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        $item = Get-Item -Force -LiteralPath $Path
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Cannot uninstall through a link or junction: $Path"
        }
    }
}

foreach ($path in @($root, $extension, $inventory, $exe)) { Assert-TouchGrassPath $path }
$previous = Get-Content -LiteralPath $inventory -Raw -Encoding UTF8 | ConvertFrom-Json
if ($previous.id -ne 'dev.tempo.windows') { throw "Unrecognized installation at $root" }

if (Test-Path -LiteralPath $exe) {
    try { [IO.File]::Open($exe, 'Open', 'ReadWrite', 'None').Dispose() }
    catch {
        $message = 'Right-click Touch Grass! in the notification area, choose Exit and then uninstall again.'
        if ([Environment]::UserInteractive) {
            Add-Type -AssemblyName System.Windows.Forms
            [Windows.Forms.MessageBox]::Show($message, 'Touch Grass!') | Out-Null
        }
        throw $message
    }
}

# Verify the manifest and hashes before removing anything. Preserve user edits,
# additional files and anything that cannot be positively identified.
$targets = @(foreach ($file in $previous.files) {
    if ($file.path -notin @('TouchGrass-Windows-x64.exe', 'TouchGrass.ico', 'Uninstall.ps1') -and
        $file.path -notmatch '^Extension\\[a-z0-9][a-z0-9_.-]*\.(js|mjs|json|html|css|svg|png)\z') {
        throw 'Invalid file entry in the Touch Grass! installation record.'
    }
    $path = Join-Path $root $file.path
    Assert-TouchGrassPath $path
    if (Test-Path -LiteralPath $path -PathType Leaf) {
        if ((Get-FileHash -LiteralPath $path).Hash -eq $file.hash) { $path }
        else { Write-Warning "Keeping locally modified file: $path" }
    }
})
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @('Programs', 'Startup')) {
    $path = Join-Path ([Environment]::GetFolderPath($folder)) 'Touch Grass!.lnk'
    Assert-TouchGrassPath $path
    if ((Test-Path -LiteralPath $path) -and $shell.CreateShortcut($path).TargetPath -eq $exe) {
        Remove-Item -LiteralPath $path
    }
}
foreach ($path in $targets) { Remove-Item -LiteralPath $path }
Remove-Item -LiteralPath $inventory
if ((Test-Path -LiteralPath $appKey) -and (Get-ItemPropertyValue -LiteralPath $appKey -Name InstallLocation) -eq $root) {
    Remove-Item -LiteralPath $appKey
}
foreach ($folder in @($extension, $root)) {
    if ((Test-Path -LiteralPath $folder) -and !(Get-ChildItem -LiteralPath $folder -Force)) {
        [IO.Directory]::Delete($folder, $false)
    }
}
Write-Output 'Touch Grass! removed. Remove the unpacked extension from each browser profile separately.'
