# V17 validation — December 6, 2026

Passed automated checks:

- Exact deep comparison: an empty operator concern produces the same OpenAI analysis payload as the deployed V16 baseline.
- A nonempty concern reaches both the normal vocal prompt and focused EQ rescue prompt; the returned summary answers the concern.
- Existing vocal analysis, capture, multi-channel selection, manual apply and automatic apply functions retain their original logic. Windows bridge changes are limited to the separate frontend hostname and rollback folder.
- Signed Access JWT required; cross-origin history writes rejected.
- SQLite-backed D1 adapter: run creation, idempotent retries, late initial writes cannot replace completed results, per-run mixer event deduplication.
- Private direct/room/output recording retrieval and byte-exact WAV recovery.
- Mock R2 failure does not block a successful EQ response. Mock model failure still saves the captured recording.
- Real browser: dashboard renders without script errors; selected-channel notes remain independent and persist after reload; IndexedDB retains complete WAV data during an upload outage; reconnect drains the queue; history replay controls render.
- Live Cloudflare: signed service-token authentication, D1 run save, R2 upload, byte-exact private audio download and run retrieval.
- Live OpenAI smoke test using the user-configured V17 secret: HTTP 200, gpt-audio-1.5, JSON parsed, synthetic non-speech correctly rejected, no usable suggestions or mixer writes.
- Python compilation and JavaScript syntax checks passed.

No real X32/AES67 hardware was available in this environment. A real multi-singer soundcheck and real mixer write/readback remain to be tested by the operator. Synthetic model tests do not establish vocal EQ quality.

The original hosted worker was not deployed or modified. Temporary cloud verification credentials and the synthetic storage test were removed after verification.
