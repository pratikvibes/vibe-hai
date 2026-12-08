import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { UserAvatar } from '@/components/Cover';
import { useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function MoreScreen() {
  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);
  const setDownloadsOpen = useAppStore((s) => s.setDownloadsOpen);

  const shown = user?.display_name || user?.username || '';

  const rows: { label: string; icon: string; onPress: () => void }[] = [
    {
      label: 'My profile',
      icon: 'user',
      onPress: () => router.push(`/(app)/u/${encodeURIComponent(user?.username || '')}` as any),
    },
    { label: 'Wrapped', icon: 'stats', onPress: () => router.push('/(app)/wrapped') },
    { label: 'Import from Spotify', icon: 'import', onPress: () => router.push('/(app)/import') },
    { label: 'Lyrics', icon: 'lyrics', onPress: () => router.push('/(app)/lyrics') },
    { label: 'Downloads', icon: 'mp3', onPress: () => setDownloadsOpen(true) },
    { label: 'Settings', icon: 'gear', onPress: () => router.push('/(app)/settings') },
    { label: 'Help & Contact', icon: 'help', onPress: () => router.push('/(app)/help') },
    { label: 'About', icon: 'info', onPress: () => router.push('/(app)/info/about' as any) },
  ];

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.head}>
        <UserAvatar user={user} size={u(56)} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{shown}</Text>
          <Text style={styles.email}>{user?.email}</Text>
        </View>
      </View>

      <View style={styles.list}>
        {rows.map((r) => (
          <Pressable
            key={r.label}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            onPress={r.onPress}
          >
            <Icon n={r.icon} size={u(20)} color={C.text2} />
            <Text style={styles.rowTxt}>{r.label}</Text>
            <Icon n="right" size={u(18)} color={C.text3} />
          </Pressable>
        ))}
      </View>

      <Pressable style={styles.logoutBtn} onPress={logout}>
        <Icon n="logout" size={u(20)} color={C.danger} />
        <Text style={styles.logoutTxt}>Log out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(14), gap: u(16), paddingBottom: u(32) },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(14),
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
  },
  name: { color: C.text, fontFamily: FONT.bold, fontSize: u(18) },
  email: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13), marginTop: 2 },
  list: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(14),
    paddingHorizontal: u(16),
    paddingVertical: u(14),
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  pressed: { backgroundColor: C.bg3 },
  rowTxt: { flex: 1, color: C.text, fontFamily: FONT.semi, fontSize: u(15) },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: u(10),
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.35)',
    borderRadius: R.card,
    paddingVertical: u(14),
  },
  logoutTxt: { color: C.danger, fontFamily: FONT.bold, fontSize: u(15) },
});
