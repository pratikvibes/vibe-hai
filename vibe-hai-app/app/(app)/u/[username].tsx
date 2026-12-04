import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@/components/Icon';
import { PlaylistCover, UserAvatar } from '@/components/Cover';
import { Empty } from '@/components/Rows';
import { SkelRows } from '@/components/Skeletons';
import { countOf, type Person } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function ProfileScreen() {
  const params = useLocalSearchParams<{ username: string }>();
  const username = decodeURIComponent(params.username || '');
  const viewer = useAppStore((s) => s.user);
  const say = useAppStore((s) => s.say);

  const [d, setD] = useState<any>(null);
  const [follow, setFollow] = useState(false);
  const [fc, setFc] = useState(0);
  const [listMode, setListMode] = useState<'' | 'followers' | 'following'>('');
  const [people, setPeople] = useState<Person[] | null>(null);

  useEffect(() => {
    let live = true;
    setD(null);
    setListMode('');
    endpoints.person(username).then((r) => {
      if (!live) return;
      setD(r);
      if (!r.error) {
        setFollow(!!r.is_following);
        setFc(r.followers || 0);
      }
    });
    return () => {
      live = false;
    };
  }, [username]);

  useEffect(() => {
    if (!listMode) return;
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

  if (d.error) {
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
  const me = d.me || uObj.username === viewer?.username;

  const toggleFollow = async () => {
    const r = follow ? await endpoints.unfollow(uObj.username) : await endpoints.follow(uObj.username);
    if (r.error) return say(r.error);
    const next = !follow;
    setFollow(next);
    setFc((n) => n + (next ? 1 : -1));
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.hero}>
        <UserAvatar user={uObj} size={u(96)} />
        <Text style={styles.kicker}>Profile</Text>
        <Text style={styles.name}>{shown}</Text>
        <Text style={styles.handle}>@{uObj.username}</Text>

        <View style={styles.counts}>
          <Pressable onPress={() => setListMode(listMode === 'followers' ? '' : 'followers')}>
            <Text style={styles.cntTxt}>
              <Text style={styles.cntB}>{fc}</Text> {fc === 1 ? 'follower' : 'followers'}
            </Text>
          </Pressable>
          <Pressable onPress={() => setListMode(listMode === 'following' ? '' : 'following')}>
            <Text style={styles.cntTxt}>
              <Text style={styles.cntB}>{d.following}</Text> following
            </Text>
          </Pressable>
          <Text style={styles.cntTxt}>
            <Text style={styles.cntB}>{d.playlists.length}</Text> public{' '}
            {d.playlists.length === 1 ? 'playlist' : 'playlists'}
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

      {listMode ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.secH}>
              {listMode === 'followers' ? 'Followers' : 'Following'}
            </Text>
            <Pressable onPress={() => setListMode('')}>
              <Text style={styles.linkTxt}>Close</Text>
            </Pressable>
          </View>
          {!people ? (
            <Text style={styles.mute}>Loading...</Text>
          ) : !people.length ? (
            <Text style={styles.mute}>
              {listMode === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
            </Text>
          ) : (
            people.map((p) => (
              <Pressable
                key={p.id}
                style={styles.pRow}
                onPress={() => router.push(`/(app)/u/${encodeURIComponent(p.username)}` as any)}
              >
                <UserAvatar user={p} size={u(38)} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pName}>{p.display_name || p.username}</Text>
                  <Text style={styles.mute}>@{p.username}</Text>
                </View>
                <Icon n="right" size={u(16)} color={C.text3} />
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      <Text style={styles.secH}>Public playlists</Text>
      {!d.playlists.length ? (
        <Text style={styles.mute}>
          {me
            ? 'You have no public playlists. Open a playlist, tap Share and switch it to Public.'
            : `${shown} has no public playlists yet.`}
        </Text>
      ) : (
        <View style={styles.grid}>
          {d.playlists.map((p: any) => (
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: u(14) },
  scroll: { padding: u(14), gap: u(16), paddingBottom: u(32) },
  hero: { alignItems: 'center', gap: u(6), paddingVertical: u(10) },
  kicker: { color: C.text3, fontFamily: FONT.bold, fontSize: u(11), textTransform: 'uppercase', marginTop: u(6) },
  name: { color: C.text, fontFamily: FONT.black, fontSize: u(24) },
  handle: { color: C.text2, fontFamily: FONT.medium, fontSize: u(14) },
  counts: { flexDirection: 'row', gap: u(14), marginTop: u(4) },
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
  card: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.card,
    padding: u(12),
    gap: u(8),
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  secH: { color: C.text, fontFamily: FONT.bold, fontSize: u(18) },
  linkTxt: { color: C.accent, fontFamily: FONT.semi, fontSize: u(13) },
  mute: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5) },
  pRow: { flexDirection: 'row', alignItems: 'center', gap: u(10), paddingVertical: u(6) },
  pName: { color: C.text, fontFamily: FONT.semi, fontSize: u(14) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: u(16) },
  plCard: { width: '48%', gap: u(4) },
  plName: { color: C.text, fontFamily: FONT.semi, fontSize: u(14), marginTop: u(3) },
});
