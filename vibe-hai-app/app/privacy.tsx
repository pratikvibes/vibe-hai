import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { C, FONT, u } from '@/theme/tokens';

export default function PublicPrivacyScreen() {
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.body}>
        <Pressable style={styles.back} onPress={() => router.back()}>
          <Icon n="left" size={u(18)} color={C.text2} />
          <Text style={styles.backTxt}>Back to log in</Text>
        </Pressable>
        <Text style={styles.h1}>Privacy</Text>
        <Text style={styles.p}>
          Vibe Hai stores your account (email, username, password hash), likes, playlists, queue and listening history so the app can work for you. Your listening history is only used for your queue and your Wrapped. You can clear it, or delete your account and everything with it, in Settings.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg0 },
  body: { padding: u(20), gap: u(14) },
  back: { flexDirection: 'row', alignItems: 'center', gap: u(6), alignSelf: 'flex-start', paddingVertical: u(6) },
  backTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(14) },
  h1: { color: C.text, fontFamily: FONT.bold, fontSize: u(28) },
  p: { color: C.text2, fontFamily: FONT.regular, fontSize: u(15), lineHeight: u(24) },
});
