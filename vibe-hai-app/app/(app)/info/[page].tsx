import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { C, FONT, R, u } from '@/theme/tokens';

const PAGES: Record<string, { title: string; body: string }> = {
  about: {
    title: 'About',
    body: 'Vibe Hai is a solo music player: search any song as you type, a queue that follows your taste, synced lyrics, playlists and your own Wrapped. Songs play through the YouTube player.',
  },
  terms: {
    title: 'Terms',
    body: 'Vibe Hai is provided as is, for personal use. Music is played through YouTube and stays subject to its terms. Be kind with the service and keep your login to yourself.',
  },
  privacy: {
    title: 'Privacy',
    body: 'Vibe Hai stores your account (email, username, password hash), likes, playlists, queue and listening history so the app can work for you. Your listening history is only used for your queue and your own Wrapped.',
  },
};

export default function InfoScreen() {
  const params = useLocalSearchParams<{ page: string }>();
  const pageKey = typeof params.page === 'string' && PAGES[params.page] ? params.page : 'about';
  const p = PAGES[pageKey];

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.h1}>{p.title}</Text>
      <Text style={styles.body}>{p.body}</Text>
      <View style={styles.links}>
        {Object.entries(PAGES)
          .filter(([k]) => k !== pageKey)
          .map(([k, v]) => (
            <Pressable
              key={k}
              style={styles.btn}
              onPress={() => router.replace(`/(app)/info/${k}` as any)}
            >
              <Text style={styles.btnTxt}>{v.title}</Text>
            </Pressable>
          ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(16), gap: u(14) },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(26) },
  body: { color: C.text2, fontFamily: FONT.regular, fontSize: u(15), lineHeight: u(24) },
  links: { flexDirection: 'row', gap: u(10), marginTop: u(6) },
  btn: { backgroundColor: C.bg3, paddingHorizontal: u(14), paddingVertical: u(8), borderRadius: R.pill },
  btnTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(13) },
});
