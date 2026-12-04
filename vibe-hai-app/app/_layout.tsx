import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { useAppStore } from '@/state/appStore';
import { LogoMark } from '@/components/Logo';
import { C, FONT, R, u } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  const authStatus = useAppStore((s) => s.authStatus);
  const authSlow = useAppStore((s) => s.authSlow);
  const authFailed = useAppStore((s) => s.authFailed);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setOnline = useAppStore((s) => s.setOnline);

  useEffect(() => {
    bootstrap();
    const unsub = NetInfo.addEventListener((st) => {
      setOnline(st.isConnected !== false);
    });
    return () => unsub();
  }, [bootstrap, setOnline]);

  useEffect(() => {
    if (fontsLoaded && authStatus !== 'checking') {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, authStatus]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.bg0 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" backgroundColor={C.bg0} />
          {!fontsLoaded || authStatus === 'checking' ? (
            <View style={styles.splash}>
              <LogoMark size={u(80)} />
              {(authSlow || authFailed) && (
                <View style={styles.banner}>
                  <Text style={styles.bannerText}>
                    {authFailed
                      ? 'Reconnecting… your music and library are safe.'
                      : 'Taking longer than usual…'}
                  </Text>
                  {authFailed && (
                    <Pressable style={styles.retryBtn} onPress={bootstrap}>
                      <Text style={styles.retryText}>Retry now</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          ) : (
            <Slot />
          )}
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: C.bg0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: u(24),
    gap: u(20),
  },
  banner: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    paddingHorizontal: u(16),
    paddingVertical: u(12),
    alignItems: 'center',
    gap: u(10),
  },
  bannerText: {
    color: C.text2,
    fontFamily: FONT.medium,
    fontSize: u(13),
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: C.accent,
    paddingHorizontal: u(16),
    paddingVertical: u(7),
    borderRadius: R.pill,
  },
  retryText: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: u(13),
  },
});
