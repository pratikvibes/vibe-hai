import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { LikedCover, PlaylistCover } from '@/components/Cover';
import { Empty } from '@/components/Rows';
import { SkelCards } from '@/components/Skeletons';
import { countOf, total, totalSecs } from '@/api/types';
import { getMergedLists, useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function LibraryScreen() {
  const rawLists = useAppStore((s) => s.rawLists);
  const openListDetail = useAppStore((s) => s.openListDetail);
  const likes = useAppStore((s) => s.likes);
  const listsReady = useAppStore((s) => s.listsReady);
  const likesReady = useAppStore((s) => s.likesReady);
  const loadLists = useAppStore((s) => s.loadLists);
  const loadLikes = useAppStore((s) => s.loadLikes);

  const [filter, setFilter] = useState<'' | 'lists' | 'liked'>('');
  const [refreshing, setRefreshing] = useState(false);

  const lists = getMergedLists(rawLists, openListDetail);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadLists(), loadLikes()]);
    setRefreshing(false);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.accent} />}
    >
      <View style={styles.topRow}>
        <View>
          <Text style={styles.h1}>Your Library</Text>
          <Text style={styles.sub}>
            {listsReady ? `${lists.length} ${lists.length === 1 ? 'playlist' : 'playlists'}` : 'Loading...'}
          </Text>
        </View>
        <Pressable style={styles.newBtn} onPress={() => router.push('/(app)/playlist/new')}>
          <Icon n="plus" size={u(16)} color={C.accentInk} />
          <Text style={styles.newBtnTxt}>New playlist</Text>
        </Pressable>
      </View>

      <View style={styles.chips}>
        <Pressable
          style={[styles.chip, filter === 'lists' && styles.chipOn]}
          onPress={() => setFilter(filter === 'lists' ? '' : 'lists')}
        >
          <Text style={[styles.chipTxt, filter === 'lists' && styles.chipTxtOn]}>Playlists</Text>
        </Pressable>
        <Pressable
          style={[styles.chip, filter === 'liked' && styles.chipOn]}
          onPress={() => setFilter(filter === 'liked' ? '' : 'liked')}
        >
          <Text style={[styles.chipTxt, filter === 'liked' && styles.chipTxtOn]}>Liked</Text>
        </Pressable>
      </View>

      {!listsReady || !likesReady ? (
        <SkelCards n={4} />
      ) : (
        <>
          {!lists.length && filter !== 'liked' && (
            <Empty
              title="Make your first playlist"
              body="Give it a name and a cover. A playlist holds up to 500 songs."
              action="New playlist"
              onAction={() => router.push('/(app)/playlist/new')}
            />
          )}

          <View style={styles.grid}>
            {filter !== 'lists' && (
              <Pressable style={styles.card} onPress={() => router.push('/(app)/liked')}>
                <LikedCover size={u(156)} radius={R.card} iconSize={u(52)} />
                <Text style={styles.cardName} numberOfLines={1}>Liked Songs</Text>
                <Text style={styles.cardSub} numberOfLines={1}>
                  {countOf(likes.length)}
                  {likes.length ? ` · ${total(likes)}` : ''}
                </Text>
              </Pressable>
            )}

            {filter !== 'liked' &&
              lists.map((p) => (
                <Pressable
                  key={p.id}
                  style={styles.card}
                  onPress={() => router.push(`/(app)/playlist/${p.id}` as any)}
                >
                  <PlaylistCover p={p} size={u(156)} radius={R.card} iconSize={u(52)} />
                  <Text style={styles.cardName} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.cardSub} numberOfLines={1}>
                    {countOf(p.count)}
                    {p.secs ? ` · ${totalSecs(p.secs)}` : ''}
                  </Text>
                </Pressable>
              ))}

            {filter !== 'liked' && (
              <Pressable style={styles.card} onPress={() => router.push('/(app)/playlist/new')}>
                <View style={styles.dashedCard}>
                  <Icon n="plus" size={u(36)} color={C.text2} />
                </View>
                <Text style={styles.cardName}>New playlist</Text>
                <Text style={styles.cardSub}>Name it, add a cover</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(14), gap: u(14), paddingBottom: u(30) },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(26) },
  sub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13), marginTop: 2 },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(5),
    backgroundColor: C.accent,
    paddingHorizontal: u(14),
    paddingVertical: u(8),
    borderRadius: R.pill,
  },
  newBtnTxt: { color: C.accentInk, fontFamily: FONT.bold, fontSize: u(13) },
  chips: { flexDirection: 'row', gap: u(8) },
  chip: {
    backgroundColor: C.bg3,
    paddingHorizontal: u(14),
    paddingVertical: u(7),
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.line,
  },
  chipOn: { backgroundColor: C.text, borderColor: C.text },
  chipTxt: { color: C.text, fontFamily: FONT.medium, fontSize: u(13) },
  chipTxtOn: { color: C.bg0, fontFamily: FONT.bold },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: u(18),
  },
  card: {
    width: '48%',
    gap: u(5),
  },
  cardName: { color: C.text, fontFamily: FONT.semi, fontSize: u(14.5), marginTop: u(3) },
  cardSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12) },
  dashedCard: {
    width: u(156),
    height: u(156),
    borderRadius: R.card,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: C.lineStrong,
    backgroundColor: C.bg2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
