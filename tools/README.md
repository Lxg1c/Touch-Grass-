# Versioned app updates

The Android and Windows clients read public GitHub releases and consider only published tags of the form `v0.9.1-preview`. A `build-*` tag from CI is for testing and never triggers the updater. Version numbers have three numeric components. Increment the Android version code for every APK.

## Publishing a preview

1. Set the version in the Rust manifest and lockfile, both desktop packages and Android. Update the release labels and download links. Commit the changes and wait for every release job on that commit to succeed.
2. Collect the Windows setup ZIP, standalone EXE, macOS packages and browser extensions from the same CI run. Check the asset digests and confirm the installer version and bundled executable match. Build the Android APK from the same commit using the existing preview signing certificate. Verify its package, version and signer with `apksigner` and `aapt2`. The transient CI signing certificate cannot update a preview installation.
3. On the release machine, use PowerShell 7 and Node.js to sign the reviewed Windows ZIP. The private key is protected by Windows DPAPI for the release account and stored outside the repository. The public verification key ships in the Rust client. Keep the original Android signing key and a protected backup of the Windows key. A replacement public key must reach existing clients through an already trusted update or a manual install.

   ```powershell
   ./tools/Sign-WindowsUpdate.ps1 -Tag v0.9.1-preview -Directory ./dist/v091release
   ```

4. Generate `SHA256SUMS.txt` for the seven packages and `TouchGrass-Windows-Setup.zip.sig`. Create a draft prerelease targeting that exact commit, upload those eight files plus the checksum list and verify the remote digests before publishing. Retain the exact asset names. The detached signature is 64 raw Ed25519 bytes over the ASCII ZIP filename, a newline, the full release tag, another newline and the unmodified ZIP bytes. Both newlines are LF.

## Testing

The Rust suite covers version ordering, daily checks, rejection of tampered downloads and verification of the signed version. The ignored staging test also supports a signed 0.9.0 fixture in `dist/v090release`. It only extracts into a temporary directory. The Android suite covers release selection, download limits and APK identity. For a live check, open Settings and run a manual check from a prior preview that includes the updater. Confirm that a second launch uses the cache and that checking alone downloads no installer.
