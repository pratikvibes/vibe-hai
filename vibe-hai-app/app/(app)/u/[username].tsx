import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@/components/Icon';
import { PlaylistCover, UserAvatar } from '@/components/Cover';
import { Empty } from '@/components/Rows';
import { SkelRows } from '@/components/Skeletons';
import { countOf, fmtJoined, type Person } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function ProfileScreen() {
  const params = useLocalSearchParams<{ username: string }>();
  const raw = String(params.username || '');
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {}
  const username = decoded.trim().replace(/^@/, '');

  const viewer = useAppStore((s) => s.user);
  const say = useAppStore((s) => s.say);

  const [d, setD] = useState<any>(null);
  const [follow, setFollow] = useState(false);
  const [fc, setFc] = useState(0);
  const [fing, setFing] = useState(0);
  const [listMode, setListMode] = useState<'' | 'followers' | 'following'>('');
  const [people, setPeople] = useState<Person[] | null>(null);

  useEffect(() => {
    if (!username) {
      setD({ error: 'Not found' });
      return;
    }
    let live = true;
    setD(null);
    setListMode('');
    endpoints.person(username).then((r) => {
      if (!live) return;
      setD(r || { error: 'Not found' });
      if (r && !r.error) {
        setFollow(!!r.is_following);
        setFc(r.followers || 0);
        setFing(r.following || 0);
      }
    });
    return () => {
      live = false;
    };
  }, [username]);

  useEffect(() => {
    if (!listMode || !username) return;
    let live = true;
    setPeople(null);
    endpoints.follows(username, listMode).then((r) => {
      if (live) setPeople(r.people || []);
    });
    return () => {
      live = false;
    };
  }, [listMode, username]);

  if (!d) {
    return (
      <View style={styles.pad}>
        <SkelRows n={5} />
      </View>
    );
  }

  if (d.error || !d.user) {
    return (
      <Empty
        title="User not found"
        body={`There is no one called @${username}.`}
        href="/(app)/search"
        action="Search people"
      />
    );
  }

  const uObj = d.user;
  const shown = uObj.display_name || uObj.username;
  const me = !!(d.me || (viewer && uObj.username === viewer.username));
  const joined = fmtJoined(uObj.joined);
  const playlists = Array.isArray(d.playlists) ? d.playlists : [];

  const toggleFollow = async () => {
    const r = follow ? await endpoints.unfollow(uObj.username) : await endpoints.follow(uObj.username);
    if (r.error) return say(r.error);
    const next = !follow;
    setFollow(next);
    setFc((n) => Math.max(0, n + (next ? 1 : -1)));
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.hero}>
        <UserAvatar user={uObj} size={u(96)} />
        <Text style={styles.kicker}>Profile</Text>
        <Text style={styles.name}>{shown}</Text>
        <Text style={styles.handle}>
          @{uObj.username}
          {joined ? ` · Joined ${joined}` : ''}
        </Text>

        <View style={styles.counts}>
          <Pressable onPress={() => setListMode('followers')} hitSlop={6}>
            <Text style={styles.cntTxt}>
              <Text style={styles.cntB}>{fc}</Text> {fc === 1 ? 'follower' : 'followers'}
            </Text>
          </Pressable>
          <Pressable onPress={() => setListMode('following')} hitSlop={6}>
            <Text style={styles.cntTxt}>
              <Text style={styles.cntB}>{fing}</Text> following
            </Text>
          </Pressable>
          <Text style={styles.cntTxt}>
            <Text style={styles.cntB}>{playlists.length}</Text> public{' '}
            {playlists.length === 1 ? 'playlist' : 'playlists'}
          </Text>
        </View>

        {me ? (
          <Pressable style={styles.btn} onPress={() => router.push('/(app)/settings')}>
            <Icon n="edit" size={u(15)} color={C.text} />
            <Text style={styles.btnTxt}>Edit profile</Text>
          </Pressable>
        ) : (
          <Pressable style={[styles.btn, !follow && styles.btnSolid]} onPress={toggleFollow}>
            <Text style={[styles.btnTxt, !follow && styles.btnSolidTxt]}>
              {follow ? 'Following' : 'Follow'}
            </Text>
          </Pressable>
        )}
      </View>

      <Text style={styles.secH}>Public playlists</Text>
      {!playlists.length ? (
        <Text style={styles.mute}>
          {me
            ? 'You have no public playlists. Open a playlist, tap Share and switch it to Public.'
            : `${shown} has no public playlists yet.`}
        </Text>
      ) : (
        <View style={styles.grid}>
          {playlists.map((p: any) => (
            <Pressable
              key={p.id}
              style={styles.plCard}
              onPress={() => router.push(`/(app)/playlist/${p.id}` as any)}
            >
              <PlaylistCover p={p} size={u(156)} radius={R.card} iconSize={u(48)} />
              <Text style={styles.plName} numberOfLines={1}>{p.name}</Text>
              <Text style={styles.mute}>
                {countOf(p.count)}
                {p.collabs ? ' · Collab' : ''}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Followers / Following Modal Pop-up */}
      <Modal
        visible={!!listMode}
        transparent
        animationType="fade"
        onRequestClose={() => setListMode('')}
      >
        <Pressable style={styles.scrim} onPress={() => setListMode('')}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.grab} />
            <View style={styles.rowBetween}>
              <Text style={styles.secH}>
                {listMode === 'followers' ? 'Followers' : 'Following'}
              </Text>
              <Pressable onPress={() => setListMode('')} hitSlop={8}>
                <Icon n="x" size={u(20)} color={C.text2} />
              </Pressable>
            </View>

            <View style={styles.seg}>
              <Pressable
                style={[styles.segBtn, listMode === 'followers' && styles.segOn]}
                onPress={() => setListMode('followers')}
              >
                <Text style={[styles.segTxt, listMode === 'followers' && styles.segTxtOn]}>
                  Followers ({fc})
                </Text>
              </Pressable>
              <Pressable
                style={[styles.segBtn, listMode === 'following' && styles.segOn]}
                onPress={() => setListMode('following')}
              >
                <Text style={[styles.segTxt, listMode === 'following' && styles.segTxtOn]}>
                  Following ({fing})
                </Text>
              </Pressable>
            </View>

            <ScrollView style={styles.modalList}>
              {!people ? (
                <SkelRows n={4} />
              ) : !people.length ? (
                <Text style={[styles.mute, { paddingVertical: u(18), textAlign: 'center' }]}>
                  {listMode === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
                </Text>
              ) : (
                people.map((p) => {
                  const pJoined = fmtJoined(p.joined);
                  return (
                    <Pressable
                      key={p.id}
                      style={styles.pRow}
                      onPress={() => {
                        setListMode('');
                        router.push(`/(app)/u/${encodeURIComponent(p.username)}` as any);
                      }}
                    >
                      <UserAvatar user={p} size={u(42)} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.pName} numberOfLines={1}>
                          {p.display_name || p.username}
                        </Text>
                        <Text style={styles.mute} numberOfLines={1}>
                          @{p.username}
                          {pJoined ? ` · Joined ${pJoined}` : ''}
                        </Text>
                      </View>
                      <Icon n="right" size={u(16)} color={C.text3} />
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: u(14) },
  scroll: { padding: u(14), gap: u(16), paddingBottom: u(32) },
  hero: { alignItems: 'center', gap: u(6), paddingVertical: u(10) },
  kicker: { color: C.text3, fontFamily: FONT.bold, fontSize: u(11), textTransform: 'uppercase', marginTop: u(6) },
  name: { color: C.text, fontFamily: FONT.black, fontSize: u(24) },
  handle: { color: C.text2, fontFamily: FONT.medium, fontSize: u(13.5), textAlign: 'center' },
  counts: { flexDirection: 'row', gap: u(14), marginTop: u(4), flexWrap: 'wrap', justifyContent: 'center' },
  cntTxt: { color: C.text2, fontFamily: FONT.regular, fontSize: u(13) },
  cntB: { color: C.text, fontFamily: FONT.bold },
  btn: {
    marginTop: u(8),
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(6),
    backgroundColor: C.bg3,
    paddingHorizontal: u(18),
    paddingVertical: u(9),
    borderRadius: R.pill,
  },
  btnSolid: { backgroundColor: C.accent },
  btnTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(13.5) },
  btnSolidTxt: { color: C.accentInk, fontFamily: FONT.bold },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  secH: { color: C.text, fontFamily: FONT.bold, fontSize: u(18) },
  mute: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5) },
  pRow: { flexDirection: 'row', alignItems: 'center', gap: u(10), paddingVertical: u(8) },
  pName: { color: C.text, fontFamily: FONT.semi, fontSize: u(14.5) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: u(16) },
  plCard: { width: '48%', gap: u(4) },
  plName: { color: C.text, fontFamily: FONT.semi, fontSize: u(14), marginTop: u(3) },
  scrim: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg2,
    borderTopLeftRadius: u(20),
    borderTopRightRadius: u(20),
    borderTopWidth: 1,
    borderColor: C.line,
    paddingHorizontal: u(16),
    paddingTop: u(10),
    paddingBottom: u(24),
    gap: u(12),
    maxHeight: '78%',
  },
  grab: {
    alignSelf: 'center',
    width: u(38),
    height: 4,
    borderRadius: 2,
    backgroundColor: C.lineStrong,
    marginBottom: u(2),
  },
  seg: {
    flexDirection: 'row',
    backgroundColor: C.bg1,
    borderRadius: R.pill,
    padding: 3,
    borderWidth: 1,
    borderColor: C.line,
  },
  segBtn: { flex: 1, paddingVertical: u(7), borderRadius: R.pill, alignItems: 'center' },
  segOn: { backgroundColor: C.bg4 },
  segTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(12.5) },
  segTxtOn: { color: C.text },
  modalList: { maxHeight: u(380) },
});
