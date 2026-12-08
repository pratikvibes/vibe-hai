import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { LikedCover, UserAvatar } from '@/components/Cover';
import { Empty, TrackRow } from '@/components/Rows';
import { SkelRows } from '@/components/Skeletons';
import { countOf, total } from '@/api/types';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { useDownloadsStore } from '@/state/downloadsStore';
import { C, FONT, u } from '@/theme/tokens';

export default function LikedScreen() {
  const likes = useAppStore((s) => s.likes);
  const likesReady = useAppStore((s) => s.likesReady);
  const user = useAppStore((s) => s.user);
  const enqueuePlaylist = useDownloadsStore((s) => s.enqueuePlaylist);
  const playNow = usePlayerStore((s) => s.playNow);
  const setShuffle = usePlayerStore((s) => s.setShuffle);

  if (!likesReady) {
    return (
      <View style={styles.pad}>
        <SkelRows n={8} />
      </View>
    );
  }

  const header = (
    <View style={styles.heroWrap}>
      <View style={styles.hero}>
        <LikedCover size={u(124)} radius={u(12)} iconSize={u(54)} />
        <View style={styles.heroText}>
          <Text style={styles.kicker}>Playlist</Text>
          <Text style={styles.title}>Liked Songs</Text>
          <View style={styles.ownerRow}>
            <UserAvatar user={user} size={u(22)} />
            <Text style={styles.ownerTxt}>
              {user?.display_name || user?.username} · {countOf(likes.length)}
              {likes.length ? `, ${total(likes)}` : ''}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.actionRow}>
        <Pressable
          style={[styles.playBig, !likes.length && { opacity: 0.4 }]}
          disabled={!likes.length}
          onPress={() => playNow(likes, 0, 'Liked Songs', true)}
        >
          <Icon n="play" solid size={u(22)} color={C.accentInk} />
        </Pressable>
        <Pressable
          style={[styles.actBtn, !likes.length && { opacity: 0.4 }]}
          disabled={!likes.length}
          onPress={() => {
            setShuffle(true);
            playNow(likes, Math.floor(Math.random() * likes.length), 'Liked Songs', true);
          }}
        >
          <Icon n="shuffle" size={u(22)} color={C.text} />
        </Pressable>
        <Pressable
          style={[styles.actBtn, !likes.length && { opacity: 0.4 }]}
          disabled={!likes.length}
          onPress={() => enqueuePlaylist('Liked Songs', likes)}
        >
          <Icon n="mp3" size={u(22)} color={C.text} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <FlatList
      data={likes}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <Empty
          title="No likes yet"
          body="Tap + on any song and it will wait for you here."
          href="/(app)/search"
          action="Search"
        />
      }
      renderItem={({ item, index }) => (
        <TrackRow
          t={item}
          i={index}
          ctx="liked"
          dated
          onPlay={() => playNow(likes, index, 'Liked Songs', true)}
        />
      )}
      contentContainerStyle={styles.pad}
    />
  );
}

const styles = StyleSheet.create({
  pad: { padding: u(12), paddingBottom: u(28) },
  heroWrap: { gap: u(14), marginBottom: u(12) },
  hero: { flexDirection: 'row', gap: u(14), alignItems: 'center' },
  heroText: { flex: 1, gap: u(4) },
  kicker: {
    color: C.text2,
    fontFamily: FONT.bold,
    fontSize: u(11),
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  title: {
    color: C.text,
    fontFamily: FONT.black,
    fontSize: u(26),
  },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: u(7), flexWrap: 'wrap' },
  ownerTxt: { color: C.text2, fontFamily: FONT.medium, fontSize: u(13) },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: u(12) },
  playBig: {
    width: u(48),
    height: u(48),
    borderRadius: u(24),
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actBtn: {
    width: u(42),
    height: u(42),
    borderRadius: u(21),
    backgroundColor: C.bg3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
