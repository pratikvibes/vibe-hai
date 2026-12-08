import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Icon from './Icon';
import { fmt, parseTime, type AbLoop } from '@/api/types';
import { C, FONT, R, u } from '@/theme/tokens';

type Props = {
  visible: boolean;
  ab: AbLoop;
  cur: number;
  dur: number;
  title?: string;
  onSetAb: (next: Partial<AbLoop>, jumpIfOutside?: boolean) => void;
  onClearAb: () => void;
  onToggleAb: () => void;
  onSeekTo: (sec: number) => void;
  onClose: () => void;
};

export default function AbLoopSheet({
  visible,
  ab,
  cur,
  dur,
  title,
  onSetAb,
  onClearAb,
  onToggleAb,
  onSeekTo,
  onClose,
}: Props) {
  const [startText, setStartText] = useState('');
  const [endText, setEndText] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!visible) return;
    setStartText(ab.start !== null ? fmt(ab.start) : '');
    setEndText(ab.end !== null ? fmt(ab.end) : '');
    setErr('');
  }, [visible, ab.start, ab.end]);

  const maxSec = dur > 0 ? Math.floor(dur) : 0;
  const parsedStart = parseTime(startText);
  const parsedEnd = parseTime(endText);
  const hasBoth = parsedStart !== null && parsedEnd !== null;
  const validRange = hasBoth && parsedEnd > parsedStart && (!dur || parsedEnd <= dur + 0.5);

  const validateAndApply = (sRaw: string, eRaw: string, active = true, jump = true) => {
    const s = parseTime(sRaw);
    const e = parseTime(eRaw);
    if (s === null || e === null) {
      setErr('Enter timestamps like 0:45 or 1:30');
      return false;
    }
    if (dur > 0 && (s >= dur || e > dur + 0.5)) {
      setErr(`Keep timestamps within ${fmt(dur)}`);
      return false;
    }
    if (e <= s) {
      setErr('End time must be after start time');
      return false;
    }
    setErr('');
    onSetAb({ start: s, end: Math.min(e, dur || e), active }, jump);
    return true;
  };

  const stampStart = () => {
    const now = Math.floor(cur);
    const sStr = fmt(now);
    setStartText(sStr);
    setErr('');
    const e = parseTime(endText);
    if (e !== null && e > now) {
      onSetAb({ start: now, end: e, active: true }, false);
    } else {
      onSetAb({ start: now, end: null, active: false }, false);
    }
  };

  const stampEnd = () => {
    const now = Math.max(1, Math.floor(cur));
    const eStr = fmt(now);
    setEndText(eStr);
    const s = parseTime(startText);
    if (s !== null && now > s) {
      setErr('');
      onSetAb({ start: s, end: now, active: true }, true);
    } else if (s === null) {
      setStartText('0:00');
      setErr('');
      onSetAb({ start: 0, end: now, active: true }, true);
    } else {
      setErr('End time must be after start time');
    }
  };

  const nudge = (which: 'start' | 'end', delta: number) => {
    const base =
      which === 'start'
        ? parseTime(startText) ?? Math.floor(cur)
        : parseTime(endText) ?? Math.floor(cur);
    const nextSec = Math.max(
      0,
      maxSec ? Math.min(maxSec, Math.round(base + delta)) : Math.round(base + delta)
    );
    const nextStr = fmt(nextSec);
    if (which === 'start') {
      setStartText(nextStr);
      const e = parseTime(endText);
      if (e !== null && e > nextSec) {
        setErr('');
        onSetAb({ start: nextSec, end: e, active: ab.active }, false);
      } else {
        onSetAb({ start: nextSec, active: false }, false);
      }
    } else {
      setEndText(nextStr);
      const s = parseTime(startText);
      if (s !== null && nextSec > s) {
        setErr('');
        onSetAb({ start: s, end: nextSec, active: ab.active }, false);
      } else {
        onSetAb({ end: nextSec, active: false }, false);
      }
    }
  };

  const handleToggle = () => {
    if (ab.active) {
      onToggleAb();
      return;
    }
    if (ab.start !== null && ab.end !== null && ab.end > ab.start) {
      onToggleAb();
      return;
    }
    validateAndApply(startText, endText, true, true);
  };

  const handleApply = () => {
    if (validateAndApply(startText, endText, true, true)) {
      const s = parseTime(startText);
      if (s !== null) onSeekTo(s);
      onClose();
    }
  };

  const spanSec = validRange && parsedStart !== null && parsedEnd !== null ? Math.round(parsedEnd - parsedStart) : 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.grab} />

          <View style={styles.head}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title}>Loop section</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {title || 'Repeat a custom interval'}
              </Text>
            </View>
            <Switch
              value={ab.active}
              disabled={!validRange && !ab.active}
              onValueChange={handleToggle}
              trackColor={{ true: C.accent, false: C.bg4 }}
            />
          </View>

          <View style={styles.grid}>
            <View style={styles.box}>
              <Text style={styles.lbl}>Start</Text>
              <TextInput
                style={styles.input}
                value={startText}
                onChangeText={(v) => {
                  setStartText(v);
                  setErr('');
                }}
                placeholder="0:00"
                placeholderTextColor={C.text3}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={styles.mini}>
                <Pressable style={styles.nudge} onPress={() => nudge('start', -1)}>
                  <Text style={styles.nudgeTxt}>−1s</Text>
                </Pressable>
                <Pressable style={styles.stamp} onPress={stampStart}>
                  <Text style={styles.stampTxt}>Use {fmt(cur)}</Text>
                </Pressable>
                <Pressable style={styles.nudge} onPress={() => nudge('start', 1)}>
                  <Text style={styles.nudgeTxt}>+1s</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.box}>
              <Text style={styles.lbl}>End</Text>
              <TextInput
                style={styles.input}
                value={endText}
                onChangeText={(v) => {
                  setEndText(v);
                  setErr('');
                }}
                placeholder={dur > 0 ? fmt(dur) : '1:00'}
                placeholderTextColor={C.text3}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={styles.mini}>
                <Pressable style={styles.nudge} onPress={() => nudge('end', -1)}>
                  <Text style={styles.nudgeTxt}>−1s</Text>
                </Pressable>
                <Pressable style={styles.stamp} onPress={stampEnd}>
                  <Text style={styles.stampTxt}>Use {fmt(cur)}</Text>
                </Pressable>
                <Pressable style={styles.nudge} onPress={() => nudge('end', 1)}>
                  <Text style={styles.nudgeTxt}>+1s</Text>
                </Pressable>
              </View>
            </View>
          </View>

          {err ? (
            <View style={styles.errRow}>
              <Icon n="warn" size={u(14)} color={C.danger} />
              <Text style={styles.errTxt}>{err}</Text>
            </View>
          ) : validRange && parsedStart !== null && parsedEnd !== null ? (
            <Text style={styles.metaTxt}>
              <Text style={ab.active ? styles.metaActive : undefined}>
                {ab.active ? 'Active' : 'Ready'}
              </Text>
              {' · '}
              {fmt(parsedStart)} – {fmt(parsedEnd)} · {spanSec}s segment
            </Text>
          ) : (
            <Text style={styles.hint}>Type timestamps (e.g. 1:10) or stamp while listening.</Text>
          )}

          <View style={styles.actions}>
            {(ab.start !== null || ab.end !== null || !!startText || !!endText) && (
              <Pressable
                style={styles.ghostBtn}
                onPress={() => {
                  onClearAb();
                  setStartText('');
                  setEndText('');
                  setErr('');
                }}
              >
                <Text style={styles.ghostTxt}>Clear</Text>
              </Pressable>
            )}
            <Pressable style={styles.btn} onPress={onClose}>
              <Text style={styles.btnTxt}>Close</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.btnSolid, (!startText.trim() || !endText.trim()) && { opacity: 0.45 }]}
              disabled={!startText.trim() || !endText.trim()}
              onPress={handleApply}
            >
              <Text style={styles.btnSolidTxt}>Loop & play</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg2,
    borderTopLeftRadius: u(20),
    borderTopRightRadius: u(20),
    borderTopWidth: 1,
    borderColor: C.line,
    paddingHorizontal: u(16),
    paddingTop: u(10),
    paddingBottom: u(26),
    gap: u(14),
  },
  grab: {
    alignSelf: 'center',
    width: u(38),
    height: 4,
    borderRadius: 2,
    backgroundColor: C.lineStrong,
    marginBottom: u(2),
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: u(12),
  },
  title: { color: C.text, fontFamily: FONT.bold, fontSize: u(18) },
  sub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5), marginTop: 2 },
  grid: { flexDirection: 'row', gap: u(10) },
  box: {
    flex: 1,
    backgroundColor: C.bg1,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(10),
    gap: u(8),
  },
  lbl: { color: C.text2, fontFamily: FONT.semi, fontSize: u(12) },
  input: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.input,
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: u(16),
    paddingHorizontal: u(10),
    paddingVertical: u(8),
    textAlign: 'center',
  },
  mini: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: u(4),
  },
  nudge: {
    backgroundColor: C.bg3,
    paddingHorizontal: u(7),
    paddingVertical: u(5),
    borderRadius: u(6),
  },
  nudgeTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(11) },
  stamp: {
    flex: 1,
    backgroundColor: C.bg3,
    paddingVertical: u(5),
    paddingHorizontal: u(6),
    borderRadius: u(6),
    alignItems: 'center',
  },
  stampTxt: { color: C.accent, fontFamily: FONT.bold, fontSize: u(11) },
  errRow: { flexDirection: 'row', alignItems: 'center', gap: u(6) },
  errTxt: { color: C.danger, fontFamily: FONT.medium, fontSize: u(12.5) },
  metaTxt: { color: C.text2, fontFamily: FONT.medium, fontSize: u(12.5) },
  metaActive: { color: C.accent, fontFamily: FONT.bold },
  hint: { color: C.text3, fontFamily: FONT.regular, fontSize: u(12.5) },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: u(8), marginTop: u(2) },
  ghostBtn: { marginRight: 'auto', paddingHorizontal: u(10), paddingVertical: u(9) },
  ghostTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(13.5) },
  btn: {
    backgroundColor: C.bg3,
    paddingHorizontal: u(16),
    paddingVertical: u(10),
    borderRadius: R.pill,
  },
  btnTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(13.5) },
  btnSolid: { backgroundColor: C.accent },
  btnSolidTxt: { color: C.accentInk, fontFamily: FONT.bold, fontSize: u(13.5) },
});
