**English** · [Русский](guide.ru.md) · [← Back to README](../README.md)

# Touch Grass! user guide

[Downloads](#what-to-install) · [Quick start](#quick-start) · [Wireless setup](#connect-without-a-cable) · [Rules](#choose-what-counts) · [Check sync](#check-the-shared-limit) · [Privacy](#counting-and-privacy) · [Build from source](#build-from-source)

The desktop app can limit websites and installed programs on its own. The extension has an offline timer for one browser profile. Pair Android or link an extension to the desktop app to share your limits.

| What you want | What to use |
|---|---|
| Websites and installed apps | Desktop app → **This browser → Enable without an extension** |
| Websites in one supported browser profile | [Standalone extension](../extension/README.md) |
| One timer for websites, apps and Android | Desktop app with website limits enabled + paired Android phone |
| Hide recognized Shorts and Reels in the page layout and limit embedded players | Extension in each supported browser profile. Link it to share the desktop timer. |

With the default one-hour shared limit, spending 20 minutes on your phone leaves 40 minutes for all linked devices. You can keep regular YouTube videos on that timer, block Shorts even during breaks and leave the rest of Instagram available while blocking Reels.

> **Upgrading from Android 0.5.0?** If a floating YouTube video keeps sending you Home, dismiss the picture-in-picture player and [follow the recovery steps](../android/README.md#upgrade-from-050).

<p align="center">
  <img src="dashboard.png" width="68%" alt="Touch Grass! desktop dashboard with a daily countdown and device usage">
  <img src="break.png" width="26%" alt="The same dashboard at phone width during a 15-minute break">
</p>

The screenshots show the running dashboard with sample usage data. Choose English, Russian, Spanish or German under **Settings → Language**. The timer and quick controls take inspiration from [Smooth](https://github.com/fursonek/smooth).

## What to install

| Where | Download from [Releases](https://github.com/Lxg1c/Touch-Grass-/releases) | Purpose |
| --- | --- | --- |
| One Windows PC | `TouchGrass-Windows-Setup.zip` | Installs the app and a Start menu shortcut for your Windows account |
| Portable Windows option | `TouchGrass-Windows-x64.exe` | Runs the app directly, including website controls. |
| macOS | `TouchGrass-macOS-arm64.zip` for Apple Silicon or `TouchGrass-macOS-x64.zip` for Intel | Runs the same host on macOS |
| Browser only | `TouchGrass-Extension.zip` | Standalone or linked site timer for Chrome and Edge 120+ and compatible Chromium browsers. |
| Firefox preview | `TouchGrass-Firefox.zip` | Unsigned developer package for Firefox 140+. [Desktop and Android testing instructions](../extension/README.md#firefox-desktop-and-android-preview). |
| Android 8 or newer | `TouchGrass-Android-debug.apk` | App limits, optional browser checks and YouTube media controls |

**Use one host per shared budget.** Keep it awake and online for synchronization. Each independent desktop host and standalone extension has a separate timer. To share time with another computer, link its extension to the same host over private HTTPS. The host listens only on loopback. Use a USB cable for a quick Android test or a private HTTPS connection for everyday use.

The desktop builds lack publisher signatures and the Mac archives are not notarized. The Android APK uses a temporary debug certificate. A different build may require uninstalling the previous APK first, which removes its saved connection. Verify downloads against `SHA256SUMS.txt` from the same release.

## Quick start

### 1. Start the host

For a standalone browser timer, skip to [the extension setup](#2-optional-browser-extension).

**Windows** — Extract the entire `TouchGrass-Windows-Setup.zip` archive. Double-click `Install.cmd`. Setup installs to `%LOCALAPPDATA%\Programs\TouchGrass`, adds **Touch Grass!** to the Start menu and opens the dashboard. It does not configure your browser. Select **This browser → Enable without an extension** to limit websites.

The host runs in the Windows notification area. Check the hidden icons menu if needed. Click the grass icon or launch the app again to open the dashboard. Right-click for **Open dashboard** or **Exit**. Closing the browser tab leaves the host running. The portable EXE has the same tray controls.

Starting at sign-in is optional and off by default. For automatic startup without opening the dashboard, run `.\Install.cmd -StartAtLogin` from the extracted folder instead of double-clicking. To install without launching now, add `-NoLaunch`. If Windows policy disallows scripts, you can run the portable EXE and use the extension ZIP separately.

**macOS** — Extract the archive and run `TouchGrass.command` in the same folder as `tempo`. Leave the terminal running. Close it or press Ctrl+C to stop the host.

The dashboard opens in the default browser. Reopen it at [127.0.0.1:38765](http://127.0.0.1:38765/). Choose your **Daily limit** and **Apps & sites**.

### 2. Optional browser extension

For the Firefox preview, open `about:debugging` on desktop, select **This Firefox → Load Temporary Add-on**, choose `TouchGrass-Firefox.zip` and grant the requested site access. The temporary installation ends when Firefox restarts. Firefox on Android requires [developer tools](../extension/README.md#firefox-desktop-and-android-preview).

For Chrome, Edge and compatible browsers, follow these steps.

1. Extract `TouchGrass-Extension.zip` into a permanent folder.
2. Open `chrome://extensions` or `edge://extensions`. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. For standalone use, click the toolbar icon and expand **Website limits → Choose sites**. The extension calls the main setting **Whole site**. The **Shorts**, **Reels** and timer choices work the same way as in the app. Select **Save limits**. The browser keeps its own time and works with the desktop app closed.
4. To link to the host on this computer, open or refresh the Touch Grass! dashboard in that browser. Select **+ → Link this browser**. Start a video and confirm the browser appears under **Devices**. The local timer stays saved separately and returns on disconnect. Time spent in the two modes is never merged.
5. For another computer, use the [HTTPS instructions](#connect-without-a-cable). Repeat for each profile you want to limit.

If you also run the app with native website checks enabled, explicitly link the extension to it. While a linked local extension reports activity, the host defers to it for that browser to avoid charging twice. This handoff is per browser family on Windows and covers all browsers on macOS. Separate, unlinked timers act independently.

The extension counts focused browsing within selected sites and sections and detects background playback. Multiple tabs using the same timer in one profile count once. At the limit a full-page notice covers restricted pages. Embedded players pause while the surrounding site stays usable. See the [extension guide](../extension/README.md) for permissions and troubleshooting.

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
4. For app and short-video rules, enable **Touch Grass! · App limits** in Android Accessibility settings. This permission lets the service inspect windows, display overlays and navigate. It checks app and view identifiers, screen bounds and, for the Shorts button, accessibility labels in YouTube's navigation bar. These checks run locally. [Read about privacy and detection limits](../android/README.md#privacy-and-limitations).
5. For background YouTube playback, grant **Notification access** to **Touch Grass!**. Android requires it to observe and pause other apps' [media sessions](https://developer.android.com/reference/android/media/session/MediaSessionManager). The app ignores notification contents. See [permission troubleshooting](../android/README.md#permission-troubleshooting) if a switch is unavailable.
6. Under YouTube, set **App** to **Daily timer** and choose **Shared**. Play a regular video with time remaining and check **Devices** on the host. With both services enabled, the phone still counts as a single device.

Leave the cable connected for USB sync. Repeat the reverse command after reconnecting. To remove the forwarding rule run `adb reverse --remove tcp:38765`. Disconnect in the app before unplugging if you want to stop enforcing the limit. See [Android setup](../android/README.md).

**On Xiaomi / HyperOS** — Clearing Recents can stop app limits while Accessibility still looks enabled. Lock Touch Grass! in Recents using the padlock and review the [HyperOS instructions](../android/README.md#xiaomi-and-hyperos) if checks stop.

### Update or remove Touch Grass!

- **Update all devices together** — Stop the old host and run the new Windows installer or replace the portable host. Update the extension files in place, reload the extension in each browser profile and refresh open tabs. [Upgrade Android](../android/README.md#upgrade-from-050) and check **Settings → Phone protection**.
- **Uninstall on Windows** — Remove the extension in each browser and choose **Exit** in the tray. Open **Windows Settings → Apps → Installed apps → Touch Grass! → Uninstall**. Setup preserves your data in `%LOCALAPPDATA%\Tempo`. For the portable version, delete the EXE after exiting.

## Connect without a cable

Use a trusted HTTPS reverse proxy that points **only to `http://127.0.0.1:38766`**. This port exposes just the authenticated API. Keep the local dashboard on 38765 and USB pairing on 38767 private. Never publish those ports.

For example, if you already use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve), connect both devices to your private network. On the host, check existing Serve routes before adding one.

```sh
tailscale serve status
tailscale serve --bg http://127.0.0.1:38766
```

Use the resulting HTTPS origin with no path. Restrict access to your own devices. On the host open **+ → Copy secret key**. Transfer it privately. On Android, disconnect USB pairing and enter the address and key under **HTTPS**. In the browser on a second computer, click the extension icon, choose **Sync with other devices**, enter the same address and key and select **Connect**. Check for **Linked**. The host still needs to be running.

**Protect the key.** Anyone with it and access to the API can see device usage, change the budget and pause enforcement. Only use the desktop dashboard on a trusted computer. To rotate the key, stop Touch Grass!, rename `key.json` in the data directory, restart and reconnect every device.

## Choose what counts

**Daily limit** sets the shared policy. Choose **Daily timer** for 1–1,440 minutes per day or **∞ Always block** to block everything assigned to the shared timer immediately, including after midnight. Select **Save limit**. Changing settings keeps today's usage. The counters reset at midnight in the host's local time zone.

**Pause** is the green row above **Daily limit**. Tap **5 min**, **15 min** or **30 min** to pause both shared and custom timers across linked devices. The row turns amber and the timer shows how much break time remains. Tap **Resume limit** in the same row to end the break early. Permanent blocks for individual apps, Shorts and Reels stay in effect.

Expand **Apps & sites** on your phone or computer. The circular icons show active rules. YouTube has separate **App** and **Shorts** controls. **App** covers regular videos, YouTube Music and supported background playback. Instagram has **App** and **Reels**. TikTok has just **App**.

| App | Available choices for Shorts or Reels | Effect |
| --- | --- | --- |
| **No limit** | **No limit**, **Daily timer** or **Block** | The rest of the app stays available even at zero. |
| **Daily timer** | **Daily timer** or **Block** | The whole app uses the timer. You can keep short videos blocked even during breaks. |
| **Block** | Disabled | The whole app stays blocked until you change the rule, including during breaks. |

When either field uses **Daily timer**, choose a timer below it. **Shared** draws from the common daily budget. **Custom** gives this service its own 1–1,440 minutes a day across linked devices. It leaves the shared balance unchanged and works independently of **∞ Always block**.

**App and website rules save automatically.** Mode changes apply immediately. Custom minutes apply half a second after you stop typing or when you leave the field. If you see **Changes not saved**, check the connection and select **Retry**. For the shared daily limit, select **Save limit**.

**To block only Shorts**, set YouTube's **App** to **No limit** and **Shorts** to **Block**. To give regular videos and music an hour of their own, keep **Shorts** on **Block**, set **App** to **Daily timer** and choose **Custom** with 60 minutes.

<p align="center">
  <img src="rules.png" width="68%" alt="Expanded app controls for YouTube, Instagram and TikTok">
  <img src="choose-rule.png" width="26%" alt="YouTube settings on a phone with Shorts set to Block">
</p>

### About the 30 days figure

Select **×** to hide the estimate above the timer. Turn **Settings → Show scrolling stats above the timer** back on to restore it. This preference stays on the phone or in the current browser profile and survives restarts.

Tap the calendar above the timer for the calculation and source. In the [July 2025 DataReportal report](https://datareportal.com/reports/digital-2025-july-global-statshot/), GWI survey data for adult internet users put the combined average for social feeds and short videos at 13 hours and 48 minutes a week. At that rate, 13.8 hours divided by 168 hours a week is 8.2% of all time, or about 30 full days a year. With eight hours of sleep a night, the same time is 12.3% of waking hours. This is a population estimate. The app does not measure your lifetime habits.

### Additional apps

Choose **Shared**, **Custom** with a number of minutes, or **Block** for each additional app. Remove an app from the list to lift its restriction.

- **Android** — Check apps under **Other Android apps**. Enable **Touch Grass! · App limits** in Accessibility settings to count foreground use. A whole-app block can return you Home. [Website checks](../android/README.md#browser-rules-on-this-phone) use one local switch per phone.
- **Windows** — Choose an EXE or enter its exact process name, such as `Discord.exe`. The app uses the filename only. No binary is uploaded. At the limit, Touch Grass! minimizes the selected foreground window.
- **macOS** — Enter a bundle identifier, for example `com.hnc.Discord`. Find one with `mdls -name kMDItemCFBundleIdentifier -raw /Applications/Discord.app`. Touch Grass! hides the selected foreground application at the limit.

Desktop application choices apply only on the machine running the Rust host. Minimizing or hiding a window preserves unsaved work and may leave background audio running. System tools, browsers and terminals are excluded from the program picker. Use the website control below for browsers.

**Android window checks** — Touch Grass! checks for one active, focused, full-size app window before sending Home or Back. It skips a floating picture-in-picture (PiP) player. A clearly identified full-size app underneath it keeps its own rules. Split screen and ambiguous windows can bypass foreground limits. **Background YouTube** can still count or pause supported playback separately. See [Android window checks](../android/README.md#window-checks-and-picture-in-picture).

### Websites without an extension

Open **This browser → Enable without an extension** in the desktop dashboard. This opt-in applies to supported browsers on this computer. Use the same control to turn it off. The app checks the active document address for YouTube, Instagram and TikTok. A page may briefly appear before the check completes.

- **Windows** — The app uses Windows UI Automation to check the active document in Chrome, Edge, Brave, Opera, Vivaldi, Yandex Browser and Firefox. Support depends on the window and accessible document provided by each version. A panel covers blocked pages while leaving the tabs and address bar usable. Click the panel to open the timer. The app can count and pause background media after matching a Windows media session to a limited page seen in front. Missing, changing or identical titles can cause missed or incorrect matches.
- **macOS** — Allow Accessibility for the host if requested by macOS, then reload the dashboard. For a supported browser exposing its active document address, such as Safari or Chrome, the app hides the browser at the limit. Other windows of that browser may also hide. Native macOS protection does not control background audio.
- **Android** — Enable **Apps & sites → Apply rules in browsers** to cover supported browsers. This switch starts off on new installs. Upgrading preserves your previous browser selection. With **App blocking** enabled, your phone can check a visible, unfocused address bar and go Back from a blocked page. Hidden or shortened addresses can prevent detection. [See supported links](../android/README.md#browser-rules-on-this-phone).

### What happens to Shorts and Reels in a feed

| Where the rule runs | When the section is blocked |
| --- | --- |
| Windows app with website checks enabled | On the active YouTube or Instagram page, UI Automation checks visible link targets and bounds locally. Up to 12 opaque panels cover recognized video-sized Shorts or Reels links. The layout stays in place. Missing link data or scrolling can leave cards visible. |
| Browser extension | Hides recognized Shorts shelves, individual cards, navigation entries and Instagram Reels in the page layout. Turning off the restriction restores them. When comments need to stay accessible, a cover can hide just the player. Unmarked clips can slip through. |
| Android apps | A [lock on a recognized bottom tab](../android/README.md#shorts-and-reels-tabs) can intercept taps in portrait mode. Touch Grass! can also go Back from a recognized viewer. YouTube feed cards remain visible. Instagram gets the video covers shown below. |
| macOS app or Android browser checks | Dedicated Shorts and Reels pages can be blocked. Feed cards stay in place. |

On Android, Instagram covers follow detected active videos as you scroll, including any author header over the video. The toolbar, Stories and bottom navigation stay clear. Audio and video may continue underneath. Instagram can expose ordinary video posts and Reels in the same way, so either may be covered.

<p align="center">
  <img src="reel-android.png" width="290" alt="Android feed cover with the grass logo and a reminder that tea is getting cold">
  <img src="reel-web.png" width="164" alt="Browser feed cover with a joke about the outdoors being ad-free and a link to settings">
</p>

The Android and browser cards above use the Russian interface. The browser card opens settings through the green button. The Android card lets touches pass through so the feed still scrolls.

## Check the shared limit

1. Choose a one-minute **Daily timer** on a fresh budget and select **Save limit**. Under YouTube, set **App** to **Daily timer** and **Shorts** to **Block**. Choose **Shared**. Play a regular video on Android. The desktop timer should drop even when the desktop browser is idle.
2. Once time runs out, open a regular video in a protected desktop browser. It should be blocked. Click **5 min**, **15 min** or **30 min** on the dashboard and press play again. Regular videos should be available without spending the budget. A dedicated Shorts page should still be blocked.
3. Click **Resume limit** to end the break early. An exhausted budget should block regular videos again.
4. Try **Custom** on YouTube. When it has time left, a regular video can play even if the shared budget is exhausted. Check that viewing reduces only the YouTube timer. Restore your preferred limit and rules.

## Counting and privacy

- The Rust process owns the clock, serializes updates and saves the day, usage and pause deadline atomically. Two devices playing on the same timer for one minute consume two minutes. On one Android phone, foreground use and background music on the same timer count once. Different timers can run together. Each client renews its playing status roughly every two seconds.
- A disconnected client stops consuming time after at most five seconds. Linked clients pause supported players if the server is unreachable. A brief start is possible before the next check. Players never resume automatically.
- The host saves device IDs, labels, last contact, today's totals and selected app identifiers. Android and linked extensions report shared activity as a yes/no flag and identify active custom timers by service or selected Android package ID. Paired clients can retrieve selected Android package IDs and the remaining time on those timers. Desktop program names and their timers stay on the computer. The full installed-app list stays on the phone. Inactive device entries expire after 30 days.
- Website checks run locally. Windows can inspect the active document URL, visible feed links and media titles. It keeps temporary title fingerprints in memory for matching. Android browser checks use the displayed address. The extension checks page elements and players in its own profile. Addresses and titles stay out of saved usage data and sync requests.
- Windows stores data in `%LOCALAPPDATA%\Tempo`, macOS in `~/Library/Application Support/Tempo`. Set `TEMPO_HOME` to choose another folder. Treat this folder as private.
- Protection is voluntary. Each extension installation covers its own profile. On Android a browser that shows only the domain may support a site timer without identifying individual Shorts or Reels. Background YouTube needs a controllable media session. Battery restrictions can prevent detection. No iOS client is included.

## Build from source

Use stable Rust with Cargo, Git and Node.js 22+ for the extension tests. Windows builds require the C++ build tools for MSVC or a complete MinGW toolchain. On macOS install Xcode Command Line Tools.

```sh
git clone https://github.com/Lxg1c/Touch-Grass-.git touch-grass
cd touch-grass
cargo test --locked
cargo build --release --locked
cargo run --locked
```

The release executable is `target/release/tempo` or `target/release/tempo.exe` on Windows. The host embeds `ui/` at compile time. Run `cargo run -- --headless` to skip the browser and Windows tray, or `cargo run -- --background` on Windows for the tray alone. Load `extension/` directly for development. The Android project bundles the same UI and uses a Java bridge for native media control. Install JDK 17, Gradle 8.9, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to the SDK directory and run the following from the repository root.

```sh
gradle -p android testDebugUnitTest lintDebug assembleDebug
node --test extension/tests/*.test.mjs
```

The APK is at `android/build/outputs/apk/debug/android-debug.apk`. The [release workflow](../.github/workflows/release.yml) builds and tests the project on pushes to main and publishes the resulting archives with checksums.

For browser integration tests see [the extension test guide](../extension/README.md#tests). With Playwright installed and a disposable running Rust host, `node tests/dashboard.cjs` also tests port isolation, pairing, limits, language switching and pause controls. It changes the test host's settings and regenerates the screenshots in `docs/`.

Run `node tests/motion.cjs` with Playwright and Chromium to check interrupted transitions, rapid taps, keyboard navigation and reduced motion. This test uses local sample data and needs no running host.
