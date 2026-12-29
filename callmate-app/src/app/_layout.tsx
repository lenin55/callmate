import { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { Slot } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FONT_ASSETS } from '@/theme/fonts';
import { makeTheme, ThemeContext } from '@/theme';
import { loadSkia } from '@/lib/skia';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: false } },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [skia, setSkia] = useState(false);
  const scheme = useColorScheme();
  useEffect(() => { loadSkia().then(() => setSkia(true), () => setSkia(true)); }, []);

  // The shell hides the splash once it knows where to boot (signed in or not).
  if (!(fontsLoaded || fontError) || !skia) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeContext.Provider value={makeTheme(scheme === 'dark')}>
            <Slot />
          </ThemeContext.Provider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
