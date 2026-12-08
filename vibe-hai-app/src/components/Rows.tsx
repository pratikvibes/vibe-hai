import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import Icon from './Icon';
import { LogoMark } from './Logo';
import { ago, fmt, type T } from '@/api/types';
import { useAppStore, type Ctx } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { useDownloadsStore } from '@/state/downloadsStore';
import { C, FONT, R, u } from '@/theme/tokens';

export function Empty({
  title,
  body,
  href,
  action,
  onAction,
}: {
  title: string;
  body: string;
  href?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <LogoMark size={u(56)} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {href && action ? (
        <Link href={href as any} asChild>
          <Pressable style={styles.solidBtn}>
            <Text style={styles.solidBtnText}>{action}</Text>
          </Pressable>
        </Link>
      ) : null}
      {onAction && action ? (
        <Pressable style={styles.solidBtn} onPress={onAction}>
          <Text style={styles.solidBtnText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const TrackRow = React.memo(function TrackRow({
  t,
  i,
  ctx,
  onPlay,
  dated = false,
  trailing,
}: {
  t: T;
  i: number;
  ctx: Ctx;
  onPlay: () => void;
  dated?: boolean;
  trailing?: React.ReactNode;
}) {
  const isCur = usePlayerStore((s) => s.queue[s.idx]?.id === t.id);
  const playing = usePlayerStore((s) => s.playing && s.queue[s.idx]?.id === t.id);
  const lk = useAppStore((s) => s.likes.some((l) => l.id === t.id));
  const toggleLike = useAppStore((s) => s.toggleLike);
  const setSongMenu = useAppStore((s) => s.setSongMenu);
  const setDownloadsOpen = useAppStore((s) => s.setDownloadsOpen);
  const enqueueSong = useDownloadsStore((s) => s.enqueueSong);
  const dlStatus = useDownloadsStore((s) => s.tasks.find((d) => d.id === t.id)?.status);
  const dlProgress = useDownloadsStore((s) => s.tasks.find((d) => d.id === t.id)?.progress ?? 0);

  const onDl = () => {
    if (dlStatus === 'queued' || dlStatus === 'fetching' || dlStatus === 'saving') {
      setDownloadsOpen(true);
      return;
    }
    enqueueSong(t);
    setDownloadsOpen(true);
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.row, isCur && styles.rowCur, pressed && styles.pressed]}
      onPress={onPlay}
      onLongPress={() => setSongMenu({ t, i, ctx })}
    >
      <View style={styles.numCol}>
        {isCur ? (
          <View style={styles.eq}>
            <View style={[styles.eqBar, { height: playing ? u(12) : u(4) }]} />
            <View style={[styles.eqBar, { height: playing ? u(16) : u(4) }]} />
            <View style={[styles.eqBar, { height: playing ? u(9) : u(4) }]} />
          </View>
        ) : (
          <Text style={styles.numTxt}>{i + 1}</Text>
        )}
      </View>

      <Image source={{ uri: t.thumb }} style={styles.thumb} contentFit="cover" transition={120} />

      <View style={styles.info}>
        <Text style={[styles.title, isCur && styles.titleCur]} numberOfLines={1}>
          {t.title}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {t.artist}
          {t.duration ? ` · ${fmt(t.duration)}` : ''}
          {dated && t.added ? ` · ${ago(t.added)}` : ''}
        </Text>
      </View>

      {trailing}

      <Pressable
        style={styles.iconBtn}
        onPress={(e) => {
          e.stopPropagation();
          toggleLike(t);
        }}
        hitSlop={6}
      >
        <Icon n={lk ? 'check' : 'plus'} size={u(18)} color={lk ? C.accent : C.text3} />
      </Pressable>

      <Pressable
        style={styles.iconBtn}
        onPress={(e) => {
          e.stopPropagation();
          onDl();
        }}
        hitSlop={6}
      >
        {dlStatus === 'fetching' || dlStatus === 'saving' || dlStatus === 'queued' ? (
          <Text style={styles.dlPct}>{dlProgress}%</Text>
        ) : (
          <Icon
            n={dlStatus === 'done' ? 'check' : 'mp3'}
            size={u(17)}
            color={dlStatus === 'done' ? C.ok : C.text3}
          />
        )}
      </Pressable>

      <Pressable
        style={styles.iconBtn}
        onPress={(e) => {
          e.stopPropagation();
          setSongMenu({ t, i, ctx });
        }}
        hitSlop={6}
      >
        <Icon n="more" size={u(18)} color={C.text3} />
      </Pressable>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: u(42),
    paddingHorizontal: u(20),
    gap: u(12),
  },
  emptyTitle: {
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: u(18),
    textAlign: 'center',
  },
  emptyBody: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(14),
    textAlign: 'center',
    lineHeight: u(20),
    maxWidth: u(320),
  },
  solidBtn: {
    marginTop: u(6),
    backgroundColor: C.accent,
    paddingHorizontal: u(20),
    paddingVertical: u(10),
    borderRadius: R.pill,
  },
  solidBtnText: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: u(13),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: u(8),
    paddingHorizontal: u(8),
    borderRadius: R.card,
    gap: u(10),
  },
  rowCur: {
    backgroundColor: 'rgba(244, 86, 106, 0.08)',
  },
  pressed: {
    backgroundColor: C.bg3,
  },
  numCol: {
    width: u(24),
    alignItems: 'center',
  },
  numTxt: {
    color: C.text3,
    fontFamily: FONT.medium,
    fontSize: u(13),
  },
  eq: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: u(16),
  },
  eqBar: {
    width: 3,
    backgroundColor: C.accent,
    borderRadius: 1.5,
  },
  thumb: {
    width: u(46),
    height: u(46),
    borderRadius: R.thumb,
    backgroundColor: C.bg3,
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: u(2),
  },
  title: {
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(15),
  },
  titleCur: {
    color: C.accent,
  },
  sub: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(13),
  },
  iconBtn: {
    padding: u(6),
    alignItems: 'center',
    justifyContent: 'center',
  },
  dlPct: {
    color: C.accent,
    fontFamily: FONT.bold,
    fontSize: u(11),
  },
});
