import React, { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { fmt } from '@/api/types';
import { C, FONT, u } from '@/theme/tokens';

export function SeekBar({
  cur,
  dur,
  onSeek,
}: {
  cur: number;
  dur: number;
  onSeek: (seconds: number) => void;
}) {
  const [width, setWidth] = useState(1);
  const [dragging, setDragging] = useState<number | null>(null);
  const widthRef = useRef(1);
  widthRef.current = width;

  const pct = dur > 0 ? Math.min(1, Math.max(0, (dragging ?? cur) / dur)) : 0;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        if (dur <= 0) return;
        const frac = Math.min(1, Math.max(0, e.nativeEvent.locationX / widthRef.current));
        setDragging(frac * dur);
      },
      onPanResponderMove: (e) => {
        if (dur <= 0) return;
        const frac = Math.min(1, Math.max(0, e.nativeEvent.locationX / widthRef.current));
        setDragging(frac * dur);
      },
      onPanResponderRelease: (e) => {
        if (dur <= 0) {
          setDragging(null);
          return;
        }
        const frac = Math.min(1, Math.max(0, e.nativeEvent.locationX / widthRef.current));
        const target = frac * dur;
        setDragging(null);
        onSeek(target);
      },
      onPanResponderTerminate: () => setDragging(null),
    })
  ).current;

  return (
    <View style={styles.wrap}>
      <View
        style={styles.hitArea}
        onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
        {...pan.panHandlers}
      >
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct * 100}%` }]} />
        </View>
        <View style={[styles.thumb, { left: `${pct * 100}%` }]} />
      </View>
      <View style={styles.times}>
        <Text style={styles.time}>{fmt(dragging ?? cur)}</Text>
        <Text style={styles.time}>{fmt(dur)}</Text>
      </View>
    </View>
  );
}

export function ToastBar({
  msg,
  act,
}: {
  msg: string;
  act: { label: string; fn: () => void } | null;
}) {
  if (!msg) return null;
  return (
    <View style={styles.toast} pointerEvents="box-none">
      <View style={styles.toastBox}>
        <Text style={styles.toastText}>{msg}</Text>
        {act ? (
          <Pressable onPress={act.fn} hitSlop={8}>
            <Text style={styles.toastAct}>{act.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: u(6) },
  hitArea: {
    height: u(28),
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    height: u(4),
    borderRadius: 2,
    backgroundColor: C.bg4,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: C.accent,
  },
  thumb: {
    position: 'absolute',
    width: u(12),
    height: u(12),
    borderRadius: u(6),
    backgroundColor: C.text,
    marginLeft: -u(6),
  },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  time: {
    color: C.text3,
    fontFamily: FONT.medium,
    fontSize: u(11),
  },
  toast: {
    position: 'absolute',
    left: u(14),
    right: u(14),
    bottom: u(140),
    alignItems: 'center',
    zIndex: 99,
  },
  toastBox: {
    backgroundColor: C.bg4,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: u(10),
    paddingHorizontal: u(16),
    paddingVertical: u(10),
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(12),
    elevation: 10,
  },
  toastText: {
    color: C.text,
    fontFamily: FONT.medium,
    fontSize: u(13),
  },
  toastAct: {
    color: C.accent,
    fontFamily: FONT.bold,
    fontSize: u(13),
  },
});
