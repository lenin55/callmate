/** `.tabbar`: floating, blurred, sliding indicator, raised FAB; slides away on non-tab screens. */
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { measureOrigin } from '@/nav/NavContext';
import type { Nav, ScreenId } from '@/nav/types';
import { hexA, isWeb, useTheme } from '@/theme';
import { CSS_EASE, CSS_SPRING, ms, useMotionK } from '@/theme/motion';
import type { ViewRef } from '@/lib/refs';

const TABS: ([ScreenId, IconName, string] | null)[] = [
  ['home', 'home', 'Home'], ['calls', 'calls', 'Calls'], null, ['blocked', 'shield', 'Spam'], ['you', 'user', 'You'],
];

export function TabBar({ nav, visible }: { nav: Nav; visible: boolean }) {
  const { c, shadow, isDark } = useTheme();
  const K = useMotionK();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const [kbOpen, setKbOpen] = useState(false);
  const fab = useRef<ViewRef>(null);
  const cur = nav.current.id;
  const isNew = cur === 'newcall';
  const ti = TABS.findIndex(t => t?.[0] === cur);
  const shown = visible && !kbOpen;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  return (
    <Animated.View
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityRole="tablist"
      aria-label="App sections"
      onLayout={e => setW(e.nativeEvent.layout.width)}
      style={{
        position: 'absolute', left: 12, right: 12, bottom: 14 + (isWeb ? 0 : insets.bottom), height: 70, borderRadius: 26,
        boxShadow: shadow, zIndex: 12, flexDirection: 'row', alignItems: 'center',
        backgroundColor: Platform.OS === 'ios' ? 'transparent' : hexA(c.surface, 0.88),
        ...(isWeb ? { backdropFilter: 'blur(18px)' } : null),
        opacity: shown ? 1 : 0,
        transform: [{ translateY: shown ? 0 : 98 }],
        transitionProperty: ['transform', 'opacity'],
        transitionDuration: [ms(450 * K), ms(300 * K)],
        transitionTimingFunction: CSS_EASE,
      }}
    >
      {Platform.OS === 'ios' ? (
        <View style={[StyleSheet.absoluteFill, { borderRadius: 26, overflow: 'hidden' }]}>
          <BlurView intensity={40} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: hexA(c.surface, 0.88) }]} />
        </View>
      ) : null}
      {w > 0 && (
        <Animated.View pointerEvents="none" style={{
          position: 'absolute', top: 10, width: 56, height: 50, borderRadius: 18, backgroundColor: c.brandSoft,
          opacity: ti >= 0 ? 1 : 0,
          left: Math.max(0, ti) * (w / 5) + w / 10 - 28,
          transitionProperty: ['left', 'opacity'], transitionDuration: [ms(450 * K), ms(220 * K)], transitionTimingFunction: CSS_SPRING,
        }} />
      )}
      {TABS.map((t, i) => {
        if (!t) {
          return (
            <View key="fab" style={{ flex: 1, alignItems: 'center' }}>
              <View ref={fab} collapsable={false} style={{ transform: [{ translateY: -14 }] }}>
                <Press
                  testID="fab"
                  accessibilityLabel={isNew ? 'Close new call' : 'New call'}
                  scaleTo={0.94}
                  onPress={async () => {
                    if (isNew) { nav.back(); return; }
                    nav.go('newcall', {}, { t: 'reveal', origin: await measureOrigin(fab) });
                  }}
                >
                  <Animated.View style={{
                    width: 58, height: 58, borderRadius: 20,
                    backgroundColor: isNew ? c.ink : c.brand,
                    alignItems: 'center', justifyContent: 'center',
                    boxShadow: `0 8px 20px ${hexA(isNew ? c.ink : c.brand, 0.36)}`,
                    transitionProperty: 'backgroundColor', transitionDuration: ms(280 * K), transitionTimingFunction: CSS_EASE,
                  }}>
                    <Animated.View style={{
                      transform: [{ rotate: isNew ? '45deg' : '0deg' }],
                      transitionProperty: 'transform', transitionDuration: ms(320 * K), transitionTimingFunction: CSS_SPRING,
                    }}>
                      <Icon name="plus" size={26} color={isNew ? c.bg : c.brandInk} />
                    </Animated.View>
                  </Animated.View>
                </Press>
              </View>
            </View>
          );
        }
        const [id, icon, label] = t;
        const on = id === cur;
        return (
          <Press
            key={id}
            testID={`tab-${id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => { if (!on) nav.go(id, {}, { t: 'fade' }); }}
            style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 3 }}
          >
            <Icon name={icon} size={22} color={on ? c.brandText : c.muted} />
            <Txt s={11} w={500} lh={1.5} color={on ? c.brandText : c.muted}>{label}</Txt>
          </Press>
        );
      })}
    </Animated.View>
  );
}
