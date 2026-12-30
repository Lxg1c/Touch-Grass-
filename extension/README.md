# Touch Grass! browser extension

This Manifest V3 extension connects Chrome and Edge on Windows and macOS to [Touch Grass!](../README.md). Install it in each browser profile where you want YouTube, Instagram or TikTok to share your daily limit.

## Connect a browser

1. Start **Touch Grass!** and extract the extension ZIP to a permanent folder.
2. Visit `chrome://extensions` in Chrome or `edge://extensions` in Edge. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Open the local dashboard in that browser. Select **+** beside the devices, then **Link this browser**. For manual setup, click the **Touch Grass!** toolbar icon. Under **Connect manually**, enter the server address and connection key, then select **Connect**. A remote server must use HTTPS. Grant access only to a server you trust.
4. Check for **Linked** and your remaining time in the extension settings. Open a site covered by the limit and confirm the browser appears in the dashboard. Reload any old tabs that still have an earlier version of the extension.

Click the toolbar icon to check your time, pause or resume the shared limit, switch servers or disconnect. A private window requires separate permission in your browser's extension settings.

## What counts

Choose which services share the budget in the dashboard. The extension applies changes to open tabs.

| Service | Entire service | Short videos only | Off |
| --- | --- | --- | --- |
| YouTube | YouTube and YouTube Music | Shorts pages under `/shorts` | Unrestricted |
| Instagram | All Instagram pages | Reels pages under `/reel`, `/reels` and profile Reels tabs | Unrestricted |
| TikTok | All TikTok pages | — | Unrestricted |

Within the selected scope, a focused, visible page counts even when the player is paused. Switching tabs or windows stops that charge unless media keeps playing. Muted and background playback count. Several active tabs in one browser profile share one activity signal. An embedded player counts only during playback, including YouTube privacy-enhanced embeds.

Short-video rules use the current route. For example, an ordinary YouTube watch page remains available with a Shorts-only rule. Videos inside an Instagram home feed stay outside a Reels-only rule.

When time runs out, the extension pauses players and covers pages in scope. Embedded players show a smaller notice so the surrounding page remains usable. Select **Open Touch Grass!** to pause the shared limit for 5, 15 or 30 minutes. This opens the desktop dashboard locally or the extension controls for a remote connection. When the block lifts, press play to resume media.

The extension checks for changes roughly every two seconds while a page is focused, media is playing or a block notice is visible. New activity can start briefly while a check returns. If a linked host becomes unreachable, the extension blocks pages covered by the last known rules until it reconnects. An unlinked browser has no restrictions. Older hosts without service rules only meter YouTube playback.

## Data and access

- The worker sends a random profile ID, browser and OS name, and an activity flag. It sends no service names, titles, URLs, post content or browsing history.
- The connection key is saved in local extension storage. Never share it or include it in screenshots. Automatic linking accepts messages only from the top-level local dashboard on port 38765. Remote HTTPS access is requested for the chosen host during manual setup.
- YouTube, Instagram and TikTok site access and scripting let the extension monitor existing tabs and new players. Upgrading from 0.1 may require accepting the additional site permissions. This is a voluntary limit. Other profiles and apps require their own setup.

## Tests

Run the unit tests from the project root with Node.js 22 or newer.

```sh
node --test extension/tests/*.test.mjs
```

The browser test launches an isolated Chromium profile and local synthetic video fixtures. Its disposable extension bundle uses a random local port, so a running desktop host stays untouched.

```sh
npm install --no-save playwright
npx playwright install chromium --no-shell
node extension/tests/browser.cjs
```

The test exercises linking, invalid keys, background playback, tab aggregation, whole-site and short-video rules, navigation inside a single page, autoplay, pauses, server failure, recovery and an embed. Player pages are local fixtures. It opens no social media accounts.

For the full desktop integration test, start the Rust host with `--headless` and set `TEMPO_HOME` to an empty temporary directory before launch. Run `node extension/tests/host.cjs` in another terminal. It links Chromium through the real dashboard, exhausts the shared limit, checks pause and cancellation, and simulates a phone exhausting the budget. This test modifies usage and returns the limit to 3,600 seconds. Use a disposable host.
