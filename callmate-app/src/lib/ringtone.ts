/**
 * Local ringback tone and connected chime for live outbound calls.
 * Plays only on the user's phone speaker before the remote party answers (or as a brief chime on
 * answer), completely independent of the cloud telephony leg so it never interferes with the AI.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';

const SAMPLE_RATE = 8000;
const isWeb = Platform.OS === 'web';
const isJest = () => typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

function encodeWav(samples: Int16Array, sampleRate = SAMPLE_RATE): Uint8Array {
  const dataLen = samples.length * 2;
  const buf = new Uint8Array(44 + dataLen);
  const view = new DataView(buf.buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i], true);
  }
  return buf;
}

/** Standard Indian/ITU double-ringback cadence: 0.4 s on, 0.2 s off, 0.4 s on, 2.0 s pause (3.0 s loop). */
export function buildRingbackWav(): Uint8Array {
  const totalSec = 3.0;
  const total = Math.floor(SAMPLE_RATE * totalSec);
  const pcm = new Int16Array(total);
  const fadeSamples = Math.floor(SAMPLE_RATE * 0.015);
  const amp = 0.22 * 32767;
  const fillBurst = (startSec: number, durSec: number) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const len = Math.floor(durSec * SAMPLE_RATE);
    for (let i = 0; i < len && start + i < total; i++) {
      const t = (start + i) / SAMPLE_RATE;
      const env = Math.min(1, i / fadeSamples, (len - 1 - i) / fadeSamples);
      const tone = 0.5 * (Math.sin(2 * Math.PI * 400 * t) + Math.sin(2 * Math.PI * 450 * t));
      pcm[start + i] = Math.round(tone * env * amp);
    }
  };
  fillBurst(0.0, 0.4);
  fillBurst(0.6, 0.4);
  return encodeWav(pcm);
}

/** Pleasant 2-note ascending chime (D5 -> A5, ~260 ms) signalling the other party picked up. */
export function buildConnectedChimeWav(): Uint8Array {
  const totalSec = 0.28;
  const total = Math.floor(SAMPLE_RATE * totalSec);
  const pcm = new Int16Array(total);
  const amp = 0.26 * 32767;
  const addNote = (startSec: number, durSec: number, freq: number) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const len = Math.floor(durSec * SAMPLE_RATE);
    for (let i = 0; i < len && start + i < total; i++) {
      const t = i / SAMPLE_RATE;
      const attack = Math.min(1, i / (SAMPLE_RATE * 0.01));
      const decay = Math.exp(-t * 14);
      pcm[start + i] = Math.max(-32767, Math.min(32767, pcm[start + i] + Math.round(Math.sin(2 * Math.PI * freq * t) * attack * decay * amp)));
    }
  };
  addNote(0.0, 0.13, 587.33);
  addNote(0.09, 0.19, 880);
  return encodeWav(pcm);
}

function bytesToUrl(bytes: Uint8Array, cacheName: string): string {
  if (isWeb) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return URL.createObjectURL(new Blob([copy], { type: 'audio/wav' }));
  }
  const file = new File(Paths.cache, cacheName);
  file.write(bytes);
  return file.uri;
}

/**
 * Plays a looping ringback tone while `ringing` is true, stops it immediately once connected or
 * ended, and plays a brief chime + haptic pulse when the recipient answers.
 */
export function useCallRingback(ringing: boolean, connected: boolean, ended: boolean): void {
  const webRing = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const nativeRing = useRef<AudioPlayer | null>(null);
  const wasRinging = useRef(false);

  const stopRing = () => {
    if (webRing.current) {
      try { webRing.current.audio.pause(); } catch { /* ignore */ }
      URL.revokeObjectURL(webRing.current.url);
      webRing.current = null;
    }
    if (nativeRing.current) {
      try { nativeRing.current.pause(); nativeRing.current.remove(); } catch { /* ignore */ }
      nativeRing.current = null;
    }
  };

  useEffect(() => {
    if (isJest()) return;
    if (!ringing || ended) {
      stopRing();
      return;
    }
    wasRinging.current = true;
    let cancelled = false;
    try {
      if (isWeb) {
        if (typeof Audio === 'undefined') return;
        const url = bytesToUrl(buildRingbackWav(), 'callmate-ringback.wav');
        const audio = new Audio(url);
        audio.loop = true;
        audio.volume = 0.7;
        webRing.current = { audio, url };
        void audio.play().catch(() => {});
      } else {
        void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).then(() => {
          if (cancelled) return;
          const uri = bytesToUrl(buildRingbackWav(), 'callmate-ringback.wav');
          const player = createAudioPlayer({ uri }, { updateInterval: 250 });
          player.loop = true;
          nativeRing.current = player;
          player.play();
        }).catch(() => {});
      }
    } catch {
      // Non-fatal if audio device is unavailable
    }
    return () => {
      cancelled = true;
      stopRing();
    };
  }, [ringing, ended]);

  useEffect(() => {
    if (!connected || ended || !wasRinging.current) return;
    wasRinging.current = false;
    if (isJest()) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    try {
      if (isWeb) {
        if (typeof Audio === 'undefined') return;
        const url = bytesToUrl(buildConnectedChimeWav(), 'callmate-chime.wav');
        const audio = new Audio(url);
        audio.onended = () => URL.revokeObjectURL(url);
        audio.onerror = () => URL.revokeObjectURL(url);
        void audio.play().catch(() => URL.revokeObjectURL(url));
      } else {
        void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).then(() => {
          const uri = bytesToUrl(buildConnectedChimeWav(), 'callmate-chime.wav');
          const player = createAudioPlayer({ uri }, { updateInterval: 100 });
          const sub = player.addListener('playbackStatusUpdate', (st: AudioStatus) => {
            if (st.didJustFinish || st.error) {
              sub.remove();
              try { player.remove(); } catch { /* ignore */ }
            }
          });
          player.play();
        }).catch(() => {});
      }
    } catch {
      // Non-fatal
    }
  }, [connected, ended]);
}
