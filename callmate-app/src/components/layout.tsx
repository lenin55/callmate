/** `.view`, `.pad`, `.foot` and the three header styles. */
import { Children, isValidElement, useEffect, useId, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isWeb, geminiHeader, useTheme, WEB_STATUS_BAR } from '@/theme';
import { CSS_EASE, ms, useMotionK } from '@/theme/motion';
import { useNav } from '@/nav/NavContext';
import { Glow } from './Glow';
import { IconBtn } from './ui';
import { Txt } from './Txt';
import type { ScrollViewRef } from '@/lib/refs';

/** Space the prototype gives its status bar (52) → the real safe-area inset on device. */
export function useTopInset() {
  const insets = useSafeAreaInsets();
  return isWeb ? WEB_STATUS_BAR : insets.top;
}

/** `.view` (+ `.has-tabs`): a scrolling screen with the status-bar inset and optional pinned top navigation header. */
export function ScreenScroll({ tabs, header, darkHeader, children, contentStyle, scrollRef, ...rest }: ScrollViewProps & {
  tabs?: boolean; header?: ReactNode; darkHeader?: boolean; contentStyle?: StyleProp<ViewStyle>; scrollRef?: React.Ref<ScrollViewRef>;
}) {
  const { c } = useTheme();
  const top = useTopInset();
  const insets = useSafeAreaInsets();
  const childArray = Children.toArray(children);
  const first = childArray[0];
  const autoPinFirst = !header && isValidElement(first) && (first.type === SubHead || first.type === ObHead);
  const pinnedHeader = header ?? (autoPinFirst ? first : null);
  const bodyChildren = autoPinFirst ? childArray.slice(1) : children;
  const isDarkHead = darkHeader ?? (isValidElement(pinnedHeader) && Boolean((pinnedHeader.props as { dark?: boolean })?.dark));

  return (
    <View style={{ flex: 1 }}>
      {pinnedHeader ? (
        <View
          style={{
            paddingTop: top,
            paddingBottom: 4,
            backgroundColor: isDarkHead ? 'transparent' : c.bg,
            borderBottomWidth: isDarkHead ? 0 : StyleSheet.hairlineWidth,
            borderBottomColor: c.line,
            zIndex: 10,
          }}
        >
          {pinnedHeader}
        </View>
      ) : (
        <View style={{ height: top }} />
      )}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[{ paddingTop: pinnedHeader ? 4 : 0, paddingBottom: (tabs ? 118 : 28) + (isWeb ? 0 : insets.bottom) }, contentStyle]}
        {...rest}
      >
        {bodyChildren}
      </ScrollView>
    </View>
  );
}

/** `.pad` */
export const Pad = ({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ paddingTop: 6, paddingHorizontal: 20, paddingBottom: 24 }, style]}>{children}</View>
);

/** `.view.flow` + `.foot`: content scrolls, header stays pinned at top, and footer sticks to the bottom over a fade to --bg. */
export function FlowScreen({ header, footer, children }: { header?: ReactNode; footer: ReactNode; children: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [footH, setFootH] = useState(120);
  return (
    <View style={{ flex: 1 }}>
      <ScreenScroll header={header} contentStyle={{ paddingBottom: footH }}>
        {children}
      </ScreenScroll>
      <View
        onLayout={e => setFootH(e.nativeEvent.layout.height)}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 18, paddingHorizontal: 20, paddingBottom: 26 + (isWeb ? 0 : insets.bottom), gap: 6, zIndex: 3 }}
      >
        <LinearGradient
          pointerEvents="none"
          colors={[c.bg + '00', c.bg, c.bg]}
          locations={[0, 0.26, 1]}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
        {footer}
      </View>
    </View>
  );
}

/** `.sub-head`: back · centred title · right slot. */
export function SubHead({ title, right, icon = 'back', onBack, dark }: {
  title: string; right?: ReactNode; icon?: 'back' | 'x'; onBack?: () => void; dark?: boolean;
}) {
  const nav = useNav();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 12, gap: 6 }}>
      <IconBtn icon={icon} label={icon === 'x' ? 'Close' : 'Back'} onPress={onBack ?? nav.back} dark={dark} />
      <Txt f="display" w={600} s={17} align="center" numberOfLines={1} style={{ flex: 1, paddingHorizontal: 4 }} accessibilityRole="header">{title}</Txt>
      <View style={{ minWidth: 42, alignItems: 'flex-end', justifyContent: 'center' }}>{right}</View>
    </View>
  );
}

/** `.tab-head` / `.home-head` */
export function TabHead({ title, right, children }: { title?: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, paddingHorizontal: 20, paddingBottom: 4 }}>
      {children ?? <Txt f="display" w={600} s={30} lh={1.1} ls={-0.02} accessibilityRole="header">{title}</Txt>}
      {right}
    </View>
  );
}

/**
 * Seamless Gemini-style foggy theme-green backdrop: extra fill across the header
 * and an inverted-U foggy aura wrapping softly down the left and right screen borders.
 */
function GeminiFogBackdrop({ headerHeight, edgeHeight }: { headerHeight: number; edgeHeight: number }) {
  const { c, isDark } = useTheme();
  const stops = isDark ? geminiHeader.darkGradient : geminiHeader.lightGradient;
  const uid = useId().replace(/:/g, '');
  const leftId = `${uid}l`;
  const rightId = `${uid}r`;
  const archId = `${uid}a`;

  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: edgeHeight, overflow: 'hidden' }}>
      {/* Extra-filled top header fog fading smoothly downward */}
      <LinearGradient
        pointerEvents="none"
        colors={[...stops]}
        locations={[...geminiHeader.locations]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: headerHeight }}
      />
      {/* Luminous atmospheric blooms across the header */}
      <View pointerEvents="none" style={{ position: 'absolute', left: '-25%', right: '-25%', top: -18, height: headerHeight * 0.85 }}>
        <Glow color={geminiHeader.fogCenter} alpha={isDark ? 0.3 : 0.36} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', right: '-30%', top: -6, width: '85%', height: headerHeight * 0.8 }}>
        <Glow color={geminiHeader.fogRight} alpha={isDark ? 0.18 : 0.28} />
      </View>
      {/* Inverted-U foggy glow wrapping down the left and right borders + soft inner arch */}
      <Svg pointerEvents="none" width="100%" height={edgeHeight} style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
        <Defs>
          <RadialGradient id={leftId} cx="0%" cy="32%" rx="34%" ry="68%" fx="0%" fy="26%">
            <Stop offset="0" stopColor={geminiHeader.edgeDeep} stopOpacity={isDark ? 0.58 : 0.62} />
            <Stop offset="0.4" stopColor={geminiHeader.edgeMid} stopOpacity={isDark ? 0.3 : 0.34} />
            <Stop offset="0.72" stopColor={geminiHeader.edgeSoft} stopOpacity={isDark ? 0.1 : 0.14} />
            <Stop offset="1" stopColor={geminiHeader.edgeSoft} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={rightId} cx="100%" cy="32%" rx="34%" ry="68%" fx="100%" fy="26%">
            <Stop offset="0" stopColor={geminiHeader.edgeDeep} stopOpacity={isDark ? 0.58 : 0.62} />
            <Stop offset="0.4" stopColor={geminiHeader.edgeMid} stopOpacity={isDark ? 0.3 : 0.34} />
            <Stop offset="0.72" stopColor={geminiHeader.edgeSoft} stopOpacity={isDark ? 0.1 : 0.14} />
            <Stop offset="1" stopColor={geminiHeader.edgeSoft} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={archId} cx="50%" cy="56%" rx="44%" ry="42%" fx="50%" fy="58%">
            <Stop offset="0" stopColor={c.bg} stopOpacity={0.92} />
            <Stop offset="0.58" stopColor={c.bg} stopOpacity={0.55} />
            <Stop offset="1" stopColor={c.bg} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={edgeHeight} fill={`url(#${leftId})`} />
        <Rect x="0" y="0" width="100%" height={edgeHeight} fill={`url(#${rightId})`} />
        <Rect x="0" y={headerHeight * 0.45} width="100%" height={edgeHeight - headerHeight * 0.45} fill={`url(#${archId})`} />
      </Svg>
    </View>
  );
}

/** Main tab layout: seamless top-down foggy theme-green Gemini gradient dissolving into the page background. */
export function TabScreen({ title, right, header, children, contentStyle, scrollRef, ...rest }: ScrollViewProps & {
  title?: string; right?: ReactNode; header?: ReactNode; contentStyle?: StyleProp<ViewStyle>; scrollRef?: React.Ref<ScrollViewRef>;
}) {
  const { c } = useTheme();
  const top = useTopInset();
  const insets = useSafeAreaInsets();
  const headerHeight = top + (header ? 215 : 155);
  const edgeHeight = top + (header ? 450 : 300);
  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1, backgroundColor: c.bg }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[{ paddingTop: top, paddingBottom: 118 + (isWeb ? 0 : insets.bottom) }, contentStyle]}
      {...rest}
    >
      <GeminiFogBackdrop headerHeight={headerHeight} edgeHeight={edgeHeight} />
      {header ? (
        <View style={{ paddingTop: 10, paddingHorizontal: 20, paddingBottom: 10 }}>
          {header}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, paddingHorizontal: 20, paddingBottom: 10 }}>
          <Txt f="display" w={600} s={28} lh={1.15} ls={-0.02} color={geminiHeader.ink} accessibilityRole="header">{title}</Txt>
          {right}
        </View>
      )}
      {children}
    </ScrollView>
  );
}

/** `.ob-head`: back · progress bar (animates from the previous step) · "n of 3". */
export function ObHead({ step, onBack }: { step: 1 | 2 | 3; onBack?: () => void }) {
  const { c } = useTheme();
  const nav = useNav();
  const K = useMotionK();
  const [w, setW] = useState(0);
  const [go, setGo] = useState(false);
  useEffect(() => { setGo(true); }, []);
  const from = (step - 1) / 3, to = step / 3;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4, paddingLeft: 12, paddingRight: 20 }}>
      <IconBtn icon="back" label="Back" onPress={onBack ?? nav.back} />
      <View
        accessibilityRole="progressbar"
        accessibilityLabel="Setup progress"
        accessibilityValue={{ min: 0, max: 3, now: step }}
        onLayout={e => setW(e.nativeEvent.layout.width)}
        style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.surface2, overflow: 'hidden' }}
      >
        {w > 0 && (
          <Animated.View style={{
            height: '100%', borderRadius: 3, backgroundColor: c.brand,
            width: (go ? to : from) * w,
            transitionProperty: 'width', transitionDuration: ms(800 * K), transitionTimingFunction: CSS_EASE,
          }} />
        )}
      </View>
      <Txt s={12} w={600} tabular color={c.muted}>{step} of 3</Txt>
    </View>
  );
}

/** `.h1` + `.lead` */
export function H1({ children, style, align }: { children: ReactNode; style?: StyleProp<ViewStyle>; align?: 'center' }) {
  return (
    <View style={[{ marginTop: 16, marginBottom: 8 }, style]}>
      <Txt f="display" w={600} s={27} lh={1.15} ls={-0.02} align={align} balance accessibilityRole="header">{children}</Txt>
    </View>
  );
}
export function Lead({ children, align }: { children: ReactNode; align?: 'center' }) {
  const { c } = useTheme();
  return <Txt s={15} lh={1.5} align={align} color={c.muted}>{children}</Txt>;
}

/** `.fine` */
export function Fine({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ marginTop: 8, paddingHorizontal: 4 }, style]}><Txt s={12} color={c.muted}>{children}</Txt></View>;
}

/** `.field-label` */
export function FieldLabel({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <View style={{ marginTop: 20, marginBottom: 8, marginHorizontal: 2 }}><Txt s={12} w={600} ls={0.08} upper color={c.muted}>{children}</Txt></View>;
}
