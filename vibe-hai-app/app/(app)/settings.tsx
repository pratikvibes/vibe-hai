import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { UserAvatar } from '@/components/Cover';
import { endpoints } from '@/api/endpoints';
import { fmtJoined } from '@/api/types';
import { getApiBase, getAppVersion, setApiBase } from '@/api/client';
import { openBatterySettings } from '@/native/backgroundPrompt';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore, type EngineMode } from '@/state/playerStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function SettingsScreen() {
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const say = useAppStore((s) => s.say);
  const logout = useAppStore((s) => s.logout);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const setReduceMotion = useAppStore((s) => s.setReduceMotion);

  const autoplay = usePlayerStore((s) => s.autoplay);
  const setAutoplay = usePlayerStore((s) => s.setAutoplay);
  const engineMode = usePlayerStore((s) => s.engineMode);
  const setEngineMode = usePlayerStore((s) => s.setEngineMode);

  const [name, setName] = useState(user?.display_name || '');
  const [uname, setUname] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [avatar, setAvatar] = useState<string | null>(user?.avatar || null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const [curPw, setCurPw] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');

  const [serverUrl, setServerUrl] = useState('');

  const [confirmMode, setConfirmMode] = useState<'' | 'history' | 'account'>('');
  const [delPw, setDelPw] = useState('');
  const [delErr, setDelErr] = useState('');

  useEffect(() => {
    getApiBase().then(setServerUrl);
  }, []);

  const dirty =
    name !== (user?.display_name || '') ||
    uname !== (user?.username || '') ||
    email !== (user?.email || '') ||
    avatar !== (user?.avatar || null);

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.base64) {
      const mime = res.assets[0].mimeType || 'image/jpeg';
      setAvatar(`data:${mime};base64,${res.assets[0].base64}`);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    setErr('');
    const body: any = {};
    if (name !== (user?.display_name || '')) body.display_name = name;
    if (uname !== user?.username) body.username = uname;
    if (email !== user?.email) body.email = email;
    if (avatar !== (user?.avatar || null)) body.avatar = avatar;
    const d = await endpoints.updateAccount(body);
    setSaving(false);
    if (d.error) return setErr(d.error);
    if (d.user) setUser(d.user);
    say('Profile saved');
  };

  const updatePw = async () => {
    setPwErr('');
    if (pw !== pw2) return setPwErr('The two new passwords do not match');
    setPwBusy(true);
    const d = await endpoints.updateAccount({ current_password: curPw, new_password: pw });
    setPwBusy(false);
    if (d.error) return setPwErr(d.error);
    setCurPw('');
    setPw('');
    setPw2('');
    say('Password updated');
  };

  const doConfirmDelete = async () => {
    setDelErr('');
    const d = await endpoints.deleteAccountOrHistory(
      confirmMode === 'account' ? 'account' : 'history',
      confirmMode === 'account' ? delPw : undefined
    );
    if (d.error) return setDelErr(d.error);
    if (confirmMode === 'account') {
      setConfirmMode('');
      await logout();
      return;
    }
    setConfirmMode('');
    say('Listening history cleared');
  };

  const switchEngine = (m: EngineMode) => {
    if (m === engineMode) return;
    setEngineMode(m);
    say(m === 'stream' ? 'Using native audio stream engine' : 'Using YouTube WebView engine');
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text style={styles.h1}>Settings</Text>

      {/* Profile card */}
      <View style={styles.card}>
        <View style={styles.setRow}>
          <Text style={styles.cardTitle}>Profile</Text>
          {!!fmtJoined(user?.joined) && (
            <Text style={[styles.rowSub, { marginLeft: 'auto' }]}>Joined {fmtJoined(user?.joined)}</Text>
          )}
        </View>
        <View style={styles.avRow}>
          <Pressable onPress={pickAvatar}>
            <UserAvatar user={{ username: uname, display_name: name, avatar }} size={u(64)} />
          </Pressable>
          <View style={{ gap: u(6) }}>
            <Pressable style={styles.smBtn} onPress={pickAvatar}>
              <Text style={styles.smBtnTxt}>{avatar ? 'Change photo' : 'Choose photo'}</Text>
            </Pressable>
            {avatar && (
              <Pressable onPress={() => setAvatar(null)}>
                <Text style={styles.dangerTxt}>Remove photo</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Display name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={40} placeholder={uname} placeholderTextColor={C.text3} />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Username</Text>
          <TextInput style={styles.input} value={uname} onChangeText={setUname} maxLength={20} autoCapitalize="none" autoCorrect={false} />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Email</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
        </View>
        {!!err && <Text style={styles.errTxt}>{err}</Text>}

        <View style={styles.actRow}>
          <Pressable
            style={[styles.smBtn, !dirty && { opacity: 0.4 }]}
            disabled={!dirty || saving}
            onPress={() => {
              setName(user?.display_name || '');
              setUname(user?.username || '');
              setEmail(user?.email || '');
              setAvatar(user?.avatar || null);
              setErr('');
            }}
          >
            <Text style={styles.smBtnTxt}>Discard</Text>
          </Pressable>
          <Pressable
            style={[styles.solidBtn, (!dirty || saving) && { opacity: 0.45 }]}
            disabled={!dirty || saving}
            onPress={saveProfile}
          >
            <Text style={styles.solidBtnTxt}>{saving ? 'Saving...' : 'Save changes'}</Text>
          </Pressable>
        </View>
      </View>

      {/* Playback card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Playback</Text>
        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowB}>Autoplay</Text>
            <Text style={styles.rowSub}>When your queue ends, keep playing similar songs.</Text>
          </View>
          <Switch value={autoplay} onValueChange={setAutoplay} trackColor={{ true: C.accent, false: C.bg4 }} />
        </View>

        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowB}>Reduce motion</Text>
            <Text style={styles.rowSub}>Stops the spinning record and most animations. Also turns off tap vibration.</Text>
          </View>
          <Switch value={reduceMotion} onValueChange={setReduceMotion} trackColor={{ true: C.accent, false: C.bg4 }} />
        </View>

        <View style={styles.field}>
          <Text style={styles.rowB}>Audio playback engine</Text>
          <Text style={styles.rowSub}>
            Native stream plays locked-screen background audio smoothly. Switch to WebView if a stream fails.
          </Text>
          <View style={styles.seg}>
            <Pressable
              style={[styles.segBtn, engineMode === 'stream' && styles.segOn]}
              onPress={() => switchEngine('stream')}
            >
              <Text style={[styles.segTxt, engineMode === 'stream' && styles.segTxtOn]}>
                Native Stream (Recommended)
              </Text>
            </Pressable>
            <Pressable
              style={[styles.segBtn, engineMode === 'iframe' && styles.segOn]}
              onPress={() => switchEngine('iframe')}
            >
              <Text style={[styles.segTxt, engineMode === 'iframe' && styles.segTxtOn]}>
                YouTube WebView
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowB}>Background battery optimization</Text>
            <Text style={styles.rowSub}>Allow unrestricted background audio when screen is off.</Text>
          </View>
          <Pressable style={styles.smBtn} onPress={openBatterySettings}>
            <Text style={styles.smBtnTxt}>Allow</Text>
          </Pressable>
        </View>
      </View>

      {/* Password card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Password</Text>
        <View style={styles.field}>
          <Text style={styles.label}>Current password</Text>
          <TextInput style={styles.input} value={curPw} onChangeText={setCurPw} secureTextEntry />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>New password</Text>
          <TextInput style={styles.input} value={pw} onChangeText={setPw} secureTextEntry />
          <Text style={styles.rowSub}>At least 8 characters.</Text>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Repeat new password</Text>
          <TextInput style={styles.input} value={pw2} onChangeText={setPw2} secureTextEntry />
        </View>
        {!!pwErr && <Text style={styles.errTxt}>{pwErr}</Text>}
        <Pressable
          style={[styles.solidBtn, (!curPw || !pw || !pw2 || pwBusy) && { opacity: 0.45 }]}
          disabled={!curPw || !pw || !pw2 || pwBusy}
          onPress={updatePw}
        >
          <Text style={styles.solidBtnTxt}>{pwBusy ? 'Updating...' : 'Update password'}</Text>
        </Pressable>
      </View>

      {/* Server URL */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Server</Text>
        <Text style={styles.rowSub}>Backend URL used for library sync, stream tickets, and downloads. App v{getAppVersion()}</Text>
        <View style={styles.actRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable
            style={styles.smBtn}
            onPress={async () => {
              await setApiBase(serverUrl);
              say('Server URL saved');
            }}
          >
            <Text style={styles.smBtnTxt}>Save</Text>
          </Pressable>
        </View>
      </View>

      {/* Data card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Your data</Text>
        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowB}>Clear listening history</Text>
            <Text style={styles.rowSub}>Resets your Wrapped stats. Playlists and liked songs stay.</Text>
          </View>
          <Pressable style={styles.dangerBtn} onPress={() => { setDelErr(''); setConfirmMode('history'); }}>
            <Text style={styles.dangerTxt}>Clear</Text>
          </Pressable>
        </View>

        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowB}>Log out</Text>
            <Text style={styles.rowSub}>Signed in as {user?.email}</Text>
          </View>
          <Pressable style={styles.smBtn} onPress={logout}>
            <Text style={styles.smBtnTxt}>Log out</Text>
          </Pressable>
        </View>

        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowB, { color: C.danger }]}>Delete account</Text>
            <Text style={styles.rowSub}>Removes your playlists, likes, queue and history for good.</Text>
          </View>
          <Pressable style={styles.dangerBtn} onPress={() => { setDelErr(''); setDelPw(''); setConfirmMode('account'); }}>
            <Text style={styles.dangerTxt}>Delete</Text>
          </Pressable>
        </View>
      </View>

      {/* Info links */}
      <Pressable style={styles.linkRow} onPress={() => router.push('/(app)/help')}>
        <Icon n="help" size={u(18)} color={C.text2} />
        <Text style={styles.linkRowTxt}>Help &amp; Contact</Text>
        <Icon n="right" size={u(18)} color={C.text3} />
      </Pressable>
      <Pressable style={styles.linkRow} onPress={() => router.push('/(app)/info/about' as any)}>
        <Icon n="info" size={u(18)} color={C.text2} />
        <Text style={styles.linkRowTxt}>About Vibe Hai</Text>
        <Icon n="right" size={u(18)} color={C.text3} />
      </Pressable>

      {/* Confirmation modal */}
      <Modal visible={!!confirmMode} transparent animationType="fade" onRequestClose={() => setConfirmMode('')}>
        <Pressable style={styles.scrim} onPress={() => setConfirmMode('')}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.cardTitle}>
              {confirmMode === 'account' ? 'Delete your account?' : 'Clear listening history?'}
            </Text>
            <Text style={styles.rowSub}>
              {confirmMode === 'account'
                ? 'This cannot be undone. Type your password to confirm.'
                : 'Your Wrapped stats start again from zero.'}
            </Text>
            {confirmMode === 'account' && (
              <TextInput
                style={styles.input}
                value={delPw}
                onChangeText={setDelPw}
                secureTextEntry
                placeholder="Password"
                placeholderTextColor={C.text3}
              />
            )}
            {!!delErr && <Text style={styles.errTxt}>{delErr}</Text>}
            <View style={styles.actRow}>
              <Pressable style={styles.smBtn} onPress={() => setConfirmMode('')}>
                <Text style={styles.smBtnTxt}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.solidBtn, { backgroundColor: C.danger }, confirmMode === 'account' && !delPw && { opacity: 0.45 }]}
                disabled={confirmMode === 'account' && !delPw}
                onPress={doConfirmDelete}
              >
                <Text style={styles.solidBtnTxt}>
                  {confirmMode === 'account' ? 'Delete account' : 'Clear history'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(14), gap: u(14), paddingBottom: u(34) },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(26) },
  card: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
    gap: u(12),
  },
  cardTitle: { color: C.text, fontFamily: FONT.bold, fontSize: u(17) },
  avRow: { flexDirection: 'row', alignItems: 'center', gap: u(14) },
  field: { gap: u(5) },
  label: { color: C.text2, fontFamily: FONT.medium, fontSize: u(12.5) },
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
  setRow: { flexDirection: 'row', alignItems: 'center', gap: u(12) },
  rowB: { color: C.text, fontFamily: FONT.semi, fontSize: u(14.5) },
  rowSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5), marginTop: 2 },
  actRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: u(10) },
  smBtn: {
    backgroundColor: C.bg3,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: u(13),
    paddingVertical: u(8),
    borderRadius: R.pill,
    alignSelf: 'flex-start',
  },
  smBtnTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(13) },
  solidBtn: {
    backgroundColor: C.accent,
    paddingHorizontal: u(16),
    paddingVertical: u(9),
    borderRadius: R.pill,
    alignSelf: 'flex-end',
  },
  solidBtnTxt: { color: C.accentInk, fontFamily: FONT.bold, fontSize: u(13) },
  dangerBtn: {
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.4)',
    paddingHorizontal: u(13),
    paddingVertical: u(7),
    borderRadius: R.pill,
  },
  dangerTxt: { color: C.danger, fontFamily: FONT.semi, fontSize: u(13) },
  errTxt: { color: C.danger, fontFamily: FONT.medium, fontSize: u(12.5) },
  seg: { flexDirection: 'row', backgroundColor: C.bg1, borderRadius: R.pill, padding: 3, marginTop: u(4) },
  segBtn: { flex: 1, paddingVertical: u(8), borderRadius: R.pill, alignItems: 'center' },
  segOn: { backgroundColor: C.bg4 },
  segTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(12) },
  segTxtOn: { color: C.text },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(12),
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
  },
  linkRowTxt: { flex: 1, color: C.text, fontFamily: FONT.semi, fontSize: u(14.5) },
  scrim: { flex: 1, backgroundColor: C.scrim, justifyContent: 'center', padding: u(20) },
  sheet: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: u(16),
    padding: u(18),
    gap: u(12),
  },
});
