X32 AI Engineer — AES67 direct-input prototype

This is a separate experimental folder based on the preserved Windows bridge.
It adds listen-only AES67 discovery and capture without replacing the known-good
bridge folder.

What it adds
- SAP/SDP discovery for AES67 stream announcements.
- RTP multicast capture for L16/L24 audio streams.
- Per-stream channel peak/RMS meters and short WAV playback.
- Local monitor page at http://127.0.0.1:8792/audio.

Limits
- Not yet tested with the Great Church X32, X-DANTE card, or Dante network.
- Channel indexes are not yet mapped to named X32 input channels.
- PTP clock synchronization and integration into the hosted AI EQ dashboard
  are not complete.
- For controlled setup testing only; do not rely on it during a live service.

Start
1. Extract all files in this folder together.
2. Use Python 3.10+ on the same Windows PC.
3. AES67 must be enabled and AES67 streams announced on the wired Dante network.
   This code does not change Dante Controller or X32 routing.
4. Run START-X32-ENGINEER.cmd. Enter the printed bridge key at
   http://127.0.0.1:8792/audio to view streams and play short captures.

Network adapter
Multicast joins use the Windows default adapter. If Dante is on a different
adapter, set AES67_INTERFACE_IPV4 to that adapter's IPv4 address before start.
Windows Firewall may need to allow Python to receive UDP multicast.

Read-only audio endpoints
GET /api/audio/status — discovered streams and channel signal levels.
GET /api/audio/capture.wav?stream=<id>&channel=<zero-based>&seconds=3 — mono WAV.
Both require the existing X-Bridge-Key header. The bridge stays bound to
127.0.0.1; existing EQ writes still use the existing approval controls.

This prototype receives audio only. It does not change console routing, EQ,
gain, clock settings, or send audio to the Dante network.
