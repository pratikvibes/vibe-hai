import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { Empty } from '@/components/Rows';
import { SkelRows } from '@/components/Skeletons';
import type { Line } from '@/api/types';
import { usePlayerStore } from '@/state/playerStore';
import { C, FONT, R, u } from '@/theme/tokens';

const SRC: Record<string, string> = {
  lrclib: 'LRCLIB',
  netease: 'NetEase',
  qq: 'QQ Music',
  'lyrics.ovh': 'lyrics.ovh',
  kugou: 'Kugou',
  simpmusic: 'SimpMusic',
  lrcmux: 'lrcmux',
  youtube: 'YouTube captions',
};

const NOTE: Record<string, string> = {
  captions: 'Lined up with this video’s captions.',
  'captions-only': 'Built from auto-captions, so some words may be off.',
  estimated: 'Timing is estimated for this song. Tap Sync on the line you are hearing to lock it in.',
};

function activeLine(lines: Line[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let a = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (lines[m].t <= t) {
      a = m;
      lo = m + 1;
    } else {
      hi = m - 1;
    }
  }
  return a;
}

export default function LyricsScreen() {
  const track = usePlayerStore((s) => s.queue[s.idx]);
  const lyr = usePlayerStore((s) => s.lyr);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const cur = usePlayerStore((s) => s.cur);
  const offset = usePlayerStore((s) => s.offset);
  const setOffset = usePlayerStore((s) => s.setOffset);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const [pick, setPick] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const lineY = useRef<Record<number, number>>({});
  const touchedAt = useRef(0);

  useEffect(() => {
    setPick(false);
    lineY.current = {};
  }, [track?.id]);

  const lines = lyr?.lines || [];
  const activeIdx = useMemo(() => activeLine(lines, cur + offset), [lines, cur, offset]);

  useEffect(() => {
    if (activeIdx < 0 || Date.now() - touchedAt.current < 3500) return;
    const y = lineY.current[activeIdx];
    if (typeof y === 'number') {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - u(140)), animated: true });
    }
  }, [activeIdx]);

  if (!track) {
    return (
      <View style={styles.pad}>
        <Text style={styles.h1}>Lyrics</Text>
        <Empty
          title="Play a song"
          body="Play a song and its lyrics follow along here."
          href="/(app)/search"
          action="Find a song"
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <Text style={styles.h1}>Lyrics</Text>
        <Text style={styles.songTitle} numberOfLines={1}>{track.title}</Text>
        <Text style={styles.songSub} numberOfLines={1}>
          {track.artist}
          {lyr?.source ? ` · via ${SRC[lyr.source] || lyr.source}` : ''}
        </Text>

        {lines.length > 0 && (
          <View style={styles.syncRow}>
            <Pressable style={styles.syncBtn} onPress={() => setOffset(+(offset - 0.5).toFixed(1))}>
              <Text style={styles.syncTxt}>−0.5</Text>
            </Pressable>
            <Text style={styles.offsetTxt}>
              {offset > 0 ? '+' : ''}
              {offset.toFixed(1)}s
            </Text>
            <Pressable style={styles.syncBtn} onPress={() => setOffset(+(offset + 0.5).toFixed(1))}>
              <Text style={styles.syncTxt}>+0.5</Text>
            </Pressable>
            <Pressable
              style={[styles.syncBtn, pick && styles.syncBtnOn]}
              onPress={() => setPick(!pick)}
            >
              <Text style={[styles.syncTxt, pick && styles.syncTxtOn]}>
                {pick ? 'Cancel' : 'Sync'}
              </Text>
            </Pressable>
            {offset !== 0 && !pick && (
              <Pressable style={styles.syncBtn} onPress={() => setOffset(0)}>
                <Text style={styles.syncTxt}>Reset</Text>
              </Pressable>
            )}
          </View>
        )}

        {pick && <Text style={styles.hint}>Tap the line you are hearing right now.</Text>}
        {!pick && lyr?.sync && <Text style={styles.hint}>{NOTE[lyr.sync]}</Text>}
      </View>

      {lyricsLoading ? (
        <View style={styles.pad}>
          <SkelRows n={6} />
        </View>
      ) : !lines.length && !lyr?.plain ? (
        <View style={styles.none}>
          <Icon n="lyrics" size={u(32)} color={C.text3} />
          <Text style={styles.noneTitle}>No lyrics found for this one</Text>
          <Text style={styles.noneSub}>Live titles sometimes differ from the studio version.</Text>
        </View>
      ) : !lines.length ? (
        <ScrollView contentContainerStyle={styles.plainWrap}>
          <Text style={styles.plainTxt}>{lyr?.plain}</Text>
        </ScrollView>
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.linesWrap}
          onScrollBeginDrag={() => {
            touchedAt.current = Date.now();
          }}
        >
          {lines.map((l, i) => {
            const isAct = i === activeIdx;
            const isPast = i < activeIdx;
            return (
              <Pressable
                key={i}
                onLayout={(e) => {
                  lineY.current[i] = e.nativeEvent.layout.y;
                }}
                onPress={() => {
                  if (pick) {
                    setOffset(+(l.t - cur).toFixed(1));
                    setPick(false);
                  } else {
                    seekTo(Math.max(0, l.t - offset));
                  }
                }}
                style={styles.lineBtn}
              >
                <Text
                  style={[
                    styles.lineTxt,
                    isPast && styles.linePast,
                    isAct && styles.lineActive,
                    pick && styles.linePick,
                  ]}
                >
                  {l.s || '♪'}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pad: { padding: u(14), gap: u(10) },
  top: {
    padding: u(14),
    gap: u(4),
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(24) },
  songTitle: { color: C.text, fontFamily: FONT.bold, fontSize: u(16), marginTop: u(4) },
  songSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13) },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(8),
    marginTop: u(8),
    flexWrap: 'wrap',
  },
  syncBtn: {
    backgroundColor: C.bg3,
    paddingHorizontal: u(11),
    paddingVertical: u(5),
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.line,
  },
  syncBtnOn: { backgroundColor: C.accent, borderColor: C.accent },
  syncTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(12) },
  syncTxtOn: { color: C.accentInk },
  offsetTxt: { color: C.text2, fontFamily: FONT.medium, fontSize: u(12), minWidth: u(38), textAlign: 'center' },
  hint: { color: C.accent, fontFamily: FONT.medium, fontSize: u(12), marginTop: u(4) },
  none: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: u(24), gap: u(8) },
  noneTitle: { color: C.text, fontFamily: FONT.bold, fontSize: u(17) },
  noneSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13.5), textAlign: 'center' },
  plainWrap: { padding: u(18), paddingBottom: u(40) },
  plainTxt: { color: C.text, fontFamily: FONT.regular, fontSize: u(16), lineHeight: u(26) },
  linesWrap: { padding: u(18), paddingBottom: u(80), gap: u(14) },
  lineBtn: { paddingVertical: u(3) },
  lineTxt: { color: C.text3, fontFamily: FONT.bold, fontSize: u(20), lineHeight: u(28) },
  linePast: { color: C.text2, opacity: 0.7 },
  lineActive: { color: C.text, fontSize: u(23), lineHeight: u(31) },
  linePick: { color: C.accent },
});
