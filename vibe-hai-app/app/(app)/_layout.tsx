import React, { useEffect } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, Slot, router, usePathname } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { LogoWordmark } from '@/components/Logo';
import { UserAvatar } from '@/components/Cover';
import MiniPlayer from '@/components/MiniPlayer';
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
  const toast = useAppStore((s) => s.toast);
  const toastAct = useAppStore((s) => s.toastAct);

  const initPlayerState = usePlayerStore((s) => s.initPlayerState);
  const queue = usePlayerStore((s) => s.queue);
  const idx = usePlayerStore((s) => s.idx);
  const curTrack = queue[idx];

  const dlTasks = useDownloadsStore((s) => s.tasks);
  const activeDlCount = dlTasks.filter(
    (t) => t.status === 'queued' || t.status === 'fetching' || t.status === 'saving'
  ).length;

  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (authStatus === 'authed') {
      initPlayerState();
    }
  }, [authStatus, initPlayerState]);

  if (authStatus !== 'authed') {
    return <Redirect href="/(auth)/login" />;
  }

  const isFullscreenSheet = pathname === '/now-playing';
  const qBadge = queue.filter((t, i) => i > idx && !t.auto).length;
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

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <PlayerHost />

      {!isFullscreenSheet && (
        <>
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
            <Pressable onPress={() => router.replace('/(app)')}>
              <LogoWordmark height={u(28)} />
            </Pressable>

            <View style={styles.topRight}>
              <Pressable
                style={styles.topIcon}
                onPress={() => router.push('/(app)/search')}
                hitSlop={6}
              >
                <Icon n="search" size={u(21)} color={C.text} />
              </Pressable>

              <Pressable
                style={styles.topIcon}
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
                style={styles.topIcon}
                onPress={() => setActivityOpen(true)}
                hitSlop={6}
              >
                <Icon n="bell" size={u(20)} color={C.text} />
                {unreadActivity > 0 && <View style={styles.bellDot} />}
              </Pressable>

              <Pressable onPress={() => router.push('/(app)/more')} hitSlop={6}>
                <UserAvatar user={user} size={u(32)} />
              </Pressable>
            </View>
          </View>
        </>
      )}

      {/* Main Content Stage */}
      <View
        style={[
          styles.stage,
          !isFullscreenSheet && {
            paddingBottom: tabBarHeight + (curTrack ? u(66) : u(6)),
          },
        ]}
      >
        <Slot />
      </View>

      {!isFullscreenSheet && (
        <>
          <MiniPlayer bottomOffset={miniBottom} />

          {/* Bottom Tab Bar */}
          <View style={[styles.tabBar, { height: tabBarHeight, paddingBottom: insets.bottom }]}>
            {TABS.map((t) => {
              const on = activeKey === t.key;
              return (
                <Pressable
                  key={t.key}
                  style={styles.tabItem}
                  onPress={() => router.push(t.href as any)}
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
        </>
      )}

      <ToastBar msg={toast} act={toastAct} />
      <GlobalSheets />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.bg0,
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
