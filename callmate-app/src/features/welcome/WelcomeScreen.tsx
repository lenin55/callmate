import { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { GREETINGS, night } from '@callmate/shared';
import { Logo } from '@/components/Icon';
import { Glow } from '@/components/Glow';
import { Orb } from '@/components/orb/Orb';
import { Txt } from '@/components/Txt';
import { Btn } from '@/components/ui';
import { useTopInset } from '@/components/layout';
import { useNav } from '@/nav/NavContext';
import { CSS_EASE, ms, useMotionK } from '@/theme/motion';

const OUT = { from: { opacity: 1, transform: [{ translateY: 0 }] }, to: { opacity: 0, transform: [{ translateY: -36 }] } };
const IN = { from: { opacity: 0, transform: [{ translateY: 36 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

export function WelcomeScreen() {
  const nav = useNav();
  const top = useTopInset();
  const K = useMotionK();
  const { height } = useWindowDimensions();
  const [i, setI] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [boxH, setBoxH] = useState(0);

  // Every 1.9 s: the orb "says" the next greeting for a second while it slides up into place.
  useEffect(() => {
    let off: ReturnType<typeof setTimeout>;
    const id = setInterval(() => {
      setSpeaking(true);
      off = setTimeout(() => setSpeaking(false), 1000);
      setI(n => n + 1);
    }, 1900);
    return () => { clearInterval(id); clearTimeout(off); };
  }, []);

  const size = Math.max(170, Math.min(250, Math.round(boxH > 0 ? boxH - 110 : height * 0.27)));
  const cur = GREETINGS[i % GREETINGS.length], prev = i > 0 ? GREETINGS[(i - 1) % GREETINGS.length] : null;
  const anim = (k: typeof IN) => ({ animationName: k, animationDuration: ms(450 * K), animationTimingFunction: CSS_EASE, animationFillMode: 'both' as const });

  return (
    <View style={{ flex: 1, paddingTop: top }}>
      <View style={{ flex: 1, paddingTop: 6, paddingHorizontal: 24, paddingBottom: 24 }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: '10%', left: '-40%', right: '-40%', height: '60%' }}>
          <Glow color={night.orbAi} alpha={0.2} />
        </View>
        <View style={{ flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' }} onLayout={e => setBoxH(e.nativeEvent.layout.height)}>
          <View style={{ flexDirection: 'row', gap: 11, alignItems: 'center', marginBottom: 10 }}>
            <Logo size={46} variant="outline" />
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <Txt f="display" w={700} s={30} lh={1.2} ls={0.01} color={night.nightInk}>Call</Txt>
              <Txt f="display" w={600} s={30} lh={1.2} ls={0.01} color={night.orbAi} style={{ fontStyle: 'italic' }}>mate</Txt>
            </View>
          </View>
          <Orb size={size} mode="ai" target={0.18} speaking={speaking} />
          <View aria-hidden style={{ position: 'absolute', left: 0, right: 0, bottom: '4%', height: 36, overflow: 'hidden' }}>
            {prev && <Animated.View key={`o${i}`} style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, anim(OUT)]}>
              <Txt s={22} w={600} lh={36 / 22} align="center" color={night.orbAi}>{prev}</Txt>
            </Animated.View>}
            <Animated.View key={`i${i}`} style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, i > 0 ? anim(IN) : null]}>
              <Txt s={22} w={600} lh={36 / 22} align="center" color={night.orbAi}>{cur}</Txt>
            </Animated.View>
          </View>
        </View>
        <View>
          <Txt f="display" w={600} s={34} lh={1.08} ls={-0.02} accessibilityRole="header">{'Your assistant\nfor every call.'}</Txt>
          <Txt s={15} color={night.nightMuted} style={{ marginTop: 10, maxWidth: 282 }}>
            Answers unknown callers, makes calls for you, and speaks your language.
          </Txt>
        </View>
        <Btn kind="ai" label="Get started" style={{ marginTop: 22 }} onPress={() => nav.go('signin', { mode: 'new' })} />
        <Pressable accessibilityRole="button" onPress={() => nav.go('signin', { mode: 'returning' })} style={{ paddingTop: 14 }}>
          <Txt w={600} align="center" color={night.nightMuted}>I already use Callmate</Txt>
        </Pressable>
      </View>
    </View>
  );
}
