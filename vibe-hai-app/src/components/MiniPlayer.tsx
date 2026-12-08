import React, { memo, useEffect, useRef } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Icon from './Icon';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { C, FONT, R, u } from '@/theme/tokens';

/** Isolated subscriber so 500ms progress ticks never re-render the rest of MiniPlayer. */
const MiniProgressBar = memo(function MiniProgressBar() {
  const cur = usePlayerStore((s) => s.cur);
  const dur = usePlayerStore((s) => s.dur);
  const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;

  return (
    <View style={styles.progBg}>
      <View style={[styles.progFill, { width: `${pct}%` }]} />
    </View>
  );
});

export default memo(function MiniPlayer({ bottomOffset }: { bottomOffset: number }) {
  const track = usePlayerStore((s) => s.queue[s.idx]);
  const playing = usePlayerStore((s) => s.playing);
  const toggle = usePlayerStore((s) => s.toggle);
  const next = usePlayerStore((s) => s.next);
  const prev = usePlayerStore((s) => s.prev);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const liked = useAppStore((s) => (track ? s.likes.some((l) => l.id === track.id) : false));
  const toggleLike = useAppStore((s) => s.toggleLike);
  const setNowPlayingOpen = useAppStore((s) => s.setNowPlayingOpen);

  const spin = useSharedValue(0);

  useEffect(() => {
    if (playing && !reduceMotion && track) {
      spin.value = withRepeat(
        withTiming(spin.value + 360, { duration: 10000, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(spin);
    }
    return () => cancelAnimation(spin);
  }, [playing, reduceMotion, track?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const discStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value % 360}deg` }],
  }));

  const swiped = useRef(false);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 16 || g.dy < -16,
      onPanResponderGrant: () => {
        swiped.current = false;
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -30 && Math.abs(g.dx) < 60) {
          swiped.current = true;
          useAppStore.getState().setNowPlayingOpen(true);
        } else if (Math.abs(g.dx) > 55 && Math.abs(g.dy) < 50) {
          swiped.current = true;
          if (g.dx < 0) next();
          else prev();
        }
      },
    })
  ).current;

  if (!track) return null;

  return (
    <View style={[styles.wrap, { bottom: bottomOffset }]} {...pan.panHandlers}>
      <MiniProgressBar />

      <Pressable
        style={({ pressed }) => [styles.inner, pressed && styles.pressed]}
        onPress={() => {
          if (!swiped.current) setNowPlayingOpen(true);
        }}
      >
        <View style={styles.artWrap}>
          <Animated.View style={[styles.disc, discStyle]}>
            <Image source={{ uri: track.thumb }} style={styles.discImg} contentFit="cover" />
          </Animated.View>
          <View style={styles.hub} />
        </View>

        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {track.title}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {track.artist}
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [styles.btn, pressed && styles.btnPressed]}
          onPress={(e) => {
            e.stopPropagation();
            toggleLike(track);
          }}
          hitSlop={8}
        >
          <Icon n={liked ? 'check' : 'plus'} size={u(21)} color={liked ? C.accent : C.text} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.btn, pressed && styles.btnPressed]}
          onPress={(e) => {
            e.stopPropagation();
            toggle();
          }}
          hitSlop={8}
        >
          <Icon n={playing ? 'pause' : 'play'} solid size={u(21)} color={C.text} />
        </Pressable>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: u(8),
    right: u(8),
    height: u(56),
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
  },
  progBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: C.bg4,
  },
  progFill: {
    height: 2,
    backgroundColor: C.accent,
  },
  inner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: u(10),
    gap: u(10),
  },
  pressed: {
    backgroundColor: C.bg3,
  },
  artWrap: {
    width: u(40),
    height: u(40),
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    width: u(40),
    height: u(40),
    borderRadius: u(20),
    overflow: 'hidden',
    backgroundColor: C.bg3,
  },
  discImg: {
    width: '100%',
    height: '100%',
  },
  hub: {
    position: 'absolute',
    width: u(9),
    height: u(9),
    borderRadius: u(5),
    backgroundColor: C.bg2,
    borderWidth: 1.5,
    borderColor: C.text,
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(13),
  },
  artist: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(12),
  },
  btn: {
    padding: u(7),
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: {
    opacity: 0.65,
    transform: [{ scale: 0.92 }],
  },
});
