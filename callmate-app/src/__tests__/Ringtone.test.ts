import { buildConnectedChimeWav, buildRingbackWav } from '@/lib/ringtone';

describe('ringtone WAV generators', () => {
  it('generates a valid 3-second PCM WAV ringback tone with non-zero signal', () => {
    const wav = buildRingbackWav();
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(wav.length).toBe(44 + 8000 * 3 * 2);
    const hasSignal = wav.slice(44, 44 + 400).some(b => b !== 0);
    expect(hasSignal).toBe(true);
  });

  it('generates a valid PCM WAV connected chime', () => {
    const wav = buildConnectedChimeWav();
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(wav.length).toBeGreaterThan(44 + 1000);
    const hasSignal = wav.slice(44, 44 + 400).some(b => b !== 0);
    expect(hasSignal).toBe(true);
  });
});
