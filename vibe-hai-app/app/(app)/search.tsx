import React, { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@/components/Icon';
import { UserAvatar } from '@/components/Cover';
import { Empty, TrackRow } from '@/components/Rows';
import { SkelRows } from '@/components/Skeletons';
import { CATS, countOf, fmtJoined, type Person, type T } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { useRecentStore } from '@/state/recentStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function SearchScreen() {
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQ = typeof params.q === 'string' ? params.q : '';

  const [query, setQuery] = useState(initialQ);
  const [submitted, setSubmitted] = useState(initialQ.trim());
  const [mode, setMode] = useState<'songs' | 'people'>('songs');

  const [results, setResults] = useState<T[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const online = useAppStore((s) => s.online);
  const setSongMenu = useAppStore((s) => s.setSongMenu);
  const playNow = usePlayerStore((s) => s.playNow);
  const recents = useRecentStore((s) => s.recents);
  const loadRecents = useRecentStore((s) => s.load);
  const addRecent = useRecentStore((s) => s.add);
  const removeRecent = useRecentStore((s) => s.remove);
  const clearRecents = useRecentStore((s) => s.clear);

  const seq = useRef(0);

  useEffect(() => {
    loadRecents();
  }, [loadRecents]);

  useEffect(() => {
    if (initialQ) {
      setQuery(initialQ);
      setSubmitted(initialQ.trim());
    }
  }, [initialQ]);

  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setSubmitted('');
      setResults([]);
      setPeople([]);
      setBusy(false);
      setErr('');
      return;
    }

    const my = ++seq.current;
    setBusy(true);
    setErr('');

    const t = setTimeout(async () => {
      const isHandle = text.startsWith('@');
      if (mode === 'people' || isHandle) {
        const d = await endpoints.people(text.replace(/^@/, ''));
        if (my !== seq.current) return;
        setBusy(false);
        if (d.error) setErr('Could not search people. Try again.');
        else {
          setPeople(d.people || []);
          setResults([]);
        }
        return;
      }

      let d = await endpoints.search(text);
      if (d.error && my === seq.current) d = await endpoints.search(text);
      if (my !== seq.current) return;
      setBusy(false);
      if (d.error) setErr('Search failed. Try again.');
      else {
        setSubmitted(text);
        setResults(d.tracks || []);
      }
    }, 240);

    return () => clearTimeout(t);
  }, [query, mode]);

  const submitTop = () => {
    const t = query.trim();
    if (!t) return;
    if (t.startsWith('@')) {
      setMode('people');
      return;
    }
    addRecent({ k: 'q', q: t });
    if (mode === 'songs' && results[0]) {
      addRecent({ k: 't', t: results[0] });
      playNow([results[0]], 0, `Search "${t}"`);
    }
  };

  const label = `Search "${submitted || query.trim()}"`;

  return (
    <View style={styles.root}>
      {/* Search Box */}
      <View style={styles.searchWrap}>
        <View style={styles.sbox}>
          <Icon n="search" size={u(19)} color={C.text2} />
          <TextInput
            style={styles.sinput}
            value={query}
            onChangeText={setQuery}
            placeholder="What do you want to play? (@ for people)"
            placeholderTextColor={C.text3}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={submitTop}
          />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Icon n="x" size={u(17)} color={C.text2} />
            </Pressable>
          )}
        </View>

        <View style={styles.chips}>
          <Pressable
            style={[styles.chip, mode === 'songs' && styles.chipOn]}
            onPress={() => setMode('songs')}
          >
            <Text style={[styles.chipTxt, mode === 'songs' && styles.chipTxtOn]}>Songs</Text>
          </Pressable>
          <Pressable
            style={[styles.chip, mode === 'people' && styles.chipOn]}
            onPress={() => setMode('people')}
          >
            <Text style={[styles.chipTxt, mode === 'people' && styles.chipTxtOn]}>People</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {mode === 'people' || query.trim().startsWith('@') ? (
          !query.trim() ? (
            <Text style={styles.mute}>
              Type a username (or @username) to find people, follow them and see their public playlists.
            </Text>
          ) : busy ? (
            <SkelRows n={5} />
          ) : err ? (
            <Text style={styles.mute}>{err}</Text>
          ) : !people.length ? (
            <Text style={styles.mute}>
              {query.trim() === '@'
                ? 'No accounts found yet.'
                : `No one found for “${query.trim()}”. Check the spelling of the username.`}
            </Text>
          ) : (
            people.map((p) => {
              const joined = fmtJoined(p.joined);
              return (
                <Pressable
                  key={p.id}
                  style={styles.personRow}
                  onPress={() =>
                    router.push(`/(app)/u/${encodeURIComponent(p.username.replace(/^@/, ''))}` as any)
                  }
                >
                  <UserAvatar user={p} size={u(46)} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.pName} numberOfLines={1}>{p.display_name || p.username}</Text>
                    <Text style={styles.pSub} numberOfLines={1}>
                      @{p.username}
                      {p.me ? ' · You' : ''}
                      {typeof p.followers === 'number'
                        ? ` · ${p.followers} ${p.followers === 1 ? 'follower' : 'followers'}`
                        : ''}
                      {joined ? ` · Joined ${joined}` : ''}
                    </Text>
                  </View>
                  <Icon n="right" size={u(18)} color={C.text3} />
                </Pressable>
              );
            })
          )
        ) : !query.trim() ? (
          <>
            {!online && <Text style={styles.mute}>You&apos;re offline. Showing recent searches.</Text>}
            {recents.length > 0 && (
              <View style={styles.sec}>
                <View style={styles.rowBetween}>
                  <Text style={styles.secTitle}>Recent searches</Text>
                  <Pressable onPress={clearRecents}>
                    <Text style={styles.linkTxt}>Clear recent searches</Text>
                  </Pressable>
                </View>
                {recents.map((r) => (
                  <View key={r.k === 't' ? `t-${r.t.id}` : `q-${r.q}`} style={styles.rrow}>
                    <Pressable
                      style={styles.rmain}
                      onPress={() => {
                        if (r.k === 'q') setQuery(r.q);
                        else playNow([r.t], 0, 'Search');
                      }}
                      onLongPress={() => r.k === 't' && setSongMenu({ t: r.t, i: 0, ctx: 'search' })}
                    >
                      {r.k === 't' ? (
                        <Image source={{ uri: r.t.thumb }} style={styles.rImg} contentFit="cover" />
                      ) : (
                        <View style={styles.rSq}>
                          <Icon n="search" size={u(18)} color={C.text2} />
                        </View>
                      )}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.rTitle} numberOfLines={1}>
                          {r.k === 't' ? r.t.title : r.q}
                        </Text>
                        <Text style={styles.rSub} numberOfLines={1}>
                          {r.k === 't' ? `Song · ${r.t.artist}` : 'Search'}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      style={{ padding: u(6) }}
                      onPress={() => removeRecent(r.k === 'q' ? r.q : r.t.id)}
                    >
                      <Icon n="x" size={u(16)} color={C.text3} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.sec}>
              <Text style={styles.secTitle}>Browse all</Text>
              <View style={styles.tiles}>
                {CATS.map((c) => (
                  <Pressable
                    key={c}
                    style={styles.tile}
                    onPress={() => {
                      const qStr = `${c} songs`;
                      addRecent({ k: 'q', q: qStr });
                      setQuery(qStr);
                    }}
                  >
                    <Text style={styles.tileTxt}>{c}</Text>
                    <Icon n="note" size={u(24)} color={C.accent} />
                  </Pressable>
                ))}
              </View>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.count}>
              {busy ? 'Searching...' : err ? '' : countOf(results.length)}
            </Text>
            {busy && <SkelRows n={7} />}
            {err && !busy && (
              <Empty
                title={err}
                body={online ? 'The search service did not answer.' : "You're offline."}
                action="Retry"
                onAction={() => setQuery(query + ' ')}
              />
            )}
            {!busy && !err && !results.length && (
              <Empty
                title={`No matches for “${query.trim()}”`}
                body="Try the artist name or fewer words."
              />
            )}
            {!busy &&
              !err &&
              results.map((t, i) => (
                <TrackRow
                  key={t.id}
                  t={t}
                  i={i}
                  ctx="search"
                  onPlay={() => {
                    addRecent({ k: 't', t });
                    playNow([t], 0, label);
                  }}
                />
              ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchWrap: {
    padding: u(12),
    gap: u(10),
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  sbox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.pill,
    paddingHorizontal: u(14),
    height: u(44),
  },
  sinput: {
    flex: 1,
    color: C.text,
    fontFamily: FONT.regular,
    fontSize: u(15),
  },
  chips: { flexDirection: 'row', gap: u(8) },
  chip: {
    backgroundColor: C.bg3,
    paddingHorizontal: u(14),
    paddingVertical: u(6),
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.line,
  },
  chipOn: { backgroundColor: C.text, borderColor: C.text },
  chipTxt: { color: C.text, fontFamily: FONT.medium, fontSize: u(13) },
  chipTxtOn: { color: C.bg0, fontFamily: FONT.bold },
  scroll: { padding: u(12), gap: u(14), paddingBottom: u(32) },
  sec: { gap: u(10) },
  secTitle: { color: C.text, fontFamily: FONT.bold, fontSize: u(18) },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  linkTxt: { color: C.accent, fontFamily: FONT.semi, fontSize: u(13) },
  rrow: { flexDirection: 'row', alignItems: 'center', gap: u(8) },
  rmain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: u(10), paddingVertical: u(6) },
  rImg: { width: u(44), height: u(44), borderRadius: R.thumb, backgroundColor: C.bg3 },
  rSq: {
    width: u(44),
    height: u(44),
    borderRadius: R.thumb,
    backgroundColor: C.bg3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rTitle: { color: C.text, fontFamily: FONT.semi, fontSize: u(14.5) },
  rSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12) },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: u(10) },
  tile: {
    width: '48.5%',
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(14),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tileTxt: { color: C.text, fontFamily: FONT.bold, fontSize: u(15) },
  count: { color: C.text3, fontFamily: FONT.medium, fontSize: u(12.5) },
  mute: { color: C.text2, fontFamily: FONT.regular, fontSize: u(14), paddingVertical: u(14) },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(12),
    paddingVertical: u(8),
  },
  pName: { color: C.text, fontFamily: FONT.semi, fontSize: u(15) },
  pSub: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5) },
});
