import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Icon from './Icon';
import { C, FONT, GRAD_COLORS } from '@/theme/tokens';
import { coverInitial, coverUrl, gradientColorsFor } from '@/theme/cover';

export function PlaylistCover({
  p,
  size = 48,
  radius = 6,
  iconSize,
}: {
  p: any;
  size?: number;
  radius?: number;
  iconSize?: number;
}) {
  const url = coverUrl(p);
  if (url) {
    return (
      <Image
        source={{ uri: url }}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: C.bg3 }}
        contentFit="cover"
        transition={150}
      />
    );
  }
  const g = gradientColorsFor(p?.id ?? p?.name ?? 'vibe');
  return (
    <LinearGradient
      colors={g.colors}
      start={g.start}
      end={g.end}
      style={[
        styles.gen,
        {
          width: size,
          height: size,
          borderRadius: radius,
        },
      ]}
    >
      <Text
        style={[
          styles.ini,
          { fontSize: iconSize ?? Math.round(size * 0.42) },
        ]}
      >
        {coverInitial(p)}
      </Text>
    </LinearGradient>
  );
}

export function LikedCover({
  size = 48,
  radius = 6,
  iconSize,
}: {
  size?: number;
  radius?: number;
  iconSize?: number;
}) {
  return (
    <LinearGradient
      colors={[...GRAD_COLORS]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.gen, { width: size, height: size, borderRadius: radius }]}
    >
      <Icon n="heart" solid size={iconSize ?? Math.round(size * 0.44)} color="#FFFFFF" />
    </LinearGradient>
  );
}

export function UserAvatar({
  user,
  size = 44,
}: {
  user?: { username?: string; display_name?: string | null; avatar?: string | null } | null;
  size?: number;
}) {
  const shown = user?.display_name || user?.username || '?';
  if (user?.avatar) {
    return (
      <Image
        source={{ uri: user.avatar }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.bg3 }}
        contentFit="cover"
      />
    );
  }
  const g = gradientColorsFor(user?.username || shown);
  return (
    <LinearGradient
      colors={g.colors}
      start={g.start}
      end={g.end}
      style={[styles.gen, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Text style={[styles.ini, { fontSize: Math.round(size * 0.42) }]}>
        {(shown[0] || '?').toUpperCase()}
      </Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gen: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ini: {
    color: '#FFFFFF',
    fontFamily: FONT.black,
    textShadowColor: 'rgba(0,0,0,0.28)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
