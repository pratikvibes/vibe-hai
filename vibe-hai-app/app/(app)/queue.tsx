import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Icon from '@/components/Icon';
import { Empty } from '@/components/Rows';
import { SkelRows } from '@/components/Skeletons';
import type { T } from '@/api/types';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function QueueScreen() {
  const queue = usePlayerStore((s) => s.queue);
  const idx = usePlayerStore((s) => s.idx);
  const qLoaded = usePlayerStore((s) => s.qLoaded);
  const playing = usePlayerStore((s) => s.playing);
  const autoBusy = usePlayerStore((s) => s.autoBusy);
  const ctxName = usePlayerStore((s) => s.ctxName);
  const go = usePlayerStore((s) => s.go);
  const moveQ = usePlayerStore((s) => s.moveQ);
  const removeQ = usePlayerStore((s) => s.removeQ);
  const clearQ = usePlayerStore((s) => s.clearQ);
  const setSongMenu = useAppStore((s) => s.setSongMenu);

  const cur = queue[idx];
  const rest = queue.map((t, i) => ({ t, i })).filter((x) => x.i > idx);
  const mine = rest.filter((x) => !x.t.auto);
  const auto = rest.filter((x) => x.t.auto);
  const fromName = (ctxName || '').trim() || 'Your queue';

  const renderItem = ({ t, i }: { t: T; i: number }) => (
    <Pressable
      key={`${t.id}-${i}`}
      style={({ pressed }) => [styles.qrow, t.auto && styles.autoRow, pressed && styles.pressed]}
      onPress={() => go(i)}
      onLongPress={() => setSongMenu({ t, i, ctx: 'queue' })}
    >
      <Image source={{ uri: t.thumb }} style={styles.thumb} contentFit="cover" />
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={1}>{t.title}</Text>
        <Text style={styles.sub} numberOfLines={1}>{t.artist}</Text>
      </View>
      <View style={styles.actions}>
        {i > idx + 1 && (
          <Pressable style={styles.ib} onPress={() => moveQ(i, i - 1)} hitSlop={6}>
            <Icon n="up" size={u(16)} color={C.text3} />
          </Pressable>
        )}
        {i < queue.length - 1 && (
          <Pressable style={styles.ib} onPress={() => moveQ(i, i + 1)} hitSlop={6}>
            <Icon n="down" size={u(16)} color={C.text3} />
          </Pressable>
        )}
        <Pressable style={styles.ib} onPress={() => setSongMenu({ t, i, ctx: 'queue' })} hitSlop={6}>
          <Icon n="more" size={u(16)} color={C.text3} />
        </Pressable>
        <Pressable style={styles.ib} onPress={() => removeQ(i)} hitSlop={6}>
          <Icon n="x" size={u(16)} color={C.text3} />
        </Pressable>
      </View>
    </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.h1}>Queue</Text>
      {!qLoaded ? (
        <SkelRows n={6} />
      ) : !cur ? (
        <Empty
          title="Your queue is empty"
          body="Search for a song to start."
          href="/(app)/search"
          action="Search"
        />
      ) : (
        <>
          <Text style={styles.qh}>Now playing</Text>
          <Pressable style={[styles.qrow, styles.curRow]} onLongPress={() => setSongMenu({ t: cur, i: idx, ctx: 'queue' })}>
            <Image source={{ uri: cur.thumb }} style={styles.thumb} contentFit="cover" />
            <View style={styles.info}>
              <Text style={[styles.title, { color: C.accent }]} numberOfLines={1}>{cur.title}</Text>
              <Text style={styles.sub} numberOfLines={1}>{cur.artist}</Text>
            </View>
            {playing && (
              <View style={styles.eq}>
                <View style={[styles.eqBar, { height: u(12) }]} />
                <View style={[styles.eqBar, { height: u(16) }]} />
                <View style={[styles.eqBar, { height: u(9) }]} />
              </View>
            )}
          </Pressable>

          {mine.length > 0 && (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.qh}>Next from: {fromName}</Text>
                <Pressable onPress={clearQ}>
                  <Text style={styles.clearTxt}>Clear queue</Text>
                </Pressable>
              </View>
              {mine.map(renderItem)}
            </>
          )}

          {auto.length > 0 && (
            <>
              <Text style={styles.qh}>
                Next from: Autoplay <Text style={styles.qhSub}>· picked from your taste</Text>
              </Text>
              {auto.map(renderItem)}
            </>
          )}

          {!rest.length && (
            <Text style={styles.mute}>
              {autoBusy ? 'Finding more songs for you...' : 'That is the end of your queue.'}
            </Text>
          )}
          {rest.length > 0 && autoBusy && <Text style={styles.mute}>Finding more songs for you...</Text>}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(14), gap: u(10), paddingBottom: u(32) },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(26), marginBottom: u(4) },
  qh: { color: C.text2, fontFamily: FONT.bold, fontSize: u(13), marginTop: u(10) },
  qhSub: { color: C.text3, fontFamily: FONT.regular },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: u(10) },
  clearTxt: { color: C.accent, fontFamily: FONT.semi, fontSize: u(13) },
  qrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    paddingVertical: u(7),
    paddingHorizontal: u(8),
    borderRadius: R.card,
  },
  curRow: {
    backgroundColor: 'rgba(244, 86, 106, 0.1)',
  },
  autoRow: {
    opacity: 0.92,
  },
  pressed: { backgroundColor: C.bg3 },
  thumb: { width: u(44), height: u(44), borderRadius: R.thumb, backgroundColor: C.bg3 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: C.text, fontFamily: FONT.semi, fontSize: u(14.5) },
  sub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5) },
  actions: { flexDirection: 'row', alignItems: 'center', gap: u(2) },
  ib: { padding: u(6) },
  eq: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: u(16), paddingRight: u(4) },
  eqBar: { width: 3, backgroundColor: C.accent, borderRadius: 1.5 },
  mute: { color: C.text3, fontFamily: FONT.regular, fontSize: u(13), paddingVertical: u(12) },
});
