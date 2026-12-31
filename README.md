English · [Русский](README.ru.md)

<p align="center"><img src="docs/media/banner-en.png" width="100%" alt="Touch Grass! Watch what you came for. Skip the endless scroll."></p>

<p align="center"><b>One daily limit across your computers and Android phone</b><br>Watch 20 minutes on your phone and you have 40 left on a one-hour timer, wherever you watch next.</p>

<p align="center"><a href="#block-shorts-and-keep-youtube-open">YouTube without Shorts</a>　·　<a href="#give-youtube-its-own-30-minutes">Custom timers</a>　·　<a href="#pause-on-your-phone-and-resume-on-your-computer">Shared breaks</a></p>

<p align="center">
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/TouchGrass-Windows-Setup.zip"><img src="docs/media/windows.svg" width="23%" alt="Download the Windows x64 setup ZIP"></a>
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/TouchGrass-Android-debug.apk"><img src="docs/media/android.svg" width="23%" alt="Download the APK for Android 8 and newer"></a>
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/TouchGrass-macOS-arm64.zip"><img src="docs/media/macos.svg" width="23%" alt="Download the macOS ZIP for Apple silicon"></a>
  <a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/TouchGrass-Extension.zip"><img src="docs/media/chromium.svg" width="23%" alt="Download the extension for Chrome, Edge and compatible browsers"></a>
</p>

<p align="center"><a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/TouchGrass-Windows-x64.exe">Windows portable</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/TouchGrass-macOS-x64.zip">macOS Intel</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/TouchGrass-Firefox.zip">Firefox preview</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/download/v0.8.3-preview/SHA256SUMS.txt">SHA-256 checksums</a>　·　<a href="https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.8.3-preview">Release 0.8.3 Preview</a></p>

<p align="center"><a href="docs/guide.md">Full guide</a>　·　<a href="docs/guide.md#quick-start">Installation</a>　·　<a href="docs/guide.md#connect-without-a-cable">Wireless sync</a>　·　<a href="docs/guide.md#counting-and-privacy">Privacy</a>　·　<a href="docs/guide.md#build-from-source">Build from source</a></p>

## Quick start

| Where to start | First steps |
| --- | --- |
| **Windows** | Extract the entire setup ZIP and run `Install.cmd`. Click the grass icon in the notification area to reopen the app. |
| **macOS** | Extract the ZIP for your Mac, drag `Touch Grass!.app` to **Applications** and open it. Press **Cmd+Q** to quit completely. |
| **Android 8+** | Install the APK and [pair over your home network](docs/guide.md#connect-without-a-cable). Under **Settings → Phone protection**, enable **App blocking**, **Background YouTube** or both. |
| **Chrome or Edge 120+** | Extract the ZIP. In the browser’s extensions page, enable **Developer mode**, choose **Load unpacked** and select the extracted folder. The [extension](extension/README.md) also works offline on its own. |

**Desktop 0.8.2** uses a native Rust interface built with Win32 and GDI+ on Windows and AppKit on macOS. It runs without a browser or WebView. For indefinite breaks, use 0.8.2 or later on all linked devices. **Android 0.8.3** adds a small lock to the corner of the original Reels icon.

<p align="center"><img src="docs/windows-native.png" width="82%" alt="Touch Grass! on Windows with the daily timer, break controls and linked devices"><br><sub>The native Windows app. The GIFs below show the local web panel and Android with sample data. The desktop app has similar controls.</sub></p>

**Pair Android over Wi-Fi.** Connect both devices to your home network. The computer can use Ethernet. On the computer, choose **Devices → Connect → Show QR code**. If several addresses appear, select the one on your phone’s network before showing the code. On your phone, open Touch Grass! and tap **Scan QR code**. The code works once and expires in 90 seconds.

<p align="center"><img src="docs/media/pair-en.gif" width="100%" alt="Showing a pairing code on the computer and scanning it with Touch Grass! on Android"><br><sub>The sample QR code is for illustration only. Scan the code displayed by your own computer.</sub></p>

**Built-in website checks.** Open **Websites on this computer** in the desktop app to enable website limits without installing an extension.

**Use a shared timer in the extension.** Start the desktop app. In the extension, select **Sync with other devices → Link this browser**. In the [local web panel](http://127.0.0.1:38765/) that opens, choose **Devices → Connect → This browser → Link this browser**. Once the extension shows **Linked**, clicking its large timer opens the limit editor in the desktop app.

<details>
<summary><b>Before installing or updating a preview build</b></summary>

Compare downloads with the SHA-256 checksums from the same release. The desktop builds lack publisher signatures and the Mac archives are not notarized. The APK uses a temporary debug key. If Android requires you to uninstall an earlier build, pair the phone again. The unsigned [Firefox preview](extension/README.md#firefox-desktop-and-android-preview) is for developer testing.

[Update instructions](docs/guide.md#update-or-remove-touch-grass) · [Android permissions and recovery](android/README.md#permission-troubleshooting)

</details>

## Block Shorts and keep YouTube open

Open **Apps & sites → YouTube**. Set **App** to **No limit** and **Shorts** to **Block**. Regular videos and YouTube Music stay available even when the shared timer reaches zero. You can do the same with **Reels** in Instagram.

<p align="center"><img src="docs/media/shorts-en.gif" width="100%" alt="Choosing No limit for the YouTube app and Block for Shorts"></p>

<p align="center"><sub>The extension can also hide recognized Shorts and Reels cards in supported feeds. <a href="docs/guide.md#what-happens-to-shorts-and-reels-in-a-feed">Compare platforms</a>.</sub></p>

## Give YouTube its own 30 minutes

Keep **Shorts** blocked, switch **App** to **Daily timer** and choose **Custom**. Enter **30** minutes. Regular videos and music now use their own allowance. Choose **Shared** to put them back on the common timer.

**What counts?** The timer runs while YouTube is in the foreground or its tab is active, including time spent searching or pausing a video. When you switch away, only detected background playback counts.

<p align="center"><img src="docs/media/timer-en.gif" width="100%" alt="Setting a custom 30-minute daily YouTube timer while keeping Shorts blocked"></p>

App rules save automatically. Custom minutes apply after a short pause in typing. To change the shared allowance, tap the large timer, edit the minutes and select **Save limit**. [See how rules work for TikTok and other apps](docs/guide.md#choose-what-counts).

## Pause on your phone and resume on your computer

In **Pause**, choose **5 min**, **15 min**, **30 min** or **∞**. The last option pauses shared and custom timers across linked devices until you tap **Resume limit** on any of them. It stays active across restarts and midnight. Sections and apps set to **Block** stay closed throughout the break.

<p align="center"><img src="docs/media/sync-en.gif" width="100%" alt="Starting a break on Android and ending it early from the desktop dashboard"></p>

Keep the computer running and awake for sync. You can also [pair Android over USB](docs/guide.md#3-add-android-by-usb) or use [private HTTPS](docs/guide.md#private-https) for a phone or another computer’s browser. [Check your shared timer](docs/guide.md#check-the-shared-limit) with a one-minute test.

<details>
<summary><b>What can still appear or play?</b></summary>

The extension hides recognized Shorts and Reels in supported feeds. The Android app can lock a recognized tab or leave a viewer, but YouTube feed cards remain visible. Instagram covers can hide a video while its audio continues. Background YouTube needs a controllable media session. Browser layouts and battery restrictions can affect detection.

[Compare platform behavior](docs/guide.md#what-happens-to-shorts-and-reels-in-a-feed) · [Android troubleshooting](android/README.md#phone-protection)

</details>
