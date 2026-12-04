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

Great Church X32 scene review (2026-12-04)
- The supplied X32 scene routes Card Out 1–32 from User Out 1–32.
- User Out includes direct local inputs, AUX/output taps, one disabled slot, and duplicate sources. Therefore AES67 stream channel number cannot safely be assumed to equal the same-numbered X32 input channel.
- Several named X32 inputs are sourced from Dante Card In channels, but those Card In sources are not included in the scene's current User Out 1–32 assignments. The existing scene therefore does not expose every mixer input to the computer through the Dante transmit card.
- The X32 .scn file does not define Dante AES67 transmit-flow/channel numbering. A current Dante Controller preset/export is needed to associate discovered AES67 stream channels with Card Out channels. Do not change the live routing until that mapping is verified.

This confirms why the channel map needs to be derived from both the X32 scene and the active Dante AES67 transmit configuration. No user-specific channel names or scene contents are included in this public prototype.
Dante Controller preset review (2026-12-04)
- The supplied preset identifies the X32 expansion card as a 32-channel X-DANTE transmitter at 48 kHz / 24-bit.
- Its saved RTP interop_mode is "none". AES67 is therefore not enabled in this saved preset, and it contains no captured AES67 flow/channel-base mapping.
- The preset does preserve existing Dante subscriptions and transmitter labels, but those labels do not prove which AES67 stream channel carries each Card Out signal.
- The separate X32 console backup confirms Card Out is still patched to User Out 1–32. Existing X32 card-output routing must be mapped before assigning AES67 stream channels to named mixer channels.

No X32 or Dante settings were changed. AES67 receiver integration remains experimental and needs an authorized, controlled hardware check after the saved AES67 mode and flow map are confirmed.
