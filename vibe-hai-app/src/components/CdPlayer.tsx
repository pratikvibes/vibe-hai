import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient as SvgGrad,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { T } from '@/api/types';
import { C } from '@/theme/tokens';

const GROOVES = Array.from({ length: 16 }, (_, i) => 112 + i * 5.2);

export default function CdPlayer({
  track,
  playing,
  size = 280,
  reduceMotion = false,
}: {
  track?: T | null;
  playing: boolean;
  size?: number;
  reduceMotion?: boolean;
}) {
  const spin = useSharedValue(0);
  const armAngle = useSharedValue(playing ? 0 : -22);

  useEffect(() => {
    if (playing && !reduceMotion && track) {
      spin.value = withRepeat(
        withTiming(spin.value + 360, { duration: 16000, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(spin);
    }
    return () => cancelAnimation(spin);
  }, [playing, reduceMotion, track?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    armAngle.value = withTiming(playing && track ? 0 : -22, {
      duration: reduceMotion ? 0 : 420,
      easing: Easing.out(Easing.cubic),
    });
  }, [playing, reduceMotion, track?.id, armAngle]);

  const discStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value % 360}deg` }],
  }));

  // Pivot sits around top-right (432/512 = 84.3%, 86/512 = 16.8%)
  const armStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${armAngle.value}deg` }],
  }));

  const discPx = Math.round(size * 0.78);
  const artPx = Math.round(discPx * 0.44);

  return (
    <View style={[styles.root, { width: size, height: size }]}>
      <View style={[styles.discFrame, { width: discPx, height: discPx, borderRadius: discPx / 2 }]}>
        <Animated.View style={[styles.discInner, { width: discPx, height: discPx }, discStyle]}>
          <Svg width={discPx} height={discPx} viewBox="60 60 392 392">
            <Defs>
              <RadialGradient id="cp-vinyl" cx="0.5" cy="0.5" r="0.5">
                <Stop offset="0" stopColor="#15151B" />
                <Stop offset="0.7" stopColor="#0D0D11" />
                <Stop offset="1" stopColor="#09090C" />
              </RadialGradient>
            </Defs>
            <Circle cx="256" cy="256" r="194" fill="url(#cp-vinyl)" stroke="#2A2A34" strokeWidth="3" />
            {GROOVES.map((r, i) => (
              <Circle
                key={r}
                cx="256"
                cy="256"
                r={r}
                fill="none"
                stroke={i % 2 ? '#1A1A22' : '#2C2C38'}
                strokeWidth={i % 2 ? 0.9 : 1.2}
              />
            ))}
          </Svg>
          {track?.thumb ? (
            <Image
              source={{ uri: track.thumb }}
              style={[
                styles.art,
                { width: artPx, height: artPx, borderRadius: artPx / 2 },
              ]}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.art, styles.blankArt, { width: artPx, height: artPx, borderRadius: artPx / 2 }]} />
          )}
        </Animated.View>
        <View style={styles.hub} />
      </View>

      {track && (
        <Animated.View style={[StyleSheet.absoluteFillObject, armStyle]} pointerEvents="none">
          <Svg width={size} height={size} viewBox="0 0 512 512">
            <Defs>
              <SvgGrad id="cp-m" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#CFCCC2" />
                <Stop offset="0.4" stopColor="#FFFFFF" />
                <Stop offset="1" stopColor="#B9B6AB" />
              </SvgGrad>
              <SvgGrad id="cp-g" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FF5A45" />
                <Stop offset="0.5" stopColor="#E8456B" />
                <Stop offset="1" stopColor="#2FC2A8" />
              </SvgGrad>
            </Defs>
            <Circle cx="432" cy="86" r="30" fill="#15151B" stroke="#2A2A34" strokeWidth="3" />
            <Path
              d="M432 86L418 262L342 350"
              fill="none"
              stroke="url(#cp-m)"
              strokeWidth="13.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Circle cx="432" cy="86" r="20" fill="#E4E1D6" stroke="#8A877C" strokeWidth="1.5" />
            <Circle cx="418" cy="262" r="9" fill="#E4E1D6" stroke="#8A877C" strokeWidth="1.2" />
            <G transform="translate(327.6 366.7) rotate(130.8)">
              <Rect x="-28" y="-14" width="56" height="28" rx="9" fill="#FFFFFF" stroke="#9B988D" strokeWidth="2" />
              <Rect x="-6" y="-8" width="24" height="16" rx="4" fill="#15151B" />
              <Rect x="-4" y="-6" width="20" height="3" rx="1.5" fill="url(#cp-g)" />
            </G>
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  discFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.bg2,
    elevation: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.55,
    shadowRadius: 18,
  },
  discInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  art: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#0A0A0D',
  },
  blankArt: {
    backgroundColor: C.bg3,
  },
  hub: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: C.bg1,
    borderWidth: 2,
    borderColor: '#F4F3EE',
  },
});
