# Tempo for Android

The Android companion uses a bundled copy of the desktop dashboard. A small Java service tracks playback in the official YouTube and YouTube Music apps, including background playback when the app exposes it to Android. The Rust host owns the daily budget, resets and temporary breaks.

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
5. In Tempo, open the system notification access screen and enable Tempo. Android requires this access to observe and pause other apps’ [media sessions](https://developer.android.com/reference/android/media/session/MediaSessionManager). The listener never reads notification text or video titles. A work profile or device policy can restrict this permission.
6. Play a video in YouTube, return to Tempo and check the usage counter. At the daily limit, Android asks the player to pause. To watch during a temporary break, activate a break in Tempo and press play again.

USB forwarding works while connected. Repeat `adb reverse` after reconnecting. Remove the mapping with `adb reverse --remove tcp:38765`. To use the phone away from the computer, pair with your own trusted, reachable HTTPS origin and token. Redirections and cleartext LAN endpoints are rejected.

## What is measured

- Tempo sends a random installation ID, the phone model and whether at least one supported player is playing. Concurrent sessions on the same phone produce one stream of heartbeats. Playback triggers an immediate update, then one about every two seconds and a final update on stop.
- With a configured host, failed requests and expired budgets both trigger a pause request. Recover the connection or start a break, then resume manually. Disconnect the pairing in Tempo to stop monitoring.
- Enforcement depends on the system [notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService) remaining enabled and players exposing a controllable session. Some Shorts, in-app previews and manufacturer battery-saving modes may bypass tracking. Mobile browser tabs and other apps are outside the listener’s scope. Tempo does not inspect the screen or block navigation.
- The device stores its token in app-private preferences excluded from Android backup and transfer. The bundled WebView has no network access. The native bridge sends requests only to the configured host or to the fixed local USB pairing endpoint.

## Build and test

Install JDK 17, Gradle 8.9, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK directory. From the repository root run

```sh
gradle -p android testDebugUnitTest lintDebug assembleDebug
```

The APK is at `android/build/outputs/apk/debug/android-debug.apk`. Rebuild after changing files under `ui/`. Use the same signing key for upgrades. Debug APKs signed on different machines may require uninstalling the previous build and pairing again.

The JVM tests exercise origin validation, bridge permissions, app selection and heartbeat timing. A real device test must additionally verify the media session, background playback and cross-device pause. With a short limit, play on the phone until the limit expires and confirm that a linked desktop tab also stops. Test a five-minute break, end it early and check that both players are blocked again.
