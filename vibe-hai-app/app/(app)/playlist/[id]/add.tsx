import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@/components/Icon';
import { SkelRows } from '@/components/Skeletons';
import { MAX_LIST, type T } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function AddToPlaylistScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);

  const openListDetail = useAppStore((s) => s.openListDetail);
  const openPlaylist = useAppStore((s) => s.openPlaylist);
  const loadLists = useAppStore((s) => s.loadLists);
  const say = useAppStore((s) => s.say);

  const [q, setQ] = useState('');
  const [res, setRes] = useState<T[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    openPlaylist(id);
  }, [id, openPlaylist]);

  useEffect(() => {
    const text = q.trim();
    if (!text) {
      setRes([]);
      setBusy(false);
      return;
    }
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => {
      const d = await endpoints.search(text);
      if (live) {
        setBusy(false);
        setRes(d.tracks || []);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const pl = openListDetail?.id === id ? openListDetail : null;
  const have = new Set((pl?.tracks || []).map((t) => t.id));
  const n = pl?.tracks.length || 0;
  const full = n >= MAX_LIST;

  const onAdd = async (t: T) => {
    const d = await endpoints.addTrackToPlaylist(id, t);
    if (d.error) return say(d.error);
    say('Added to playlist');
    loadLists();
    openPlaylist(id);
  };

  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <Text style={styles.cnt}>{n}/{MAX_LIST}</Text>
        <Text style={styles.barTitle} numberOfLines={1}>Add to {pl?.name || 'playlist'}</Text>
        <Pressable onPress={() => router.replace(`/(app)/playlist/${id}` as any)}>
          <Text style={styles.done}>Done</Text>
        </Pressable>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.sbox}>
          <Icon n="search" size={u(18)} color={C.text2} />
          <TextInput
            style={styles.sinput}
            value={q}
            onChangeText={setQ}
            placeholder="Search for songs"
            placeholderTextColor={C.text3}
            editable={!full}
            autoCapitalize="none"
          />
          {!!q && (
            <Pressable onPress={() => setQ('')} hitSlop={8}>
              <Icon n="x" size={u(16)} color={C.text2} />
            </Pressable>
          )}
        </View>
        {full && <Text style={styles.warn}>This playlist is full ({MAX_LIST} songs max).</Text>}
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {busy && !res.length && <SkelRows n={4} />}
        {res.map((t) => {
          const added = have.has(t.id);
          return (
            <View key={t.id} style={styles.row}>
              <Image source={{ uri: t.thumb }} style={styles.img} contentFit="cover" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.tTitle} numberOfLines={1}>{t.title}</Text>
                <Text style={styles.tSub} numberOfLines={1}>{t.artist}</Text>
              </View>
              <Pressable
                style={[styles.addBtn, (full || added) && { opacity: 0.45 }]}
                disabled={full || added}
                onPress={() => onAdd(t)}
              >
                <Text style={styles.addTxt}>{added ? 'Added' : 'Add'}</Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: u(14),
    gap: u(10),
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  cnt: { color: C.text3, fontFamily: FONT.medium, fontSize: u(12) },
  barTitle: { flex: 1, color: C.text, fontFamily: FONT.bold, fontSize: u(16), textAlign: 'center' },
  done: { color: C.accent, fontFamily: FONT.bold, fontSize: u(14) },
  searchWrap: { padding: u(12), gap: u(8) },
  sbox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.pill,
    paddingHorizontal: u(14),
    height: u(42),
  },
  sinput: { flex: 1, color: C.text, fontFamily: FONT.regular, fontSize: u(14.5) },
  warn: { color: C.warn, fontFamily: FONT.medium, fontSize: u(12.5) },
  scroll: { paddingHorizontal: u(12), paddingBottom: u(30), gap: u(8) },
  row: { flexDirection: 'row', alignItems: 'center', gap: u(10), paddingVertical: u(5) },
  img: { width: u(44), height: u(44), borderRadius: R.thumb, backgroundColor: C.bg3 },
  tTitle: { color: C.text, fontFamily: FONT.semi, fontSize: u(14.5) },
  tSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5) },
  addBtn: {
    backgroundColor: C.bg3,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: u(14),
    paddingVertical: u(7),
    borderRadius: R.pill,
  },
  addTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(12.5) },
});
