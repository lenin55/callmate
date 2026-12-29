/** Sheets, dialogs and toasts: the prototype's `.layer` (openSheet / toast). */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { night } from '@callmate/shared';
import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { EASE, SPRING, isWeb, nightTheme, ThemeContext, useTheme, WEB_STATUS_BAR } from '@/theme';
import { useMotionK } from '@/theme/motion';
import { LayerContext, type Layer, type SheetOpts } from './LayerContext';

interface SheetEntry { id: number; render: (close: () => void) => ReactNode; opts: SheetOpts; closing: boolean }
interface ToastEntry { id: number; msg: string; icon: IconName; leaving: boolean }

let ids = 0;

export function LayerProvider({ children }: { children: ReactNode }) {
  const [sheets, setSheets] = useState<SheetEntry[]>([]);
  const [toastE, setToast] = useState<ToastEntry | null>(null);
  const sheetsRef = useRef<SheetEntry[]>([]);
  const K = useMotionK();

  useEffect(() => { sheetsRef.current = sheets; }, [sheets]);

  const close = useCallback((id: number) => {
    setSheets(list => list.map(s => (s.id === id && !s.closing ? { ...s, closing: true } : s)));
    setTimeout(() => {
      setSheets(list => {
        const s = list.find(x => x.id === id);
        s?.opts.onClose?.();
        return list.filter(x => x.id !== id);
      });
    }, 270 * K + 10);
  }, [K]);

  const openSheet = useCallback<Layer['openSheet']>((render, opts = {}) => {
    const id = ++ids;
    const entry = { id, render, opts, closing: false };
    sheetsRef.current = [...sheetsRef.current, entry];
    setSheets(list => [...list, entry]);
    return () => close(id);
  }, [close]);

  const closeSheets = useCallback(() => { sheetsRef.current.forEach(s => close(s.id)); }, [close]);

  const toastTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const toast = useCallback<Layer['toast']>((msg, icon = 'check') => {
    toastTimers.current.forEach(clearTimeout);
    const id = ++ids;
    setToast({ id, msg, icon, leaving: false });
    toastTimers.current = [
      setTimeout(() => setToast(t => (t?.id === id ? { ...t, leaving: true } : t)), 2600),
      setTimeout(() => setToast(t => (t?.id === id ? null : t)), 2600 + 250 * K),
    ];
  }, [K]);

  const value = useMemo<Layer>(() => ({
    openSheet, closeSheets, toast, hasSheet: () => sheetsRef.current.some(s => !s.closing),
  }), [openSheet, closeSheets, toast]);

  return (
    <LayerContext.Provider value={value}>
      {children}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {sheets.map(s => (
          <SheetView key={s.id} entry={s} onClose={() => close(s.id)} />
        ))}
        {toastE ? <ToastView key={toastE.id} t={toastE} /> : null}
      </View>
    </LayerContext.Provider>
  );
}

function SheetView({ entry, onClose }: { entry: SheetEntry; onClose: () => void }) {
  const theme = useTheme();
  const { c, shadowLg } = theme;
  const K = useMotionK();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const { dialog, dark } = entry.opts;
  const scrim = useSharedValue(0);
  const p = useSharedValue(0);
  const h = useSharedValue(0);
  const shown = useRef(false);
  const kb = useAnimatedKeyboard();

  useEffect(() => { scrim.value = withTiming(entry.closing ? 0 : 1, { duration: 260 * K }); }, [entry.closing, K, scrim]);
  useEffect(() => {
    if (entry.closing) p.value = withTiming(2, { duration: 260 * K, easing: EASE });
    else if (dialog) p.value = withTiming(1, { duration: 380 * K, easing: SPRING });
  }, [entry.closing, dialog, K, p]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));
  // Sheet: p 0 → 1 = translateY 100% → 0 (spring), 1 → 2 = 0 → 110% (close).
  const sheetStyle = useAnimatedStyle(() => {
    const v = p.value, H = h.value || 2000;
    const y = v <= 1 ? H * (1 - v) : H * 1.1 * (v - 1);
    return { transform: [{ translateY: y - kb.height.value }] };
  });
  const dialogStyle = useAnimatedStyle(() => {
    const v = p.value;
    if (v <= 1) return { opacity: Math.min(1, v), transform: [{ scale: 0.9 + 0.1 * v }] };
    return { opacity: 2 - v, transform: [{ scale: 1 - 0.05 * (v - 1) }] };
  });

  const content = dark
    ? <ThemeContext.Provider value={nightTheme(theme)}>{entry.render(onClose)}</ThemeContext.Provider>
    : entry.render(onClose);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={entry.closing ? 'none' : 'box-none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      {dialog ? (
        <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', paddingHorizontal: 24 }]} pointerEvents="box-none">
          <Animated.View
            accessibilityRole="alert"
            aria-modal
            style={[{ backgroundColor: c.surface, borderRadius: 28, paddingTop: 24, paddingHorizontal: 20, paddingBottom: 12, boxShadow: shadowLg }, dialogStyle]}
          >
            {content}
          </Animated.View>
        </View>
      ) : (
        <Animated.View
          aria-modal
          onLayout={e => {
            h.value = e.nativeEvent.layout.height;
            if (!shown.current) { shown.current = true; p.value = withTiming(1, { duration: 520 * K, easing: SPRING }); }
          }}
          style={[{
            position: 'absolute', left: 0, right: 0, bottom: -40,
            backgroundColor: dark ? night.night2 : c.surface,
            borderTopLeftRadius: 32, borderTopRightRadius: 32,
            maxHeight: winH * 0.92 + 40,
          }, sheetStyle]}
        >
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 20, paddingBottom: 70 + insets.bottom }}
          >
            {content}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

function ToastView({ t }: { t: ToastEntry }) {
  const { c, shadow } = useTheme();
  const K = useMotionK();
  const insets = useSafeAreaInsets();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = t.leaving ? withTiming(2, { duration: 250 * K }) : withTiming(1, { duration: 460 * K, easing: SPRING });
  }, [t.leaving, K, p]);
  const a = useAnimatedStyle(() => {
    const v = p.value;
    if (v <= 1) return { opacity: Math.min(1, v), transform: [{ translateY: -18 * (1 - v) }, { scale: 0.95 + 0.05 * v }] };
    return { opacity: 2 - v, transform: [{ translateY: -10 * (v - 1) }, { scale: 1 }] };
  });
  const top = (isWeb ? WEB_STATUS_BAR : insets.top) + 8;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top, left: 16, right: 16, alignItems: 'center', zIndex: 5 }}>
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[{ backgroundColor: c.ink, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 8, boxShadow: shadow, maxWidth: '100%' }, a]}
      >
        <Icon name={t.icon} size={16} color={c.bg} />
        <Txt s={14} w={500} color={c.bg} numberOfLines={1} style={{ flexShrink: 1 }}>{t.msg}</Txt>
      </Animated.View>
    </View>
  );
}

/* ---------- sheet content pieces ---------- */
export function Grab({ dark }: { dark?: boolean }) {
  const { c } = useTheme();
  return <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: dark ? night.nightLine : c.line, alignSelf: 'center', marginBottom: 18 }} />;
}
export function SheetTitle({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <Txt f="display" w={600} s={22} lh={1.5} ls={-0.02} color={dark ? night.nightInk : undefined} accessibilityRole="header">{children}</Txt>;
}
export function SheetSub({ children, dark }: { children: ReactNode; dark?: boolean }) {
  const { c } = useTheme();
  return <Txt s={14} color={dark ? night.nightMuted : c.muted} style={{ marginTop: 4 }}>{children}</Txt>;
}
export function CancelBtn({ onPress, label = 'Cancel', dark }: { onPress: () => void; label?: string; dark?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 4, paddingVertical: 10, paddingHorizontal: 16 }}>
      <Txt w={600} color={dark ? night.nightMuted : c.muted}>{label}</Txt>
    </Pressable>
  );
}
