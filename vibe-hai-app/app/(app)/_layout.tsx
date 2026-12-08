import React, { useEffect } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack, router, usePathname } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { LogoWordmark } from '@/components/Logo';
import { UserAvatar } from '@/components/Cover';
import MiniPlayer from '@/components/MiniPlayer';
import NowPlayingSheet from '@/components/NowPlayingSheet';
import { ToastBar } from '@/components/SeekAndToast';
import { GlobalSheets } from '@/components/GlobalSheets';
import PlayerHost from '@/player/PlayerHost';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { useDownloadsStore } from '@/state/downloadsStore';
import { C, FONT, R, u } from '@/theme/tokens';

const TABS = [
  { key: 'home', label: 'Home', icon: 'home', href: '/(app)' },
  { key: 'liked', label: 'Liked', icon: 'heart', href: '/(app)/liked' },
  { key: 'library', label: 'Library', icon: 'library', href: '/(app)/library' },
  { key: 'queue', label: 'Queue', icon: 'queue', href: '/(app)/queue' },
  { key: 'more', label: 'More', icon: 'more', href: '/(app)/more' },
] as const;

export default function AppShellLayout() {
  const authStatus = useAppStore((s) => s.authStatus);
  const user = useAppStore((s) => s.user);
  const online = useAppStore((s) => s.online);
  const updateBanner = useAppStore((s) => s.updateBanner);
  const dismissUpdate = useAppStore((s) => s.dismissUpdate);
  const unreadActivity = useAppStore((s) => s.unreadActivity);
  const setActivityOpen = useAppStore((s) => s.setActivityOpen);
  const setDownloadsOpen = useAppStore((s) => s.setDownloadsOpen);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const toast = useAppStore((s) => s.toast);
  const toastAct = useAppStore((s) => s.toastAct);

  const initPlayerState = usePlayerStore((s) => s.initPlayerState);
  // Primitive selectors prevent the entire app shell from re-rendering on 500ms progress ticks
  const hasTrack = usePlayerStore((s) => !!s.queue[s.idx]);
  const qBadge = usePlayerStore((s) => {
    let n = 0;
    for (let i = s.idx + 1; i < s.queue.length; i++) {
      if (!s.queue[i].auto) n++;
    }
    return n;
  });

  const activeDlCount = useDownloadsStore((s) => {
    let n = 0;
    for (let i = 0; i < s.tasks.length; i++) {
      const st = s.tasks[i].status;
      if (st === 'queued' || st === 'fetching' || st === 'saving') n++;
    }
    return n;
  });

  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const sheetProgress = useSharedValue(0);

  useEffect(() => {
    if (authStatus === 'authed') {
      initPlayerState();
    }
  }, [authStatus, initPlayerState]);

  const shellBackdropStyle = useAnimatedStyle(() => {
    const scale = interpolate(sheetProgress.value, [0, 1], [1, 0.955], Extrapolation.CLAMP);
    const radius = interpolate(sheetProgress.value, [0, 1], [0, 18], Extrapolation.CLAMP);
    return {
      transform: [{ scale }],
      borderRadius: radius,
    };
  });

  if (authStatus !== 'authed') {
    return <Redirect href="/(auth)/login" />;
  }

  const tabBarHeight = u(58) + insets.bottom;
  const miniBottom = tabBarHeight + u(6);

  const activeKey =
    pathname === '/' || pathname === '/index'
      ? 'home'
      : pathname.startsWith('/liked')
      ? 'liked'
      : pathname.startsWith('/library') || pathname.startsWith('/playlist')
      ? 'library'
      : pathname.startsWith('/queue')
      ? 'queue'
      : 'more';

  const tabAnim = reduceMotion ? 'none' : 'fade';
  const pushAnim = reduceMotion ? 'none' : 'slide_from_right';
  const riseAnim = reduceMotion ? 'none' : 'fade_from_bottom';
  const modalAnim = reduceMotion ? 'none' : 'slide_from_bottom';

  return (
    <View style={styles.outerRoot}>
      <PlayerHost />

      <Animated.View style={[styles.shellWrap, shellBackdropStyle]}>
        <SafeAreaView style={styles.root} edges={['top']}>
          {!online && (
            <View style={styles.offlineBanner}>
              <Icon n="warn" size={u(15)} color={C.warn} />
              <Text style={styles.offlineTxt}>
                You&apos;re offline. Playing from memory; search and sync are paused.
              </Text>
            </View>
          )}

          {updateBanner && (
            <View style={styles.updateBanner}>
              <Text style={styles.updateTxt} numberOfLines={1}>
                {updateBanner.force
                  ? `Update required: v${updateBanner.latestVersion}`
                  : `New version v${updateBanner.latestVersion} available`}
              </Text>
              <Pressable
                style={styles.updateBtn}
                onPress={() => Linking.openURL(updateBanner.apkUrl).catch(() => {})}
              >
                <Text style={styles.updateBtnTxt}>Update</Text>
              </Pressable>
              {!updateBanner.force && (
                <Pressable onPress={dismissUpdate} hitSlop={8}>
                  <Icon n="x" size={u(16)} color={C.text2} />
                </Pressable>
              )}
            </View>
          )}

          {/* Top Bar */}
          <View style={styles.topBar}>
            <Pressable
              style={({ pressed }) => pressed && styles.pressed}
              onPress={() => router.navigate('/(app)' as any)}
            >
              <LogoWordmark height={u(28)} />
            </Pressable>

            <View style={styles.topRight}>
              <Pressable
                style={({ pressed }) => [styles.topIcon, pressed && styles.pressed]}
                onPress={() => router.navigate('/(app)/search' as any)}
                hitSlop={6}
              >
                <Icon n="search" size={u(21)} color={C.text} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.topIcon, pressed && styles.pressed]}
                onPress={() => setDownloadsOpen(true)}
                hitSlop={6}
              >
                <Icon n="mp3" size={u(20)} color={activeDlCount > 0 ? C.accent : C.text} />
                {activeDlCount > 0 && (
                  <View style={styles.dlDot}>
                    <Text style={styles.dlDotTxt}>{activeDlCount}</Text>
                  </View>
                )}
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.topIcon, pressed && styles.pressed]}
                onPress={() => setActivityOpen(true)}
                hitSlop={6}
              >
                <Icon n="bell" size={u(20)} color={C.text} />
                {unreadActivity > 0 && <View style={styles.bellDot} />}
              </Pressable>

              <Pressable
                style={({ pressed }) => pressed && styles.pressed}
                onPress={() => router.navigate('/(app)/more' as any)}
                hitSlop={6}
              >
                <UserAvatar user={user} size={u(32)} />
              </Pressable>
            </View>
          </View>

          {/* Main Content Stage with smooth hardware-accelerated page transitions */}
          <View
            style={[
              styles.stage,
              {
                paddingBottom: tabBarHeight + (hasTrack ? u(66) : u(6)),
              },
            ]}
          >
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: C.bg1 },
                animation: riseAnim,
                animationDuration: 200,
                gestureEnabled: true,
              }}
            >
              <Stack.Screen name="index" options={{ animation: tabAnim }} />
              <Stack.Screen name="liked" options={{ animation: tabAnim }} />
              <Stack.Screen name="library" options={{ animation: tabAnim }} />
              <Stack.Screen name="queue" options={{ animation: tabAnim }} />
              <Stack.Screen name="more" options={{ animation: tabAnim }} />
              <Stack.Screen name="search" options={{ animation: riseAnim }} />
              <Stack.Screen name="lyrics" options={{ animation: riseAnim }} />
              <Stack.Screen name="wrapped" options={{ animation: riseAnim }} />
              <Stack.Screen name="now-playing" options={{ animation: 'none' }} />
              <Stack.Screen name="playlist/[id]/index" options={{ animation: pushAnim }} />
              <Stack.Screen name="playlist/[id]/edit" options={{ animation: modalAnim }} />
              <Stack.Screen name="playlist/[id]/add" options={{ animation: modalAnim }} />
              <Stack.Screen name="playlist/new" options={{ animation: modalAnim }} />
              <Stack.Screen name="u/[username]" options={{ animation: pushAnim }} />
              <Stack.Screen name="settings" options={{ animation: pushAnim }} />
              <Stack.Screen name="import" options={{ animation: pushAnim }} />
              <Stack.Screen name="help" options={{ animation: pushAnim }} />
              <Stack.Screen name="info/[page]" options={{ animation: pushAnim }} />
            </Stack>
          </View>

          <MiniPlayer bottomOffset={miniBottom} />

          {/* Bottom Tab Bar */}
          <View style={[styles.tabBar, { height: tabBarHeight, paddingBottom: insets.bottom }]}>
            {TABS.map((t) => {
              const on = activeKey === t.key;
              return (
                <Pressable
                  key={t.key}
                  style={({ pressed }) => [styles.tabItem, pressed && styles.tabPressed]}
                  onPress={() => {
                    if (!on) router.navigate(t.href as any);
                  }}
                >
                  <View style={styles.tabIconWrap}>
                    <Icon
                      n={t.icon}
                      size={u(22)}
                      solid={on && (t.key === 'home' || t.key === 'liked')}
                      color={on ? C.text : C.text3}
                    />
                    {t.key === 'queue' && qBadge > 0 && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeTxt}>{qBadge > 99 ? '99+' : qBadge}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      </Animated.View>

      {/* Mobile-web-style full-screen NowPlaying slide-up overlay with blurred album backdrop */}
      <NowPlayingSheet progress={sheetProgress} />

      <ToastBar msg={toast} act={toastAct} />
      <GlobalSheets />
    </View>
  );
}

const styles = StyleSheet.create({
  outerRoot: {
    flex: 1,
    backgroundColor: '#000000',
  },
  shellWrap: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: C.bg0,
  },
  root: {
    flex: 1,
    backgroundColor: C.bg0,
  },
  pressed: {
    opacity: 0.7,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(8),
    backgroundColor: 'rgba(255, 176, 32, 0.14)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 176, 32, 0.35)',
    paddingHorizontal: u(14),
    paddingVertical: u(7),
  },
  offlineTxt: {
    flex: 1,
    color: C.warn,
    fontFamily: FONT.medium,
    fontSize: u(12),
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    backgroundColor: 'rgba(244, 86, 106, 0.14)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(244, 86, 106, 0.35)',
    paddingHorizontal: u(14),
    paddingVertical: u(7),
  },
  updateTxt: {
    flex: 1,
    color: C.text,
    fontFamily: FONT.medium,
    fontSize: u(12),
  },
  updateBtn: {
    backgroundColor: C.accent,
    paddingHorizontal: u(10),
    paddingVertical: u(4),
    borderRadius: R.pill,
  },
  updateBtnTxt: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: u(11),
  },
  topBar: {
    height: u(52),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: u(14),
    backgroundColor: C.bg0,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(14),
  },
  topIcon: {
    padding: u(4),
    position: 'relative',
  },
  bellDot: {
    position: 'absolute',
    top: u(3),
    right: u(3),
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.accent,
  },
  dlDot: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  dlDotTxt: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: 9,
  },
  stage: {
    flex: 1,
    backgroundColor: C.bg1,
    marginHorizontal: u(6),
    borderRadius: R.panel,
    overflow: 'hidden',
  },
  tabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    backgroundColor: 'rgba(14, 14, 18, 0.96)',
    borderTopWidth: 1,
    borderTopColor: C.line,
    paddingTop: u(6),
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: u(2),
  },
  tabPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.95 }],
  },
  tabIconWrap: {
    position: 'relative',
  },
  tabLabel: {
    color: C.text3,
    fontFamily: FONT.medium,
    fontSize: u(10),
  },
  tabLabelOn: {
    color: C.text,
    fontFamily: FONT.semi,
  },
  badge: {
    position: 'absolute',
    top: -u(4),
    right: -u(10),
    minWidth: u(16),
    height: u(15),
    borderRadius: u(8),
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeTxt: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: u(9),
  },
});
