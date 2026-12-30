# Tempo for YouTube

This Manifest V3 extension connects a Chrome or Edge profile on Windows or macOS to the [Tempo server](../README.md). Install it in every browser profile where you watch YouTube.

## Connect a browser

1. Start Tempo. If you downloaded an extension ZIP, extract it to a permanent folder.
2. Visit `chrome://extensions` in Chrome or `edge://extensions` in Edge. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Open the local Tempo dashboard in that browser. Select **+** beside the devices and use the browser connection button. For manual setup, click the Tempo toolbar icon, choose **Connect manually**, enter the server address and connection key, then select **Connect**. A remote server must use HTTPS. Grant access only to a server you trust.
4. Check for **Linked** in the extension settings. Start a video and confirm the browser appears in the dashboard. Reload any old tabs that still have an earlier version of the extension.

Use the toolbar icon to change servers or disconnect. A private window requires separate permission in your browser's extension settings.

## What counts

The extension monitors playback on YouTube, YouTube Music, Shorts and embedded players, including privacy-enhanced embeds. Background and muted playback count. Pausing, closing the player or navigating away ends the current session. Multiple playing tabs in one profile send one activity signal. Known thumbnail previews are excluded.

When time runs out, Tempo pauses the player. Select **Open Tempo** to pause the limit for 5, 15 or 30 minutes. For a local connection, this opens the desktop dashboard. For a remote connection, pause controls are in the extension settings. Once the notice disappears, press play again. Dismissing a notice leaves the limit in effect. Browsing, search and comments stay available.

The worker checks the server roughly every two seconds during playback and while a block notice is visible. A new play attempt can start briefly while the first check returns. If a linked server becomes unreachable, the player pauses after the failed check. An unlinked browser has no restrictions.

## Data and access

- The worker sends a random profile ID, browser and OS name, and a playing flag. It sends no video titles, URLs or browsing history.
- The connection key is saved in local extension storage. Never share it or include it in screenshots. Automatic linking accepts messages only from the top-level local dashboard on port 38765. Remote HTTPS access is requested for the chosen host during manual setup.
- YouTube site access and scripting let the extension monitor existing tabs and new players. This is a voluntary limit. Other profiles and apps require their own setup.

## Tests

Run the unit tests from the project root with Node.js 22 or newer.

```sh
node --test extension/tests/*.test.mjs
```

The browser test launches an isolated Chromium profile and local synthetic video fixtures. It needs a free loopback port 38765. Stop your local Tempo server before running it.

```sh
npm install --no-save playwright
npx playwright install chromium --no-shell
node extension/tests/browser.cjs
```

The test exercises linking, invalid keys, background playback, tab aggregation, a blocked Short, autoplay, limit pauses, server failure, recovery and a privacy-enhanced embed. It does not open a real YouTube account.

For the full desktop integration test, start the Rust host with `--headless` and set `TEMPO_HOME` to an empty temporary directory before launch. Run `node extension/tests/host.cjs` in another terminal. It links Chromium through the real dashboard, exhausts the shared limit, checks pause and cancellation, and simulates a phone exhausting the budget. This test modifies usage and returns the limit to 3,600 seconds. Use a disposable host.
