# Touch Grass! browser extension

Touch Grass! limits YouTube, Instagram and TikTok on the web. By default, they share one daily hour in this browser profile. **No desktop app, account or server is required.** Install the extension in each profile where you want limits.

## Chrome, Edge and compatible Chromium browsers

1. Extract `TouchGrass-Extension.zip` to a permanent folder. If using the source checkout, use the `extension` folder.
2. Visit `chrome://extensions` in Chrome or `edge://extensions` in Edge. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Click the **Touch Grass!** toolbar icon. Under **Website limits**, choose your daily minutes or **∞ Always block**. Expand **Choose sites**, set a rule for each site and click **Save limits**.
4. Open a selected site. The timer counts eligible activity, even offline. Use the extension settings to pause for 5, 15 or 30 minutes or end a pause early.

Time resets at local midnight. Settings, time spent and the pause deadline survive browser restarts. Changing a limit preserves today's usage. Removing the extension removes its local data. Private windows require separate permission in the browser's extension settings.

Other Chromium browsers need support for unpacked Manifest V3 extensions and site access. The extension recognizes Brave, Opera, Vivaldi and Yandex Browser when their browser identifiers are available. A browser that reports itself as Chrome may be labeled Chrome. Browser detection alone does not guarantee support for extensions.

## Firefox desktop and Android preview

`TouchGrass-Firefox.zip` is an **unsigned developer preview** targeting Firefox 140 or newer on desktop and Android. It shares the same website rules, scripts and permissions with the Chromium package. It uses a Firefox background event page.

- **Desktop** — Open `about:debugging`, select **This Firefox**, choose **Load Temporary Add-on** and select `TouchGrass-Firefox.zip`. Grant access to the relevant sites and reload open tabs. [Temporary installation](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) ends when you restart Firefox or remove the add-on.
- **Android** — The ZIP is intended for [testing with Mozilla’s developer tools](https://extensionworkshop.com/documentation/develop/developing-extensions-for-firefox-for-android/). Firefox for Android has additional limitations around Manifest V3 site permissions. The archive is not a one-tap Android installer. It affects websites open in Firefox only.
- **Distribution** — Normal installation in Firefox release builds requires [Mozilla signing](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/). This preview has no signature or store listing. Before submitting it to Mozilla, review the optional sync feature against [Firefox data collection and consent requirements](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) and implement the applicable declarations and consent flow.

To package the Firefox preview from source, copy the extension’s runtime files, replace the top-level `manifest.json` with `tests/firefox-manifest.json` in the copy, then zip the contents with `manifest.json` at the root. Keep the JavaScript modules, both style sheets, HTML and icons. Exclude the `tests` folder.

## Optional sync across devices

1. Start the [desktop host](../README.md). Select **Sync with other devices** in extension settings, then **Open dashboard**. Link the browser from the dashboard's device controls. For a remote server, enter the HTTPS address and key in extension settings and select **Connect**.
2. Check for **Linked**. While connected, the host controls limits and rules. Open a covered site and confirm the browser appears in the dashboard. The host must stay reachable.
3. To return to the standalone timer, click **Disconnect this browser**. Your saved local rules and remaining time for the day return. Local usage is kept separate and is never uploaded or merged.

For an unpacked upgrade, replace the files in the same folder and click **Reload** on the extension card in Chrome or Edge. Refresh any YouTube or Instagram tabs that were already open. Existing linked profiles keep their connection. The language selector supports English, Russian, German and Spanish. Linking the desktop dashboard also applies its language.

## What counts

Choose which sites share the budget in extension settings or the linked dashboard. Changes apply to open tabs. The global **∞ Always block** mode keeps selected sites and sections blocked across midnight. You can still take a 5, 15 or 30 minute break from this mode.

In standalone mode, **Choose sites** shows icons for sites with a timer or a block. Click the row or focus it and press Enter to edit all three sites, including those set to **No limit**. The note below each menu explains what happens during a break or when time is up. Select **Save limits** to apply your changes. Existing timer settings and separate short-video switches from earlier releases appear as a single equivalent choice.

| YouTube | Instagram | Effect |
| --- | --- | --- |
| No limit | No limit | Everything stays available without using time. |
| Block only Shorts | Block only Reels | Short videos stay blocked even during breaks. The rest of the site is unlimited. |
| Time entire site | Time entire site | The whole site uses the shared timer. YouTube Music counts too. |
| Timer without Shorts | Timer without Reels | Short videos stay blocked even during breaks. The rest of the site uses the timer. |
| Time only Shorts | Time only Reels | Short videos use the timer. The rest of the site is unlimited. |
| Always block site | Always block site | The whole site stays blocked, even during breaks. |

TikTok offers **No limit**, **Time entire site** and **Always block site**. Covered pages and blocked players alone never consume time. A mixed feed still counts as ordinary browsing when the site uses the timer.

Within the selected scope, a focused, visible page counts even when the player is paused. Switching tabs or windows stops that charge unless media keeps playing. Muted and background playback count. Several active tabs in one browser profile share one activity signal. An embedded player counts only during playback, including YouTube privacy-enhanced embeds.

### YouTube Shorts

To hide Shorts while keeping ordinary YouTube videos available, choose **Block only Shorts** and select **Save limits**. Choose **Timer without Shorts** if regular browsing and playback should use the daily timer.

When Shorts are blocked, the extension collapses identifiable Shorts shelves, search results, recommendations, sidebar entries and channel tabs. It also checks items loaded while scrolling. Mixed shelves keep their regular videos, channels and playlists. Links inside descriptions and comments remain visible. Opening a direct `/shorts/…` link still stops playback and shows the block screen.

Turning off the block restores the hidden items in the current page. A break restores them only for a timer-based restriction. YouTube changes its layout periodically. Unmarked clips, regular watch URLs and generic embeds without a Shorts identifier may escape detection.

### Instagram Reels

Choose **Block only Reels** for unlimited access to other posts or **Timer without Reels** to time the rest of Instagram. Reel rules apply on Reel pages, profile Reels tabs and identifiable clips in feeds. With a block in effect, the extension collapses identifiable Reel cards in feeds, recommendations and mixed profile grids, including still thumbnails and items loaded while scrolling. Ordinary photos, posts and text links remain available. A break from a timer or turning off the rule restores the cards.

Detection uses a thumbnail or player's own Reel link, the post's timestamp link or explicit media metadata. If the player can be identified but the whole post is ambiguous or has recognizable comment controls, only the player gets a cover. Hidden players are paused, including in background tabs. Direct Reel links still show the full block screen. Detection skips direct messages and never reads caption or message text. Unmarked clips and unfamiliar layouts can escape detection.

### Playback and controls

Short-video-only timers count a visible clip or its background playback.

When time runs out, the extension pauses players and covers pages in scope. Embedded players show a smaller notice so the surrounding page remains usable. Select **Open Touch Grass!** to manage the limit. On a covered Reel in your feed, select the green **TOUCH GRASS!** badge. Both open extension controls or, when linked to the local desktop host, the dashboard. When the block lifts, press play to resume media.

The extension checks for changes roughly every two seconds while a page is focused, media is playing or a block notice is visible. Updates from another device can take one polling interval to appear. If a linked host becomes unreachable, the extension blocks pages covered by the last known rules until it reconnects or you explicitly disconnect. Older hosts without service rules only meter YouTube playback.

## Data and access

- Standalone mode stores its timer in the browser profile and contacts no host. Linked mode sends a random profile ID, browser and OS name, and an activity flag. It sends no service names, titles, URLs, post content or browsing history.
- The connection key is saved in local extension storage. Never share it or include it in screenshots. Automatic linking accepts messages only from the top-level local dashboard on port 38765. Remote HTTPS access is requested for the chosen host during manual setup.
- YouTube, Instagram and TikTok site access and scripting let the extension monitor existing tabs and new players. Upgrading from 0.1 may require accepting the additional site permissions. This is a voluntary limit. Other profiles and apps require their own setup.

## Tests

Run the unit tests from the project root with Node.js 22 or newer.

```sh
node --test extension/tests/*.test.mjs
```

The browser test launches an isolated Chromium profile and local synthetic video fixtures. Its disposable extension bundle uses a random local port, so a running desktop host stays untouched. The unit tests check Firefox manifest parity and mock Firefox APIs. The tests do not launch desktop or Android Firefox.

```sh
npm install --no-save playwright
npx playwright install chromium --no-shell
node extension/tests/browser.cjs
```

The test exercises standalone blocking without server requests, saving settings, local and shared pauses, linking, disconnecting, invalid keys, background playback, tab aggregation, independent permanent blocks during breaks, combined timers, mixed feeds, single-page navigation, all four languages, permanent mode, delayed checks, server failure, recovery and an embed. It also checks Shorts layout, dynamically loaded cards, channel tabs, ordinary results and restoration after a rule change. Player pages are local fixtures. It opens no social media accounts.

For the full desktop integration test, start the Rust host with `--headless` and set `TEMPO_HOME` to an empty temporary directory before launch. Run `node extension/tests/host.cjs` in another terminal. It links Chromium through the real dashboard, exhausts the shared limit, checks pause and cancellation, and simulates a phone exhausting the budget. This test modifies usage and returns the limit to 3,600 seconds. Use a disposable host.
