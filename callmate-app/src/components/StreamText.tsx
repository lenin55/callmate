/**
 * Word-by-word text (`stream()` in the prototype): each word fades in (`@keyframes wIn`, 280 ms; plus a
 * 3 px blur on web, which native Text can't do), with a blinking caret while it's still typing.
 * Words are laid out as wrapping inline boxes so each can animate on its own.
 */
import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { motion, streamParts } from '@callmate/shared';
import { isWeb } from '@/theme';
import { BLINK } from './ui';
import { CSS_EASE, ms, useMotionK } from '@/theme/motion';
import { Txt, type TxtProps } from './Txt';

const W_IN = isWeb
  ? { from: { opacity: 0, filter: 'blur(3px)' }, to: { opacity: 1, filter: 'blur(0px)' } }
  : { from: { opacity: 0 }, to: { opacity: 1 } };

export function StreamText({ parts, typing, txt, style, testID }: {
  parts: string[]; typing?: boolean; txt?: Omit<TxtProps, 'children'>; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const K = useMotionK();
  const words: string[] = [];
  // Fold whitespace into the preceding word so the wrap boxes carry their own spacing.
  for (const p of parts) {
    if (/^\s+$/.test(p)) { if (words.length) words[words.length - 1] += ' '; }
    else words.push(p);
  }
  const s = txt?.s ?? 15, lh = txt?.lh ?? 1.5;
  return (
    <View testID={testID} style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }, style]}>
      {words.map((w, i) => (
        <Animated.View key={i} testID="stream-word" style={{
          animationName: W_IN as never, animationDuration: ms(280 * K), animationTimingFunction: CSS_EASE, animationFillMode: 'both',
        }}>
          <Txt {...txt}>{w}</Txt>
        </Animated.View>
      ))}
      {typing ? (
        <Animated.View style={{
          width: 2, height: s, marginLeft: 2, marginBottom: (s * lh - s) / 2, backgroundColor: txt?.color ?? '#888',
          animationName: BLINK, animationDuration: '800ms', animationIterationCount: 'infinite',
        }} />
      ) : null}
    </View>
  );
}

/**
 * Local playback of a line at the prototype's pace (55 ms + 11 ms per character, per word).
 * Used where nothing streams from the server (the voice sample). Returns the visible parts.
 */
export function useWordStream(text: string, playing: boolean, onDone?: () => void): { parts: string[]; typing: boolean } {
  const all = streamParts(text);
  const [n, setN] = useState(all.length);
  useEffect(() => {
    if (!playing) { setN(streamParts(text).length); return; }
    const p = streamParts(text);
    let i = 0, timer: ReturnType<typeof setTimeout>;
    setN(0);
    const step = () => {
      if (i >= p.length) { onDone?.(); return; }
      const w = p[i++];
      setN(i);
      if (/^\s+$/.test(w)) step();
      else timer = setTimeout(step, motion.streamWord(w));
    };
    step();
    return () => clearTimeout(timer);
    // onDone is a completion callback; restarting on its identity would replay the line.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, playing]);
  return { parts: all.slice(0, n), typing: playing && n < all.length };
}
