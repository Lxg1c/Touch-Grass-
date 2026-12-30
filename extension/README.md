# Touch Grass! browser extension

Touch Grass! runs in Chrome and Edge on Windows and macOS. By default, YouTube, Instagram and TikTok share one daily hour in this browser profile. **No desktop app, account or server is required.** Install it in each profile where you want limits.

## Start in this browser

1. Extract `TouchGrass-Extension.zip` to a permanent folder. If using the source checkout, use the `extension` folder.
2. Visit `chrome://extensions` in Chrome or `edge://extensions` in Edge. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Click the **Touch Grass!** toolbar icon. Under **Website limits**, choose your daily minutes or **∞ Always block**, set each site's scope, then select **Save limits**.
4. Open a selected site. The timer counts eligible activity, even offline. Use the extension settings to pause for 5, 15 or 30 minutes or end a pause early.

Time resets at local midnight. Settings, time spent and the pause deadline survive browser restarts. Changing a limit preserves today's usage. Removing the extension removes its local data. Private windows require separate permission in the browser's extension settings.

## Optional sync across devices

1. Start the [desktop host](../README.md). Select **Sync with other devices** in extension settings, then **Open dashboard**. Link the browser from the dashboard's device controls. For a remote server, enter the HTTPS address and key in extension settings and select **Connect**.
2. Check for **Linked**. While connected, the host controls limits and rules. Open a covered site and confirm the browser appears in the dashboard. The host must stay reachable.
3. To return to the standalone timer, click **Disconnect this browser**. Your saved local rules and remaining time for the day return. Local usage is kept separate and is never uploaded or merged.

Existing linked profiles keep their connection on upgrade. Open tabs may need reloading. The language selector supports English, Russian, German and Spanish. Linking the desktop dashboard also applies its language.

## What counts

Choose which sites share the budget in extension settings or the linked dashboard. Changes apply to open tabs. **Always block** displays **∞** and keeps selected sites and sections blocked across midnight. A 5, 15 or 30 minute pause still works.

| Service | Entire service | Short videos only | Off |
| --- | --- | --- | --- |
| YouTube | YouTube and YouTube Music | Shorts pages under `/shorts` | Unrestricted |
| Instagram | All Instagram pages | Reel pages, profile Reels tabs and identifiable Reels in the feed | Unrestricted |
| TikTok | All TikTok pages | — | Unrestricted |

Within the selected scope, a focused, visible page counts even when the player is paused. Switching tabs or windows stops that charge unless media keeps playing. Muted and background playback count. Several active tabs in one browser profile share one activity signal. An embedded player counts only during playback, including YouTube privacy-enhanced embeds.

An ordinary YouTube watch page remains available with a Shorts-only rule. In an Instagram feed, Reels-only mode uses a player's own Reel link, the post's timestamp link or explicit media metadata. It counts a visible Reel or its background playback, and covers just the player when blocked. Comments and other posts remain usable. Links in captions do not identify a Reel. Ambiguous or unmarked clips can go undetected, particularly if Instagram changes its markup. Feed detection skips direct messages and never reads caption or message text.

When time runs out, the extension pauses players and covers pages in scope. Embedded players show a smaller notice so the surrounding page remains usable. Select **Open Touch Grass!** to pause the limit. This opens extension controls or, when linked to the local desktop host, the dashboard. When the block lifts, press play to resume media.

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

The browser test launches an isolated Chromium profile and local synthetic video fixtures. Its disposable extension bundle uses a random local port, so a running desktop host stays untouched.

```sh
npm install --no-save playwright
npx playwright install chromium --no-shell
node extension/tests/browser.cjs
```

The test exercises standalone blocking without server requests, saving settings, local and shared pauses, linking, disconnecting, invalid keys, background playback, tab aggregation, whole-site and short-video rules, a mixed Instagram feed, single-page navigation, all four languages, permanent mode, delayed checks, server failure, recovery and an embed. Player pages are local fixtures. It opens no social media accounts.

For the full desktop integration test, start the Rust host with `--headless` and set `TEMPO_HOME` to an empty temporary directory before launch. Run `node extension/tests/host.cjs` in another terminal. It links Chromium through the real dashboard, exhausts the shared limit, checks pause and cancellation, and simulates a phone exhausting the budget. This test modifies usage and returns the limit to 3,600 seconds. Use a disposable host.
