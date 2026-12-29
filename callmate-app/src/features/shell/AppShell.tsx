/**
 * Boot + the persistent chrome around the stage: screen frame (theme, status bar), floating tab bar,
 * incoming-call heads-up, Android back, and the web URL hash (`#calls`, `#detail/<id>`), which mirrors
 * the prototype's deep links.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useQueryClient } from '@tanstack/react-query';
import { assistantNameOf, night, type Screening } from '@callmate/shared';
import { LayerProvider } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { Stage } from '@/nav/Stage';
import type { Entry, Nav, Origin, ScreenDef, ScreenId, ScreenParams } from '@/nav/types';
import { nightTheme, ThemeContext, useTheme } from '@/theme';
import { fetchMe, invalidateCallbacks, invalidateCallData, invalidateContacts, qk, useMe } from '@/lib/api/queries';
import { loadToken, onTokenChange, useToken } from '@/lib/api/session';
import { useUserEvents } from '@/lib/live';
import { seedDraft } from '@/features/onboarding/draft';
import { DEFAULT_DISPLAY_NAME } from '@/features/auth/NameScreen';
import { HeadsUp } from '@/features/screening/HeadsUp';
import { IncomingContext } from '@/features/screening/IncomingContext';
import { SCREENS } from './screens';
import { TabBar } from './TabBar';

type Boot = { id: ScreenId; params?: ScreenParams } | null;

const ONBOARDING: ScreenId[] = ['welcome', 'signin', 'name', 'lang', 'voice', 'perm', 'ready'];
const PARAM_SCREENS: Partial<Record<ScreenId, keyof ScreenParams>> = { detail: 'id', live: 'taskId', contact: 'contactId' };

function syncHash(id: ScreenId, params: ScreenParams) {
  if (Platform.OS !== 'web') return;
  const key = PARAM_SCREENS[id];
  const arg = key ? params[key] : id === 'incoming' || id === 'spam' ? params.screening?.id : undefined;
  try { globalThis.history?.replaceState(null, '', `#${id}${arg ? `/${arg}` : ''}`); } catch { /* sandboxed */ }
}

function readHash(): { id: ScreenId; arg?: string } | null {
  if (Platform.OS !== 'web') return null;
  const [id, arg] = (globalThis.location?.hash ?? '').slice(1).split('/');
  return id && id in SCREENS ? { id: id as ScreenId, arg } : null;
}

export function AppShell() {
  const qc = useQueryClient();
  const [boot, setBoot] = useState<Boot>(null);

  useEffect(() => {
    (async () => {
      const token = await loadToken();
      const hash = readHash();
      let target: Boot = { id: 'welcome' };
      if (token) {
        try {
          const me = await fetchMe();
          qc.setQueryData(qk.me, me);
          seedDraft(me.settings);
          if (!me.user.onboarded) {
            target = me.user.displayName === DEFAULT_DISPLAY_NAME ? { id: 'name' }
              : { id: hash && ONBOARDING.includes(hash.id) && hash.id !== 'name' ? hash.id : 'lang' };
          }
          else if (hash && hash.id !== 'incoming' && hash.id !== 'spam') {
            const key = PARAM_SCREENS[hash.id];
            target = key && !hash.arg ? { id: 'home' } : { id: hash.id, params: key ? { [key]: hash.arg } : {} };
          } else target = { id: 'home' };
        } catch {
          target = { id: 'welcome' };
        }
      } else if (hash && (hash.id === 'welcome' || hash.id === 'signin')) target = { id: hash.id };
      setBoot(target);
      SplashScreen.hideAsync().catch(() => { });
    })();
  }, [qc]);

  if (!boot) return null;
  return (
    <LayerProvider>
      <ShellStage initial={boot} />
    </LayerProvider>
  );
}

function ShellStage({ initial }: { initial: { id: ScreenId; params?: ScreenParams } }) {
  const theme = useTheme();
  const layer = useLayer();
  const qc = useQueryClient();
  const navRef = useRef<Nav | null>(null);
  const [cur, setCur] = useState<Entry | null>(null);
  const [incoming, setIncoming] = useState<Screening | null>(null);
  const token = useToken();
  const me = useMe(!!token);
  const signedIn = !!token && !!me.data;
  const onboarded = !!me.data?.user.onboarded;

  // Signed out (401 or Delete account): back to Welcome.
  useEffect(() => onTokenChange(t => {
    if (!t) { qc.clear(); navRef.current?.go('welcome', {}, { t: 'fade', reset: true }); }
  }), [qc]);

  const seen = useRef(new Set<string>());
  const showIncoming = useCallback((s: Screening) => {
    if (seen.current.has(s.id)) return;
    seen.current.add(s.id);
    layer.closeSheets();
    const n = navRef.current;
    if (n && SCREENS[n.current.id].dark) n.go('home', {}, { t: 'fade' });
    setIncoming(s);
  }, [layer]);

  useUserEvents(signedIn && onboarded, e => {
    if (e.type === 'incoming') showIncoming(e.screening);
    else if (e.type === 'calls.changed') invalidateCallData(qc);
    else if (e.type === 'callbacks.changed') invalidateCallbacks(qc);
    else if (e.type === 'contacts.changed') invalidateContacts(qc);
    else if (e.type === 'settings.changed') qc.invalidateQueries({ queryKey: qk.me });
  });

  const onNavigate = useCallback((to: Entry) => {
    layer.closeSheets();
    setCur(to);
    syncHash(to.id, to.params);
  }, [layer]);
  useEffect(() => { syncHash(initial.id, initial.params ?? {}); }, [initial]);

  // Web deep links: editing the hash jumps there, like the prototype's screen map.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onHash = () => {
      const h = readHash();
      const n = navRef.current;
      if (!h || !n || h.id === n.current.id || h.id === 'incoming' || h.id === 'spam') return;
      const key = PARAM_SCREENS[h.id];
      if (key && !h.arg) return;
      n.go(h.id, key ? { [key]: h.arg } : {}, { t: 'fade', reset: true });
    };
    globalThis.addEventListener?.('hashchange', onHash);
    return () => globalThis.removeEventListener?.('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (layer.hasSheet()) { layer.closeSheets(); return true; }
      const n = navRef.current;
      if (!n) return false;
      const def = SCREENS[n.current.id];
      if (def.tab && n.current.id === 'home') return false;
      if (n.current.id === 'name') return true; // signed in; nothing to go back to
      if (n.current.id === 'welcome' || def.dark) return def.dark;
      n.back();
      return true;
    });
    return () => sub.remove();
  }, [layer]);

  const openIncoming = useCallback((s: Screening, origin: Origin | null) => {
    setIncoming(null);
    navRef.current?.go(s.kind === 'spam' ? 'spam' : 'incoming', { screening: s }, { t: 'expand', origin, reset: true });
  }, []);

  const night_ = useMemo(() => nightTheme(theme), [theme]);
  const frame = useCallback((def: ScreenDef, children: ReactNode) => (
    <ThemeContext.Provider value={def.dark ? night_ : theme}>
      <View style={{ flex: 1, backgroundColor: def.dark ? night.night : theme.c.bg }} accessibilityLabel={def.title}>
        {children}
      </View>
    </ThemeContext.Provider>
  ), [theme, night_]);

  const curId = cur?.id ?? initial.id;
  const def = SCREENS[curId];
  const assistant = assistantNameOf(me.data?.settings);

  return (
    <IncomingContext.Provider value={showIncoming}>
      <StatusBar style={def.dark || def.tab || curId === 'newcall' || theme.isDark ? 'light' : 'dark'} />
      <Stage
        screens={SCREENS}
        initial={initial}
        onNavigate={onNavigate}
        frame={frame}
        overlay={nav => {
          navRef.current = nav;
          return (
            <>
              <TabBar nav={nav} visible={!!SCREENS[nav.current.id].tab || nav.current.id === 'newcall'} />
              {incoming ? (
                <HeadsUp
                  key={incoming.id}
                  screening={incoming}
                  assistant={assistant}
                  onOpen={(s, o) => { layer.closeSheets(); openIncoming(s, o); }}
                />
              ) : null}
            </>
          );
        }}
      />
    </IncomingContext.Provider>
  );
}
