const SAMPLE_RATE = 8000;

/**
 * A quiet, gently pulsing tone standing in for a call recording until a telephony vendor provides real
 * audio. 8 kHz mono 16-bit PCM WAV, capped at 15 s to keep responses small.
 */
export function mockRecordingWav(durationSec: number): Buffer {
  const seconds = Math.min(15, Math.max(1, Math.round(durationSec)));
  const samples = seconds * SAMPLE_RATE;
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24); buf.writeUInt32LE(SAMPLE_RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const t = i / SAMPLE_RATE;
    const envelope = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.8 * t);
    const fade = Math.min(1, t * 4, (seconds - t) * 4);
    buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 330 * t) * envelope * fade * 1600), 44 + i * 2);
  }
  return buf;
}
