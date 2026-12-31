# macOS app bundle

The macOS dashboard runs on macOS 12 or later. An AppKit view draws the shared Rust interface directly, including text, controls and pairing codes.

Build on macOS with Rust, Xcode Command Line Tools and Python 3. From the repository root, choose an output directory that does not already contain `Touch Grass!.app`.

```sh
MACOSX_DEPLOYMENT_TARGET=12.0 cargo build --release --locked
python3 macos/package.py target/release/tempo dist
app='dist/Touch Grass!.app'
plutil -lint "$app/Contents/Info.plist"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
ditto -c -k --keepParent "$app" dist/TouchGrass-macOS.zip
```

For an explicit Cargo target, pass `target/<target-triple>/release/tempo` to the script. It copies the executable to `Contents/MacOS/TouchGrass` and wraps the project's PNGs in `Contents/Resources/TouchGrass.icns`. The command above uses an ad hoc signature. It provides no Developer ID signature or Apple notarization.

Open the bundle in Finder. **⌘W** closes the dashboard and keeps the timer host running. Click the Dock icon or press **⌘1** to reopen the dashboard. **⌘,** opens the daily limit. **⌘Q** quits the app and stops the host.

Use **Tab** and **Shift-Tab** to move between controls and **Return** to activate one. In an input field, **⌘A** selects the contents and **⌘V** pastes text.
