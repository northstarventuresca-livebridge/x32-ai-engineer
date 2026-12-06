# Separate mobile control for the running V17 desktop

Phone: https://x32-v17-mobile.globalconnectionschurch.workers.dev/

Desktop setup: https://x32-v17-mobile.globalconnectionschurch.workers.dev/setup

No existing V17 hosted code, bridge, local port, routing, settings or launcher is modified by installing this addition. The mobile controller does not capture phone audio or directly contact the X32.

## Connect

On the sound-room desktop, open the setup link and sign in with the existing church account. Drag **Connect V17 Mobile** onto Chrome's bookmarks bar (Ctrl+Shift+B). Return to the already-running V17 tab and click that bookmark. A small connection window opens; keep it and V17 open. On the phone, open the phone link and sign in with the same account. The phone can be added to the home screen through the browser menu.

The bookmark makes a temporary connection to that specific open V17 tab. There is no extension, installer, Python process, replacement bridge, or V17 restart. Closing the connection window disconnects remote control. The desktop continues normally, including any ongoing desktop-owned operation. Reloading the V17 tab removes the temporary connector; click the bookmark again to reconnect. If pop-ups are blocked, allow this one connection window.

## Controls

- Select the existing supported vocal channels, up to six at once.
- Edit independent optional concerns; blank notes retain the desktop's normal behavior.
- Run speaking/singing checks, live suggestions or explicitly confirmed automatic EQ.
- Read real desktop results, recording levels and status.
- Explicitly confirm Fast or Gradual Apply against a particular result. The original desktop routine still checks fresh readback, performs the operation and verifies the mixer.
- Stop through the existing desktop Stop handler.

Desktop room-microphone selection follows its current setting and is displayed read-only on the phone. Results use the existing history/audio saving. Existing history remains available in V17.

## Security and failure behavior

Cloudflare Access protects every mobile route and WebSocket. Signed JWT issuer, audience, expiry and signature are checked inside the Worker. Each user identity gets its own Durable Object room; only the same signed-in account can control its desktop.

No bridge key, API key, nonce, audio or arbitrary script is sent through the relay. Commands have UUIDs and expire after 15 seconds. The relay records each UUID before single dispatch. Commands are never queued while offline or replayed on reconnect; uncertain outcomes require checking desktop status. Expired sessions disconnect. Multiple desktop connectors are rejected.

The bookmark accepts messages only from its own connection window at the exact mobile origin. It calls the existing UI controls. An Apply references a specific current result card and requires explicit phone confirmation; the narrowly matched, one-use desktop confirmation grant is restored immediately afterward. Unrelated confirmation prompts retain their normal behavior.

Do not close or put the desktop to sleep while using the remote. A new phone controller does not undo mixer changes already made.

## Build and test

`python3 build.py` generates the static assets module. Install development dependencies with `npm install` and a test browser with `npx playwright install chromium`. `npm test` tests the relay with SQLite and the actual browser message bridge using simulated mixer/UI handlers. Node 24 or newer supplies the SQLite test adapter. Set `X32_TEST_CHROME` if using another installed Chrome binary. The test environment also supports the temporary dependency directory `/tmp/x32-mobile-test`.

Live verification tests authenticate with a temporary Access service token and exercise real deployed WebSocket routing; they never send commands to a real X32. The token and its temporary Access policy are removed afterward.
