import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Empty } from '@/components/Rows';
import { SkelBox } from '@/components/Skeletons';
import { endpoints } from '@/api/endpoints';
import { C, FONT, R, u } from '@/theme/tokens';

const RANGES = ['month', 'year', 'all'] as const;

export default function WrappedScreen() {
  const [range, setRange] = useState<'month' | 'year' | 'all'>('all');
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    let live = true;
    setStats(null);
    endpoints.stats(range).then((d) => {
      if (live) setStats(d);
    });
    return () => {
      live = false;
    };
  }, [range]);

  const peak =
    stats?.peakHour === null || stats?.peakHour === undefined
      ? null
      : new Date(Date.UTC(2020, 0, 1, stats.peakHour)).getHours();
  const peakLabel = peak === null ? '-' : `${peak % 12 || 12}${peak < 12 ? 'am' : 'pm'}`;
  const maxPlays = Math.max(1, ...(stats?.tracks || []).map((t: any) => t.plays));

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.h1}>Your Wrapped</Text>

      <View style={styles.chips}>
        {RANGES.map((r) => (
          <Pressable
            key={r}
            style={[styles.chip, range === r && styles.chipOn]}
            onPress={() => setRange(r)}
          >
            <Text style={[styles.chipTxt, range === r && styles.chipTxtOn]}>
              {r === 'all' ? 'All time' : `Last ${r}`}
            </Text>
          </Pressable>
        ))}
      </View>

      {!stats ? (
        <View style={styles.cells}>
          {[0, 1, 2, 3].map((i) => (
            <SkelBox key={i} w="48%" h={u(86)} r={R.card} />
          ))}
        </View>
      ) : !stats.plays ? (
        <Empty
          title="No plays yet"
          body="A song counts after 30 seconds of listening. Play a few and come back."
          href="/(app)/search"
          action="Search"
        />
      ) : (
        <>
          <View style={styles.cells}>
            <View style={styles.cell}>
              <Text style={styles.big}>{stats.minutes}</Text>
              <Text style={styles.lbl}>minutes listened</Text>
            </View>
            <View style={styles.cell}>
              <Text style={styles.big}>{stats.plays}</Text>
              <Text style={styles.lbl}>songs played</Text>
            </View>
            <View style={styles.cell}>
              <Text style={styles.big}>{stats.streak}</Text>
              <Text style={styles.lbl}>{stats.streak === 1 ? 'day streak' : 'days streak'}</Text>
            </View>
            <View style={styles.cell}>
              <Text style={styles.big}>{peakLabel}</Text>
              <Text style={styles.lbl}>busiest hour</Text>
            </View>
          </View>

          <View style={styles.sec}>
            <Text style={styles.secH}>Top songs</Text>
            {(stats.tracks || []).map((t: any, i: number) => (
              <View key={t.id} style={styles.rank}>
                <Text style={styles.rankN}>{String(i + 1).padStart(2, '0')}</Text>
                <View style={{ flex: 1, gap: u(4) }}>
                  <Text style={styles.rankTitle} numberOfLines={1}>{t.title}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${(t.plays / maxPlays) * 100}%` }]} />
                  </View>
                </View>
                <Text style={styles.rankX}>{t.plays}x</Text>
              </View>
            ))}
          </View>

          <View style={styles.sec}>
            <Text style={styles.secH}>Top artists</Text>
            {(stats.artists || []).map((a: any, i: number) => (
              <View key={i} style={styles.rank}>
                <Text style={styles.rankN}>{String(i + 1).padStart(2, '0')}</Text>
                <Text style={[styles.rankTitle, { flex: 1 }]} numberOfLines={1}>{a.artist}</Text>
                <Text style={styles.rankX}>{a.plays}x</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(14), gap: u(16), paddingBottom: u(32) },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(26) },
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
  cells: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: u(10) },
  cell: {
    width: '48.5%',
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
    gap: u(4),
  },
  big: { color: C.accent, fontFamily: FONT.black, fontSize: u(28) },
  lbl: { color: C.text2, fontFamily: FONT.medium, fontSize: u(12.5) },
  sec: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
    gap: u(12),
  },
  secH: { color: C.text, fontFamily: FONT.bold, fontSize: u(17) },
  rank: { flexDirection: 'row', alignItems: 'center', gap: u(10) },
  rankN: { color: C.text3, fontFamily: FONT.bold, fontSize: u(13), width: u(24) },
  rankTitle: { color: C.text, fontFamily: FONT.semi, fontSize: u(14) },
  rankX: { color: C.text2, fontFamily: FONT.bold, fontSize: u(13) },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: C.bg4, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: C.accent },
});
