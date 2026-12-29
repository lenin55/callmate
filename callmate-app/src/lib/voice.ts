/**
 * In-app live voice playback (Sarvam Bulbul v3 TTS) and microphone capture (Sarvam Saaras v3 STT).
 * Works on BOTH Web (HTML5 Audio / MediaRecorder) and Native Android & iOS (expo-audio + expo-file-system).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import {
  AudioModule, createAudioPlayer, getRecordingPermissionsAsync, RecordingPresets,
  requestRecordingPermissionsAsync, setAudioModeAsync,
  type AudioPlayer, type AudioStatus,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { LANG_IDS, type LangId, type ToneId } from '@callmate/shared';
import { API_URL } from './api/client';
import { synthesizeVoice, transcribeVoice } from './api/queries';
import { getToken } from './api/session';
import type { LiveItem } from './live';

type QueueItem = { text: string; language: LangId; voice?: string; tone?: ToneId; onDone?: () => void };

const ttsMemCache = new Map<string, string>();
let queue: QueueItem[] = [];
let playingWebAudio: HTMLAudioElement | null = null;
let playingNativePlayer: AudioPlayer | null = null;
let stopCurrentPlayback: (() => void) | null = null;
let isBusy = false;
let isMuted = false;
const voiceListeners = new Set<() => void>();

function notifyVoice(): void {
  voiceListeners.forEach(fn => fn());
}

export function isVoiceActive(): boolean {
  return !isMuted && (isBusy || queue.length > 0);
}

export function useIsVoiceActive(): boolean {
  return useSyncExternalStore(
    cb => {
      voiceListeners.add(cb);
      return () => { voiceListeners.delete(cb); };
    },
    isVoiceActive,
    () => false,
  );
}

const isWeb = Platform.OS === 'web';
const isJest = () => typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

export const isWebAudioSupported = (): boolean =>
  isWeb ? typeof window !== 'undefined' && typeof Audio !== 'undefined' : !isJest();

export const isMicSupported = (): boolean => {
  if (isJest()) return false;
  if (isWeb) {
    return typeof navigator !== 'undefined'
      && typeof navigator.mediaDevices?.getUserMedia === 'function'
      && typeof MediaRecorder !== 'undefined';
  }
  return true;
};

function base64ToBlobUrl(b64: string, mime = 'audio/wav'): string {
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const trip = (b0 << 16) | (b1 << 8) | b2;
    out += chars[(trip >> 18) & 63];
    out += chars[(trip >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(trip >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? chars[trip & 63] : '=';
  }
  return out;
}

async function fetchTtsBase64(item: QueueItem): Promise<string | null> {
  const key = `${item.language}|${item.voice ?? 'diya'}|${item.tone ?? 'business'}|${item.text}`;
  const cached = ttsMemCache.get(key);
  if (cached) return cached;
  try {
    const res = await synthesizeVoice({
      text: item.text,
      language: item.language,
      voice: item.voice,
      ...(item.tone ? { tone: item.tone } : {}),
    });
    if (res.audioBase64) {
      ttsMemCache.set(key, res.audioBase64);
      if (ttsMemCache.size > 100) {
        const oldest = ttsMemCache.keys().next().value;
        if (oldest) ttsMemCache.delete(oldest);
      }
      return res.audioBase64;
    }
  } catch {
    // Silent fallback if TTS is unavailable
  }
  return null;
}

async function playNativeTtsItem(item: QueueItem): Promise<void> {
  const token = getToken();
  const qs = new URLSearchParams({
    text: item.text.slice(0, 500),
    language: item.language,
    ...(item.voice ? { voice: item.voice } : {}),
    ...(item.tone ? { tone: item.tone } : {}),
  });
  const uri = `${API_URL}/v1/voice/tts.wav?${qs.toString()}`;
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  const player = createAudioPlayer(
    { uri, headers: token ? { Authorization: `Bearer ${token}` } : undefined },
    { updateInterval: 100, downloadFirst: true },
  );
  playingNativePlayer = player;

  await new Promise<void>(resolve => {
    let settled = false;
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(safetyTimer);
      sub?.remove();
      if (stopCurrentPlayback === done) stopCurrentPlayback = null;
      if (playingNativePlayer === player) playingNativePlayer = null;
      try { player.pause(); player.remove(); } catch { /* ignore */ }
      resolve();
    };
    stopCurrentPlayback = done;
    const sub = player.addListener('playbackStatusUpdate', (st: AudioStatus) => {
      if (st.didJustFinish || st.error) done();
    });
    safetyTimer = setTimeout(done, 25_000);
    player.play();
  });
}

async function drainQueue(): Promise<void> {
  if (isBusy || !isWebAudioSupported()) return;
  const next = queue.shift();
  if (!next) {
    notifyVoice();
    return;
  }
  if (isMuted) {
    next.onDone?.();
    notifyVoice();
    void drainQueue();
    return;
  }
  isBusy = true;
  notifyVoice();
  try {
    if (!isWeb) {
      await playNativeTtsItem(next).catch(() => {});
      next.onDone?.();
      return;
    }

    const b64 = await fetchTtsBase64(next);
    if (!b64 || isMuted) {
      next.onDone?.();
      return;
    }
    const url = base64ToBlobUrl(b64, 'audio/wav');
    const audio = new Audio(url);
    playingWebAudio = audio;
    await new Promise<void>(resolve => {
      const finish = () => {
        URL.revokeObjectURL(url);
        if (playingWebAudio === audio) playingWebAudio = null;
        resolve();
      };
      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    });
    next.onDone?.();
  } finally {
    isBusy = false;
    notifyVoice();
    void drainQueue();
  }
}

export function enqueueVoiceLine(item: QueueItem): void {
  if (!isWebAudioSupported() || !item.text.trim()) return;
  if (isWeb) void fetchTtsBase64(item);
  queue.push(item);
  notifyVoice();
  void drainQueue();
}

export function setVoiceMuted(muted: boolean): void {
  isMuted = muted;
  if (muted) {
    stopCurrentPlayback?.();
    if (playingWebAudio) {
      playingWebAudio.pause();
      playingWebAudio = null;
    }
    if (playingNativePlayer) {
      try { playingNativePlayer.pause(); playingNativePlayer.remove(); } catch { /* ignore */ }
      playingNativePlayer = null;
    }
  }
  notifyVoice();
}

export function stopVoiceQueue(): void {
  queue = [];
  stopCurrentPlayback?.();
  if (playingWebAudio) {
    playingWebAudio.pause();
    playingWebAudio = null;
  }
  if (playingNativePlayer) {
    try { playingNativePlayer.pause(); playingNativePlayer.remove(); } catch { /* ignore */ }
    playingNativePlayer = null;
  }
  isBusy = false;
  notifyVoice();
}

/** Plays completed transcript lines aloud sequentially during a live call or screening. */
export function useLiveVoicePlayback(
  items: LiveItem[],
  language: LangId,
  assistantVoice: string,
  enabled: boolean,
  ended: boolean,
  tone?: ToneId,
) {
  const spokenIds = useRef(new Set<string>());

  useEffect(() => {
    setVoiceMuted(!enabled);
  }, [enabled]);

  useEffect(() => () => { stopVoiceQueue(); }, []);

  useEffect(() => {
    if (!enabled || !isWebAudioSupported()) return;
    for (const it of items) {
      if (it.kind !== 'line' || !it.done || spokenIds.current.has(it.id)) continue;
      spokenIds.current.add(it.id);
      if (it.who === 'you') continue;
      const text = it.parts.join('').trim();
      if (!text) continue;
      enqueueVoiceLine({
        text,
        language,
        voice: it.who === 'cm' ? assistantVoice : 'them',
        tone: it.who === 'cm' ? tone : 'business',
      });
    }
    // Keep any already-queued lines playing when `ended` flips true so speech isn't cut off mid-call.
    void ended;
  }, [items, language, assistantVoice, enabled, ended, tone]);
}

export interface AuthAudioPlayer {
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

/** Fetches and plays an authenticated audio endpoint (e.g. `/v1/calls/:id/audio`). */
export async function playAuthAudio(
  path: string,
  opts: {
    onDuration?: (sec: number) => void;
    onProgress: (sec: number) => void;
    onEnd: () => void;
    onError: () => void;
  },
): Promise<AuthAudioPlayer | null> {
  if (!isWebAudioSupported()) {
    opts.onError();
    return null;
  }
  const token = getToken();

  if (!isWeb) {
    try {
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
      const player = createAudioPlayer(
        { uri: `${API_URL}${path}`, headers: token ? { Authorization: `Bearer ${token}` } : undefined },
        { updateInterval: 100, downloadFirst: true },
      );
      const sub = player.addListener('playbackStatusUpdate', (st: AudioStatus) => {
        if (st.duration > 0) opts.onDuration?.(st.duration);
        opts.onProgress(st.currentTime);
        if (st.didJustFinish) {
          sub.remove();
          try { player.remove(); } catch { /* ignore */ }
          opts.onEnd();
        } else if (st.error) {
          sub.remove();
          try { player.remove(); } catch { /* ignore */ }
          opts.onError();
        }
      });
      player.play();
      return {
        pause: () => player.pause(),
        resume: () => player.play(),
        stop: () => {
          sub.remove();
          try { player.pause(); player.remove(); } catch { /* ignore */ }
        },
      };
    } catch {
      opts.onError();
      return null;
    }
  }

  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      opts.onError();
      return null;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) opts.onDuration?.(audio.duration);
    };
    audio.ontimeupdate = () => opts.onProgress(audio.currentTime);
    audio.onended = () => {
      URL.revokeObjectURL(url);
      opts.onEnd();
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      opts.onError();
    };
    await audio.play();
    return {
      pause: () => audio.pause(),
      resume: () => void audio.play().catch(opts.onError),
      stop: () => {
        audio.pause();
        URL.revokeObjectURL(url);
      },
    };
  } catch {
    opts.onError();
    return null;
  }
}

export interface MicSession {
  stopAndTranscribe: (language?: LangId) => Promise<{ transcript: string; languageCode: string | null }>;
  cancel: () => void;
}

export interface MicCaptureOptions {
  /** Optional Callmate-styled rationale dialog shown before triggering the OS/Expo permission popup. */
  confirmPermission?: () => Promise<boolean>;
  /** Called when permission was permanently denied (`canAskAgain === false`). */
  onPermissionDenied?: () => void;
}

/** Ensures native recording permission is granted, showing Callmate's rationale dialog before the OS prompt. */
export async function ensureNativeMicPermission(opts?: MicCaptureOptions): Promise<boolean> {
  if (isWeb) return true;
  try {
    const existing = typeof getRecordingPermissionsAsync === 'function'
      ? await getRecordingPermissionsAsync()
      : null;
    if (existing?.granted) return true;
    if (existing && existing.canAskAgain === false) {
      opts?.onPermissionDenied?.();
      return false;
    }
    if (opts?.confirmPermission) {
      const ok = await opts.confirmPermission();
      if (!ok) return false;
    }
    const perm = await requestRecordingPermissionsAsync();
    if (perm.granted) return true;
    if (perm.canAskAgain === false) opts?.onPermissionDenied?.();
    return false;
  } catch {
    return false;
  }
}

const SPEECH_RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
  android: {
    outputFormat: 'mpeg4' as const,
    audioEncoder: 'aac' as const,
  },
  ios: {
    ...(RecordingPresets.HIGH_QUALITY?.ios ?? {}),
    outputFormat: 'aac ',
  },
};

/** Starts recording from the microphone (Web or Native Android/iOS) and transcribes with Sarvam Saaras v3 on stop. */
export async function startMicCapture(opts?: MicCaptureOptions): Promise<MicSession | null> {
  if (!isMicSupported()) return null;

  if (!isWeb) {
    try {
      const granted = await ensureNativeMicPermission(opts);
      if (!granted) return null;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      const recorder = new AudioModule.AudioRecorder(SPEECH_RECORDING_OPTIONS);
      await recorder.prepareToRecordAsync(SPEECH_RECORDING_OPTIONS);
      recorder.record();

      return {
        cancel: () => {
          void recorder.stop().catch(() => {});
          void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
        },
        stopAndTranscribe: async (language?: LangId) => {
          await recorder.stop();
          await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
          if (!recorder.uri) return { transcript: '', languageCode: null };
          const file = new File(recorder.uri);
          const audioBase64 = typeof file.base64 === 'function'
            ? await file.base64()
            : arrayBufferToBase64(await file.arrayBuffer());
          if (!audioBase64) return { transcript: '', languageCode: null };
          return transcribeVoice({
            audioBase64,
            ...(language ? { language } : {}),
            mimeType: 'audio/mp4',
          });
        },
      };
    } catch {
      return null;
    }
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.start();

    const cleanup = () => stream.getTracks().forEach(t => t.stop());

    return {
      cancel: () => {
        try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
        cleanup();
      },
      stopAndTranscribe: async (language?: LangId) => {
        const blob = await new Promise<Blob>(resolve => {
          recorder.onstop = () => {
            cleanup();
            resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
          };
          if (recorder.state !== 'inactive') recorder.stop();
          else {
            cleanup();
            resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
          }
        });
        if (!blob.size) return { transcript: '', languageCode: null };
        const audioBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read audio'));
          reader.readAsDataURL(blob);
        });
        return transcribeVoice({
          audioBase64,
          ...(language ? { language } : {}),
          mimeType: blob.type || 'audio/webm',
        });
      },
    };
  } catch {
    return null;
  }
}

/** Map a BCP-47 language code (e.g. 'hi-IN') to a supported LangId, or undefined. */
export function langFromBcp47(code?: string | null): LangId | undefined {
  if (!code) return undefined;
  const base = code.trim().toLowerCase().split(/[-_]/)[0];
  return (LANG_IDS as readonly string[]).includes(base) ? (base as LangId) : undefined;
}

export type DictationState = 'idle' | 'recording' | 'transcribing';

/** Shared tap-to-dictate mic hook for text inputs (New call goal, live Instruct, screening reply). */
export function useVoiceDictation(opts: {
  onTranscript: (text: string, language?: LangId) => void;
  onError?: (message: string) => void;
  confirmPermission?: () => Promise<boolean>;
  onPermissionDenied?: () => void;
}) {
  const [state, setState] = useState<DictationState>('idle');
  const micRef = useRef<MicSession | null>(null);
  const cbRef = useRef(opts);
  cbRef.current = opts;

  useEffect(() => () => { micRef.current?.cancel(); }, []);

  const cancel = useCallback(() => {
    micRef.current?.cancel();
    micRef.current = null;
    setState('idle');
  }, []);

  const toggle = useCallback(async () => {
    if (state === 'transcribing') return;
    if (state === 'recording' && micRef.current) {
      const session = micRef.current;
      micRef.current = null;
      setState('transcribing');
      try {
        const res = await session.stopAndTranscribe();
        const text = res.transcript.trim();
        if (text) cbRef.current.onTranscript(text, langFromBcp47(res.languageCode));
        else cbRef.current.onError?.('Didn’t catch that — try again or type it');
      } catch {
        cbRef.current.onError?.('Couldn’t transcribe right now — please type instead');
      } finally {
        setState('idle');
      }
      return;
    }
    let handledDeny = false;
    const session = await startMicCapture({
      confirmPermission: cbRef.current.confirmPermission,
      onPermissionDenied: () => {
        handledDeny = true;
        cbRef.current.onPermissionDenied?.();
      },
    });
    if (!session) {
      if (!handledDeny && !cbRef.current.confirmPermission) {
        cbRef.current.onError?.('Allow microphone access to dictate');
      }
      return;
    }
    micRef.current = session;
    setState('recording');
  }, [state]);

  return { state, supported: isMicSupported(), toggle, cancel };
}
