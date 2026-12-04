import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { router } from 'expo-router';
import { MAX_LIST } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { getMergedLists, useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

function parseSongs(text: string): { title: string; artist: string }[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (q) {
      if (c === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const head = (rows[0] || []).map((h) => h.trim().toLowerCase());
  const ti = head.findIndex((h) => h === 'track name' || h === 'title' || h === 'name' || h === 'song');
  const ai = head.findIndex((h) => h.startsWith('artist'));
  if (ti >= 0 && ai >= 0) {
    return rows
      .slice(1)
      .map((r) => ({ title: (r[ti] || '').trim(), artist: (r[ai] || '').split(/;|,/)[0].trim() }))
      .filter((x) => x.title);
  }
  return clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(.+?)\s+[-–—]\s+(.+)$/);
      return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: l };
    });
}

export default function ImportScreen() {
  const rawLists = useAppStore((s) => s.rawLists);
  const openListDetail = useAppStore((s) => s.openListDetail);
  const loadLists = useAppStore((s) => s.loadLists);
  const say = useAppStore((s) => s.say);

  const lists = getMergedLists(rawLists, openListDetail);

  const [mode, setMode] = useState<'link' | 'paste'>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [fname, setFname] = useState('');
  const [target, setTarget] = useState<string>('new');
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const [miss, setMiss] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneId, setDoneId] = useState<number | null>(null);
  const stopRef = useRef(false);

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/plain', '*/*'] });
    if (res.canceled || !res.assets?.[0]) return;
    const f = res.assets[0];
    try {
      const content = await FileSystem.readAsStringAsync(f.uri);
      setText(content);
      setFname(
        (f.name || '')
          .replace(/\.(csv|txt)$/i, '')
          .replace(/[_]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60)
      );
      setMode('paste');
    } catch {
      say('Could not read that file');
    }
  };

  const run = async () => {
    setBusy(true);
    setMiss([]);
    setProg(null);
    setDoneId(null);
    setNote('');
    stopRef.current = false;

    let name = 'Imported songs';
    let list: { title: string; artist: string }[] = [];
    let partial = false;

    if (mode === 'link') {
      const d = await endpoints.spotifyImport(url);
      if (d.error) {
        setBusy(false);
        return say(d.error);
      }
      name = d.name;
      list = d.tracks;
      partial = !!d.partial;
    } else {
      list = parseSongs(text);
      if (!list.length) {
        setBusy(false);
        return say('No songs found in that text');
      }
      if (fname) name = fname;
    }

    const room =
      target === 'new'
        ? MAX_LIST
        : Math.max(0, MAX_LIST - (lists.find((l) => String(l.id) === target)?.count || 0));
    const tracks = list.slice(0, room);
    const m: string[] =
      list.length > room
        ? [`${list.length - room} songs skipped: a playlist holds ${MAX_LIST} songs at most`]
        : [];
    if (!tracks.length) {
      setBusy(false);
      return say(`That playlist is already full (${MAX_LIST} songs)`);
    }
    if (partial) {
      setNote(
        `Spotify's link only shared the first ${list.length} songs. To get every song, use "Paste a song list" (export your playlist as CSV with Exportify).`
      );
    }

    const created =
      target === 'new'
        ? await endpoints.createPlaylist(name === 'Imported songs' ? 'Imported songs' : name, null)
        : null;
    if (created && !created.id) {
      setBusy(false);
      return say(created.error || 'Could not create the playlist');
    }

    const id = created ? created.id! : Number(target);
    setProg({ done: 0, total: tracks.length });

    for (let i = 0; i < tracks.length; i += 5) {
      if (stopRef.current) break;
      const batch = tracks.slice(i, i + 5);
      let r = await endpoints.importMatch(id, batch);
      if (r.error && !r.missed) {
        await new Promise((ok) => setTimeout(ok, 1200));
        r = await endpoints.importMatch(id, batch);
      }
      if (r.error && !r.missed) {
        m.push(...batch.map((t) => `${t.artist ? t.artist + ' - ' : ''}${t.title} (network problem)`));
      } else {
        m.push(...(r.missed || []));
      }
      setProg({ done: Math.min(i + 5, tracks.length), total: tracks.length });
      if (r.full) break;
    }

    setMiss(m);
    setBusy(false);
    setDoneId(id);
    loadLists();
    say(
      stopRef.current
        ? 'Import stopped. Songs so far are saved'
        : target === 'new'
        ? `Imported "${name}"`
        : 'Import finished'
    );
  };

  const ready = mode === 'link' ? !!url.trim() : !!text.trim();
  const pct = prog ? (prog.done / prog.total) * 100 : 0;

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text style={styles.h1}>Import from Spotify</Text>
      <Text style={styles.sub}>
        Bring a playlist over. Each song is matched to a YouTube video you can play here.
      </Text>

      <View style={styles.chips}>
        <Pressable
          style={[styles.chip, mode === 'link' && styles.chipOn]}
          onPress={() => setMode('link')}
        >
          <Text style={[styles.chipTxt, mode === 'link' && styles.chipTxtOn]}>Spotify link</Text>
        </Pressable>
        <Pressable
          style={[styles.chip, mode === 'paste' && styles.chipOn]}
          onPress={() => setMode('paste')}
        >
          <Text style={[styles.chipTxt, mode === 'paste' && styles.chipTxtOn]}>Paste a song list</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.stepN}>01</Text>
        {mode === 'link' ? (
          <>
            <Text style={styles.label}>Playlist link</Text>
            <TextInput
              style={styles.input}
              value={url}
              onChangeText={setUrl}
              placeholder="https://open.spotify.com/playlist/..."
              placeholderTextColor={C.text3}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.hint}>
              Public playlists only · up to {MAX_LIST} songs · Spotify&apos;s link shares only the first 100.
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.label}>Songs (one per line, &ldquo;Artist - Title&rdquo;) or CSV</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              value={text}
              onChangeText={(v) => {
                setText(v);
                setFname('');
              }}
              multiline
              placeholder={'Arijit Singh - Tum Hi Ho\nThe Weeknd - Blinding Lights'}
              placeholderTextColor={C.text3}
              textAlignVertical="top"
            />
            <Pressable style={styles.smBtn} onPress={pickFile}>
              <Text style={styles.smBtnTxt}>Upload CSV / text file</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.stepN}>02</Text>
        <Text style={styles.label}>Save songs to</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable
            style={[styles.chip, target === 'new' && styles.chipOn]}
            onPress={() => setTarget('new')}
          >
            <Text style={[styles.chipTxt, target === 'new' && styles.chipTxtOn]}>A new playlist</Text>
          </Pressable>
          {lists.map((l) => (
            <Pressable
              key={l.id}
              disabled={l.count >= MAX_LIST}
              style={[styles.chip, target === String(l.id) && styles.chipOn, l.count >= MAX_LIST && { opacity: 0.45 }]}
              onPress={() => setTarget(String(l.id))}
            >
              <Text style={[styles.chipTxt, target === String(l.id) && styles.chipTxtOn]}>
                {l.name} ({l.count}/{MAX_LIST})
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.card}>
        <Text style={styles.stepN}>03</Text>
        <View style={styles.actRow}>
          <Pressable
            style={[styles.solidBtn, (busy || !ready) && { opacity: 0.5 }]}
            disabled={busy || !ready}
            onPress={run}
          >
            <Text style={styles.solidBtnTxt}>{busy ? 'Importing...' : 'Import playlist'}</Text>
          </Pressable>
          {busy && prog && (
            <Pressable style={styles.smBtn} onPress={() => { stopRef.current = true; }}>
              <Text style={styles.smBtnTxt}>Stop</Text>
            </Pressable>
          )}
        </View>

        {prog && (
          <View style={{ gap: u(6) }}>
            <View style={styles.meter}>
              <View style={[styles.meterFill, { width: `${pct}%` }]} />
            </View>
            <Text style={styles.hint}>{prog.done} / {prog.total} songs matched</Text>
          </View>
        )}

        {doneId && !busy && (
          <Pressable
            style={styles.smBtn}
            onPress={() => router.push(`/(app)/playlist/${doneId}` as any)}
          >
            <Text style={styles.smBtnTxt}>Open playlist</Text>
          </Pressable>
        )}
      </View>

      {!!note && <Text style={styles.warnTxt}>{note}</Text>}
      {miss.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.label}>Could not match {miss.length} songs</Text>
          {miss.slice(0, 30).map((m, i) => (
            <Text key={i} style={styles.hint}>{m}</Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(14), gap: u(14), paddingBottom: u(32) },
  h1: { color: C.text, fontFamily: FONT.black, fontSize: u(26) },
  sub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13.5) },
  chips: { flexDirection: 'row', gap: u(8) },
  chip: {
    backgroundColor: C.bg3,
    paddingHorizontal: u(14),
    paddingVertical: u(7),
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.line,
  },
  chipOn: { backgroundColor: C.text, borderColor: C.text },
  chipTxt: { color: C.text, fontFamily: FONT.medium, fontSize: u(13) },
  chipTxtOn: { color: C.bg0, fontFamily: FONT.bold },
  card: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
    gap: u(10),
  },
  stepN: { color: C.accent, fontFamily: FONT.black, fontSize: u(13) },
  label: { color: C.text, fontFamily: FONT.semi, fontSize: u(14) },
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
  textarea: { minHeight: u(120) },
  hint: { color: C.text3, fontFamily: FONT.regular, fontSize: u(12) },
  smBtn: {
    alignSelf: 'flex-start',
    backgroundColor: C.bg3,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: u(14),
    paddingVertical: u(8),
    borderRadius: R.pill,
  },
  smBtnTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(13) },
  actRow: { flexDirection: 'row', gap: u(10), alignItems: 'center' },
  solidBtn: {
    backgroundColor: C.accent,
    paddingHorizontal: u(18),
    paddingVertical: u(10),
    borderRadius: R.pill,
  },
  solidBtnTxt: { color: C.accentInk, fontFamily: FONT.bold, fontSize: u(14) },
  meter: { height: 6, borderRadius: 3, backgroundColor: C.bg4, overflow: 'hidden' },
  meterFill: { height: '100%', backgroundColor: C.accent },
  warnTxt: { color: C.warn, fontFamily: FONT.medium, fontSize: u(12.5) },
});
