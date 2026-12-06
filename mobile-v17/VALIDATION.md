# Mobile controller verification — December 6, 2026

Passed:

- Signed JWT checks: issuer, audience, expiration and separate hashed user rooms.
- Relay SQL persistence: expired/invalid command rejection; offline commands not queued; repeated command IDs dispatched at most once; saved outcomes returned without replay; Apply confirmation required; interrupted operations reported as uncertain.
- Real Chrome browser with a simulated V17 desktop: the actual encoded bookmark URL runs under V17-style CSP and opens the companion window; independent phone channel notes and a multi-channel singing request reach the desktop; Apply requires explicit phone confirmation; only the expected one-use desktop prompt is accepted; the original confirmation function is restored; mixer verification text reaches the phone; Stop reaches the native handler; untrusted window messages are rejected; disconnecting leaves the desktop session alone.
- Live Cloudflare Access and Durable Object WebSockets: desktop and phone authenticate, join the same isolated room, exchange a snapshot and command acknowledgement, suppress duplicate delivery and reject expired commands.
- Live setup, bookmarklet and QR endpoints return the expected types and content behind Access.
- JavaScript syntax checks and reproducible asset build.

No real X32, AES67 stream, or user's live desktop session was connected during these tests. The operator's first desktop connection and live soundcheck remain to be verified. Temporary service-token authentication used in live relay testing is removed after verification.

The existing V17 worker source and all tracked V17 files remain unchanged.
