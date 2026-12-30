<p align="center"><img src="extension/icon-128.png" width="72" alt=""></p>
<h1 align="center">Touch Grass!</h1>
<p align="center">One daily time limit across your computers and Android phone</p>
<p align="center"><a href="https://github.com/Lxg1c/Tempo/releases">Download test builds</a> · <a href="#quick-start">Quick start</a> · <a href="#connect-without-a-cable">Wireless setup</a> · <a href="#build-from-source">Build from source</a></p>

Choose whole apps or just Shorts and Reels. With the default one-hour limit, spending 20 minutes on your phone leaves 40 minutes to share across all linked devices. When time runs out, Touch Grass! blocks the selected screens. Take a break for 5, 15 or 30 minutes to restore access everywhere.

<p align="center">
  <img src="docs/dashboard.png" width="68%" alt="Touch Grass! desktop dashboard with a daily countdown and device usage">
  <img src="docs/break.png" width="26%" alt="The same dashboard at phone width during a 15-minute break">
</p>

The screenshots show the running dashboard with sample usage data. The interface supports English and Russian. The timer and quick controls take inspiration from [Smooth](https://github.com/fursonek/smooth).

## Choose what counts

Open **Apps & sites** on the host or phone. The three services default to **Entire app**. Choose **No limit** to exclude a service. Rules share one timer and changes keep today's usage.

| Service | Entire app | Short videos only |
| --- | --- | --- |
| YouTube | Site, Android app and YouTube Music, including supported background playback | Shorts only. Regular videos remain available. |
| Instagram | Site and Android app | Reels only. Regular pages remain available. |
| TikTok | Site and Android app | Use the whole service or turn its limit off. |

<p align="center"><img src="docs/rules.png" width="650" alt="Apps and sites set to Shorts only, Reels only and all of TikTok"></p>

- **Android** — Select other installed apps under **Apps & sites**. Enable **Touch Grass! · App limits** in Accessibility settings to count foreground use. When the budget runs out, opening a selected app takes you back to the home screen. Short-video rules use the viewer's accessibility IDs. Detection depends on the app version and can miss embedded clips or new layouts.
- **Windows** — Choose an EXE or enter its exact process name, such as `Discord.exe`. The app uses the filename only. No binary is uploaded. At the limit, Touch Grass! minimizes the selected foreground window.
- **macOS** — Enter a bundle identifier, for example `com.hnc.Discord`. Find one with `mdls -name kMDItemCFBundleIdentifier -raw /Applications/Discord.app`. Touch Grass! hides the selected foreground application at the limit.

Desktop application choices apply only on the machine running the Rust host. Minimizing or hiding a window preserves unsaved work and may leave background audio running. Many system tools, browsers and terminals are excluded to keep the controls accessible. Use the extension for browser sites on every machine.

## What to install

| Where | Download from [Releases](https://github.com/Lxg1c/Tempo/releases) | Purpose |
| --- | --- | --- |
| One Windows PC | `TouchGrass-Windows-x64.exe` | Runs the Rust host and opens its dashboard |
| Or one Mac | `TouchGrass-macOS-arm64.zip` for Apple Silicon or `TouchGrass-macOS-x64.zip` for Intel | Runs the same host on macOS |
| Every desktop browser | `TouchGrass-Extension.zip` | Checks playback in Chrome or Edge 120+ |
| Android 8 or newer | `TouchGrass-Android-debug.apk` | Foreground app limits and YouTube media controls |

**Use one host per shared budget.** Keep it awake and online. Running a separate host on each computer creates independent budgets. You manage the host yourself and need no account. It listens only on loopback. Use a USB cable for a quick test or a private HTTPS connection for everyday use.

**Preview 0.3.0.** The desktop builds lack publisher signatures and the Mac archives are not notarized. The Android APK uses a temporary debug certificate. A different build may require uninstalling the previous APK first, which removes its saved connection. Verify downloads against `SHA256SUMS.txt` from the same release.

## Quick start

### 1. Start the host

On Windows, run the EXE. On macOS, extract the archive and run `TouchGrass.command` in the same folder as `tempo`. Leave the terminal running. Close it or press Ctrl+C to stop the host. The dashboard opens in the default browser. Reopen it at [127.0.0.1:38765](http://127.0.0.1:38765/).

Click **Daily limit** to choose 1–1,440 minutes. Changing the limit keeps today's usage. The budget resets at midnight in the host's local time zone.

### 2. Add the desktop browser

1. Extract the extension ZIP into a permanent folder.
2. Open `chrome://extensions` or `edge://extensions`. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Open or refresh the Touch Grass! dashboard in that browser. Select **+ → Link this browser**. Start a video and confirm the browser appears under **Devices**.
4. For another computer, use the HTTPS instructions below. Repeat for each profile you want to limit.

The extension counts focused browsing within selected sites and sections and detects background playback. Multiple tabs in one profile count once. At the limit a full-page notice covers restricted pages. Embedded players pause while the surrounding site stays usable. See the [extension guide](extension/README.md) for permissions and troubleshooting.

### 3. Add Android by USB

Install [Android SDK Platform Tools](https://developer.android.com/tools/releases/platform-tools) on the host. Enable USB debugging on the phone and authorize your computer. With the phone unlocked, run these commands from the directory containing the APK.

```sh
adb devices
adb install -r TouchGrass-Android-debug.apk
adb reverse tcp:38765 tcp:38767
```

1. On the computer, select **+ → Start USB pairing**.
2. Within 90 seconds, open Touch Grass! on the phone and tap **Pair via USB**. The first successful claim closes pairing.
3. In the phone dashboard, open **Settings → Permissions & background activity**. The **Android setup** page shows which permissions are enabled. You can use either feature independently.
4. For app and short-video rules, tap **Accessibility settings** and select **Touch Grass! · App limits**. This powerful permission lets an accessibility service inspect the active window and perform navigation. Touch Grass! matches packages and viewer identifiers locally.
5. For background YouTube playback, tap **Notification access**. If a list opens, select **Touch Grass!**. Android requires this permission to observe and pause other apps' [media sessions](https://developer.android.com/reference/android/media/session/MediaSessionManager). The app ignores notification contents. See [permission troubleshooting](android/README.md#permission-troubleshooting) if a switch is unavailable.
6. Tap **Back to dashboard**, start a YouTube video in **Entire app** mode and check **Devices** on the host. With both services enabled, the phone still counts as a single device.

Leave the cable connected for USB sync. Repeat the reverse command after reconnecting. To remove the forwarding rule run `adb reverse --remove tcp:38765`. Disconnect in the app before unplugging if you want to stop enforcing the limit. See [Android setup](android/README.md).

**Upgrading to 0.3.0** — Touch Grass! is the new name for Tempo. Stop the old host and start the new one. The data folder, Android package ID and pairing protocol are unchanged. Replace the unpacked extension files in the same folder and click **Reload** in your browser's extensions page. Install the new APK over the old one if the signing key matches, then check **Settings → Permissions & background activity**.

**On Xiaomi / HyperOS** — If the timer stops soon after you leave the dashboard, open **Settings → Permissions & background activity → App info → Power** and check the [per-app battery setting](android/README.md#xiaomi-and-hyperos). HyperOS can suspend checks even while Android shows both permissions as enabled.

## Connect without a cable

Use a trusted HTTPS reverse proxy that points **only to `http://127.0.0.1:38766`**. This port exposes just the authenticated API. Keep the local dashboard on 38765 and USB pairing on 38767 private. Never publish those ports.

For example, if you already use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve), connect both devices to your private network. On the host, check existing Serve routes before adding one.

```sh
tailscale serve status
tailscale serve --bg http://127.0.0.1:38766
```

Use the resulting HTTPS origin with no path. Restrict access to your own devices. On the host open **+ → Copy secret key**. Transfer it privately. On Android, disconnect USB pairing and enter the address and key under **HTTPS**. In the browser on a second computer, click the extension icon and choose **Connect manually**. Use the same address and key. The host still needs to be running.

**Protect the key.** Anyone with it and access to the API can see device usage, change the budget and pause enforcement. Only use the desktop dashboard on a trusted computer. To rotate the key, stop Touch Grass!, rename `key.json` in the data directory, restart and reconnect every device.

## Check the shared limit

1. Choose a one-minute limit on a fresh budget. Play a video on Android. The desktop timer should drop even when the desktop browser is idle.
2. Once time runs out, start a desktop video. It should pause. Click **5 min**, **15 min** or **30 min** to allow playback everywhere without spending the budget. Press play again.
3. Click **Resume limit** to end the break early. If the budget is exhausted the players should pause again. Restore your preferred daily limit.

## How counting works

- The Rust process owns the clock, serializes updates and saves the day, usage and pause deadline atomically. Two devices playing for a minute consume two minutes. Each client renews its playing status roughly every two seconds.
- A disconnected client stops consuming time after at most five seconds. Linked clients pause supported players if the server is unreachable. A brief start is possible before the next check. Players never resume automatically.
- The host saves device IDs, labels, last contact, today's totals and selected app identifiers. Paired clients can retrieve the selected Android package IDs. The full list of installed apps remains on the phone. The host receives no video URLs, titles, audio or notification text. Inactive device entries expire after 30 days.
- Windows stores data in `%LOCALAPPDATA%\Tempo`, macOS in `~/Library/Application Support/Tempo`. Set `TEMPO_HOME` to choose another folder. Treat this folder as private.
- This is a voluntary tool. Other profiles and disabled extensions are outside its scope. Mobile browser tabs have no site-specific controls. Android needs a controllable media session for background YouTube. OEM battery restrictions can prevent detection. No iOS client is included.

## Build from source

Use stable Rust with Cargo, Git and Node.js 22+ for the extension tests. Windows builds require the C++ build tools for MSVC or a complete MinGW toolchain. On macOS install Xcode Command Line Tools.

```sh
git clone https://github.com/Lxg1c/Tempo.git
cd Tempo
cargo test --locked
cargo build --release --locked
cargo run --locked
```

The host embeds `ui/` at compile time. Run `cargo run -- --headless` to skip opening a browser. Load `extension/` directly for development. The Android project bundles the same UI and uses a Java bridge for native media control. With JDK 17, Gradle 8.9, Android SDK 35 and Build Tools 35.0.0 installed and `ANDROID_HOME` set, run

```sh
gradle -p android testDebugUnitTest lintDebug assembleDebug
node --test extension/tests/*.test.mjs
```

The APK is at `android/build/outputs/apk/debug/android-debug.apk`. The [release workflow](.github/workflows/release.yml) builds and tests the project on pushes to main and publishes the resulting archives with checksums.

For browser integration tests see [the extension test guide](extension/README.md#tests). With Playwright installed and a disposable running Rust host, `node tests/dashboard.cjs` also tests port isolation, pairing, limits, language switching and pause controls. It changes the test host's settings and regenerates the screenshots in `docs/`.
