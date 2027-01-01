# Embedded in the Windows app. Only the Rust updater supplies this process's
# standard input, after verifying the Ed25519 signature over tag and ZIP.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression
$folder = $env:TG_FOLDER
$names = @('Install.cmd','Install.ps1','Uninstall.ps1','TouchGrass.ico','TouchGrass-Windows-x64.exe')
$parent = $null
if ($env:TG_PARENT) {
    $parent = [Diagnostics.Process]::GetProcessById([int]$env:TG_PARENT)
    $root = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\TouchGrass'
    $exe = Join-Path $root 'TouchGrass-Windows-x64.exe'
    $inventory = Get-Content -Raw -LiteralPath (Join-Path $root 'installed-files.json') | ConvertFrom-Json
    if ($inventory.id -ne 'dev.tempo.windows' -or $parent.MainModule.FileName -ne $exe) {
        throw 'Not the installed copy'
    }
}
$zip = [IO.Compression.ZipArchive]::new([Console]::OpenStandardInput(), [IO.Compression.ZipArchiveMode]::Read)
$locks = @()
try {
    if ($zip.Entries.Count -ne $names.Count) { throw 'Unexpected setup package' }
    foreach ($name in $names) {
        $entry = $zip.GetEntry($name)
        if (!$entry -or $entry.Length -lt 1 -or $entry.Length -gt 64MB) { throw 'Invalid setup entry' }
        $path = Join-Path $folder $name
        $stream = [IO.File]::Open($path, 'CreateNew', 'Write', 'None')
        $inputStream = $entry.Open()
        try { $inputStream.CopyTo($stream) }
        finally { $inputStream.Dispose(); $stream.Dispose() }
        # Pin the extracted files while waiting for the old process to release its EXE.
        $locked = [IO.File]::Open($path, 'Open', 'Read', 'Read')
        $locks += $locked
        $sha = [Security.Cryptography.SHA256]::Create()
        $original = $entry.Open()
        try {
            $expected = [Convert]::ToBase64String($sha.ComputeHash($original))
            if ([Convert]::ToBase64String($sha.ComputeHash($locked)) -cne $expected) {
                throw 'Staged file changed'
            }
        } finally { $original.Dispose(); $sha.Dispose() }
    }
    $setup = Join-Path $folder 'Install.ps1'
    $versionLine = '$version = ''' + $env:TG_VERSION + ''''
    if ([IO.File]::ReadAllLines($setup) -cnotcontains $versionLine) { throw 'Wrong setup version' }
    [Console]::Out.WriteLine('READY')
    if ($parent) {
        try {
            if (!$parent.WaitForExit(60000)) { throw 'Timed out waiting for the old version' }
            # Setup preserves the existing login preference when no switch is supplied.
            & $setup | Out-Null
        } catch {
            Add-Type -AssemblyName System.Windows.Forms
            [Windows.Forms.MessageBox]::Show($env:TG_FAILED, 'Touch Grass!') | Out-Null
            exit 1
        }
    }
} finally {
    foreach ($file in $locks) { $file.Dispose() }
    $zip.Dispose()
}
if ($parent) {
    foreach ($name in $names) { [IO.File]::Delete((Join-Path $folder $name)) }
    [IO.Directory]::Delete($folder, $false)
}
