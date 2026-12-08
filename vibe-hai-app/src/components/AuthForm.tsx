import React, { useState } from 'react';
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
import { Link, router } from 'expo-router';
import { endpoints } from '@/api/endpoints';
import { setToken } from '@/api/client';
import { useAppStore } from '@/state/appStore';
import BrandCd from './BrandCd';
import Icon from './Icon';
import LyricWall from './LyricWall';
import { LogoWordmark } from './Logo';
import { C, FONT, u1 } from '@/theme/tokens';

const EMAIL = /^\S+@\S+\.\S+$/;
const UNAME = /^[a-z0-9_]{3,20}$/i;
const SLABEL = ['', 'Too short', 'Okay', 'Good', 'Strong'];

function strength(p: string): number {
  if (!p) return 0;
  if (p.length < 8) return 1;
  const mixed = /[a-z]/i.test(p) && /\d/.test(p);
  if (p.length >= 12 || /[^a-z0-9]/i.test(p)) return 4;
  return mixed ? 3 : 2;
}

export default function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const login = mode === 'login';
  const bootstrap = useAppStore((s) => s.bootstrap);
  const reduceMotion = useAppStore((s) => s.reduceMotion);

  const [id, setId] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState('');
  const [bad, setBad] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);

  const mapError = (m: string) => {
    const b: Record<string, string> = {};
    if (/valid email/i.test(m)) b.email = m;
    else if (/^Username/i.test(m)) b.username = m;
    else if (/8 characters/i.test(m)) b.password = m;
    else if (/already taken/i.test(m)) {
      b.email = ' ';
      b.username = ' ';
    } else if (/Wrong email/i.test(m)) {
      b.id = ' ';
      b.password = ' ';
    }
    setBad(b);
  };

  const submit = async () => {
    setErr('');
    setBad({});
    if (!login) {
      if (!EMAIL.test(email.trim())) {
        setBad({ email: 'Enter a valid email' });
        return;
      }
      if (!UNAME.test(username.trim())) {
        setBad({ username: 'Username: 3-20 letters, numbers or _' });
        return;
      }
      if (password.length < 8) {
        setBad({ password: 'Use at least 8 characters.' });
        return;
      }
    }
    setBusy(true);
    const d = login
      ? await endpoints.login(id.trim(), password)
      : await endpoints.signup(email.trim(), username.trim(), password);

    if (!d?.error && d?.token) {
      await setToken(d.token);
      setOk(true);
      await bootstrap();
      setTimeout(() => {
        router.replace('/(app)');
      }, 280);
      return;
    }

    const msg = d?.error || 'Something went wrong. Try again.';
    setErr(msg);
    mapError(msg);
    setBusy(false);
  };

  const pwScore = strength(password);

  return (
    <View style={styles.root}>
      {/* Blurred LyricWall + spinning disc backdrop */}
      <View style={styles.backdrop} pointerEvents="none">
        <LyricWall reduceMotion={reduceMotion} />
        <View style={styles.backdropDim} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandRow}>
            <BrandCd size={56} fast={ok} reduceMotion={reduceMotion} />
            <LogoWordmark height={34} />
          </View>

          <View style={styles.card}>
            {/* Segmented Log in / Sign up switch */}
            <View style={styles.seg}>
              <Pressable
                style={[styles.segBtn, login && styles.segOn]}
                onPress={() => {
                  if (!login) router.replace('/(auth)/login');
                }}
              >
                <Text style={[styles.segTxt, login && styles.segTxtOn]}>Log in</Text>
              </Pressable>
              <Pressable
                style={[styles.segBtn, !login && styles.segOn]}
                onPress={() => {
                  if (login) router.replace('/(auth)/signup');
                }}
              >
                <Text style={[styles.segTxt, !login && styles.segTxtOn]}>Sign up</Text>
              </Pressable>
            </View>

            <View style={styles.head}>
              <Text style={styles.h1}>{login ? 'Welcome back' : 'Create your account'}</Text>
              <Text style={styles.sub}>
                {login
                  ? 'Log in to pick up your queue.'
                  : 'Free. Your playlists, likes and queue stay with you.'}
              </Text>
            </View>

            {login ? (
              <View style={styles.field}>
                <Text style={styles.label}>Email or username</Text>
                <TextInput
                  style={[styles.input, bad.id ? styles.inputBad : null]}
                  value={id}
                  onChangeText={(v) => {
                    setId(v);
                    if (bad.id) setBad((b) => ({ ...b, id: '' }));
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                  placeholderTextColor={C.textOff}
                />
              </View>
            ) : (
              <>
                <View style={styles.field}>
                  <Text style={styles.label}>Email</Text>
                  <TextInput
                    style={[styles.input, bad.email ? styles.inputBad : null]}
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      if (bad.email) setBad((b) => ({ ...b, email: '' }));
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholderTextColor={C.textOff}
                  />
                  {bad.email?.trim() ? <Text style={styles.fieldErr}>{bad.email}</Text> : null}
                </View>

                <View style={styles.field}>
                  <View style={styles.labelRow}>
                    <Text style={styles.label}>Username</Text>
                    <Text style={styles.cnt}>{username.length}/20</Text>
                  </View>
                  <TextInput
                    style={[styles.input, bad.username ? styles.inputBad : null]}
                    value={username}
                    onChangeText={(v) => {
                      setUsername(v);
                      if (bad.username) setBad((b) => ({ ...b, username: '' }));
                    }}
                    maxLength={20}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholderTextColor={C.textOff}
                  />
                  {bad.username?.trim() ? (
                    <Text style={styles.fieldErr}>{bad.username}</Text>
                  ) : (
                    <Text style={styles.hint}>3–20 letters, numbers or _ · saved in lowercase</Text>
                  )}
                </View>
              </>
            )}

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <View style={[styles.pwWrap, bad.password ? styles.inputBad : null]}>
                <TextInput
                  style={styles.pwInput}
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (bad.password) setBad((b) => ({ ...b, password: '' }));
                  }}
                  secureTextEntry={!showPw}
                  autoCapitalize="none"
                  returnKeyType="go"
                  onSubmitEditing={submit}
                  placeholderTextColor={C.textOff}
                />
                <Pressable onPress={() => setShowPw(!showPw)} hitSlop={8} style={styles.eyeBtn}>
                  <Icon n={showPw ? 'eyeoff' : 'eye'} size={18} color={C.text2} />
                </Pressable>
              </View>
              {bad.password?.trim() ? <Text style={styles.fieldErr}>{bad.password}</Text> : null}
              {!login && (
                <>
                  <View style={styles.meter4}>
                    {[1, 2, 3, 4].map((step) => (
                      <View
                        key={step}
                        style={[
                          styles.meterBar,
                          pwScore >= step && {
                            backgroundColor:
                              pwScore === 1 ? C.danger : pwScore === 2 ? C.warn : C.ok,
                          },
                        ]}
                      />
                    ))}
                  </View>
                  <Text style={styles.hint}>
                    {pwScore ? `${SLABEL[pwScore]} · ` : ''}Use at least 8 characters.
                  </Text>
                </>
              )}
            </View>

            {err ? (
              <View style={styles.formErr}>
                <Icon n="warn" size={16} color={C.danger} />
                <Text style={styles.formErrTxt}>{err}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.cta, (busy || ok) && { opacity: 0.75 }]}
              onPress={submit}
              disabled={busy || ok}
            >
              <Text style={styles.ctaTxt}>
                {ok ? 'Done' : busy ? 'Please wait...' : login ? 'Log in' : 'Create account'}
              </Text>
            </Pressable>

            <Text style={styles.note}>You stay signed in for 30 days on this device.</Text>

            <View style={styles.altRow}>
              <Text style={styles.altTxt}>
                {login ? 'New here? ' : 'Already have an account? '}
              </Text>
              <Pressable
                onPress={() => router.replace(login ? '/(auth)/signup' : '/(auth)/login')}
              >
                <Text style={styles.altLink}>
                  {login ? 'Create an account' : 'Log in'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.legalLinks}>
              <Link href="/about" asChild>
                <Pressable><Text style={styles.legalTxt}>About</Text></Pressable>
              </Link>
              <Link href="/help" asChild>
                <Pressable><Text style={styles.legalTxt}>Help &amp; Contact</Text></Pressable>
              </Link>
              <Link href="/privacy" asChild>
                <Pressable><Text style={styles.legalTxt}>Privacy</Text></Pressable>
              </Link>
              <Link href="/terms" asChild>
                <Pressable><Text style={styles.legalTxt}>Terms</Text></Pressable>
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.bg0,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.45,
  },
  backdropDim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 7, 10, 0.72)',
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: u1(20),
    paddingVertical: u1(36),
    gap: u1(22),
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: u1(12),
  },
  card: {
    backgroundColor: 'rgba(14, 14, 18, 0.92)',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: u1(16),
    padding: u1(22),
    gap: u1(16),
  },
  seg: {
    flexDirection: 'row',
    backgroundColor: C.bg2,
    borderRadius: 999,
    padding: 4,
    borderWidth: 1,
    borderColor: C.line,
  },
  segBtn: {
    flex: 1,
    paddingVertical: u1(8),
    borderRadius: 999,
    alignItems: 'center',
  },
  segOn: {
    backgroundColor: C.bg4,
  },
  segTxt: {
    color: C.text2,
    fontFamily: FONT.semi,
    fontSize: u1(14),
  },
  segTxtOn: {
    color: C.text,
  },
  head: { gap: u1(4) },
  h1: {
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: u1(24),
  },
  sub: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u1(14),
  },
  field: { gap: u1(6) },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: {
    color: C.text2,
    fontFamily: FONT.medium,
    fontSize: u1(13),
  },
  cnt: {
    color: C.text3,
    fontFamily: FONT.regular,
    fontSize: u1(12),
  },
  input: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: u1(12),
    color: C.text,
    fontFamily: FONT.regular,
    fontSize: u1(15),
    paddingHorizontal: u1(14),
    paddingVertical: u1(12),
  },
  inputBad: {
    borderColor: C.danger,
  },
  pwWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: u1(12),
  },
  pwInput: {
    flex: 1,
    color: C.text,
    fontFamily: FONT.regular,
    fontSize: u1(15),
    paddingHorizontal: u1(14),
    paddingVertical: u1(12),
  },
  eyeBtn: {
    paddingHorizontal: u1(12),
  },
  hint: {
    color: C.text3,
    fontFamily: FONT.regular,
    fontSize: u1(12),
  },
  fieldErr: {
    color: C.danger,
    fontFamily: FONT.medium,
    fontSize: u1(12),
  },
  meter4: {
    flexDirection: 'row',
    gap: 5,
    marginTop: 2,
  },
  meterBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.bg4,
  },
  formErr: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u1(8),
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderWidth: 1,
    borderColor: C.danger,
    borderRadius: u1(10),
    padding: u1(10),
  },
  formErrTxt: {
    flex: 1,
    color: C.danger,
    fontFamily: FONT.medium,
    fontSize: u1(13),
  },
  cta: {
    backgroundColor: C.accent,
    borderRadius: 999,
    paddingVertical: u1(14),
    alignItems: 'center',
  },
  ctaTxt: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: u1(15),
  },
  note: {
    color: C.text3,
    fontFamily: FONT.regular,
    fontSize: u1(12),
    textAlign: 'center',
  },
  altRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  altTxt: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u1(13),
  },
  altLink: {
    color: C.accent,
    fontFamily: FONT.semi,
    fontSize: u1(13),
  },
  legalLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: u1(18),
    paddingTop: u1(4),
  },
  legalTxt: {
    color: C.text3,
    fontFamily: FONT.medium,
    fontSize: u1(12),
  },
});
