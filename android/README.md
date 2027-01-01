# Touch Grass! for Android

[English guide](../docs/guide.md) · [Руководство на русском](../docs/guide.ru.md) · [Подключение по QR-коду](../docs/guide.ru.md#connect-without-a-cable)

**Android 0.9.1 (build 25)** works on its own from the first launch. Your phone keeps its own rules, usage and breaks. Connect a computer only if you want to share a daily budget. The Android app bundles its interface locally. No account is required.

## Start on your phone

1. Install the [APK for Android 8 or newer](https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.9.1-preview/TouchGrass-Android-debug.apk). Open Touch Grass! Choose English, Russian, Spanish or German under **Settings → Language**.
2. YouTube, Instagram and TikTok share one hour per day by default. Tap the main timer to edit the daily limit, then tap **Save limit**. Set up [individual rules](#choose-what-counts) under **Apps & sites**. They save automatically.
3. Open **Settings → Phone protection**. Enable [App blocking](#phone-protection) to limit foreground apps, **Background YouTube** to count and pause supported playback, or both. Check that the services you enabled show **Running**.

Expand **Apps & sites** and tap a service to see its modes. YouTube, Instagram and TikTok controls appear while the installed app list loads in the background. The circular icons show apps with active rules. A single [browser switch](#browser-rules-on-this-phone) controls site checks on this phone. Upgrading preserves your previous browser permissions.

Selected app icons are read on this phone and stay local. Tap the calendar above the timer for the [source of the annual estimate](../docs/guide.md#about-the-30-days-figure). Tapping the source link opens the report in your browser.

## What happens when the computer is offline?

| Situation | What happens on Android |
|---|---|
| Never paired | The phone uses its own settings and counts time locally. |
| First sync | The phone adopts the computer’s settings. The computer includes the phone’s usage for today in the shared totals. |
| Computer asleep, cable unplugged or network unavailable | The phone starts from the last synced balances. App blocks, separate timers and breaks still work. You can edit the settings offline. |
| Connection returns | The phone syncs automatically. The host adds only usage it has not already counted for today and receives pending changes. A timed break keeps its original end time. |
| You select **Disconnect this phone** | Sharing stops. Your settings, remaining time and protection stay on the phone. To disable protection, turn off the corresponding Android services. |

Two devices can each spend part of the same balance while disconnected, so you can go over the shared limit. Each device resets its counters at local midnight. Use the same date and time zone on both devices. A new day starts with a fresh allowance, even if yesterday’s usage never synced.

Offline changes to **Apps & sites** send the phone’s rule list to the computer. This can overwrite other edits to the list. Until the next sync, choose one device for editing app rules.

For sync, update the desktop app and Android to **0.9.0 or later**. Choose [home Wi-Fi](#pair-over-home-wi-fi), [USB](#install-and-pair-over-usb) or [private HTTPS](#manual-https). Android versions before 0.9.0 stored app rules only. If upgrading from one of those versions, the shared timer defaults to one hour until the first successful sync. Open the app on your phone while the computer is awake and confirm **Synced** under **Devices** before going offline.

## App updates

Install [0.9.1 Preview](https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.9.1-preview) manually once to get the updater. Use the APK from the versioned preview release. A test build signed with a different key cannot update your existing installation.

1. Open **Settings → Updates**. By default, the app checks GitHub for new versions when you open it, at most once every 24 hours. Turn off **Check GitHub at launch, once a day** to disable automatic checks. You can always tap **Check for updates**.
2. When a new release appears, tap **Download** next to its version. Touch Grass! checks the package ID, expected version, higher version code and signing certificate against the installed app. A failed check leaves your current installation intact.
3. If prompted, tap **Open Android settings** and review the [permission to install apps from this source](https://developer.android.com/reference/android/content/pm/PackageManager#canRequestPackageInstalls()). Return to Touch Grass! after granting permission.
4. Tap **Install** and confirm **Update** in Android’s installer. Returning from Settings alone never starts installation. Reopen Touch Grass! and check the version in **Settings → Updates**.

If Android rejects the package, look for a build signed with the same key. Uninstalling removes locally saved time, unsynced changes and pairing.

## Upgrade from 0.5.0

Version 0.5.0 could mistake a floating YouTube picture-in-picture (PiP) player for the foreground app and repeatedly send you Home while you tried to use another app. **If this is happening, close the floating video first.** Tap the player and use its close button. If necessary, set both **App** and **Shorts** to **No limit** under YouTube on the updated computer, or turn off **Touch Grass! · App limits** in Android Accessibility settings.

1. Update the desktop host and download the Android 0.9.1 APK from [0.9.1 Preview](https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.9.1-preview).
2. Install the APK over the old version to keep your connection. If this computer already has USB debugging access, you can run `adb install -r TouchGrass-Android-debug.apk` even if you cannot keep the dashboard open. If Android rejects a different signing key, remember that uninstalling removes the saved pairing and local data.
3. Open Touch Grass! once. Check **Settings → Phone protection**, re-enable the features you want and confirm **Running**. For **Stopped**, follow the [recovery instructions](#phone-protection). Restore any rules you changed on the host.

Touch Grass! [checks the window before navigating](#window-checks-and-picture-in-picture) and skips the PiP player itself.

## Pair over home Wi-Fi

1. Install the [Android 8+ APK](https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.9.1-preview/TouchGrass-Android-debug.apk) and start the [desktop app](../docs/guide.md#quick-start). Connect the phone to your home Wi-Fi. The computer can use Wi-Fi or Ethernet on the same network. Keep it awake with Touch Grass! running.
2. In the desktop app, open **Devices → Connect**. Touch Grass! selects the network automatically. If several addresses appear, select the one on your phone’s home network. Click **Show QR code** to enable local sync. In the [local web panel](http://127.0.0.1:38765/), look for these controls on the **Android** tab.
3. In Touch Grass! on Android, tap **Scan QR code** next to **Devices**. Allow camera access when prompted. Point the built-in scanner at the code on your computer. Each code works once and expires in **90 seconds**. Keep it private.
4. Look for **Devices linked** and tap **View timer**. On the phone, check for **Wi-Fi · Synced** under **Devices**. Set up [Phone protection](#phone-protection) to enforce your rules.

Tap the **Computer** row under **Devices** to open connection instructions or disconnect. If switching from USB, keep the cable connected until pairing succeeds. The existing connection stays in place until the app verifies the new host.

**If scanning fails**, show a fresh code on your own computer. If the computer's home address changed, select its current address and scan again. Check that the home network allows devices to reach each other. Guest Wi-Fi may block this. Allow Touch Grass! on private networks only.

**Turn off Wi-Fi sync for every phone** under **Devices → Connect** in the desktop app. To remove the saved connection from just one phone, choose **Devices → Computer → Disconnect this phone** on that phone.

## Install and pair over USB

1. Start Touch Grass! on the computer and leave it running.
2. Connect an Android 8.0 or newer device with USB debugging enabled. Authorize your computer on the phone.
3. Download `TouchGrass-Android-debug.apk` from [0.9.1 Preview](https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.9.1-preview). Use [Android SDK Platform Tools](https://developer.android.com/tools/releases/platform-tools) from the folder containing the APK to install it and forward the host port.

   ```sh
   adb devices
   adb install -r TouchGrass-Android-debug.apk
   adb reverse tcp:38765 tcp:38767
   adb shell am start -n dev.tempo.app/.MainActivity
   ```

4. In the desktop app, open **Devices → Connect** and start USB pairing. You can also use **Devices → Connect → Android → USB cable → Start USB pairing** in the local web panel. Within 90 seconds, tap **Settings → Connect a device → USB cable → Pair via USB** on the phone. If the phone is already linked, first choose **Devices → Computer → Disconnect this phone** to see the USB option.
5. In the phone dashboard, choose **Apps & sites** to select apps and feeds. Changes save automatically. Open **Settings → Phone protection** to enable the features you need. Each permission is optional and can be revoked at any time.
6. With time remaining, open a full-size app set to **Daily timer**, return to the dashboard and check the usage counter.

USB forwarding works while connected. Repeat `adb reverse tcp:38765 tcp:38767` after reconnecting. Remove the mapping with `adb reverse --remove tcp:38765`.

## Manual HTTPS

For a phone away from home, [configure private HTTPS](../docs/guide.md#private-https) on your computer. To copy the key, open the [local web panel](http://127.0.0.1:38765/) on that computer and select **Devices → Connect → Manual setup · HTTPS → Copy secret key**. This option is only available in the web panel. Transfer the key privately. Anyone who has it and can reach the host can change your limits.

On Android, open **Settings → Connect a device → Manual setup · HTTPS**. Enter the HTTPS address without a path and the key, then tap **Connect a device**. If the phone is already linked, open the pairing screen from **Devices → Computer**. The app rejects redirects and cleartext LAN endpoints.

## Choose what counts

Tap the main timer to open **Daily limit**. Choose **Daily timer** for your shared allowance or **∞ Always block** to block everything assigned to the shared timer immediately, including after midnight. Tap **Save limit**. Changing modes keeps today's usage.

Open **Apps & sites**. YouTube has two controls, **App** for regular videos, YouTube Music and supported background playback, and **Shorts** for short videos. Instagram has **App** and **Reels**. TikTok has just **App**.

| App | Available choices for Shorts or Reels | Effect |
|---|---|---|
| **No limit** | **No limit**, **Daily timer** or **Block** | The rest of the app stays available even at zero. |
| **Daily timer** | **Daily timer** or **Block** | The timer covers the whole app. You can keep short videos blocked even during breaks. |
| **Block** | Disabled | The whole app stays blocked until you change the rule, including during breaks. |

When either field uses **Daily timer**, choose **Shared** to use the common budget or **Custom** to give this service its own 1–1,440 minutes a day across linked devices. A custom timer leaves the shared balance unchanged and works independently of **∞ Always block**.

For example, set YouTube's **App** to **No limit** and **Shorts** to **Block** to keep regular videos and music unrestricted. To allow just 20 minutes of Shorts while leaving regular videos unlimited, change **Shorts** to **Daily timer**, choose **Custom** and enter 20 minutes.

The green **Pause** row above **Daily limit** pauses both shared and custom timers for 5, 15 or 30 minutes. Tap **∞** to pause until you tap **Resume limit**. This option survives midnight and app restarts. Other devices receive changes when they sync. **Block** rules stay in effect. Transitions follow Android's animation settings.

### Other Android apps

Open **Apps & sites → Other Android apps** and search by app name. Check an app to add it. Choose **Shared** for the common budget, **Custom** to enter a daily allowance in minutes, or **Block** to block the app even during breaks. Uncheck it to remove the rule. Changes save automatically.

You can select up to 64 additional apps across all three modes. Searching preserves your changes. The app keeps rules for apps installed only on another paired phone.

<a id="apply-rules-in-chrome"></a>

### Browser rules on this phone

Enable **Settings → Phone protection → App blocking**, then turn on **Apps & sites → Apply rules in browsers**. The switch is off on new installations. It uses the existing Accessibility permission and takes effect immediately on this phone. Linked devices share service rules, while this switch stays local.

**An amber switch with a dash** means you previously enabled just one group, either standard Chrome or the other browsers. Leave it untouched to keep your selection. Tap once to turn all browser checks off. Tap again to enable checks in all supported browsers.

The app recognizes Chrome (including Beta, Dev and Canary), Edge, Brave, Chromium, Vivaldi, Opera, Samsung Internet, Firefox, Firefox Beta, Firefox Focus, DuckDuckGo and Yandex Browser.

Support depends on the browser version. Touch Grass! checks a visible, unfocused address bar only when Android exposes it under a [recognized accessibility ID](src/main/java/dev/tempo/app/BrowserAddress.java). Some Firefox layouts may omit that ID. A hidden or unrecognized bar prevents detection. If only the domain is visible, a Short or Reel can go undetected. In a device test with Yandex Browser, the YouTube timer worked but a direct Shorts link opened. The rules below include subdomains.

| Service | Domains | Recognized section paths |
|---|---|---|
| YouTube | `youtube.com`, `youtu.be`, `youtube-nocookie.com` | `/shorts` and paths under it |
| Instagram | `instagram.com` | `/reel`, `/reels` and paths under either, including after a profile name |
| TikTok | `tiktok.com` | Whole site only |

Before sending Back, the app checks the foreground window and address again. It can try Back once per blocked visit. If Back fails or leads to another blocked page, the page may stay open. Site checks do not filter feed cards, inspect embedded players or control background tabs.

Selecting a browser under **Other Android apps** applies its chosen mode to the whole browser, even with site checks off. A whole-browser block can send you Home.

### Shorts and Reels tabs

In the YouTube and Instagram apps, look for a lock on the bottom tab in portrait mode when just Shorts or Reels is blocked. On Instagram, a small green lock sits at the lower right of the Reels icon. Tapping anywhere on the blocked tab shows why the section is blocked. Adjacent tabs stay usable. **Shorts cards remain visible in YouTube's feed.** The [desktop extension](../extension/README.md#youtube-shorts) can hide them in its browser profile.

Touch Grass! checks for a single visible, enabled, clickable tab in the current app and window. The tab must be unselected, fit entirely inside the window and have the size and position of one bottom navigation button. Instagram exposes a `clips_tab` ID. For YouTube, the app looks for a button with the exact accessibility label `Shorts` or `YouTube Shorts` inside the `pivot_bar` navigation bar.

If the button moves, the app checks its new bounds. Leaving the app, rotating the screen or lifting the restriction clears the lock. It also expires after 350 ms without a fresh match. Landscape layouts, translated labels and app updates can prevent a match.

If a link or swipe opens a blocked viewer, Touch Grass! still checks its view ID and size and can send Back after verifying the window again. This fallback works without a tab lock and skips the previous 100 ms delay. A clip can briefly appear while Android reports the new screen. An unrecognized viewer may stay open.

### Instagram feed videos

On supported layouts, **Reels** includes active video posts in the home feed as well as the full-screen viewer. With **App** set to **No limit** and **Reels** set to **Daily timer**, those posts use the selected timer. Setting **Reels** to **Block** covers them even during breaks. Instagram can expose the same identifiers for ordinary videos and Reels, so either can be covered.

While blocked, each detected video gets a card from its first visible row of pixels, including any author header or controls drawn over the video. The card follows the visible portion as you scroll. It stops at the feed toolbar, Stories strip and bottom navigation. Touches pass through to Instagram, so you can scroll and playback or audio may continue. The grass logo and a short joke appear when space allows.

Detection requires a visible `feed_tab` and an active `video_states` area spanning at least 80% of the window width. Photos, inactive thumbnails, carousels and Stories are excluded. A new layout or delayed accessibility update can leave video briefly visible or prevent detection.

## Phone protection

Open **Settings → Phone protection** in Touch Grass! or tap the dashboard warning if a selected rule needs attention. **App blocking** and **Background YouTube** each report their own status. Setup and recovery buttons appear only when needed.

| Status | What to do |
| --- | --- |
| **Running** | The Android service is connected. It can apply local rules even when the computer is offline. |
| **Off** | The permission is disabled. Choose **Enable** for the feature you want and review the system prompt. |
| **Stopped** | Android shows permission granted but the service is disconnected. Tap **Restore blocking**, switch the corresponding permission off and back on, then return to the dashboard. |

For **App blocking**, open Android Accessibility settings and select **Touch Grass! · App limits**. If Android stops binding the notification listener while its permission is still granted, the app can also try to connect to media sessions while app blocking is running. It uses the same authorized component and stops monitoring when you revoke notification access. For **Background YouTube**, select **Touch Grass!** under notification access. On Android 11 and newer, the notification shortcut opens the app-specific page where supported.

The [accessibility service](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService) checks the active package while the screen is unlocked. It can count time in a whole app, including its menus, or recognize just the Shorts or Reels viewer. Recent apps, Settings, phone and emergency handlers, launchers, keyboards, platform-signed apps and Touch Grass! are excluded. The picker lists eligible apps in your current Android profile.

Use **notification access** for YouTube background playback. Android requires it to observe and pause [media sessions](https://developer.android.com/reference/android/media/session/MediaSessionManager). With Accessibility disabled, the [notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService) can still count supported YouTube and YouTube Music playback when YouTube's **App** uses **Daily timer**, or pause it when **App** is set to **Block**. A media session cannot reliably identify Shorts. Section-only rules require **App blocking**. Foreground rules work independently of notification access.

## Window checks and picture-in-picture

**App blocking** requires a single full-size application window that Android reports as both active and focused. The visible root must belong to that same window. Touch Grass! checks again just before sending Home or Back.

- A whole-app block can send Home once per visit. For YouTube, Touch Grass! first tries to pause supported playback and skips Home if it still detects a playing YouTube session.
- A section-only block can send Back once when you enter a recognized full-screen Shorts or Reels viewer. It never escalates to Home if Back fails.
- One inactive PiP player can float over a full-size app. The app underneath keeps its own rules only if the active root and the focused app window have the same ID and bounds. An unrestricted app such as Settings stays open.
- If focus is ambiguous, Touch Grass! skips foreground accounting and navigation. Split screen, floating windows or an active PiP player can therefore bypass foreground limits. Close the floating player or return to a single full-size app to resume checks.

**Background YouTube** works separately. With notification access and a whole-service YouTube rule, a supported player in PiP or the background can still count or pause. You can manually disable either service in Android Settings.

## Permission troubleshooting

| What you want | Where to look |
|---|---|
| Scan a pairing code | Tap **Scan QR code** and grant camera access. If needed, check **App info → Permissions → Camera**. USB and manual HTTPS work without camera access. |
| Limit open apps, Shorts or Reels | **Phone protection → App blocking → Enable** → **Accessibility → Downloaded apps** (sometimes **Installed services**) → **Touch Grass! · App limits** |
| Pause YouTube playing in the background | **Phone protection → Background YouTube → Enable** → **Touch Grass!** → **Allow notification access**. If the shortcut is missing, search Android Settings for **Notification access**. |

Android may restrict sensitive settings for downloaded APKs. Check that you trust the APK and understand the warning before granting access. See [Google's explanation of restricted settings](https://support.google.com/android/answer/12623953). On supported devices, long-press the Touch Grass! icon, open **App info**, then look under **⋮** for **Allow restricted settings**. Confirm on the phone and return to the relevant switch in Android Settings. You can use foreground blocking without granting access to notifications.

If installing over USB is unavailable, copy the APK to **Downloads**, open it in the phone's file manager and review the system installer prompt. For upgrades use an APK signed by the same key. Return to Touch Grass! once after updating. To test repeat launches, wait for the full Home screen to appear before reopening YouTube. The app checks for missed window events roughly once per second while unlocked. A short glimpse of the app can appear before Android navigates Home.

### Xiaomi and HyperOS

On HyperOS, **Clear all** in Recents can stop the service while Android still shows Accessibility enabled. Battery management can also suspend checks soon after leaving the dashboard. If blocking works only briefly, check both controls.

1. Open Touch Grass!, then open **Recents**. Press and hold the app card and tap the **padlock** to keep it out of **Clear all** where supported.
2. In Touch Grass!, open **Settings → Phone protection → App info**. Select **Power → No restrictions**. To undo this, choose **Battery saver** on the same screen.
3. Optionally, in the phone's system settings, open **Apps → Permissions → Background autostart** and allow **Touch Grass!** if that option exists.
4. If **App blocking** says **Stopped**, tap **Restore blocking**. In Android **Accessibility → Downloaded apps**, turn **Touch Grass! · App limits** off and on again. Return to the dashboard and confirm that **Phone protection** shows **Running**. An **Offline** connection status only concerns sync.
5. Open a limited app twice, then check it again after leaving the dashboard for a few minutes.

Allowing background activity can increase battery use. Available controls and labels vary across models and HyperOS versions.

On HyperOS, **Notifications** in App info controls messages the app posts. The background player permission is on a separate **Notification read, reply & control** screen. Open it from **Background YouTube**. Check the switch directly below the Touch Grass! icon.

## Privacy and limitations

- Automatic and manual checks request the public [GitHub Releases list](https://docs.github.com/en/rest/releases/releases#list-releases). Tapping **Download** requests the APK from GitHub’s release servers. GitHub can see those requests, including the network address. The updater sends no account credentials, pairing keys, app list or usage totals. Phone protection can run without an update check.
- Without pairing, the phone manages limits and usage locally. A paired phone sends a random installation ID, model, date, activity, shared and individual usage totals for the day, and pending rule, limit or break changes. Timer IDs are service names or selected Android package IDs. Foreground use and playback on the same timer count once. Different timers can run together.
- Opening the app picker reads launchable app labels locally. When paired, the phone shares the Android package IDs of selected apps with the host. The full installed-app list stays on the phone.
- App blocking checks package names, window focus, [visible Android view IDs](https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo#findAccessibilityNodeInfosByViewId(java.lang.String)) and bounds. It compares navigation button descriptions in YouTube's `pivot_bar` or its nested row locally. These descriptions stay out of storage and sync requests.
- With **Apply rules in browsers** enabled and a service rule active, the app checks the displayed address locally in authorized browsers. This can include unrelated sites. It skips focused address fields, keeps only the category for the current check and never saves or sends the address. It does not inspect browsing history, page contents, typed input or notification text.
- App updates, alternate clients, inaccessible views, split screen and battery restrictions can prevent detection. With a viewer-only rule, an unknown viewer stays available.
- A work profile or device policy can restrict either Android permission. Check [Phone protection](#phone-protection) if you have time left and rules stop working.
- Only the built-in QR scanner requests camera access. Frames are processed on the phone. The QR code contains the computer's private address, a certificate fingerprint and a one-time invitation. Android verifies the certificate before sending the invitation and receives the connection key separately. Only the result of the scan reaches the dashboard.
- Showing a code starts an HTTPS listener on TCP port `38768` at the selected private IPv4 address (RFC 1918). It accepts only private IPv4 clients. Restrict firewall access to your trusted home network. After a successful pairing the host can restore that address on restart. Turning off Wi-Fi sync removes the host's Wi-Fi configuration and leaves its shared API key unchanged.
- The device stores its token in app-private preferences excluded from Android backup and transfer. The bundled WebView has no network access. Native code handles the Wi-Fi invitation, USB pairing, requests to the configured host and the separate update requests to GitHub.

## Build and test

Install JDK 17, Gradle 8.9, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK directory. From the repository root run

```sh
gradle -p android testDebugUnitTest lintDebug assembleDebug
```

The APK is at `android/build/outputs/apk/debug/android-debug.apk`. Rebuild after changing files under `ui/`. Use the same signing key for upgrades. Uninstalling to switch keys erases local usage, unsynced changes and pairing.

The JVM tests exercise origin validation, bridge permissions, app rules, window and viewer checks and heartbeat timing. For a device check, use a short daily limit and try each permission separately.

1. Open a selected app in a single full-size window. Check that time counts and that switching to Settings or Recents stops foreground accounting.
2. Under YouTube, set **App** to **Daily timer** and **Shorts** to **Block**. Choose **Shared**. Check that regular videos play with time remaining and that Shorts stay blocked through a five-minute break. In portrait mode, try tapping the lock and the tabs next to it. Switch apps and confirm the lock disappears. Try opening a Short from a link to check the Back fallback.
3. Enable both services. Play a regular YouTube video and check that each second counts once. Continue in the background and confirm that a linked desktop tab also stops at the limit.
4. With YouTube in PiP, open Android Settings and check that the phone stays there when the timer expires. Repeat in split screen. A supported media session may pause. Neither layout should send Settings away. Expand YouTube to check that its whole-app rule applies again.
5. Under Instagram, set **App** to **No limit** and **Reels** to **Block**. Scroll a video into the home feed slowly. Check the top edge and author header, then scroll past it. Verify the toolbar, Stories and adjacent tabs remain usable. Try the full-screen viewer separately.
6. Leave browsers unchecked under **Other Android apps**. Under YouTube, set **App** to **No limit** and **Shorts** to **Block**. Enable **Apply rules in browsers** and open a Shorts link with the path visible. Check that the app tries Back and that ordinary watch pages stay available. Repeat in a second supported browser, then disable browser checks and try again.
7. Select two additional apps, one on **Shared** and one on **Block**. Take a break and check that only the second app stays blocked. Uncheck it and verify it opens.
8. Give an app a one-minute **Custom** timer. Use it alone and check that the shared balance stays unchanged. Confirm that reaching the custom limit blocks only that app and a break temporarily lifts the limit.
9. On a fresh installation, skip pairing. Confirm the one-hour timer appears. Change the limit, use a selected app briefly and reopen Touch Grass! to check that the setting and remaining time persist.
10. On a linked phone, let sync finish and quit the desktop app. Use a selected app for 20 seconds, start a five-minute break, then open the desktop app again. Verify both devices agree on the new balance and the remaining break. Reconnect once more without using a selected app to check that the usage stays unchanged.
