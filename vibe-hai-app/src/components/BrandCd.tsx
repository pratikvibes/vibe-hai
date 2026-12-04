import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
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
  LinearGradient as SvgGrad,
  RadialGradient,
  Stop,
} from 'react-native-svg';

const GROOVES = Array.from({ length: 18 }, (_, i) => 104 + i * 4.8);

export default function BrandCd({
  size = 112,
  fast = false,
  reduceMotion = false,
}: {
  size?: number;
  fast?: boolean;
  reduceMotion?: boolean;
}) {
  const rot = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(rot);
      return;
    }
    rot.value = 0;
    rot.value = withRepeat(
      withTiming(360, { duration: fast ? 2200 : 12000, easing: Easing.linear }),
      -1,
      false
    );
    return () => cancelAnimation(rot);
  }, [fast, reduceMotion, rot]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }],
  }));

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="54 54 404 404">
        <Defs>
          <RadialGradient id="bcd-vinyl" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#15151B" />
            <Stop offset="0.65" stopColor="#0D0D11" />
            <Stop offset="1" stopColor="#09090C" />
          </RadialGradient>
        </Defs>
        <Circle cx="256" cy="256" r="197" fill="#101015" stroke="#1D1D25" strokeWidth="2" />
        <Circle cx="256" cy="256" r="192" fill="url(#bcd-vinyl)" />
        {GROOVES.map((r, i) => (
          <Circle
            key={r}
            cx="256"
            cy="256"
            r={r}
            fill="none"
            stroke={i % 2 ? '#1C1C24' : '#2A2A34'}
            strokeWidth={i % 2 ? 0.8 : 1.2}
          />
        ))}
        <Circle cx="256" cy="256" r="192" fill="none" stroke="#2A2A34" strokeWidth="2.5" />
        <Circle cx="256" cy="256" r="92" fill="none" stroke="#34343F" strokeWidth="1.2" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFillObject, styles.center, spinStyle]}>
        <Svg width={size} height={size} viewBox="54 54 404 404">
          <Defs>
            <SvgGrad id="bcd-lg" x1="0.15" y1="0.1" x2="0.85" y2="0.9">
              <Stop offset="0" stopColor="#FF5A45" />
              <Stop offset="0.48" stopColor="#E8456B" />
              <Stop offset="1" stopColor="#2FC2A8" />
            </SvgGrad>
          </Defs>
          <Circle cx="256" cy="256" r="80" fill="#0A0A0D" />
          <Circle cx="256" cy="256" r="76" fill="url(#bcd-lg)" />
          <Circle cx="256" cy="256" r="61" fill="none" stroke="#FFFFFF" strokeOpacity={0.32} strokeWidth="1.4" />
          <Circle
            cx="256"
            cy="256"
            r="46"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity={0.5}
            strokeWidth="3"
            strokeDasharray="1.5 4"
            strokeLinecap="round"
          />
          <Circle cx="256" cy="256" r="13" fill="#0E0E12" stroke="#F4F3EE" strokeOpacity={0.8} strokeWidth="2" />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
