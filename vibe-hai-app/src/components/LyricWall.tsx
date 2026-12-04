import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { C, FONT } from '@/theme/tokens';

const LINES = [
  'In love with the shape of you',
  'Dancing slow beneath the neon glow',
  'Two hearts keeping time to the beat',
  'Put the old record on the jukebox',
  'Pull me closer like a magnet tonight',
  'Lost in the rhythm of the crowded room',
  'Every step says what words can’t say',
  'Spin me round till the morning light',
  'Feel the bass in your heartbeat tonight',
  'Discovering something brand new every day',
  'Turn it up and let the night play on',
  'Waking up with your melody on repeat',
];

const N = LINES.length;
const OPACITY = [1, 0.34, 0.2, 0.12, 0.06];

export default function LyricWall({ reduceMotion = false }: { reduceMotion?: boolean }) {
  const [n, setN] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const t = setInterval(() => setN((x) => x + 1), 3000);
    return () => clearInterval(t);
  }, [reduceMotion]);

  return (
    <View style={styles.wrap} pointerEvents="none">
      {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((d) => {
        const k = n + d;
        const text = LINES[((k % N) + N) % N];
        const active = d === 0;
        return (
          <Text
            key={k}
            numberOfLines={1}
            style={[
              styles.line,
              { opacity: OPACITY[Math.abs(d)] ?? 0.05 },
              active && styles.active,
            ]}
          >
            {text}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 14,
  },
  line: {
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: 22,
  },
  active: {
    color: C.accent,
    fontSize: 24,
  },
});
