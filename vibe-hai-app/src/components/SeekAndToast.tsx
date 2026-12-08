import React, { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { fmt, type AbLoop } from '@/api/types';
import { C, FONT, u } from '@/theme/tokens';

export function SeekBar({
  cur,
  dur,
  ab,
  onSeek,
}: {
  cur: number;
  dur: number;
  ab?: AbLoop;
  onSeek: (seconds: number) => void;
}) {
  const [width, setWidth] = useState(1);
  const [dragging, setDragging] = useState<number | null>(null);
  const widthRef = useRef(1);
  widthRef.current = width;

  const pct = dur > 0 ? Math.min(1, Math.max(0, (dragging ?? cur) / dur)) : 0;
  const hasRange = !!(dur > 0 && ab && ab.start !== null && ab.end !== null && ab.end > ab.start);
  const sPct = hasRange && ab?.start !== null ? Math.max(0, Math.min(100, (ab.start / dur) * 100)) : 0;
  const ePct = hasRange && ab?.end !== null ? Math.max(0, Math.min(100, (ab.end / dur) * 100)) : 0;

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
        {dragging !== null && dur > 0 && (
          <View
            pointerEvents="none"
            style={[
              styles.tip,
              {
                left: Math.min(Math.max(0, pct * width - u(22)), Math.max(0, width - u(44))),
              },
            ]}
          >
            <Text style={styles.tipTxt}>{fmt(dragging)}</Text>
          </View>
        )}
        <View style={styles.track}>
          {hasRange && (
            <View
              style={[
                styles.abRange,
                ab?.active && styles.abRangeOn,
                { left: `${sPct}%`, width: `${Math.max(0.8, ePct - sPct)}%` },
              ]}
            />
          )}
          <View style={[styles.fill, { width: `${pct * 100}%` }]} />
        </View>
        {dur > 0 && ab?.start !== null && ab?.start !== undefined && (
          <View
            pointerEvents="none"
            style={[
              styles.abPin,
              ab.active && styles.abPinOn,
              { left: `${Math.max(0, Math.min(100, (ab.start / dur) * 100))}%` },
            ]}
          />
        )}
        {dur > 0 && ab?.end !== null && ab?.end !== undefined && (
          <View
            pointerEvents="none"
            style={[
              styles.abPin,
              ab.active && styles.abPinOn,
              { left: `${Math.max(0, Math.min(100, (ab.end / dur) * 100))}%` },
            ]}
          />
        )}
        <View style={[styles.thumb, dragging !== null && styles.thumbBig, { left: `${pct * 100}%` }]} />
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
    position: 'relative',
  },
  abRange: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(200, 255, 61, 0.25)',
  },
  abRangeOn: {
    backgroundColor: 'rgba(200, 255, 61, 0.45)',
  },
  abPin: {
    position: 'absolute',
    width: 2.5,
    height: u(10),
    borderRadius: 2,
    backgroundColor: C.text2,
    marginLeft: -1.25,
  },
  abPinOn: {
    backgroundColor: C.accent,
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
  thumbBig: {
    width: u(15),
    height: u(15),
    borderRadius: u(7.5),
    marginLeft: -u(7.5),
  },
  tip: {
    position: 'absolute',
    bottom: u(26),
    width: u(44),
    alignItems: 'center',
    backgroundColor: C.bg4,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: u(6),
    paddingVertical: u(2),
  },
  tipTxt: {
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: u(11),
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
