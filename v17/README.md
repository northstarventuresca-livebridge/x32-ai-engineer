# X32 AI Engineer V17

Separate preview: https://x32-ai-engineer-v17.globalconnectionschurch.workers.dev/

The existing church worker, current Windows folder and existing rollback files are not changed.

## What is added

- Optional per-channel concern above each selected name. Empty notes preserve the original vocal model prompt and all selection/capture/apply logic. Notes persist in this browser; each run takes a snapshot so another singer's note cannot be used by mistake.
- Normal full EQ/dynamics analysis with additional attention to the stated concern. The model must say whether the concern is heard, not heard or unclear in its summary, without assuming it is correct.
- Every EQ request is recorded, including failed/inconclusive requests, settings-only reviews, and repeated live passes. Each pass has a shared group ID and independent per-channel run IDs.
- Private D1 history and R2 recordings for each actual supplied source: direct, room and candidate output. Settings-only checks have no fabricated audio.
- Before settings, analysis output and quality metrics are retained. Apply events include requested EQ/dynamics and Windows-reported verification/readback. The cloud does not independently verify mixer hardware.
- IndexedDB outbox retains unsaved audio/results in the browser and retries while the page is open, on reconnect, or when reopened. It never automatically reruns the model or sends mixer writes. Browser data deletion removes unsynced recordings. A pending-recordings export is available.
- Expand Recording history to replay audio and download a run's analysis JSON. This is a private app, not a ChatGPT connector; export a record/audio or use an authorized integration for later assistant review.

## Windows

Extract the complete `X32-AI-Engineer-V17.zip` into its own folder. Close the existing bridge before starting V17. The launcher and loopback port remain the same; only the allowed dashboard hostname and rollback folder differ. V17 rollback files live under `Documents/X32-AI-Engineer-V17`.

For rollback close V17 and reopen the existing launcher. Applied mixer settings persist until deliberately changed/restored. Do not run two versions together.

## Deployment

The worker has its own Access application with the same church-admin allow rule, its own KV, D1, R2 and audience verification. Audio is served only through authenticated history routes, with no public bucket.

The new isolated worker needs its own `OPENAI_API_KEY` encrypted secret. The old worker's encrypted value cannot be read or copied using the API. Set it in Cloudflare's V17 worker Variables and Secrets settings. Never commit keys to Git or include them in ZIPs.

`python3 build.py` reconstructs `worker.mjs` and `dashboard.html` from the captured, untouched baseline and the narrow version additions. The baseline snapshot contains no API credentials.

Tests use simulated voice/model/mixer responses; a live soundcheck is required to verify the real X32/AES67 setup. No test writes to the church mixer.
