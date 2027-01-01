# Touch Grass! browser extension

Touch Grass! limits YouTube, Instagram and TikTok on the web. By default, they share one daily hour in this browser profile. **No desktop app, account or server is required.** Install the extension in each profile where you want limits.

The [0.9.1 Preview release](https://github.com/Lxg1c/Touch-Grass-/releases/tag/v0.9.1-preview) includes the unchanged 0.8.2 extension and 0.9.1 desktop and Android apps. The new [in-app updater](../docs/guide.md#update-or-remove-touch-grass) covers Windows and Android. Extension updates remain manual. The extension keeps its existing standalone and linked modes.

## Chrome, Edge and compatible Chromium browsers

1. Extract `TouchGrass-Extension.zip` to a permanent folder. If using the source checkout, use the `extension` folder.
2. Visit `chrome://extensions` in Chrome or `edge://extensions` in Edge. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Click the **Touch Grass!** toolbar icon. Under **Website limits**, choose your shared daily minutes or **∞ Always block**. Expand **Choose sites** to set the site and short-video rules. For a separate budget, set **Time** to **Custom** and enter minutes. Changes save automatically.
4. Open a selected site. The timer counts eligible activity, even offline. Use the extension settings to pause for 5, 15 or 30 minutes. Choose **∞** in the pause row for a break that lasts until you select **Resume limit**.

**Edit the daily limit from the timer.** Click or tap anywhere on the large dial, or focus it and press Enter or Space. In standalone mode this selects the minutes field. In **∞ Always block** mode it focuses **Daily timer** so you can switch modes deliberately. Opening the editor leaves any break in progress.

Time resets at local midnight. Settings, time spent and the pause state survive browser restarts. Changing a limit preserves today's usage. Removing the extension removes its local data. Private windows require separate permission in the browser's extension settings.

Other Chromium browsers need support for unpacked Manifest V3 extensions and site access. The extension recognizes Brave, Opera, Vivaldi and Yandex Browser when their browser identifiers are available. A browser that reports itself as Chrome may be labeled Chrome. Browser detection alone does not guarantee support for extensions.

## Firefox desktop and Android preview

`TouchGrass-Firefox.zip` is an **unsigned developer preview** targeting Firefox 140 or newer on desktop and Android. It shares the same website rules, scripts and permissions with the Chromium package. It uses a Firefox background event page.

- **Desktop** — Open `about:debugging`, select **This Firefox**, choose **Load Temporary Add-on** and select `TouchGrass-Firefox.zip`. Grant access to the relevant sites and reload open tabs. [Temporary installation](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) ends when you restart Firefox or remove the add-on.
- **Android** — The ZIP is intended for [testing with Mozilla’s developer tools](https://extensionworkshop.com/documentation/develop/developing-extensions-for-firefox-for-android/). Firefox for Android has additional limitations around Manifest V3 site permissions. The archive is not a one-tap Android installer. It affects websites open in Firefox only.
- **Distribution** — Normal installation in Firefox release builds requires [Mozilla signing](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/). This preview has no signature or store listing. Before submitting it to Mozilla, review the optional sync feature against [Firefox data collection and consent requirements](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) and implement the applicable declarations and consent flow.

To package the Firefox preview from source, copy the extension’s runtime files, replace the top-level `manifest.json` with `tests/firefox-manifest.json` in the copy, then zip the contents with `manifest.json` at the root. Keep the JavaScript modules, both style sheets, HTML and icons. Exclude the `tests` folder.

## Optional sync across devices

To link a browser on the same computer without a QR code, use the profile where you installed the extension.

1. Start the [desktop app](../docs/guide.md#quick-start). In extension settings, select **Sync with other devices** → **Link this browser** to open the [local web panel](http://127.0.0.1:38765/) in this profile.
2. In that browser tab choose **Devices** → **Connect** → **This browser** → **Link this browser**. The desktop app uses a native Rust window with **Websites on this computer** for built-in checks. Link the extension in the browser tab so the correct profile gets access.
3. Return to extension settings and check for **Linked** at the top. While connected, the host controls limits and rules.

Selecting the large dial opens the daily limit editor in the desktop app. No browser tab opens automatically. Choose **Edit limit in browser** for the [local web editor](http://127.0.0.1:38765/#limits) at `/#limits`, including when the host runs without a window or is an older version.

For a [remote server](../docs/guide.md#private-https), open the [local web panel](http://127.0.0.1:38765/) on the host computer. Only that panel offers **Devices → Connect → Manual setup · HTTPS → Copy secret key**. Transfer the key privately. In the extension, enter the server’s HTTPS address and key, then select **Connect**. Change the limit on the connected computer. Keep the host reachable for sync.

To return to the standalone timer, click **Disconnect this browser**. Your saved local rules and remaining time for the day return. Local usage is kept separate and is never uploaded or merged.

For an unpacked upgrade, replace the files in the same folder and click **Reload** on the extension card in Chrome or Edge. Refresh any YouTube or Instagram tabs that were already open. Existing linked profiles keep their connection. The language selector supports English, Russian, German and Spanish. Linking the desktop dashboard also applies its language.

## What counts

Choose which sites share the budget in extension settings or the linked dashboard. In standalone mode, **Choose sites** shows icons for sites with a timer or a block. Click the row or focus it and press Enter to edit all three sites, including those set to **No limit**.

The standalone editor applies each selection to open tabs immediately. Enter a whole number from 1 to 1440 for daily minutes. The editor saves after a short pause in typing, when you press Enter or when you leave the field. An invalid number leaves the previous limit in effect. If a change fails to save, select **Retry**. **Saved** confirms the update.

### Site rules

YouTube and Instagram have separate fields for **Whole site** and **Shorts** or **Reels**. TikTok has just **Whole site**. Existing rules carry over automatically.

| Whole site | Shorts or Reels | Effect |
| --- | --- | --- |
| No limit | No limit | Everything stays available without using time. |
| No limit | Daily timer | Only short videos use time. |
| No limit | Block | Short videos stay blocked even during breaks. Everything else is unlimited. |
| Daily timer | Daily timer | The timer covers the whole site, including short videos. YouTube Music counts too. |
| Daily timer | Block | Short videos stay blocked even during breaks. The rest of the site uses the timer. |
| Block | Block | The whole site stays blocked, even during breaks. |

The whole-site rule also applies to short videos. Setting **Whole site** to **Daily timer** leaves **Daily timer** and **Block** available for the section. Selecting **Block** for the whole site locks the section to the same effect. Changing the site rule back in the same editor restores the earlier section choice.

### Shared and custom timers

When a rule uses a timer, choose **Shared** or **Custom** under **Time**. A custom timer replaces the shared budget for that site and its section. Set it to 1–1,440 minutes per day. For example, with 10 minutes for YouTube and one shared hour, 10 minutes on YouTube leave the entire hour available for other sites. **Site timers** shows each separate balance and its daily limit. Linked profiles display these balances too. Change their settings in the dashboard.

**∞ Always block** affects shared time only. Custom timers keep running. Breaks pause both shared and custom timers, including exhausted ones. An **∞** break stays active past midnight. Rules set to **Block** stay in force.

Covered pages and blocked players alone never consume time. A mixed feed still counts as ordinary browsing when the site uses the timer.

Within the selected scope, a focused, visible page counts even when the player is paused. Switching tabs or windows stops that charge unless media keeps playing. Muted and background playback count. Multiple active tabs in one profile count once per timer. Separate timers can run simultaneously. An embedded player counts only during playback, including YouTube privacy-enhanced embeds.

### YouTube Shorts

To hide Shorts while keeping ordinary YouTube videos available, set **Shorts** to **Block** and **Whole site** to **No limit**. Choose **Daily timer** for **Whole site** if regular browsing and playback should use time.

When Shorts are blocked, the extension collapses identifiable Shorts shelves, search results, recommendations, sidebar entries and channel tabs. It also checks items loaded while scrolling. Mixed shelves keep their regular videos, channels and playlists. Links inside descriptions and comments remain visible. Opening a direct `/shorts/…` link still stops playback and shows the block screen.

Turning off the block restores the hidden items in the current page. A break restores them only for a timer-based restriction. YouTube changes its layout periodically. Unmarked clips, regular watch URLs and generic embeds without a Shorts identifier may escape detection.

### Instagram Reels

Set **Reels** to **Block** and **Whole site** to **No limit** for unlimited access to other posts. Choose **Daily timer** for **Whole site** to time the rest of Instagram. Reel rules apply on Reel pages, profile Reels tabs and identifiable clips in feeds. With a block in effect, the extension collapses identifiable Reel cards in feeds, recommendations and mixed profile grids, including still thumbnails and items loaded while scrolling. Ordinary photos, posts and text links remain available. A break from a timer or turning off the rule restores the cards.

Detection uses a thumbnail or player's own Reel link, the post's timestamp link or explicit media metadata. If the player can be identified but the whole post is ambiguous or has recognizable comment controls, only the player gets a cover. Hidden players are paused, including in background tabs. Direct Reel links still show the full block screen. Detection skips direct messages and never reads caption or message text. Unmarked clips and unfamiliar layouts can escape detection.

### Playback and controls

Short-video-only timers count a visible clip or its background playback.

When time runs out, the extension pauses players and covers pages in scope. Embedded players show a smaller notice so the surrounding page remains usable. Select **Open Touch Grass!** to manage the limit. On a covered Reel in your feed, select the green **TOUCH GRASS!** badge. With a local desktop connection, both actions open the app’s main window. If that window is unavailable or the extension uses another mode, they open extension settings. When the block lifts, press play to resume media.

The extension checks for changes roughly every two seconds while a page is focused, media is playing or a block notice is visible. Updates from another device can take one polling interval to appear. If a linked host becomes unreachable, the extension blocks pages covered by the last known rules until it reconnects or you explicitly disconnect. Older hosts without service rules only meter YouTube playback.

## Data and access

- Standalone mode stores its timers in the browser profile and contacts no host. Linked mode sends a random profile ID, browser and OS name, and a shared activity flag. When an active site has its own timer, the extension also sends its service identifier (`youtube`, `instagram` or `tiktok`) so the host can charge that timer. Titles, URLs, post content and browsing history stay private.
- The connection key is saved in local extension storage. Never share it or include it in screenshots. Automatic linking accepts messages only from the top-level local dashboard on port 38765. Remote HTTPS access is requested for the chosen host during manual setup.
- YouTube, Instagram and TikTok site access and scripting let the extension monitor existing tabs and new players. Upgrading from 0.1 may require accepting the additional site permissions. This is a voluntary limit. Other profiles and apps require their own setup.

## Tests

Run the unit tests from the project root with Node.js 22 or newer.

```sh
node --test extension/tests/*.test.mjs
```

The browser test launches an isolated Chromium profile and local synthetic video fixtures. Its disposable extension bundle uses a random local port, so a running desktop host stays untouched. A mock host checks the native window requests and the manual web editor link, including responses from older and headless hosts. The unit tests check Firefox manifest parity and mock Firefox APIs. The tests do not launch desktop or Android Firefox.

```sh
npm install --no-save playwright
npx playwright install chromium --no-shell
node extension/tests/browser.cjs
```

The test exercises standalone blocking without server requests, saving settings, local and shared pauses, linking, disconnecting, invalid keys, background playback, tab aggregation, independent permanent blocks during breaks, combined timers, mixed feeds, single-page navigation, all four languages, permanent mode, delayed checks, server failure, recovery and an embed. It also checks Shorts layout, dynamically loaded cards, channel tabs, ordinary results and restoration after a rule change. Player pages are local fixtures. It opens no social media accounts.

For the full desktop integration test, start the Rust host with `--headless` and set `TEMPO_HOME` to an empty temporary directory before launch. Run `node extension/tests/host.cjs` in another terminal. It links Chromium through the real dashboard, exhausts the shared limit, checks pause and cancellation, and simulates a phone exhausting the budget. This test modifies usage and returns the limit to 3,600 seconds. Use a disposable host.
