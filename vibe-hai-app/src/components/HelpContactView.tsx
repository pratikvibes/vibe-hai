import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Icon from './Icon';
import { endpoints } from '@/api/endpoints';
import { useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

const TOPICS = ['Question', 'Bug report', 'Feature request', 'Account help', 'Other'] as const;

const FAQ: [string, string][] = [
  ['How do I find other users?', 'Type @ or @username in Search to find accounts right away, or switch to the People tab.'],
  ['How do I loop part of a song (A–B)?', 'Open Now Playing, tap Loop A–B at the bottom, set Start and End timestamps (or tap Use current), and turn it on.'],
  ['How do I preview timestamps on the seek bar?', 'Drag along the progress bar on Now Playing to preview the exact timestamp before releasing.'],
  ['How do I import playlists or sync lyrics?', 'Open More → Import from Spotify to bring songs over. In Lyrics, tap any line to jump or adjust the sync offset.'],
  ['How do background playback & MP3 saves work?', 'Native Stream plays locked-screen background audio, and MP3 downloads save directly to Downloads/Vibe Hai.'],
];

export default function HelpContactView({ publicMode = false }: { publicMode?: boolean }) {
  const user = useAppStore((s) => s.user);
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [topic, setTopic] = useState<string>('Question');
  const [name, setName] = useState(user?.display_name || user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sentTo, setSentTo] = useState('');

  useEffect(() => {
    if (user) {
      setName((prev) => prev || user.display_name || user.username || '');
      setEmail((prev) => prev || user.email || '');
    }
  }, [user]);

  const submit = async () => {
    setErr('');
    if (name.trim().length < 2) return setErr('Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setErr('Please enter a valid email address.');
    if (message.trim().length < 10) return setErr('Please write at least 10 characters in your message.');

    setBusy(true);
    const r = await endpoints.contact({
      topic,
      name: name.trim(),
      email: email.trim(),
      message: message.trim(),
    });
    setBusy(false);
    if (r?.error) {
      setErr(r.error);
      return;
    }
    setSentTo(email.trim());
    setMessage('');
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {publicMode && (
          <Pressable
            style={styles.back}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/login'))}
          >
            <Icon n="left" size={u(18)} color={C.text2} />
            <Text style={styles.backTxt}>Back to log in</Text>
          </Pressable>
        )}

        <View style={styles.hero}>
          <Text style={styles.kicker}>Support</Text>
          <Text style={styles.h1}>Help &amp; Contact</Text>
          <Text style={styles.sub}>
            Quick answers about Vibe Hai and a direct way to reach us — whether you&apos;re signed in or browsing as a guest.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.secH}>Common questions</Text>
          {FAQ.map(([q, a], i) => {
            const open = openIdx === i;
            return (
              <Pressable
                key={q}
                style={[styles.faqItem, i === FAQ.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() => setOpenIdx(open ? null : i)}
              >
                <View style={styles.faqHead}>
                  <Text style={styles.faqQ}>{q}</Text>
                  <Icon n={open ? 'up' : 'down'} size={u(16)} color={C.text3} />
                </View>
                {open && <Text style={styles.faqA}>{a}</Text>}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.card}>
          <View style={styles.formHead}>
            <View style={styles.icBox}>
              <Icon n="mail" size={u(18)} color={C.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.secH}>Send us a message</Text>
              <Text style={styles.mute}>
                {user ? `Signed in as @${user.username}` : 'No account required — we reply straight to your email.'}
              </Text>
            </View>
          </View>

          {sentTo ? (
            <View style={styles.sentBox}>
              <Icon n="check" size={u(32)} color={C.accent} />
              <Text style={styles.sentTitle}>Message sent</Text>
              <Text style={styles.sentSub}>Thanks for reaching out. We&apos;ll reply to {sentTo} soon.</Text>
              <Pressable style={styles.btn} onPress={() => setSentTo('')}>
                <Text style={styles.btnTxt}>Send another message</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.form}>
              <View style={styles.field}>
                <Text style={styles.lbl}>Topic</Text>
                <View style={styles.chips}>
                  {TOPICS.map((t) => (
                    <Pressable
                      key={t}
                      style={[styles.chip, topic === t && styles.chipOn]}
                      onPress={() => setTopic(t)}
                    >
                      <Text style={[styles.chipTxt, topic === t && styles.chipTxtOn]}>{t}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.lbl}>Your name</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Alex"
                  placeholderTextColor={C.text3}
                  maxLength={80}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.lbl}>Email address</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={C.text3}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={160}
                />
              </View>

              <View style={styles.field}>
                <View style={styles.rowBetween}>
                  <Text style={styles.lbl}>Message</Text>
                  <Text style={styles.cnt}>{message.length}/4000</Text>
                </View>
                <TextInput
                  style={[styles.input, styles.textarea]}
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Tell us what happened, share feedback, or ask a question..."
                  placeholderTextColor={C.text3}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                  maxLength={4000}
                />
              </View>

              {!!err && <Text style={styles.errTxt}>{err}</Text>}

              <Pressable
                style={[styles.cta, busy && { opacity: 0.65 }]}
                disabled={busy}
                onPress={submit}
              >
                <Text style={styles.ctaTxt}>{busy ? 'Sending…' : 'Send message'}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(16), gap: u(14), paddingBottom: u(36) },
  back: { flexDirection: 'row', alignItems: 'center', gap: u(6), alignSelf: 'flex-start', paddingVertical: u(4) },
  backTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(14) },
  hero: { gap: u(4) },
  kicker: { color: C.accent, fontFamily: FONT.bold, fontSize: u(11), textTransform: 'uppercase', letterSpacing: 1 },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(26) },
  sub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13.5), lineHeight: u(20) },
  card: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
    gap: u(10),
  },
  secH: { color: C.text, fontFamily: FONT.bold, fontSize: u(16.5) },
  mute: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5), marginTop: 2 },
  faqItem: {
    paddingVertical: u(10),
    borderBottomWidth: 1,
    borderBottomColor: C.line,
    gap: u(6),
  },
  faqHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: u(10) },
  faqQ: { flex: 1, color: C.text, fontFamily: FONT.semi, fontSize: u(14) },
  faqA: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13), lineHeight: u(19) },
  formHead: { flexDirection: 'row', alignItems: 'center', gap: u(12) },
  icBox: {
    width: u(38),
    height: u(38),
    borderRadius: u(10),
    backgroundColor: C.bg3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: { gap: u(12), marginTop: u(4) },
  field: { gap: u(6) },
  lbl: { color: C.text2, fontFamily: FONT.medium, fontSize: u(12.5) },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cnt: { color: C.text3, fontFamily: FONT.regular, fontSize: u(11.5) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: u(6) },
  chip: {
    backgroundColor: C.bg3,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.pill,
    paddingHorizontal: u(11),
    paddingVertical: u(6),
  },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(12) },
  chipTxtOn: { color: C.accentInk, fontFamily: FONT.bold },
  input: {
    backgroundColor: C.bg1,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.input,
    color: C.text,
    fontFamily: FONT.regular,
    fontSize: u(14),
    paddingHorizontal: u(12),
    paddingVertical: u(10),
  },
  textarea: {
    minHeight: u(104),
  },
  errTxt: { color: C.danger, fontFamily: FONT.medium, fontSize: u(12.5) },
  cta: {
    backgroundColor: C.accent,
    borderRadius: R.pill,
    paddingVertical: u(12),
    alignItems: 'center',
  },
  ctaTxt: { color: C.accentInk, fontFamily: FONT.bold, fontSize: u(14.5) },
  sentBox: { alignItems: 'center', gap: u(10), paddingVertical: u(18) },
  sentTitle: { color: C.text, fontFamily: FONT.bold, fontSize: u(18) },
  sentSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13.5), textAlign: 'center' },
  btn: {
    marginTop: u(4),
    backgroundColor: C.bg3,
    paddingHorizontal: u(16),
    paddingVertical: u(9),
    borderRadius: R.pill,
  },
  btnTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(13) },
});
