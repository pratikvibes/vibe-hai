import React from 'react';
import { StyleSheet, View } from 'react-native';
import { C, R, u } from '@/theme/tokens';

export function SkelBox({
  w,
  h,
  r = 6,
  style,
}: {
  w: number | string;
  h: number;
  r?: number;
  style?: any;
}) {
  return (
    <View
      style={[
        {
          width: w as any,
          height: h,
          borderRadius: r,
          backgroundColor: C.bg3,
        },
        style,
      ]}
    />
  );
}

export function SkelRows({ n = 8 }: { n?: number }) {
  return (
    <View style={styles.rows}>
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={styles.row}>
          <SkelBox w={u(46)} h={u(46)} r={R.thumb} />
          <View style={styles.col}>
            <SkelBox w={`${62 - (i % 3) * 10}%`} h={u(14)} />
            <SkelBox w={`${32 + (i % 4) * 6}%`} h={u(11)} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function SkelCards({ n = 4 }: { n?: number }) {
  return (
    <View style={styles.cards}>
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={styles.card}>
          <SkelBox w={u(140)} h={u(140)} r={R.card} />
          <SkelBox w="75%" h={u(13)} />
          <SkelBox w="48%" h={u(11)} />
        </View>
      ))}
    </View>
  );
}

export function SkelHome() {
  return (
    <View style={styles.home}>
      <SkelBox w={190} h={u(28)} r={8} />
      <View style={styles.chips}>
        {[72, 64, 58, 92, 68].map((w, idx) => (
          <SkelBox key={idx} w={w} h={u(32)} r={R.pill} />
        ))}
      </View>
      <View style={styles.quickGrid}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.quickItem}>
            <SkelBox w={u(48)} h={u(48)} r={R.thumb} />
            <SkelBox w="56%" h={u(13)} />
          </View>
        ))}
      </View>
      <SkelBox w={140} h={u(20)} />
      <SkelCards n={3} />
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: u(10), paddingVertical: u(8) },
  row: { flexDirection: 'row', alignItems: 'center', gap: u(12), paddingHorizontal: u(8) },
  col: { flex: 1, gap: u(6) },
  cards: { flexDirection: 'row', gap: u(12), paddingVertical: u(8) },
  card: { width: u(140), gap: u(6) },
  home: { gap: u(16), paddingVertical: u(8) },
  chips: { flexDirection: 'row', gap: u(8) },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: u(8) },
  quickItem: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    backgroundColor: C.bg2,
    borderRadius: R.thumb,
    paddingRight: u(8),
  },
});
