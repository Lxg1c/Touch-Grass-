**English** · [Русский](guide.ru.md) · [← Back to README](../README.md)

# Touch Grass! user guide

[Downloads](#what-to-install) · [Quick start](#quick-start) · [Updates](#update-or-remove-touch-grass) · [Wireless setup](#connect-without-a-cable) · [Rules](#choose-what-counts) · [Check sync](#check-the-shared-limit) · [Privacy](#counting-and-privacy) · [Build from source](#build-from-source)

Touch Grass! works independently on Android, Windows and macOS. The desktop interface runs entirely in Rust, using Win32 and GDI+ on Windows and AppKit on macOS. It needs no WebView or browser. The browser extension can also run independently, with an offline timer for one profile. Pair Android or link an extension to share the desktop timer.

| What you want | What to use |
|---|---|
| App limits on a phone without a computer | [Android app on its own](#android-offline) |
| Websites and installed apps | Open **Websites on this computer** and **Apps & sites** in the desktop app. |
| Websites in one supported browser profile | [Standalone extension](../extension/README.md) |
| One timer for websites, apps and Android | Desktop app with website limits enabled + paired Android phone |
| Hide recognized Shorts and Reels in the page layout and limit embedded players | Extension in each supported browser profile. Link it to share the desktop timer. |

With the default one-hour shared limit, spending 20 minutes on your phone leaves 40 minutes for all linked devices after sync. You can keep regular YouTube videos on that timer, block Shorts even during breaks and leave the rest of Instagram available while blocking Reels.

> **Upgrading from Android 0.5.0?** If a floating YouTube video keeps sending you Home, dismiss the picture-in-picture player and [follow the recovery steps](../android/README.md#upgrade-from-050).

<p align="center">
  <img src="dashboard.png" width="68%" alt="Touch Grass! local web panel with a daily countdown and device usage">
  <img src="break.png" width="26%" alt="The same dashboard at phone width during a 15-minute break">
</p>

These screenshots show the local web panel with sample data. The [native Windows app](windows-native.png) has similar controls. Choose English, Russian, Spanish or German under **Settings → Language**. The timer and quick controls take inspiration from [Smooth](https://github.com/fursonek/smooth).

## What to install

| Where | Download from [0.9.1 Preview](https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.9.1-preview) | Purpose |
| --- | --- | --- |
| One Windows PC | `TouchGrass-Windows-Setup.zip` | Installs the app and a Start menu shortcut for your Windows account |
| Portable Windows option | `TouchGrass-Windows-x64.exe` | Runs the app directly, including website controls. |
| macOS | `TouchGrass-macOS-arm64.zip` for Apple Silicon or `TouchGrass-macOS-x64.zip` for Intel | Includes `Touch Grass!.app` with its local server |
| Browser only | `TouchGrass-Extension.zip` | Standalone or linked site timer for Chrome and Edge 120+ and compatible Chromium browsers. |
| Firefox preview | `TouchGrass-Firefox.zip` | Unsigned developer package for Firefox 140+. [Desktop and Android testing instructions](../extension/README.md#firefox-desktop-and-android-preview). |
| Android 8 or newer | [`TouchGrass-Android-debug.apk` · 0.9.2](https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.9.2-preview/TouchGrass-Android-debug.apk) | App limits, optional browser checks and YouTube media controls |

**Updating a linked phone?** Offline sync requires version 0.9.0 or later on the computer and Android. [In-app updates](#update-or-remove-touch-grass) start with 0.9.1 on Windows and Android. Update the computer first. Android versions before 0.9.0 saved app rules only. If upgrading from one of those versions, the phone defaults to a one-hour allowance until it syncs. Check for **Synced** under **Devices** before leaving home.

**Use one host per shared budget.** Keep it running and awake for live sync. Independent desktop hosts and standalone extensions have separate timers. At home, [scan a QR code on Android](#connect-without-a-cable) or [connect over USB](#3-add-android-by-usb). For live sync away from home or a second computer’s browser, use [private HTTPS](#private-https).

The desktop executables lack publisher signatures and the Mac archives are not notarized. For an in-place update, the APK’s signing certificate must match the installed app. Uninstalling erases the phone’s local timer, unsynced changes and saved connection. Verify manual downloads against `SHA256SUMS.txt` from the same release.

## Quick start

<a id="android-offline"></a>

### Android without a computer

1. Install `TouchGrass-Android-debug.apk` and open Touch Grass! No account or pairing is required. YouTube, Instagram and TikTok share one hour per day by default.
2. Tap the dial to change the daily limit. Under **Apps & sites**, choose which apps to time or block. Enable [Phone protection](#phone-protection) for the features you want.
3. Use your phone offline or [link a computer](#connect-without-a-cable) later. On first sync, the phone adopts the computer’s settings and adds today’s phone usage to the shared totals.

**If the computer goes offline**, the phone continues from the last synced balances. You can still edit rules, use custom timers and pause or resume a limit. The phone saves changes locally and syncs automatically when the computer is reachable again. Choosing **Disconnect this phone** explicitly ends sync and keeps the local settings and balances.

If you edit **Apps & sites** on both devices while offline, the phone’s pending rule list can replace changes made on the computer. To avoid conflicts, edit app rules on one device until the next sync.

**Example.** You have 40 minutes left when you leave home. You spend 15 minutes on your phone and someone uses 10 minutes on the computer. Your phone shows 25 minutes until it reconnects, then both devices show 15 minutes. Retrying sync does not charge those minutes again. While disconnected, devices can collectively exceed the limit. Each device resets at its own local midnight. Keep both clocks and time zones aligned so today’s usage belongs to the same day.

### 1. Start the host

For a standalone browser timer, skip to [the extension setup](#2-optional-browser-extension).

**Windows** — Extract the entire `TouchGrass-Windows-Setup.zip` archive. Double-click `Install.cmd`. Setup installs to `%LOCALAPPDATA%\Programs\TouchGrass`, adds **Touch Grass!** to the Start menu and opens the native app window. Browser settings stay unchanged.

Closing the window leaves Touch Grass! running in the Windows notification area. To reopen it, click the grass icon or launch the app again. Check the hidden icons menu if needed. Right-click for **Open dashboard** or **Exit**. The portable EXE has the same tray controls.

Starting at sign-in is optional and off by default. For automatic startup without opening the app window, run `.\Install.cmd -StartAtLogin` from the extracted folder instead of double-clicking. To install without launching now, add `-NoLaunch`. If Windows policy disallows scripts, you can run the portable EXE and use the extension ZIP separately.

**macOS** — Extract the ZIP for your Mac and drag `Touch Grass!.app` to **Applications**. Open it from there. Press **Cmd+Q** to quit the app and stop the server.

Click the large timer to edit **Daily limit**. Choose your minutes and select **Save limit**. Set up individual rules under **Apps & sites**. Open **Websites on this computer** to enable the built-in website checks.

### 2. Optional browser extension

For the Firefox preview, open `about:debugging` on desktop, select **This Firefox → Load Temporary Add-on**, choose `TouchGrass-Firefox.zip` and grant the requested site access. The temporary installation ends when Firefox restarts. Firefox on Android requires [developer tools](../extension/README.md#firefox-desktop-and-android-preview).

For Chrome, Edge and compatible browsers, follow these steps.

1. Extract `TouchGrass-Extension.zip` into a permanent folder.
2. Open `chrome://extensions` or `edge://extensions`. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. For standalone use, click the toolbar icon and expand **Website limits → Choose sites**. **Whole site** sets the baseline for Shorts or Reels. Click the large timer to edit the daily minutes. Changes save automatically. This profile keeps its own time even when the desktop app is closed.
4. To share the timer, start the desktop app. In the browser profile with the extension, select **Sync with other devices → Link this browser** in extension settings or open [the local web panel](http://127.0.0.1:38765/). In that tab, select **Devices → Connect → This browser → Link this browser**. Look for **Linked** in the extension. No QR code is needed. The standalone timer returns on disconnect. The two usage totals stay separate.
5. To connect a browser on another computer, use [private HTTPS](#private-https). Repeat for each profile you want to limit.

After linking the extension to the local app, click the extension’s large timer to open **Daily limit** in the app window. The separate **Edit limit in browser** link opens the [local web editor](http://127.0.0.1:38765/#limits) at `/#limits`. Use it if the host is older or runs without a window. For remote connections, edit the limit on the host computer.

If you also run the app with native website checks enabled, explicitly link the extension to it. While a linked local extension reports activity, the host defers to it for that browser to avoid charging twice. This handoff is per browser family on Windows and covers all browsers on macOS. Separate, unlinked timers act independently.

The extension counts focused browsing within selected sites and sections and detects background playback. Multiple tabs using the same timer in one profile count once. At the limit a full-page notice covers restricted pages. Embedded players pause while the surrounding site stays usable. See the [extension guide](../extension/README.md) for permissions and troubleshooting.

<a id="connect-without-a-cable"></a>

### 3. Pair Android over Wi-Fi

1. Install `TouchGrass-Android-debug.apk` on your phone. Connect the phone to your home Wi-Fi. The computer can use Wi-Fi or Ethernet on the same network. Keep it awake with Touch Grass! running.
2. In the desktop app, open **Devices → Connect**. Touch Grass! selects the network automatically. If you have several connections, choose the address on your phone’s home network. Select **Show QR code** to enable local sync. In the web panel, these controls are on the **Android** tab.
3. In Touch Grass! on Android, tap **Scan QR code** next to **Devices**. Allow camera access when prompted and point the built-in scanner at your computer’s screen.
4. Look for **Devices linked** and tap **View timer**. The phone shows **Wi-Fi · Synced** when connected. [Enable phone protection](#phone-protection) to apply your rules.

**The code works once and expires in 90 seconds.** Keep it private. To connect another phone, show a fresh code. Cancel pairing or close the desktop window to invalidate its unused code. When switching from USB, keep the cable connected until the new pairing succeeds.

On an already linked phone, tap the **Computer** row under **Devices** for connection instructions, manual setup and the option to disconnect.

If the phone cannot connect, check that the devices can reach each other on the same home network. Guest Wi-Fi may isolate them. Allow Touch Grass! on private networks only. If the computer’s address changes, choose its current home address and scan a fresh code. For access away from home, use [private HTTPS](#private-https).

To stop Wi-Fi sync for all phones, return to **Devices → Connect** in the desktop app and turn off Wi-Fi sync. To remove just one phone’s saved connection, use **Disconnect this phone** on that phone.

<a id="3-add-android-by-usb"></a>

### Alternative setup over USB

Install [Android SDK Platform Tools](https://developer.android.com/tools/releases/platform-tools) on the host. Enable USB debugging on the phone and authorize your computer. With the phone unlocked, run these commands from the directory containing the APK.

```sh
adb devices
adb install -r TouchGrass-Android-debug.apk
adb reverse tcp:38765 tcp:38767
```

1. In the desktop app, open **Devices → Connect** and start USB pairing. You can also use **Devices → Connect → Android → USB cable → Start USB pairing** in the [local web panel](http://127.0.0.1:38765/).
2. Within 90 seconds, open **Settings → Connect a device → USB cable → Pair via USB** on your phone. The first successful connection closes pairing. If the phone already has a saved connection, select **Disconnect this phone** to see the USB option.

Unplugging the cable pauses USB sync. The phone continues enforcing limits locally. Repeat the reverse command after reconnecting. To remove the forwarding rule run `adb reverse --remove tcp:38765`. To stop phone protection, turn off the corresponding Android services. See [Android setup](../android/README.md).

### Phone protection

1. In the phone dashboard, open **Settings → Phone protection**. Each service shows **Running**, **Off** or **Stopped**. Follow the instructions shown for the features you need. You can enable either service independently.
2. For app and short-video rules, enable **Touch Grass! · App limits** in Android Accessibility settings. This permission lets the service inspect windows, display overlays and navigate. It checks app and view identifiers, screen bounds and, for the Shorts button, accessibility labels in YouTube's navigation bar. These checks run locally. [Read about privacy and detection limits](../android/README.md#privacy-and-limitations).
3. For background YouTube playback, grant **Notification access** to **Touch Grass!**. Android requires it to observe and pause other apps' [media sessions](https://developer.android.com/reference/android/media/session/MediaSessionManager). The app ignores notification contents. See [permission troubleshooting](../android/README.md#permission-troubleshooting) if a switch is unavailable.
4. Under YouTube, set **App** to **Daily timer** and choose **Shared**. Play a regular video with time remaining and check the phone’s timer. With both services enabled, the phone still counts as a single device.

**On Xiaomi / HyperOS** — Clearing Recents can stop app limits while Accessibility still looks enabled. Lock Touch Grass! in Recents using the padlock and review the [HyperOS instructions](../android/README.md#xiaomi-and-hyperos) if checks stop.

### Update or remove Touch Grass!

**On 0.9.0 or earlier?** Install [0.9.1 Preview](https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.9.1-preview) manually once. On Windows, choose **Exit** in the tray and run the new `Install.cmd` or replace your portable EXE. On Android, install the new APK over the existing app and check **Settings → Phone protection**.

Windows and Android check GitHub for new preview releases when you open the app, at most once every 24 hours automatically. Windows also checks while running in the tray. Checks fetch release information only. Choose **Check for updates** in Settings for a manual check. Your limits keep working if GitHub is unavailable.

| Platform | How to install the next release |
|---|---|
| Windows installed | Click **Update available** or open **Settings**. Select **Install and restart** to download, verify and install the new version. Touch Grass! restarts and preserves your startup preference. |
| Windows portable | Select **Download setup**. The app verifies the ZIP and opens the extracted folder. Exit the old copy before replacing your portable EXE. Run `Install.cmd` if you want to install it instead. |
| Android | Under **Settings → Updates**, tap **Download**. If prompted, select **Open Android settings** and review the permission to install from this source. Return to Touch Grass!, tap **Install** and confirm **Update** in Android. [Android update details](../android/README.md#app-updates). |
| macOS | Update manually. Press **Cmd+Q**, extract the new archive and replace `Touch Grass!.app` in **Applications**. |
| Browser extension | Version 0.8.2 is unchanged. For future updates, replace the files in place, reload the extension in each browser profile and refresh open tabs. |

**Verification.** Windows checks a detached Ed25519 signature (`TouchGrass-Windows-Setup.zip.sig`) covering the archive name, release tag and ZIP contents before extracting files. Android checks the package ID, expected version, higher version code and matching signing certificate. A failed check stops installation.

- **Uninstall on Windows** — Remove the extension in each browser and choose **Exit** in the tray. Open **Windows Settings → Apps → Installed apps → Touch Grass! → Uninstall**. Setup preserves your data in `%LOCALAPPDATA%\Tempo`. For the portable version, delete the EXE after exiting.

## Private HTTPS

Use this option for a second computer’s browser or an Android phone outside your home network. The desktop app must be running.

Point a trusted HTTPS reverse proxy **only at `http://127.0.0.1:38766`**. This port exposes just the authenticated API. Keep the desktop dashboard on 38765 and USB pairing on 38767 local to the computer. Do not expose the Wi-Fi port 38768 to the internet.

For example, if you already use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve), connect both devices to your private network. On the host, check existing Serve routes before adding one.

```sh
tailscale serve status
tailscale serve --bg http://127.0.0.1:38766
```

Use the resulting HTTPS origin with no path. Restrict access to your own devices. The secret key is available only in the [local web panel](http://127.0.0.1:38765/) on the host computer. Open it in your browser and choose **Devices → Connect → Manual setup · HTTPS → Copy secret key**. Transfer the key privately.

- **Android** — Open **Settings → Connect a device → Manual setup · HTTPS**, enter the address and key, then tap **Connect a device**. On a linked phone, open **Devices → Computer** to reach the same screen.
- **Another computer** — Open the extension, choose **Sync with other devices**, enter the address and key and select **Connect**. Check for **Linked**.

**Protect the key.** Anyone with it and access to the API can see device usage, change the budget and pause enforcement. Only open the local web panel on a trusted computer. To rotate the key, stop Touch Grass!, rename `key.json` in the data directory, restart and reconnect every device.

## Choose what counts

Tap the main timer on Android or click it on the computer to open **Daily limit**. Choose **Daily timer** for 1–1,440 minutes per day or **∞ Always block** to block everything assigned to the shared timer immediately, including after midnight. Select **Save limit**. Changing settings keeps today's usage. Counters reset at local midnight.

**Pause** is the green row above **Daily limit**. Tap **5 min**, **15 min** or **30 min** to pause both shared and custom timers across linked devices. For a break without a deadline, tap **∞** in that row. The dial turns amber and shows ∞ until you select **Resume limit** on a linked device. The break survives a restart and midnight. The daily allowance still resets at midnight. Permanent blocks for individual apps, Shorts and Reels stay in effect.

Expand **Apps & sites** on your phone or computer. The circular icons show active rules. YouTube has separate **App** and **Shorts** controls. **App** covers regular videos, YouTube Music and supported background playback. Instagram has **App** and **Reels**. TikTok has just **App**.

| App | Available choices for Shorts or Reels | Effect |
| --- | --- | --- |
| **No limit** | **No limit**, **Daily timer** or **Block** | The rest of the app stays available even at zero. |
| **Daily timer** | **Daily timer** or **Block** | The whole app uses the timer. You can keep short videos blocked even during breaks. |
| **Block** | Disabled | The whole app stays blocked until you change the rule, including during breaks. |

When either field uses **Daily timer**, choose a timer below it. **Shared** draws from the common daily budget. **Custom** gives this service its own 1–1,440 minutes a day across linked devices. It leaves the shared balance unchanged and works independently of **∞ Always block**.

**App and website rules save automatically.** Mode changes apply immediately. Custom minutes apply half a second after you stop typing or when you leave the field. If you see **Changes not saved**, select **Retry**. For the shared daily limit, select **Save limit**.

**To block only Shorts**, set YouTube's **App** to **No limit** and **Shorts** to **Block**. To give regular videos and music an hour of their own, keep **Shorts** on **Block**, set **App** to **Daily timer** and choose **Custom** with 60 minutes.

<p align="center">
  <img src="rules.png" width="68%" alt="Expanded app controls for YouTube, Instagram and TikTok">
  <img src="choose-rule.png" width="26%" alt="YouTube settings on a phone with Shorts set to Block">
</p>

### About the 30 days figure

Select **×** to hide the estimate above the timer. Turn **Settings → Show scrolling stats above the timer** back on to restore it. The app and each browser profile remember this preference separately.

Tap the calendar above the timer for the calculation and source. In the [July 2025 DataReportal report](https://datareportal.com/reports/digital-2025-july-global-statshot/), GWI survey data for adult internet users put the combined average for social feeds and short videos at 13 hours and 48 minutes a week. At that rate, 13.8 hours divided by 168 hours a week is 8.2% of all time, or about 30 full days a year. With eight hours of sleep a night, the same time is 12.3% of waking hours. This is a population estimate. The app does not measure your lifetime habits.

### Additional apps

Choose **Shared**, **Custom** with a number of minutes, or **Block** for each additional app. Remove an app from the list to lift its restriction.

- **Android** — Check apps under **Other Android apps**. Enable **Touch Grass! · App limits** in Accessibility settings to count foreground use. A whole-app block can return you Home. [Website checks](../android/README.md#browser-rules-on-this-phone) use one local switch per phone.
- **Windows** — Enter the exact process name, such as `Discord.exe`. In the web panel you can also choose the EXE file. The app uses the filename only. No binary is uploaded. At the limit, Touch Grass! minimizes the selected foreground window.
- **macOS** — Enter a bundle identifier, for example `com.hnc.Discord`. Find one with `mdls -name kMDItemCFBundleIdentifier -raw /Applications/Discord.app`. Touch Grass! hides the selected foreground application at the limit.

Desktop application choices apply only on the machine running the Rust host. Minimizing or hiding a window preserves unsaved work and may leave background audio running. System tools, browsers and terminals are excluded from the program picker. Use the website control below for browsers.

**Android window checks** — Touch Grass! checks for one active, focused, full-size app window before sending Home or Back. It skips a floating picture-in-picture (PiP) player. A clearly identified full-size app underneath it keeps its own rules. Split screen and ambiguous windows can bypass foreground limits. **Background YouTube** can still count or pause supported playback separately. See [Android window checks](../android/README.md#window-checks-and-picture-in-picture).

### Websites without an extension

In the desktop app, enable website checks under **Websites on this computer**. In the local web panel, use **This browser → Enable without an extension**. This opt-in applies to supported browsers on this computer. Use the same control to turn it off. The app checks the active document address for YouTube, Instagram and TikTok. A page may briefly appear before the check completes.

- **Windows** — The app uses Windows UI Automation to check the active document in Chrome, Edge, Brave, Opera, Vivaldi, Yandex Browser and Firefox. Support depends on the window and accessible document provided by each version. A panel covers blocked pages while leaving the tabs and address bar usable. Click the panel to open the timer. The app can count and pause background media after matching a Windows media session to a limited page seen in front. Missing, changing or identical titles can cause missed or incorrect matches.
- **macOS** — Allow Accessibility for the host if requested by macOS, then reload the dashboard. For a supported browser exposing its active document address, such as Safari or Chrome, the app hides the browser at the limit. Other windows of that browser may also hide. Native macOS protection does not control background audio.
- **Android** — Enable **Apps & sites → Apply rules in browsers** to cover supported browsers. This switch starts off on new installs. Upgrading preserves your previous browser selection. With **App blocking** enabled, your phone can check a visible, unfocused address bar and go Back from a blocked page. Hidden or shortened addresses can prevent detection. [See supported links](../android/README.md#browser-rules-on-this-phone).

### What happens to Shorts and Reels in a feed

| Where the rule runs | When the section is blocked |
| --- | --- |
| Windows app with website checks enabled | On the active YouTube or Instagram page, UI Automation checks visible link targets and bounds locally. Up to 12 opaque panels cover recognized video-sized Shorts or Reels links. The layout stays in place. Missing link data or scrolling can leave cards visible. |
| Browser extension | Hides recognized Shorts shelves, individual cards, navigation entries and Instagram Reels in the page layout. Turning off the restriction restores them. When comments need to stay accessible, a cover can hide just the player. Unmarked clips can slip through. |
| Android apps | A [lock on a recognized bottom tab](../android/README.md#shorts-and-reels-tabs) can intercept taps in portrait mode. On Instagram the lock sits in the corner of the Reels icon. The whole tab is blocked. Touch Grass! can also go Back from a recognized viewer. YouTube feed cards remain visible. Instagram gets the video covers shown below. |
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

- Windows and Android query the public [GitHub Releases API](https://docs.github.com/en/rest/releases/releases#list-releases). When you request an update, the app downloads files from GitHub’s release servers. GitHub can see the requests and your network address. The Windows request includes the app version. The updater sends no account credentials, pairing keys, app list or usage data. On Android you can turn off **Settings → Updates → Check GitHub at launch, once a day**.
- Wi-Fi sync starts when you select **Show QR code**. The host listens for HTTPS on TCP port `38768` only at the selected private IPv4 address (RFC 1918) and accepts connections from private IPv4 addresses. Limit firewall access to your trusted home network. The local dashboard and USB pairing remain on the computer.
- The QR code contains the computer’s address, a certificate fingerprint and a one-time invitation. Android checks the certificate before sending the invitation and receives the connection key separately. Only the built-in scanner uses the camera. It processes frames on the phone.
- After successful pairing, the host saves the selected address, certificate and private key in `wifi.json` in its data directory. It can resume sync on the same address after a restart. **Turn off** removes that configuration for all phones. The shared API key stays the same.
- Android keeps its own counters. The Rust host saves the shared day, usage and pause state atomically. Two devices playing on the same timer for one minute consume two minutes. On one Android phone, foreground use and background music on the same timer count once. Different timers can run together.
- Android keeps counting [while offline](#android-offline). A linked browser extension still needs a reachable host. Its last activity report expires within five seconds and it blocks pages covered by the last known rules until you reconnect or unlink it.
- The host saves device IDs, labels, last contact, today's totals and selected app identifiers. A paired phone sends activity, daily shared and custom usage counters, and settings changes. Timer identifiers are service names or selected Android package IDs. Paired clients can retrieve selected Android package IDs and the remaining time on those timers. Desktop program names and their timers stay on the computer. The full installed-app list stays on the phone. Inactive device entries expire after 30 days.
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

The release executable is `target/release/tempo` or `target/release/tempo.exe` on Windows. The desktop window calls the Rust server handlers directly in the same process. The host also embeds `ui/` for the optional web panel. Run `cargo run -- --headless` to run without the app window or Windows tray, or `cargo run -- --background` on Windows for the tray alone.

Load `extension/` directly for development. The Android project bundles the web UI and uses a Java bridge for native media control. Install JDK 17, Gradle 8.9, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to the SDK directory and run the following from the repository root.

```sh
gradle -p android testDebugUnitTest lintDebug assembleDebug
node --test extension/tests/*.test.mjs
```

The APK is at `android/build/outputs/apk/debug/android-debug.apk`. The [release workflow](../.github/workflows/release.yml) builds and tests the project on pushes to main and publishes the resulting archives with checksums.

For browser integration tests see [the extension test guide](../extension/README.md#tests). With Playwright installed and a disposable running Rust host, `node tests/dashboard.cjs` also tests port isolation, pairing, limits, language switching and pause controls. It changes the test host's settings and regenerates the screenshots in `docs/`.

Run `node tests/motion.cjs` with Playwright and Chromium to check interrupted transitions, rapid taps, keyboard navigation and reduced motion. This test uses local sample data and needs no running host.
