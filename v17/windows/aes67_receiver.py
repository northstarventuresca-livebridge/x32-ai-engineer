"""Listen-only AES67 SAP/RTP receiver for the X32 AI Engineer.

This is a listen-only AES67 receive path, not a system-wide Windows audio driver.
It discovers AES67 SAP/SDP announcements, joins announced RTP multicast
groups, decodes L16/L24 PCM, and provides incremental per-channel audio to the
EQ dashboard. It never sends audio/control packets or changes X32/Dante routing.
"""
from __future__ import annotations

import array
import math
import os
import socket
import sys
import struct
import threading
import time
from collections import deque

SAP_GROUP = '239.255.255.255'
SAP_PORT = 9875
MAX_RING_SECONDS = 5


def parse_sdp(sdp: str, source_ip: str) -> dict | None:
    """Parse the audio fields needed to receive a common AES67 SDP stream."""
    lines = [line.strip() for line in sdp.replace('\r', '').split('\n') if line.strip()]
    info = next((x[2:] for x in lines if x.startswith('i=')), '')
    name = next((x.split(':', 1)[1] for x in lines if x.startswith('a=streamname:')), info)
    origin = next((x[2:].split() for x in lines if x.startswith('o=')), [])
    session_id = origin[1] if len(origin) > 1 else ''
    conn = next((x[2:] for x in lines if x.startswith('c=IN IP4 ')), '')
    group = conn.split()[2].split('/')[0] if conn else ''
    media = next((x[2:].split() for x in lines if x.startswith('m=audio ')), [])
    if not group or not media or len(media) < 4:
        return None
    try:
        port, payload_type = int(media[1]), int(media[3])
    except (ValueError, IndexError):
        return None
    rtpmap = next((x.split(':', 1)[1] for x in lines
                   if x.startswith('a=rtpmap:' + str(payload_type) + ' ')), '')
    fmt = rtpmap.partition(' ')[2].strip().split('/')
    if len(fmt) < 2 or fmt[0].upper() not in ('L16', 'L24'):
        return None
    try:
        rate = int(fmt[1]); channels = int(fmt[2]) if len(fmt) > 2 else 1
    except ValueError:
        return None
    if not (1 <= channels <= 8 and rate in (44100, 48000, 88200, 96000)
            and 1024 <= port <= 65535 and 0 <= payload_type <= 127
            and group.startswith('239.')):
        return None
    # Port confirmed in Dante Controller for this transmitter's four flows.
    if (source_ip == '192.168.1.147' and port == 5004 and
            group in {'239.69.248.135', '239.69.55.59', '239.69.75.246', '239.69.56.247'}):
        port = 15004
    return {'id': f'{source_ip}:{session_id}:{group}:{port}', 'name': name or 'AES67 stream',
            'sourceIp': source_ip, 'sessionId': session_id, 'group': group, 'port': port,
            'payloadType': payload_type, 'encoding': fmt[0].upper(), 'sampleRate': rate,
            'channels': channels, 'sdp': sdp}


class ChannelRing:
    def __init__(self, capacity: int):
        self.capacity = capacity
        self.data = array.array('h', [0]) * capacity
        self.total_samples = 0

    def extend(self, values):
        end = self.total_samples + len(values)
        values = values[-self.capacity:]
        offset = (end - len(values)) % self.capacity
        first = min(len(values), self.capacity - offset)
        self.data[offset:offset+first] = values[:first]
        self.data[:len(values)-first] = values[first:]
        self.total_samples = end

    def snapshot(self, count):
        return self.since(max(0, self.total_samples - count))[0]

    def since(self, cursor):
        end = self.total_samples
        oldest = max(0, end - self.capacity)
        start = min(end, max(oldest, int(cursor)))
        offset = start % self.capacity
        first = min(end-start, self.capacity-offset)
        return self.data[offset:offset+first] + self.data[:end-start-first], end, cursor < oldest


class AES67Receiver:
    def __init__(self, interface_ip: str | None = None):
        self.interface_ip = interface_ip or os.getenv('AES67_INTERFACE_IPV4', '0.0.0.0')
        self.lock = threading.RLock()
        self.running = True
        self.streams: dict[str, dict] = {}
        self.sockets: dict[str, socket.socket] = {}
        self.threads: list[threading.Thread] = []
        self.sap_socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
        self.sap_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            self.sap_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        except (AttributeError, OSError):
            pass
        self.sap_socket.bind(('', SAP_PORT))
        membership = socket.inet_aton(SAP_GROUP) + socket.inet_aton(self.interface_ip)
        self.sap_socket.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, membership)
        self.sap_socket.settimeout(0.5)
        thread = threading.Thread(target=self._sap_loop, daemon=True, name='AES67-SAP')
        thread.start(); self.threads.append(thread)

    def _sap_loop(self):
        while self.running:
            try:
                packet, sender = self.sap_socket.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                if self.running: time.sleep(.2)
                continue
            if len(packet) < 8 or (packet[0] >> 5) != 1:
                continue
            auth_words = packet[1]
            offset = 8 + auth_words * 4
            msg_id_hash = int.from_bytes(packet[2:4], 'big')
            if msg_id_hash:
                end = packet.find(b'\0', offset)
                if end < 0: continue
                offset = end + 1
            # SAP payload type is MIME for SDP (application/sdp), usually
            # preceded by an optional content-type string terminated by NUL.
            body = packet[offset:]
            if b'application/sdp\0' in body:
                body = body.split(b'application/sdp\0', 1)[1]
            elif body.startswith(b'application/sdp'):
                body = body[len(b'application/sdp'):].lstrip(b'\0')
            sdp = body.decode('utf-8', 'replace').strip('\0\r\n ')
            desc = parse_sdp(sdp, sender[0])
            if not desc:
                continue
            self._add_stream(desc)

    def _add_stream(self, desc: dict):
        with self.lock:
            existing = self.streams.get(desc['id'])
            if existing:
                existing['lastAnnouncement'] = time.time()
                return
            desc['lastAnnouncement'] = time.time()
            desc['packets'] = 0; desc['packetLoss'] = 0; desc['lastPacket'] = 0
            desc['lastSeq'] = None; desc['lastTimestamp'] = None
            desc['rings'] = [ChannelRing(desc['sampleRate'] * MAX_RING_SECONDS)
                             for _ in range(desc['channels'])]
            desc['levels'] = [{'peakDbfs': -120.0, 'rmsDbfs': -120.0} for _ in range(desc['channels'])]
            desc['error'] = None
            self.streams[desc['id']] = desc
        thread = threading.Thread(target=self._rtp_loop, args=(desc['id'],), daemon=True,
                                  name='AES67-RTP')
        thread.start(); self.threads.append(thread)

    def _remove_stream(self, key: str):
        with self.lock:
            sock = self.sockets.pop(key, None)
            self.streams.pop(key, None)
        if sock:
            try: sock.close()
            except OSError: pass

    def _rtp_loop(self, key: str):
        with self.lock:
            desc = self.streams.get(key)
        if not desc: return
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
        try:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try: sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
            except (AttributeError, OSError): pass
            sock.bind(('', desc['port']))
            mreq = socket.inet_aton(desc['group']) + socket.inet_aton(self.interface_ip)
            sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, mreq)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 * 1024 * 1024)
            sock.settimeout(0.5)
            with self.lock: self.sockets[key] = sock
            while self.running:
                try: packet, _ = sock.recvfrom(65535)
                except socket.timeout: continue
                except OSError: break
                self._consume_rtp(key, packet)
        except OSError as exc:
            with self.lock:
                if key in self.streams: self.streams[key]['error'] = str(exc)
        finally:
            try: sock.close()
            except OSError: pass
            with self.lock:
                if self.sockets.get(key) is sock: self.sockets.pop(key, None)

    @staticmethod
    def _dbfs(value: float) -> float:
        return max(-120.0, min(0.0, 20 * math.log10(max(value, 1e-6))))

    def _consume_rtp(self, key: str, packet: bytes):
        if len(packet) < 12 or packet[0] >> 6 != 2: return
        csrc_count = packet[0] & 0x0f
        has_extension = bool(packet[0] & 0x10)
        has_padding = bool(packet[0] & 0x20)
        payload_type = packet[1] & 0x7f
        seq, timestamp = struct.unpack_from('>HI', packet, 2)
        pos = 12 + csrc_count * 4
        if has_extension:
            if len(packet) < pos + 4: return
            ext_words = struct.unpack_from('>H', packet, pos + 2)[0]
            pos += 4 + ext_words * 4
        end = len(packet) - (packet[-1] if has_padding and packet else 0)
        if pos >= end: return
        with self.lock:
            desc = self.streams.get(key)
            if not desc or payload_type != desc['payloadType']: return
            sample_width = 2 if desc['encoding'] == 'L16' else 3
            frame_width = sample_width * desc['channels']
            payload = packet[pos:end]
            payload = payload[:len(payload) - len(payload) % frame_width]
            if not payload: return
            if desc['lastSeq'] is not None:
                gap = (seq - desc['lastSeq'] - 1) & 0xffff
                if gap < 0x8000: desc['packetLoss'] += gap
            desc['lastSeq'] = seq; desc['lastTimestamp'] = timestamp
            desc['packets'] += 1; desc['lastPacket'] = time.time()
            nframes = len(payload) // frame_width
            for ch in range(desc['channels']):
                offset = ch * sample_width
                # Keep the high 16 bits of each signed network-order PCM word.
                packed = bytearray(nframes * 2)
                packed[0::2] = payload[offset::frame_width]
                packed[1::2] = payload[offset+1::frame_width]
                samples = array.array('h')
                samples.frombytes(packed)
                if sys.byteorder == 'little':
                    samples.byteswap()
                desc['rings'][ch].extend(samples)
                peak = max(-min(samples), max(samples)) / 32768
                rms = math.sqrt(sum(x*x for x in samples) / nframes) / 32768
                desc['levels'][ch] = {'peakDbfs': round(self._dbfs(peak), 1),
                                      'rmsDbfs': round(self._dbfs(rms), 1)}

    def status(self) -> dict:
        with self.lock:
            items = []
            for key, desc in self.streams.items():
                items.append({k: desc[k] for k in ('id','name','sourceIp','group','port',
                              'encoding','sampleRate','channels','packets','packetLoss',
                              'lastPacket','error')})
                items[-1]['levels'] = list(desc['levels'])
                items[-1]['sampleCursors'] = [ring.total_samples for ring in desc['rings']]
            return {'ok': True, 'interfaceIpv4': self.interface_ip, 'sapListening': True,
                    'streams': items, 'timestamp': time.time()}

    @staticmethod
    def _wav(samples: array.array, rate: int) -> bytes:
        raw = samples.tobytes()
        header = struct.pack('<4sI4s4sIHHIIHH4sI', b'RIFF', 36+len(raw), b'WAVE', b'fmt ',
                             16, 1, 1, rate, rate*2, 2, 16, b'data', len(raw))
        return header + raw

    def read_chunk_wav(self, stream_id: str, channel: int, cursor: int) -> tuple[bytes, int, bool]:
        """Read newly received PCM from a stream channel without replaying prior audio."""
        with self.lock:
            desc = self.streams.get(stream_id)
            if not desc: raise ValueError('AES67 stream not found')
            if not (0 <= channel < desc['channels']): raise ValueError('Invalid stream channel')
            samples, next_cursor, overrun = desc['rings'][channel].since(cursor)
            rate = desc['sampleRate']
        return self._wav(samples, rate), next_cursor, overrun

    def capture_wav(self, stream_id: str, channel: int, seconds: float) -> bytes:
        if not (0.25 <= seconds <= 5.0): raise ValueError('Capture length must be 0.25–5 seconds')
        with self.lock:
            desc = self.streams.get(stream_id)
            if not desc: raise ValueError('AES67 stream not found')
            if not (0 <= channel < desc['channels']): raise ValueError('Invalid stream channel')
            rate = desc['sampleRate']
            samples = desc['rings'][channel].snapshot(round(rate * seconds))
        return self._wav(samples, rate)

    def close(self):
        self.running = False
        try: self.sap_socket.close()
        except OSError: pass
        with self.lock: sockets = list(self.sockets.values())
        for sock in sockets:
            try: sock.close()
            except OSError: pass
