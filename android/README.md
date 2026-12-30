# Tempo for Android

The Android companion bundles the desktop dashboard. Two optional Java services share one timer on the phone. The Rust host owns the daily budget, app rules, resets and temporary breaks.

## Install and pair over USB

1. Start Tempo on the computer. Open the dashboard and keep the host running.
2. Connect an Android 8.0 or newer device with USB debugging enabled. Authorize your computer on the phone.
3. Use [Android SDK Platform Tools](https://developer.android.com/tools/releases/platform-tools) to install the APK and forward the host port. Replace the APK path if you downloaded a release.

   ```sh
   adb devices
   adb install -r android/build/outputs/apk/debug/android-debug.apk
   adb reverse tcp:38765 tcp:38767
   adb shell am start -n dev.tempo.app/.MainActivity
   ```

4. Enable USB pairing on the trusted computer. Immediately use the USB pairing button on the phone. For manual pairing use `http://127.0.0.1:38765` and the host token. The token grants access to the shared budget. Never paste it into a public chat or issue.
5. Choose the apps and feeds to include in Tempo. Enable one or both permissions below in Android Settings. Each permission is optional and can be revoked at any time.
6. Open a selected app, return to Tempo and check the usage counter. At the daily limit you can open Tempo, start a temporary break of 5, 15 or 30 minutes and reopen the app.

USB forwarding works while connected. Repeat `adb reverse` after reconnecting. Remove the mapping with `adb reverse --remove tcp:38765`. To use the phone away from the computer, pair with your own trusted, reachable HTTPS origin and token. Redirections and cleartext LAN endpoints are rejected.

## Choose what counts

| Rule | With Accessibility enabled | With notification access enabled |
|---|---|---|
| YouTube, all | Time in YouTube and YouTube Music, including menus | Foreground and background playback in both apps |
| YouTube, Shorts only | Full-screen Shorts viewer | Ordinary videos and music stay unrestricted |
| Instagram, all or Reels only | The whole app or the full-screen Reels viewer | No independent tracking |
| TikTok or extra apps | Time in each selected foreground app | No independent tracking |
| Off | No tracking | No tracking |

Use **Set up app blocking** in Tempo to open Accessibility settings. Select **Tempo · App limits** and review Android’s warning. This [accessibility service](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService) checks the active package while the screen is unlocked. At the limit it shows a message and returns Home when a selected app opens or remains open. In a short-video viewer it first tries Back so you can still use the feed. If the viewer stays open, it returns Home on the next check. Recent apps, Settings, phone and emergency handlers, launchers, keyboards, platform-signed apps and Tempo are excluded. The picker lists eligible apps in your current Android profile.

Use **notification access** for YouTube background playback. Android requires it to observe and pause [media sessions](https://developer.android.com/reference/android/media/session/MediaSessionManager). With Accessibility disabled, the [notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService) still enforces the full YouTube rule on supported playback. With notification access disabled, foreground app rules still work independently.

## Privacy and limitations

- Tempo sends a random installation ID, the phone model and a single active flag. Overlapping foreground use and playback count only once. The host receives updates on changes and about every two seconds during use. The phone checks for changed rules about every 15 seconds while idle with the unlocked screen or an excluded YouTube player active.
- Opening the app picker reads launchable app labels locally. Saving rules shares selected Android package IDs with the host. The full installed-app list stays on the phone. The services never read notification text, screen text, messages, typed input, video titles or browsing URLs.
- Shorts and Reels detection uses [visible Android view IDs](https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo#findAccessibilityNodeInfosByViewId(java.lang.String)) and viewer size. App updates, alternate clients, inaccessible views, split screen and device battery restrictions can prevent detection. With a viewer-only rule, an unknown viewer stays available. Selecting a mobile browser as an extra app covers that entire browser.
- After the first successful rules sync, an unreachable host triggers the same restrictions as an expired budget. Recover the connection and reopen the app. Disconnect the pairing in Tempo to suspend enforcement or disable the services in Android Settings. A work profile or device policy can restrict either permission.
- The device stores its token in app-private preferences excluded from Android backup and transfer. The bundled WebView has no network access. The native bridge sends requests only to the configured host or to the fixed local USB pairing endpoint.

## Build and test

Install JDK 17, Gradle 8.9, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK directory. From the repository root run

```sh
gradle -p android testDebugUnitTest lintDebug assembleDebug
```

The APK is at `android/build/outputs/apk/debug/android-debug.apk`. Rebuild after changing files under `ui/`. Use the same signing key for upgrades. Debug APKs signed on different machines may require uninstalling the previous build and pairing again.

The JVM tests exercise origin validation, bridge permissions, app rules, viewer size and heartbeat timing. For a device check, use a short limit and test each permission separately. Verify that opening a selected app consumes time and that opening Settings or Recent apps stops foreground accounting. Check that regular videos and feeds stay available in viewer-only mode. With both services enabled, play YouTube in the foreground and check that the phone spends one second per second. Continue in the background and confirm that a linked desktop tab also stops at the limit. Test a five-minute break, end it early and check that both devices enforce the limit again.
