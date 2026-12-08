import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Icon from './Icon';
import CdPlayer from './CdPlayer';
import AbLoopSheet from './AbLoopSheet';
import { SeekBar } from './SeekAndToast';
import { fmt } from '@/api/types';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { C, FONT, u } from '@/theme/tokens';

const SCREEN_H = Dimensions.get('window').height;
const MOBILE_WEB_EASE = Easing.bezier(0.22, 0.8, 0.2, 1);

/** Isolated seek bar subscriber so 500ms progress ticks never re-render the CD or blurred backdrop. */
const SheetSeekSection = memo(function SheetSeekSection() {
  const cur = usePlayerStore((s) => s.cur);
  const dur = usePlayerStore((s) => s.dur);
  const ab = usePlayerStore((s) => s.ab);
  const seekTo = usePlayerStore((s) => s.seekTo);

  return (
    <View style={styles.seekBox}>
      <SeekBar cur={cur} dur={dur} ab={ab} onSeek={seekTo} />
    </View>
  );
});

const SheetAbModal = memo(function SheetAbModal({
  visible,
  title,
  onClose,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
}) {
  const ab = usePlayerStore((s) => s.ab);
  const cur = usePlayerStore((s) => s.cur);
  const dur = usePlayerStore((s) => s.dur);
  const setAb = usePlayerStore((s) => s.setAb);
  const clearAb = usePlayerStore((s) => s.clearAb);
  const toggleAb = usePlayerStore((s) => s.toggleAb);
  const seekTo = usePlayerStore((s) => s.seekTo);

  if (!visible) return null;
  return (
    <AbLoopSheet
      visible={visible}
      ab={ab}
      cur={cur}
      dur={dur}
      title={title}
      onSetAb={setAb}
      onClearAb={clearAb}
      onToggleAb={toggleAb}
      onSeekTo={seekTo}
      onClose={onClose}
    />
  );
});

export default function NowPlayingSheet({
  progress,
}: {
  progress: SharedValue<number>;
}) {
  const open = useAppStore((s) => s.nowPlayingOpen);
  const setOpen = useAppStore((s) => s.setNowPlayingOpen);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const setSongMenu = useAppStore((s) => s.setSongMenu);
  const toggleLike = useAppStore((s) => s.toggleLike);

  const track = usePlayerStore((s) => s.queue[s.idx]);
  const idx = usePlayerStore((s) => s.idx);
  const playing = usePlayerStore((s) => s.playing);
  const buffering = usePlayerStore((s) => s.buffering);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const streamError = usePlayerStore((s) => s.streamError);
  const ab = usePlayerStore((s) => s.ab);
  const toggle = usePlayerStore((s) => s.toggle);
  const prev = usePlayerStore((s) => s.prev);
  const next = usePlayerStore((s) => s.next);
  const setShuffle = usePlayerStore((s) => s.setShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);

  const liked = useAppStore((s) => (track ? s.likes.some((l) => l.id === track.id) : false));

  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(open);
  const [abOpen, setAbOpen] = useState(false);

  const translateY = useSharedValue(SCREEN_H);
  const cdScale = useSharedValue(playing ? 1 : 0.91);

  useEffect(() => {
    cdScale.value = withTiming(playing ? 1 : 0.91, {
      duration: reduceMotion ? 0 : 280,
      easing: MOBILE_WEB_EASE,
    });
  }, [playing, reduceMotion, cdScale]);

  const finishClose = useCallback(() => {
    setMounted(false);
    setAbOpen(false);
  }, []);

  const dismiss = useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const dur = reduceMotion ? 0 : 340;
      translateY.value = withTiming(0, { duration: dur, easing: MOBILE_WEB_EASE });
      progress.value = withTiming(1, { duration: dur, easing: MOBILE_WEB_EASE });
    } else if (mounted) {
      const dur = reduceMotion ? 0 : 260;
      translateY.value = withTiming(
        SCREEN_H,
        { duration: dur, easing: MOBILE_WEB_EASE },
        (finished) => {
          if (finished) runOnJS(finishClose)();
        }
      );
      progress.value = withTiming(0, { duration: dur, easing: MOBILE_WEB_EASE });
    }
  }, [open, mounted, reduceMotion, translateY, progress, finishClose]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (abOpen) {
        setAbOpen(false);
        return true;
      }
      dismiss();
      return true;
    });
    return () => sub.remove();
  }, [open, abOpen, dismiss]);

  const panGesture = Gesture.Pan()
    .activeOffsetY(10)
    .failOffsetX([-35, 35])
    .onUpdate((ev) => {
      const dy = Math.max(0, ev.translationY);
      translateY.value = dy;
      progress.value = interpolate(dy, [0, SCREEN_H * 0.75], [1, 0], Extrapolation.CLAMP);
    })
    .onEnd((ev) => {
      if (ev.translationY > 110 || ev.velocityY > 650) {
        runOnJS(dismiss)();
      } else {
        translateY.value = withSpring(0, { damping: 24, stiffness: 260, mass: 0.9 });
        progress.value = withTiming(1, { duration: 220, easing: MOBILE_WEB_EASE });
      }
    });

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 0.62], Extrapolation.CLAMP),
  }));

  const sheetStyle = useAnimatedStyle(() => {
    const radius = interpolate(translateY.value, [0, 28], [0, 24], Extrapolation.CLAMP);
    return {
      transform: [{ translateY: translateY.value }],
      borderTopLeftRadius: radius,
      borderTopRightRadius: radius,
    };
  });

  const discWrapStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cdScale.value }],
  }));

  if (!mounted) return null;

  const abLabel =
    ab.active && ab.start !== null && ab.end !== null
      ? `${fmt(ab.start)}–${fmt(ab.end)}`
      : ab.start !== null
      ? `From ${fmt(ab.start)}`
      : 'Loop A–B';

  const navigateAndClose = (href: '/(app)/lyrics' | '/(app)/queue') => {
    dismiss();
    router.navigate(href as any);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'}>
      {/* Darkening backdrop scrim over the live app page behind the sheet */}
      <Animated.View style={[styles.backdropScrim, scrimStyle]} pointerEvents="none" />

      {/* Sliding full-screen sheet with mobile-web blurred cover backdrop */}
      <Animated.View
        style={[
          styles.sheet,
          sheetStyle,
          {
            paddingTop: insets.top + u(8),
            paddingBottom: Math.max(insets.bottom, u(14)) + u(10),
          },
        ]}
      >
        {/* Mobile-web .nf-bg: richly blurred, overscaled album cover that cross-fades per track */}
        {track?.thumb ? (
          <Image
            key={track.id}
            source={{ uri: track.thumb }}
            style={styles.bgBlur}
            contentFit="cover"
            blurRadius={Platform.OS === 'android' ? 28 : 55}
            transition={450}
          />
        ) : null}

        {/* Mobile-web .nf-shade: soft gradient preserving vibrant cover glow up top + crisp readability below */}
        <LinearGradient
          colors={['rgba(7, 7, 10, 0.24)', 'rgba(7, 7, 10, 0.50)', 'rgba(7, 7, 10, 0.90)']}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Drag handle + header + CD area (swipe down to reveal the page behind) */}
        <GestureDetector gesture={panGesture}>
          <View style={styles.topSwipe}>
            <View style={styles.topBar}>
              <Pressable
                style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]}
                onPress={dismiss}
                hitSlop={10}
              >
                <Icon n="down" size={u(26)} color={C.text} />
              </Pressable>
              <View style={styles.grab} />
              <Pressable
                style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]}
                onPress={() => track && setSongMenu({ t: track, i: idx, ctx: 'search' })}
                hitSlop={10}
              >
                <Icon n="more" size={u(22)} color={C.text} />
              </Pressable>
            </View>

            <Text style={styles.kicker}>Now playing</Text>

            <Animated.View style={[styles.discArea, discWrapStyle]}>
              <CdPlayer track={track} playing={playing} size={u(284)} reduceMotion={reduceMotion} />
            </Animated.View>
          </View>
        </GestureDetector>

        {/* Song metadata */}
        <View style={styles.meta}>
          <View style={{ flex: 1, minWidth: 0, gap: u(3) }}>
            <Text style={styles.title} numberOfLines={1}>
              {track?.title || 'Nothing playing'}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {track?.artist || 'Search for a song to drop the needle.'}
            </Text>
            {!!streamError && (
              <Text style={styles.errTxt} numberOfLines={1}>
                {streamError}
              </Text>
            )}
          </View>

          {track && (
            <Pressable
              style={({ pressed }) => [styles.likeBtn, pressed && styles.pressed]}
              onPress={() => toggleLike(track)}
              hitSlop={8}
            >
              <Icon
                n={liked ? 'check' : 'plus'}
                size={u(26)}
                color={liked ? C.accent : C.text}
              />
            </Pressable>
          )}
        </View>

        <SheetSeekSection />

        {/* Transport controls */}
        <View style={styles.controls}>
          <Pressable
            style={({ pressed }) => [styles.ctrlBtn, pressed && styles.pressed]}
            onPress={() => setShuffle(!shuffle)}
            hitSlop={10}
          >
            <Icon n="shuffle" size={u(22)} color={shuffle ? C.accent : C.text2} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.ctrlBtn, pressed && styles.pressed]}
            onPress={() => prev()}
            hitSlop={10}
          >
            <Icon n="prev" solid size={u(26)} color={C.text} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.mainBtn, pressed && styles.mainPressed]}
            onPress={() => toggle()}
          >
            {buffering ? (
              <ActivityIndicator color={C.accentInk} />
            ) : (
              <Icon n={playing ? 'pause' : 'play'} solid size={u(26)} color={C.accentInk} />
            )}
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.ctrlBtn, pressed && styles.pressed]}
            onPress={() => next()}
            hitSlop={10}
          >
            <Icon n="next" solid size={u(26)} color={C.text} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.ctrlBtn, pressed && styles.pressed]}
            onPress={cycleRepeat}
            hitSlop={10}
          >
            <Icon
              n={repeat === 'one' ? 'repeat1' : 'repeat'}
              size={u(22)}
              color={repeat !== 'off' ? C.accent : C.text2}
            />
          </Pressable>
        </View>

        {/* Bottom tools */}
        <View style={styles.foot}>
          <Pressable
            style={({ pressed }) => [styles.footBtn, pressed && styles.pressed]}
            onPress={() => navigateAndClose('/(app)/lyrics')}
          >
            <Icon n="lyrics" size={u(20)} color={C.text2} />
            <Text style={styles.footTxt}>Lyrics</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.footBtn, pressed && styles.pressed]}
            onPress={() => track && setAbOpen(true)}
            disabled={!track}
          >
            <Icon n="abloop" size={u(20)} color={ab.active ? C.accent : C.text2} />
            <Text style={[styles.footTxt, ab.active && { color: C.accent }]}>{abLabel}</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.footBtn, pressed && styles.pressed]}
            onPress={() => navigateAndClose('/(app)/queue')}
          >
            <Icon n="queue" size={u(20)} color={C.text2} />
            <Text style={styles.footTxt}>Queue</Text>
          </Pressable>
        </View>

        {track && (
          <SheetAbModal
            visible={abOpen}
            title={track.title}
            onClose={() => setAbOpen(false)}
          />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdropScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000000',
  },
  sheet: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: C.bg1,
    paddingHorizontal: u(22),
    justifyContent: 'space-between',
    overflow: 'hidden',
    elevation: 24,
  },
  bgBlur: {
    position: 'absolute',
    top: -48,
    left: -48,
    right: -48,
    bottom: -48,
    opacity: 0.78,
    transform: [{ scale: 1.18 }],
  },
  topSwipe: {
    gap: u(10),
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBtn: {
    width: u(42),
    height: u(42),
    borderRadius: u(21),
    alignItems: 'center',
    justifyContent: 'center',
  },
  grab: {
    width: u(42),
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  kicker: {
    textAlign: 'center',
    color: 'rgba(242, 241, 236, 0.75)',
    fontFamily: FONT.semi,
    fontSize: u(11.5),
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  discArea: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: u(6),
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
    color: 'rgba(242, 241, 236, 0.72)',
    fontFamily: FONT.medium,
    fontSize: u(15),
  },
  errTxt: {
    color: C.danger,
    fontFamily: FONT.medium,
    fontSize: u(12),
  },
  likeBtn: {
    padding: u(6),
  },
  seekBox: {
    marginTop: u(4),
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: u(6),
  },
  ctrlBtn: {
    width: u(44),
    height: u(44),
    borderRadius: u(22),
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtn: {
    width: u(64),
    height: u(64),
    borderRadius: u(32),
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  mainPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.92,
  },
  pressed: {
    opacity: 0.65,
  },
  foot: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: u(4),
  },
  footBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(6),
    paddingVertical: u(8),
    paddingHorizontal: u(14),
    borderRadius: u(999),
  },
  footTxt: {
    color: 'rgba(242, 241, 236, 0.78)',
    fontFamily: FONT.semi,
    fontSize: u(13),
  },
});
