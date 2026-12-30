<p align="center"><img src="extension/icon-128.png" width="72" alt=""></p>
<h1 align="center">Touch Grass!</h1>
<p align="center">One daily time limit across your computers and Android phone</p>
<p align="center"><a href="https://github.com/Lxg1c/Tempo/releases">Download test builds</a> · <a href="#quick-start">Quick start</a> · <a href="#connect-without-a-cable">Wireless setup</a> · <a href="#build-from-source">Build from source</a></p>

**Pick one installation on your computer.** The desktop app can limit websites and installed programs on its own. For websites only, the extension has its own offline timer. You can also connect an Android phone to the desktop app for a shared budget.

| What you want | What to use |
|---|---|
| Websites and installed apps | Desktop app → **This browser → Enable without an extension** |
| Websites in one Chrome or Edge profile | [Standalone extension](extension/README.md) |
| One timer for websites, apps and Android | Desktop app with website limits enabled + paired Android phone |
| Embedded players, marked feed Reels and per-tab controls with the same shared timer | Optional linked extension |

With the default one-hour shared limit, spending 20 minutes on your phone leaves 40 minutes for all linked devices. Choose whole apps or just Shorts and Reels. You can also block them all day and take a break for 5, 15 or 30 minutes.

<p align="center">
  <img src="docs/dashboard.png" width="68%" alt="Touch Grass! desktop dashboard with a daily countdown and device usage">
  <img src="docs/break.png" width="26%" alt="The same dashboard at phone width during a 15-minute break">
</p>

The screenshots show the running dashboard with sample usage data. Choose English, Russian, Spanish or German under **Settings → Language**. The timer and quick controls take inspiration from [Smooth](https://github.com/fursonek/smooth).

## Choose what counts

Open **Apps & sites** on the host or phone. The three services default to **Entire app**. Choose **No limit** to exclude a service.

Under **Daily limit**, choose **Daily timer** for a budget of 1–1,440 minutes or **∞ Always block**, then select **Save limit**. **Always block** applies immediately to all selected services, sections and apps. It stays on across midnight until you switch back to **Daily timer**. Both modes allow shared breaks. Changing the mode, duration or selection preserves today's usage. The usage counter resets at midnight in the host's local time zone.

| Service | Entire app | Short videos only |
| --- | --- | --- |
| YouTube | Site, Android app and YouTube Music, including supported background playback | Shorts only. Regular videos remain available. |
| Instagram | Site and Android app | Reels pages and full-screen viewers. Android can also cover videos in the home feed. |
| TikTok | Site and Android app | Use the whole service or turn its limit off. |

<p align="center"><img src="docs/rules.png" width="650" alt="Apps and sites set to Shorts only, Reels only and all of TikTok"></p>

- **Android** — Select other installed apps under **Apps & sites**. Enable **Touch Grass! · App limits** in Accessibility settings to count foreground use. When the budget runs out, opening a selected app takes you back to the home screen. Short-video rules use the viewer's accessibility IDs. Detection depends on the app version and can miss embedded clips or new layouts.
- **Windows** — Choose an EXE or enter its exact process name, such as `Discord.exe`. The app uses the filename only. No binary is uploaded. At the limit, Touch Grass! minimizes the selected foreground window.
- **macOS** — Enter a bundle identifier, for example `com.hnc.Discord`. Find one with `mdls -name kMDItemCFBundleIdentifier -raw /Applications/Discord.app`. Touch Grass! hides the selected foreground application at the limit.

Desktop application choices apply only on the machine running the Rust host. Minimizing or hiding a window preserves unsaved work and may leave background audio running. System tools, browsers and terminals are excluded from the program picker. Use the website control below for browsers.

### Websites without an extension

Open **This browser → Enable without an extension** in the desktop dashboard. This opt-in applies to supported browsers on this computer. Use the same control to turn it off. It checks the current page locally and never saves or transmits page addresses or titles.

- **Windows** — In Chrome and Edge, a native panel covers the active page while leaving the tab strip and address bar usable. Click the panel to open the timer. The app can count background playback and pause a Windows media session when it has matched the player title to a limited page that was in front. Missing or changing metadata, autoplay in an unseen tab or an unsupported player can prevent detection. Another app gaining focus hides the panel.
- **macOS** — Allow Accessibility for the host if requested by macOS, then reload the dashboard. For a supported browser exposing its active document address, such as Safari or Chrome, the app hides the browser at the limit. Other windows of that browser may also hide. Native macOS protection does not control background audio.
- **Scope** — The app recognizes YouTube, Instagram and TikTok by the active document URL. Shorts and Reels rules cover their dedicated pages. In-feed players, embedded videos and some browser layouts need the optional extension. A page may briefly appear while the app checks it.

**Instagram on Android** — Under **Reels only**, detected active video posts in the home feed also count. When blocked, a visual cover hides the video while you can still scroll. It does **not** mute or stop the player. Detection varies by device and Instagram version. An ordinary video post may also be covered.

**Instagram in the browser** — The extension identifies Reels by post links and player metadata. It pauses and covers each detected player while leaving comments and other posts available. Unmarked clips can go undetected.

## What to install

| Where | Download from [Releases](https://github.com/Lxg1c/Tempo/releases) | Purpose |
| --- | --- | --- |
| One Windows PC | `TouchGrass-Windows-Setup.zip` | Installs the app and a Start menu shortcut for your Windows account |
| Portable Windows option | `TouchGrass-Windows-x64.exe` | Runs the app directly, including website controls. |
| Or one Mac | `TouchGrass-macOS-arm64.zip` for Apple Silicon or `TouchGrass-macOS-x64.zip` for Intel | Runs the same host on macOS |
| Browser only | `TouchGrass-Extension.zip` | Independent site timer in Chrome or Edge 120+. Sync is optional. |
| Android 8 or newer | `TouchGrass-Android-debug.apk` | Foreground app limits and YouTube media controls |

**Use one host per shared budget.** Keep it awake and online for synchronization. Each independent desktop host and standalone extension has a separate timer. To share time with another computer, link its extension to the same host over private HTTPS. The host listens only on loopback. Use a USB cable for a quick Android test or a private HTTPS connection for everyday use.

**Preview 0.5.0.** The desktop builds lack publisher signatures and the Mac archives are not notarized. The Android APK uses a temporary debug certificate. A different build may require uninstalling the previous APK first, which removes its saved connection. Verify downloads against `SHA256SUMS.txt` from the same release.

## Quick start

### 1. Start the host

**Windows** — Extract the entire `TouchGrass-Windows-Setup.zip` archive. Double-click `Install.cmd`. Setup installs to `%LOCALAPPDATA%\Programs\TouchGrass`, adds **Touch Grass!** to the Start menu and opens the dashboard. It does not configure your browser. Select **This browser → Enable without an extension** to limit websites.

The host runs in the Windows notification area. Check the hidden icons menu if needed. Click the grass icon or launch the app again to open the dashboard. Right-click for **Open dashboard** or **Exit**. Closing the browser tab leaves the host running. The portable EXE has the same tray controls.

Starting at sign-in is optional and off by default. For automatic startup without opening the dashboard, run `.\Install.cmd -StartAtLogin` from the extracted folder instead of double-clicking. To install without launching now, add `-NoLaunch`. If Windows policy disallows scripts, you can run the portable EXE and use the extension ZIP separately.

**macOS** — Extract the archive and run `TouchGrass.command` in the same folder as `tempo`. Leave the terminal running. Close it or press Ctrl+C to stop the host.

The dashboard opens in the default browser. Reopen it at [127.0.0.1:38765](http://127.0.0.1:38765/). Choose your **Daily limit** and **Apps & sites**.

### 2. Optional browser extension

1. Extract `TouchGrass-Extension.zip` into a permanent folder.
2. Open `chrome://extensions` or `edge://extensions`. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. For standalone use, click the toolbar icon and set **Website limits**. The browser keeps its own time and works with the desktop app closed.
4. For a shared timer, open or refresh the Touch Grass! dashboard in that browser. Select **+ → Link this browser**. Start a video and confirm the browser appears under **Devices**. The local timer stays saved separately and returns on disconnect. Time spent in the two modes is never merged.
5. For another computer, use the HTTPS instructions below. Repeat for each profile you want to limit.

Use one timer in each browser. If you also run the app with native website checks enabled, explicitly link the extension to it. While a linked local extension reports activity, the host defers to it for that browser to avoid charging twice. This handoff is per browser family on Windows and covers all browsers on macOS. Separate, unlinked timers act independently.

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
3. In the phone dashboard, open **Settings → Phone protection**. Each service shows **Running**, **Off** or **Stopped**. Follow the instructions shown for the features you need. You can enable either service independently.
4. For app and short-video rules, enable **Touch Grass! · App limits** in Android Accessibility settings. This powerful permission lets an accessibility service inspect the active window and perform navigation. Touch Grass! matches packages and viewer identifiers locally.
5. For background YouTube playback, grant **Notification access** to **Touch Grass!**. Android requires it to observe and pause other apps' [media sessions](https://developer.android.com/reference/android/media/session/MediaSessionManager). The app ignores notification contents. See [permission troubleshooting](android/README.md#permission-troubleshooting) if a switch is unavailable.
6. Return to the dashboard, start a YouTube video in **Entire app** mode and check **Devices** on the host. With both services enabled, the phone still counts as a single device.

Leave the cable connected for USB sync. Repeat the reverse command after reconnecting. To remove the forwarding rule run `adb reverse --remove tcp:38765`. Disconnect in the app before unplugging if you want to stop enforcing the limit. See [Android setup](android/README.md).

**On Xiaomi / HyperOS** — Clearing Recents can stop app limits while Accessibility still looks enabled. Lock Touch Grass! in Recents using the padlock and review the [HyperOS instructions](android/README.md#xiaomi-and-hyperos) if checks stop.

### Update or remove Touch Grass!

- **Upgrade** — Stop the old host and run the new Windows installer or replace the portable host. Reload the extension in each browser profile. If you used a separate extension folder, update its files first. Install the new Android APK over the old one if the signing key matches, then check **Settings → Phone protection**. Upgrade all components before using **Always block**.
- **Uninstall on Windows** — Remove the extension in each browser and choose **Exit** in the tray. Open **Windows Settings → Apps → Installed apps → Touch Grass! → Uninstall**. Setup preserves your data in `%LOCALAPPDATA%\Tempo`. For the portable version, delete the EXE after exiting.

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

The host embeds `ui/` at compile time. Run `cargo run -- --headless` to skip the browser and Windows tray, or `cargo run -- --background` on Windows for the tray alone. Load `extension/` directly for development. The Android project bundles the same UI and uses a Java bridge for native media control. With JDK 17, Gradle 8.9, Android SDK 35 and Build Tools 35.0.0 installed and `ANDROID_HOME` set, run

```sh
gradle -p android testDebugUnitTest lintDebug assembleDebug
node --test extension/tests/*.test.mjs
```

The APK is at `android/build/outputs/apk/debug/android-debug.apk`. The [release workflow](.github/workflows/release.yml) builds and tests the project on pushes to main and publishes the resulting archives with checksums.

For browser integration tests see [the extension test guide](extension/README.md#tests). With Playwright installed and a disposable running Rust host, `node tests/dashboard.cjs` also tests port isolation, pairing, limits, language switching and pause controls. It changes the test host's settings and regenerates the screenshots in `docs/`.
