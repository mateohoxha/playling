import { Nunito_600SemiBold, Nunito_800ExtraBold } from '@expo-google-fonts/nunito';
import { PixelifySans_400Regular, PixelifySans_700Bold, useFonts } from '@expo-google-fonts/pixelify-sans';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { preloadArt } from '../lib/preload';
import { prefsReady } from '../lib/prefs';
import { preloadSounds } from '../lib/sound';
import { SessionProvider, useSession } from '../lib/session';
import { ScreenBackground } from '../ui/ScreenBackground';

SplashScreen.preventAutoHideAsync();
// Start fetching the art straight away, while the session and fonts load behind the splash.
const artReady = Promise.all([preloadArt(), prefsReady]);
preloadSounds();
// Playling is a landscape game. app.json locks builds; this also locks Expo Go, which rotates freely.
if (Platform.OS !== 'web') ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => undefined);

// Navigation draws nothing behind screens, so the app-wide backdrop (ScreenBackground) shows through.
const THEME = { ...DarkTheme, colors: { ...DarkTheme.colors, background: 'transparent', card: 'transparent' } };

function Gate() {
  const { ready } = useSession();
  const [fontsLoaded] = useFonts({ PixelifySans_400Regular, PixelifySans_700Bold, Nunito_600SemiBold, Nunito_800ExtraBold });
  const [artLoaded, setArtLoaded] = useState(false);
  useEffect(() => {
    artReady.then(() => setArtLoaded(true));
  }, []);
  const go = ready && fontsLoaded && artLoaded;
  useEffect(() => {
    if (go) SplashScreen.hideAsync();
  }, [go]);
  if (!go) return null;
  return (
    <ThemeProvider value={THEME}>
      <ScreenBackground />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <StatusBar style="light" hidden />
          <Gate />
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
