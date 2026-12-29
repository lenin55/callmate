/**
 * Font loading + script-aware family selection.
 * The prototype relies on the browser's CSS fallback chain (Sora/Inter → Noto Sans <script>). RN has no
 * fallback chain, so `familyFor` picks the Noto family per script run, using the same weight matching
 * a browser does against the weights the prototype loads (Tamil/Devanagari 400+600, others 500+600).
 */
import { Platform } from 'react-native';
import { Sora_500Medium } from '@expo-google-fonts/sora/500Medium';
import { Sora_600SemiBold } from '@expo-google-fonts/sora/600SemiBold';
import { Sora_700Bold } from '@expo-google-fonts/sora/700Bold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';
import { NotoSansTamil_400Regular } from '@expo-google-fonts/noto-sans-tamil/400Regular';
import { NotoSansTamil_600SemiBold } from '@expo-google-fonts/noto-sans-tamil/600SemiBold';
import { NotoSansDevanagari_400Regular } from '@expo-google-fonts/noto-sans-devanagari/400Regular';
import { NotoSansDevanagari_600SemiBold } from '@expo-google-fonts/noto-sans-devanagari/600SemiBold';
import { NotoSansTelugu_500Medium } from '@expo-google-fonts/noto-sans-telugu/500Medium';
import { NotoSansTelugu_600SemiBold } from '@expo-google-fonts/noto-sans-telugu/600SemiBold';
import { NotoSansMalayalam_500Medium } from '@expo-google-fonts/noto-sans-malayalam/500Medium';
import { NotoSansMalayalam_600SemiBold } from '@expo-google-fonts/noto-sans-malayalam/600SemiBold';
import { NotoSansKannada_500Medium } from '@expo-google-fonts/noto-sans-kannada/500Medium';
import { NotoSansKannada_600SemiBold } from '@expo-google-fonts/noto-sans-kannada/600SemiBold';
import { NotoSansBengali_500Medium } from '@expo-google-fonts/noto-sans-bengali/500Medium';
import { NotoSansBengali_600SemiBold } from '@expo-google-fonts/noto-sans-bengali/600SemiBold';

export const FONT_ASSETS = {
  Sora_500Medium, Sora_600SemiBold, Sora_700Bold,
  Inter_400Regular, Inter_500Medium, Inter_600SemiBold,
  JetBrainsMono_500Medium,
  NotoSansTamil_400Regular, NotoSansTamil_600SemiBold,
  NotoSansDevanagari_400Regular, NotoSansDevanagari_600SemiBold,
  NotoSansTelugu_500Medium, NotoSansTelugu_600SemiBold,
  NotoSansMalayalam_500Medium, NotoSansMalayalam_600SemiBold,
  NotoSansKannada_500Medium, NotoSansKannada_600SemiBold,
  NotoSansBengali_500Medium, NotoSansBengali_600SemiBold,
};

export type FontRole = 'display' | 'body' | 'mono';
export type Weight = 400 | 500 | 600 | 700;
export type Script = 'latin' | 'tamil' | 'devanagari' | 'telugu' | 'malayalam' | 'kannada' | 'bengali';

const LATIN: Record<FontRole, Partial<Record<Weight, string>>> = {
  display: { 500: 'Sora_500Medium', 600: 'Sora_600SemiBold', 700: 'Sora_700Bold' },
  // The prototype loads Inter 400–600 only, so its bold text (700) renders as 600; match that.
  body: { 400: 'Inter_400Regular', 500: 'Inter_500Medium', 600: 'Inter_600SemiBold' },
  mono: { 500: 'JetBrainsMono_500Medium' },
};

const NOTO: Record<Exclude<Script, 'latin'>, Partial<Record<Weight, string>>> = {
  tamil: { 400: 'NotoSansTamil_400Regular', 600: 'NotoSansTamil_600SemiBold' },
  devanagari: { 400: 'NotoSansDevanagari_400Regular', 600: 'NotoSansDevanagari_600SemiBold' },
  telugu: { 500: 'NotoSansTelugu_500Medium', 600: 'NotoSansTelugu_600SemiBold' },
  malayalam: { 500: 'NotoSansMalayalam_500Medium', 600: 'NotoSansMalayalam_600SemiBold' },
  kannada: { 500: 'NotoSansKannada_500Medium', 600: 'NotoSansKannada_600SemiBold' },
  bengali: { 500: 'NotoSansBengali_500Medium', 600: 'NotoSansBengali_600SemiBold' },
};

/** CSS font matching (CSS Fonts 4 §5.2) against the weights we actually have. */
export function matchWeight(want: Weight, have: Weight[]): Weight {
  if (have.includes(want)) return want;
  const sorted = [...have].sort((a, b) => a - b);
  if (want >= 400 && want <= 500) {
    const up = sorted.find(w => w > want && w <= 500);
    if (up) return up;
    const down = [...sorted].reverse().find(w => w < want);
    if (down) return down;
    return sorted.find(w => w > want) ?? sorted[0];
  }
  if (want < 400) return ([...sorted].reverse().find(w => w < want) ?? sorted[0]);
  return sorted.find(w => w > want) ?? sorted[sorted.length - 1];
}

const pick = (table: Partial<Record<Weight, string>>, w: Weight) =>
  table[matchWeight(w, Object.keys(table).map(Number) as Weight[])]!;

export function familyFor(role: FontRole, weight: Weight, script: Script = 'latin'): string {
  if (script === 'latin') return pick(LATIN[role], role === 'mono' ? 500 : weight);
  return pick(NOTO[script], weight);
}

const RANGES: [number, number, Script][] = [
  [0x0900, 0x097f, 'devanagari'], [0xa8e0, 0xa8ff, 'devanagari'],
  [0x0980, 0x09ff, 'bengali'],
  [0x0b80, 0x0bff, 'tamil'],
  [0x0c00, 0x0c7f, 'telugu'],
  [0x0c80, 0x0cff, 'kannada'],
  [0x0d00, 0x0d7f, 'malayalam'],
];

export function scriptOf(cp: number): Script | null {
  for (const [a, b, s] of RANGES) if (cp >= a && cp <= b) return s;
  // Latin letters set the run back to latin; digits, spaces and punctuation stay with the current run.
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f)) return 'latin';
  return null;
}

export interface Run { text: string; script: Script }

/** Split text into runs of one script. Neutral characters (spaces, digits, punctuation, ₹, ZWJ) join the run they sit in. */
export function scriptRuns(text: string): Run[] {
  const runs: Run[] = [];
  let cur: Run | null = null;
  let pending = '';
  for (const ch of text) {
    const s = scriptOf(ch.codePointAt(0)!);
    if (s === null) { if (cur) cur.text += ch; else pending += ch; continue; }
    if (!cur) { cur = { text: pending + ch, script: s }; pending = ''; runs.push(cur); continue; }
    if (s === cur.script) cur.text += ch;
    else { cur = { text: ch, script: s }; runs.push(cur); }
  }
  if (!runs.length) return [{ text: pending, script: 'latin' }];
  return runs;
}

/** On web the browser can fall back per glyph, so give it the whole stack (what the prototype does). */
export function webStack(role: FontRole, weight: Weight): string {
  const latin = familyFor(role, weight);
  const noto = (Object.keys(NOTO) as (keyof typeof NOTO)[]).map(s => familyFor('body', weight, s));
  return [latin, ...noto, 'ui-sans-serif', 'system-ui', 'sans-serif'].join(', ');
}

export const isWeb = Platform.OS === 'web';
