/** `.plan`: what the assistant will ask, refreshed from POST /v1/plan/preview as the goal is typed. */
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon } from '@/components/Icon';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { SPIN } from '@/components/ui';
import { useTheme } from '@/theme';
import { ms, useMotionK } from '@/theme/motion';

export function PlanCard({ asst, plan, thinking }: { asst: string; plan: string[]; thinking: boolean }) {
  const { c } = useTheme();
  const K = useMotionK();
  return (
    <View testID="plan" accessibilityLiveRegion="polite" style={{ marginTop: 10, borderRadius: 18, backgroundColor: c.aiSoft, paddingVertical: 12, paddingHorizontal: 14 }}>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <Animated.View style={thinking ? { animationName: SPIN, animationDuration: '1200ms', animationIterationCount: 'infinite', animationTimingFunction: 'linear' } : null}>
          <Icon name="sparkle" size={14} color={c.aiText} />
        </Animated.View>
        <Txt s={12} w={700} ls={0.06} upper color={c.aiText}>{`${asst} will ask`}</Txt>
      </View>
      {plan.length ? (
        <Animated.View style={{ marginTop: 6, opacity: thinking ? 0.35 : 1, transitionProperty: 'opacity', transitionDuration: ms(200 * K) }} testID="plan-list">
          {plan.map((t, i) => (
            <Rise key={`${i}-${t}`} i={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 4 }}>
              <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                <Txt f="mono" s={11} lh={1.2} color={c.aiText}>{String(i + 1)}</Txt>
              </View>
              <Txt s={14} style={{ flex: 1 }}>{t}</Txt>
            </Rise>
          ))}
        </Animated.View>
      ) : (
        <Txt s={14} color={c.muted} style={{ marginTop: 4 }}>
          {`Describe what you need and ${asst} will turn it into questions.`}
        </Txt>
      )}
    </View>
  );
}
