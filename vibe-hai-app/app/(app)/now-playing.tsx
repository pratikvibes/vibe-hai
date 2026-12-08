import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import CdPlayer from '@/components/CdPlayer';
import AbLoopSheet from '@/components/AbLoopSheet';
import { SeekBar } from '@/components/SeekAndToast';
import { fmt } from '@/api/types';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { C, FONT, u } from '@/theme/tokens';

export default function NowPlayingScreen() {
  const queue = usePlayerStore((s) => s.queue);
  const idx = usePlayerStore((s) => s.idx);
  const playing = usePlayerStore((s) => s.playing);
  const buffering = usePlayerStore((s) => s.buffering);
  const cur = usePlayerStore((s) => s.cur);
  const dur = usePlayerStore((s) => s.dur);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const streamError = usePlayerStore((s) => s.streamError);
  const ab = usePlayerStore((s) => s.ab);

  const toggle = usePlayerStore((s) => s.toggle);
  const prev = usePlayerStore((s) => s.prev);
  const next = usePlayerStore((s) => s.next);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const setShuffle = usePlayerStore((s) => s.setShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const setAb = usePlayerStore((s) => s.setAb);
  const clearAb = usePlayerStore((s) => s.clearAb);
  const toggleAb = usePlayerStore((s) => s.toggleAb);

  const [abOpen, setAbOpen] = useState(false);

  const likes = useAppStore((s) => s.likes);
  const toggleLike = useAppStore((s) => s.toggleLike);
  const setSongMenu = useAppStore((s) => s.setSongMenu);
  const reduceMotion = useAppStore((s) => s.reduceMotion);

  const track = queue[idx];
  const liked = track ? likes.some((l) => l.id === track.id) : false;
  const abLabel =
    ab.active && ab.start !== null && ab.end !== null
      ? `${fmt(ab.start)}–${fmt(ab.end)}`
      : ab.start !== null
      ? `From ${fmt(ab.start)}`
      : 'Loop A–B';

  const dismiss = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)');
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 16 && Math.abs(g.dx) < 50,
      onPanResponderRelease: (_e, g) => {
        if (g.dy > 75) dismiss();
      },
    })
  ).current;

  return (
    <View style={styles.root}>
      {track?.thumb && (
        <Image
          source={{ uri: track.thumb }}
          style={styles.bgBlur}
          contentFit="cover"
          blurRadius={45}
        />
      )}
      <View style={styles.scrim} />

      <View style={styles.topSwipe} {...pan.panHandlers}>
        <View style={styles.topBar}>
          <Pressable onPress={dismiss} hitSlop={10}>
            <Icon n="down" size={u(26)} color={C.text} />
          </Pressable>
          <View style={styles.grab} />
          <Pressable
            onPress={() => track && setSongMenu({ t: track, i: idx, ctx: 'search' })}
            hitSlop={10}
          >
            <Icon n="more" size={u(22)} color={C.text} />
          </Pressable>
        </View>

        <Text style={styles.kicker}>Now playing</Text>

        <View style={styles.discArea}>
          <CdPlayer track={track} playing={playing} size={u(286)} reduceMotion={reduceMotion} />
        </View>
      </View>

      <View style={styles.meta}>
        <View style={{ flex: 1, minWidth: 0, gap: u(3) }}>
          <Text style={styles.title} numberOfLines={1}>
            {track?.title || 'Nothing playing'}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {track?.artist || 'Search for a song to drop the needle.'}
          </Text>
          {!!streamError && (
            <Text style={styles.errTxt} numberOfLines={1}>{streamError}</Text>
          )}
        </View>

        {track && (
          <Pressable onPress={() => toggleLike(track)} hitSlop={8}>
            <Icon
              n={liked ? 'check' : 'plus'}
              size={u(26)}
              color={liked ? C.accent : C.text}
            />
          </Pressable>
        )}
      </View>

      <View style={styles.seekBox}>
        <SeekBar cur={cur} dur={dur} ab={ab} onSeek={seekTo} />
      </View>

      <View style={styles.controls}>
        <Pressable onPress={() => setShuffle(!shuffle)} hitSlop={10}>
          <Icon n="shuffle" size={u(22)} color={shuffle ? C.accent : C.text2} />
        </Pressable>
        <Pressable onPress={() => prev()} hitSlop={10}>
          <Icon n="prev" solid size={u(26)} color={C.text} />
        </Pressable>
        <Pressable style={styles.mainBtn} onPress={() => toggle()}>
          {buffering ? (
            <ActivityIndicator color={C.accentInk} />
          ) : (
            <Icon n={playing ? 'pause' : 'play'} solid size={u(26)} color={C.accentInk} />
          )}
        </Pressable>
        <Pressable onPress={() => next()} hitSlop={10}>
          <Icon n="next" solid size={u(26)} color={C.text} />
        </Pressable>
        <Pressable onPress={cycleRepeat} hitSlop={10}>
          <Icon
            n={repeat === 'one' ? 'repeat1' : 'repeat'}
            size={u(22)}
            color={repeat !== 'off' ? C.accent : C.text2}
          />
        </Pressable>
      </View>

      <View style={styles.foot}>
        <Pressable style={styles.footBtn} onPress={() => router.push('/(app)/lyrics')}>
          <Icon n="lyrics" size={u(20)} color={C.text2} />
          <Text style={styles.footTxt}>Lyrics</Text>
        </Pressable>

        <Pressable
          style={styles.footBtn}
          onPress={() => track && setAbOpen(true)}
          disabled={!track}
        >
          <Icon n="abloop" size={u(20)} color={ab.active ? C.accent : C.text2} />
          <Text style={[styles.footTxt, ab.active && { color: C.accent }]}>{abLabel}</Text>
        </Pressable>

        <Pressable style={styles.footBtn} onPress={() => router.push('/(app)/queue')}>
          <Icon n="queue" size={u(20)} color={C.text2} />
          <Text style={styles.footTxt}>Queue</Text>
        </Pressable>
      </View>

      {track && (
        <AbLoopSheet
          visible={abOpen}
          ab={ab}
          cur={cur}
          dur={dur}
          title={track.title}
          onSetAb={setAb}
          onClearAb={clearAb}
          onToggleAb={toggleAb}
          onSeekTo={seekTo}
          onClose={() => setAbOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.bg0,
    paddingHorizontal: u(20),
    paddingBottom: u(22),
    justifyContent: 'space-between',
  },
  bgBlur: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.35,
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 7, 10, 0.72)',
  },
  topSwipe: {
    gap: u(12),
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: u(10),
  },
  grab: {
    width: u(42),
    height: 4,
    borderRadius: 2,
    backgroundColor: C.lineStrong,
  },
  kicker: {
    textAlign: 'center',
    color: C.text2,
    fontFamily: FONT.bold,
    fontSize: u(12),
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  discArea: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: u(8),
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(12),
  },
  title: {
    color: C.text,
    fontFamily: FONT.black,
    fontSize: u(22),
  },
  artist: {
    color: C.text2,
    fontFamily: FONT.medium,
    fontSize: u(15),
  },
  errTxt: {
    color: C.danger,
    fontFamily: FONT.medium,
    fontSize: u(12),
  },
  seekBox: {
    marginTop: u(4),
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: u(8),
  },
  mainBtn: {
    width: u(64),
    height: u(64),
    borderRadius: u(32),
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  foot: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: u(8),
  },
  footBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(6),
    paddingVertical: u(8),
    paddingHorizontal: u(14),
  },
  footTxt: {
    color: C.text2,
    fontFamily: FONT.semi,
    fontSize: u(13),
  },
});
