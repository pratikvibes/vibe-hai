import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { LikedCover, PlaylistCover } from '@/components/Cover';
import { Empty } from '@/components/Rows';
import { SkelCards, SkelHome } from '@/components/Skeletons';
import { CATS, type T } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { getMergedLists, useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { useRecentStore } from '@/state/recentStore';
import { C, FONT, R, u } from '@/theme/tokens';

type ExtraHome = { recent: T[]; because: { seed: T; tracks: T[] } | null; daily: T[] } | null;

function Shelf({
  title,
  sub,
  tracks,
  name,
  playAll,
}: {
  title: string;
  sub?: string;
  tracks: T[];
  name: string;
  playAll?: boolean;
}) {
  const playNow = usePlayerStore((s) => s.playNow);
  const setSongMenu = useAppStore((s) => s.setSongMenu);
  if (!tracks.length) return null;

  return (
    <View style={styles.shelf}>
      <View style={styles.shelfHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.secTitle} numberOfLines={1}>{title}</Text>
          {sub ? <Text style={styles.secSub} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {playAll && (
          <Pressable style={styles.playMixBtn} onPress={() => playNow(tracks, 0, name)}>
            <Icon n="play" solid size={u(14)} color={C.accentInk} />
            <Text style={styles.playMixTxt}>Play mix</Text>
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
        {tracks.slice(0, 12).map((t, i) => (
          <Pressable
            key={`${t.id}-${i}`}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            onPress={() => playNow(tracks, i, name)}
            onLongPress={() => setSongMenu({ t, i, ctx: 'search' })}
          >
            <View style={styles.cardArtWrap}>
              <Image source={{ uri: t.thumb }} style={styles.cardArt} contentFit="cover" transition={120} />
              <View style={styles.cardPlay}>
                <Icon n="play" solid size={u(16)} color={C.accentInk} />
              </View>
            </View>
            <Text style={styles.cardTitle} numberOfLines={1}>{t.title}</Text>
            <Text style={styles.cardSub} numberOfLines={1}>{t.artist}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default function HomeScreen() {
  const queue = usePlayerStore((s) => s.queue);
  const idx = usePlayerStore((s) => s.idx);
  const qLoaded = usePlayerStore((s) => s.qLoaded);
  const playing = usePlayerStore((s) => s.playing);
  const toggle = usePlayerStore((s) => s.toggle);
  const go = usePlayerStore((s) => s.go);

  const rawLists = useAppStore((s) => s.rawLists);
  const openListDetail = useAppStore((s) => s.openListDetail);
  const listsReady = useAppStore((s) => s.listsReady);
  const loadLists = useAppStore((s) => s.loadLists);
  const setSongMenu = useAppStore((s) => s.setSongMenu);
  const addRecent = useRecentStore((s) => s.add);

  const [extra, setExtra] = useState<ExtraHome>(null);
  const [xLoad, setXLoad] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchHome = async () => {
    const d = await endpoints.home();
    if (!d?.error) setExtra(d);
    setXLoad(false);
  };

  useEffect(() => {
    fetchHome();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchHome(), loadLists()]);
    setRefreshing(false);
  };

  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const track = queue[idx];
  const lists = getMergedLists(rawLists, openListDetail);

  const openMood = (c: string) => {
    const query = `${c} songs`;
    addRecent({ k: 'q', q: query });
    router.push(`/(app)/search?q=${encodeURIComponent(query)}` as any);
  };

  if (!listsReady && !qLoaded) {
    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <SkelHome />
      </ScrollView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.accent} />}
    >
      <Text style={styles.greeting}>{hello}</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {CATS.map((c) => (
          <Pressable key={c} style={styles.chip} onPress={() => openMood(c)}>
            <Text style={styles.chipTxt}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {track && (
        <Pressable
          style={({ pressed }) => [styles.cont, pressed && styles.pressed]}
          onPress={() => useAppStore.getState().setNowPlayingOpen(true)}
          onLongPress={() => setSongMenu({ t: track, i: idx, ctx: 'search' })}
        >
          <Image source={{ uri: track.thumb }} style={styles.contImg} contentFit="cover" />
          <View style={styles.contInfo}>
            <Text style={styles.kicker}>Continue</Text>
            <Text style={styles.contTitle} numberOfLines={1}>{track.title}</Text>
            <Text style={styles.contSub} numberOfLines={1}>{track.artist}</Text>
          </View>
          <Pressable
            style={styles.playBig}
            onPress={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            <Icon n={playing ? 'pause' : 'play'} solid size={u(22)} color={C.accentInk} />
          </Pressable>
        </Pressable>
      )}

      {/* Quick access tiles */}
      <View style={styles.quickGrid}>
        <Pressable style={styles.quickTile} onPress={() => router.push('/(app)/liked')}>
          <LikedCover size={u(46)} radius={R.thumb} iconSize={u(18)} />
          <Text style={styles.quickTxt} numberOfLines={2}>Liked Songs</Text>
        </Pressable>
        {lists.slice(0, 7).map((p) => (
          <Pressable
            key={p.id}
            style={styles.quickTile}
            onPress={() => router.push(`/(app)/playlist/${p.id}` as any)}
          >
            <PlaylistCover p={p} size={u(46)} radius={R.thumb} iconSize={u(18)} />
            <Text style={styles.quickTxt} numberOfLines={2}>{p.name}</Text>
          </Pressable>
        ))}
      </View>

      {qLoaded && queue.length > 0 ? (
        <View style={styles.shelf}>
          <Text style={styles.secTitle}>Jump back in</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
            {queue
              .map((t, i) => ({ t, i }))
              .filter((x) => !x.t.auto)
              .slice(0, 10)
              .map(({ t, i }) => (
                <Pressable
                  key={`${t.id}-${i}`}
                  style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                  onPress={() => go(i)}
                  onLongPress={() => setSongMenu({ t, i, ctx: 'queue' })}
                >
                  <View style={styles.cardArtWrap}>
                    <Image source={{ uri: t.thumb }} style={styles.cardArt} contentFit="cover" />
                    <View style={styles.cardPlay}>
                      <Icon n="play" solid size={u(16)} color={C.accentInk} />
                    </View>
                  </View>
                  <Text style={styles.cardTitle} numberOfLines={1}>{t.title}</Text>
                  <Text style={styles.cardSub} numberOfLines={1}>{t.artist}</Text>
                </Pressable>
              ))}
          </ScrollView>
        </View>
      ) : qLoaded ? (
        <Empty
          title="Search for a song to start your first queue"
          body="Type in the search bar and songs appear as you type. Play one song and the queue fills itself with songs you will like."
          href="/(app)/search"
          action="Browse"
        />
      ) : null}

      {xLoad && <SkelCards n={3} />}

      {extra && (
        <>
          <Shelf title="Recently played" tracks={extra.recent || []} name="Recently played" />
          {extra.because && (
            <Shelf
              title={`Because you liked ${extra.because.seed.title}`}
              sub={extra.because.seed.artist}
              tracks={extra.because.tracks}
              name={`Because you liked ${extra.because.seed.title}`}
            />
          )}
          <Shelf
            title="Your daily mix"
            sub="Fresh songs picked from your likes and listening. Changes every day."
            tracks={extra.daily || []}
            name="Your daily mix"
            playAll
          />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: u(14),
    gap: u(18),
  },
  greeting: {
    color: C.text,
    fontFamily: FONT.black,
    fontSize: u(28),
    letterSpacing: -0.5,
  },
  chips: {
    gap: u(8),
  },
  chip: {
    backgroundColor: C.bg3,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: u(14),
    paddingVertical: u(7),
    borderRadius: R.pill,
  },
  chipTxt: {
    color: C.text,
    fontFamily: FONT.medium,
    fontSize: u(13),
  },
  cont: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(12),
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(10),
  },
  contImg: {
    width: u(66),
    height: u(66),
    borderRadius: R.thumb,
    backgroundColor: C.bg3,
  },
  contInfo: {
    flex: 1,
    minWidth: 0,
    gap: u(2),
  },
  kicker: {
    color: C.accent,
    fontFamily: FONT.bold,
    fontSize: u(11),
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  contTitle: {
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: u(16),
  },
  contSub: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(13),
  },
  playBig: {
    width: u(46),
    height: u(46),
    borderRadius: u(23),
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: u(8),
  },
  quickTile: {
    width: '48.7%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    backgroundColor: C.bg2,
    borderRadius: R.thumb,
    paddingRight: u(8),
    overflow: 'hidden',
  },
  quickTxt: {
    flex: 1,
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(12.5),
  },
  shelf: {
    gap: u(10),
  },
  shelfHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: u(10),
  },
  secTitle: {
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: u(19),
  },
  secSub: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(12),
    marginTop: 2,
  },
  playMixBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(5),
    backgroundColor: C.accent,
    paddingHorizontal: u(12),
    paddingVertical: u(6),
    borderRadius: R.pill,
  },
  playMixTxt: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: u(12),
  },
  hList: {
    gap: u(12),
  },
  card: {
    width: u(136),
    gap: u(6),
  },
  pressed: { opacity: 0.8 },
  cardArtWrap: {
    position: 'relative',
  },
  cardArt: {
    width: u(136),
    height: u(136),
    borderRadius: R.card,
    backgroundColor: C.bg3,
  },
  cardPlay: {
    position: 'absolute',
    right: u(8),
    bottom: u(8),
    width: u(34),
    height: u(34),
    borderRadius: u(17),
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  cardTitle: {
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(13.5),
  },
  cardSub: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(12),
  },
});
