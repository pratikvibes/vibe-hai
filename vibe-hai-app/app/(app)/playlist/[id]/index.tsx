import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@/components/Icon';
import { PlaylistCover, UserAvatar } from '@/components/Cover';
import { Empty, TrackRow } from '@/components/Rows';
import { SkelRows } from '@/components/Skeletons';
import { MAX_LIST, countOf, total, type T } from '@/api/types';
import { getApiBase } from '@/api/client';
import { endpoints } from '@/api/endpoints';
import { useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { coverUrl, gradientColorsFor } from '@/theme/cover';
import { C, FONT, R, u } from '@/theme/tokens';

export default function PlaylistDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);

  const user = useAppStore((s) => s.user);
  const openListDetail = useAppStore((s) => s.openListDetail);
  const openPlaylist = useAppStore((s) => s.openPlaylist);
  const setOpenListDetail = useAppStore((s) => s.setOpenListDetail);
  const loadLists = useAppStore((s) => s.loadLists);
  const say = useAppStore((s) => s.say);
  const setPlaylistDownloadFor = useAppStore((s) => s.setPlaylistDownloadFor);

  const playNow = usePlayerStore((s) => s.playNow);
  const setShuffle = usePlayerStore((s) => s.setShuffle);

  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [collabName, setCollabName] = useState('');
  const [collabBusy, setCollabBusy] = useState(false);
  const [apiBase, setApiBase] = useState('https://vibehai.vercel.app');

  useEffect(() => {
    getApiBase().then(setApiBase);
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setMissing(false);
    openPlaylist(id).then((d) => {
      if (!live) return;
      setLoading(false);
      if (!d) setMissing(true);
    });
    return () => {
      live = false;
    };
  }, [id, openPlaylist]);

  if (loading && openListDetail?.id !== id) {
    return (
      <View style={styles.pad}>
        <SkelRows n={8} />
      </View>
    );
  }

  const pl = openListDetail?.id === id ? openListDetail : null;
  if (missing || !pl) {
    return (
      <Empty
        title="Playlist not found"
        body="It may have been deleted."
        href="/(app)/library"
        action="Your Library"
      />
    );
  }

  const n = pl.tracks.length;
  const full = n >= MAX_LIST;
  const role = pl.role;
  const canAdd = role !== 'viewer';
  const kind =
    role === 'collab' || pl.collabs?.length
      ? 'Collaborative Playlist'
      : pl.is_public
      ? 'Public Playlist'
      : 'Private Playlist';

  const hue = !coverUrl(pl) ? gradientColorsFor(pl.id).tintRgb : '244,86,106';
  const shareUrl = pl.is_public && pl.slug ? `${apiBase}/p/${pl.slug}` : '';

  const toggleSave = async () => {
    const d = pl.saved ? await endpoints.unsavePlaylist(id) : await endpoints.savePlaylist(id);
    if (d.error) return say(d.error);
    say(pl.saved ? 'Removed from your library' : 'Saved to your library');
    loadLists();
    openPlaylist(id);
  };

  const setPublic = async (v: boolean) => {
    if (v === !!pl.is_public) return;
    const d = await endpoints.updatePlaylist(id, { is_public: v });
    if (d.error) return say(d.error);
    say(v ? 'Playlist is public' : 'Playlist is private');
    await openPlaylist(id);
    loadLists();
  };

  const addCollab = async () => {
    if (!collabName.trim()) return;
    setCollabBusy(true);
    const d = await endpoints.addCollab(id, collabName.trim());
    setCollabBusy(false);
    if (d.error) return say(d.error);
    setCollabName('');
    say(`@${d.user?.username} can now add songs`);
    openPlaylist(id);
    loadLists();
  };

  const removeCollab = async (uid: number, self = false) => {
    const d = await endpoints.removeCollab(id, uid);
    if (d.error) return say(d.error);
    if (self) {
      setShareOpen(false);
      loadLists();
      router.replace('/(app)/library');
      return;
    }
    openPlaylist(id);
    loadLists();
  };

  const deleteList = async () => {
    await endpoints.deletePlaylist(id);
    setDeleteOpen(false);
    setOpenListDetail(null);
    loadLists();
    say('Playlist deleted');
    router.replace('/(app)/library');
  };

  const reorder = async (from: number, to: number) => {
    if (to < 0 || to >= pl.tracks.length || from === to) return;
    const next = [...pl.tracks];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    setOpenListDetail({ ...pl, tracks: next });
    const d = await endpoints.reorderPlaylist(
      id,
      next.map((t: T) => t.row!).filter(Boolean)
    );
    if (d.error) {
      say(d.error);
      openPlaylist(id);
      return;
    }
    if (from === 0 || to === 0) loadLists();
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LinearGradient
        colors={[`rgba(${hue}, 0.28)`, 'transparent']}
        style={styles.heroTint}
      />

      <Pressable style={styles.back} onPress={() => router.back()}>
        <Icon n="left" size={u(18)} color={C.text2} />
        <Text style={styles.backTxt}>Your Library</Text>
      </Pressable>

      <View style={styles.hero}>
        <PlaylistCover p={pl} size={u(132)} radius={u(12)} iconSize={u(54)} />
        <View style={styles.heroText}>
          <Text style={styles.kicker}>{kind}</Text>
          <Text style={styles.title}>{pl.name}</Text>
          <Pressable
            style={styles.ownerRow}
            onPress={() => router.push(`/(app)/u/${encodeURIComponent(pl.owner.username)}` as any)}
          >
            <UserAvatar user={pl.owner} size={u(20)} />
            <Text style={styles.ownerTxt}>
              {pl.owner.display_name || pl.owner.username} · {countOf(n)}
              {n ? `, ${total(pl.tracks)}` : ''} · {n}/{MAX_LIST}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.actionRow}>
        <Pressable
          style={[styles.playBig, !n && { opacity: 0.4 }]}
          disabled={!n}
          onPress={() => playNow(pl.tracks, 0, pl.name, true)}
        >
          <Icon n="play" solid size={u(22)} color={C.accentInk} />
        </Pressable>

        <Pressable
          style={[styles.actBtn, !n && { opacity: 0.4 }]}
          disabled={!n}
          onPress={() => {
            setShuffle(true);
            playNow(pl.tracks, Math.floor(Math.random() * n), pl.name, true);
          }}
        >
          <Icon n="shuffle" size={u(22)} color={C.text} />
        </Pressable>

        <Pressable
          style={[styles.actBtn, !n && { opacity: 0.4 }]}
          disabled={!n}
          onPress={() => setPlaylistDownloadFor({ name: pl.name, tracks: pl.tracks })}
        >
          <Icon n="mp3" size={u(22)} color={C.text} />
        </Pressable>

        {role !== 'viewer' ? (
          <Pressable style={styles.actBtn} onPress={() => setMenuOpen(true)}>
            <Icon n="more" size={u(22)} color={C.text} />
          </Pressable>
        ) : (
          <Pressable
            style={[styles.saveBtn, !pl.saved && styles.saveBtnSolid]}
            onPress={toggleSave}
          >
            <Icon
              n={pl.saved ? 'check' : 'plus'}
              size={u(15)}
              color={pl.saved ? C.text : C.accentInk}
            />
            <Text style={[styles.saveTxt, !pl.saved && styles.saveTxtSolid]}>
              {pl.saved ? 'Saved' : 'Save to library'}
            </Text>
          </Pressable>
        )}
      </View>

      {n > 0 ? (
        pl.tracks.map((t, i) => (
          <TrackRow
            key={t.row || `${t.id}-${i}`}
            t={t}
            i={i}
            ctx="list"
            dated
            onPlay={() => playNow(pl.tracks, i, pl.name, true)}
            trailing={
              canAdd ? (
                <View style={styles.reorderBtns}>
                  {i > 0 && (
                    <Pressable onPress={() => reorder(i, i - 1)} hitSlop={6} style={{ padding: 3 }}>
                      <Icon n="up" size={u(14)} color={C.text3} />
                    </Pressable>
                  )}
                  {i < n - 1 && (
                    <Pressable onPress={() => reorder(i, i + 1)} hitSlop={6} style={{ padding: 3 }}>
                      <Icon n="down" size={u(14)} color={C.text3} />
                    </Pressable>
                  )}
                </View>
              ) : undefined
            }
          />
        ))
      ) : (
        <Text style={styles.emptyTxt}>
          {!canAdd
            ? 'This playlist is empty.'
            : 'This playlist is empty. Use the ⋯ menu above to add songs.'}
        </Text>
      )}

      {/* Playlist options modal */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setMenuOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.grab} />
            {canAdd && (
              <Pressable
                style={styles.menuItem}
                onPress={() => {
                  setMenuOpen(false);
                  router.push(`/(app)/playlist/${id}/add` as any);
                }}
              >
                <Icon n="plus" size={u(18)} color={C.text} />
                <Text style={styles.menuTxt}>Add songs</Text>
              </Pressable>
            )}
            <Pressable
              style={[styles.menuItem, !n && { opacity: 0.45 }]}
              disabled={!n}
              onPress={() => {
                setMenuOpen(false);
                setPlaylistDownloadFor({ name: pl.name, tracks: pl.tracks });
              }}
            >
              <Icon n="mp3" size={u(18)} color={C.text} />
              <Text style={styles.menuTxt}>Download playlist (MP3)</Text>
            </Pressable>
            {role === 'owner' && (
              <Pressable
                style={styles.menuItem}
                onPress={() => {
                  setMenuOpen(false);
                  router.push(`/(app)/playlist/${id}/edit` as any);
                }}
              >
                <Icon n="edit" size={u(18)} color={C.text} />
                <Text style={styles.menuTxt}>Name &amp; details</Text>
              </Pressable>
            )}
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                setShareOpen(true);
              }}
            >
              <Icon n={pl.is_public ? 'eye' : 'lock'} size={u(18)} color={C.text} />
              <Text style={styles.menuTxt}>
                {role === 'owner' ? 'Share & visibility' : 'Collaborators'}
              </Text>
              <Text style={styles.menuTag}>{pl.is_public ? 'Public' : 'Private'}</Text>
            </Pressable>
            {role === 'owner' && (
              <Pressable
                style={styles.menuItem}
                onPress={() => {
                  setMenuOpen(false);
                  setDeleteOpen(true);
                }}
              >
                <Icon n="trash" size={u(18)} color={C.danger} />
                <Text style={[styles.menuTxt, { color: C.danger }]}>Delete playlist</Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Share & visibility modal */}
      <Modal visible={shareOpen} transparent animationType="fade" onRequestClose={() => setShareOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setShareOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.grab} />
            <Text style={styles.sheetTitle}>Share &ldquo;{pl.name}&rdquo;</Text>
            {role === 'owner' && (
              <>
                <View style={styles.seg}>
                  <Pressable
                    style={[styles.segBtn, !pl.is_public && styles.segOn]}
                    onPress={() => setPublic(false)}
                  >
                    <Icon n="lock" size={u(14)} color={!pl.is_public ? C.text : C.text2} />
                    <Text style={[styles.segTxt, !pl.is_public && styles.segTxtOn]}>Private</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.segBtn, pl.is_public && styles.segOn]}
                    onPress={() => setPublic(true)}
                  >
                    <Icon n="eye" size={u(14)} color={pl.is_public ? C.text : C.text2} />
                    <Text style={[styles.segTxt, pl.is_public && styles.segTxtOn]}>Public</Text>
                  </Pressable>
                </View>
                <Text style={styles.muteSmall}>
                  {pl.is_public
                    ? 'Anyone with the link can open it, and it shows on your profile.'
                    : 'Only you and your collaborators can see it.'}
                </Text>
              </>
            )}

            {pl.is_public && shareUrl ? (
              <View style={styles.linkBox}>
                <Text style={styles.linkInput} numberOfLines={1}>{shareUrl}</Text>
                <Pressable
                  style={styles.smSolidBtn}
                  onPress={async () => {
                    await Clipboard.setStringAsync(shareUrl);
                    say('Link copied');
                  }}
                >
                  <Text style={styles.smSolidTxt}>Copy</Text>
                </Pressable>
                <Pressable
                  style={styles.smBtn}
                  onPress={() => Share.share({ message: `${pl.name}: ${shareUrl}` }).catch(() => {})}
                >
                  <Text style={styles.smBtnTxt}>Share</Text>
                </Pressable>
              </View>
            ) : null}

            <Text style={styles.subH}>Collaborators</Text>
            <ScrollView style={{ maxHeight: u(180) }}>
              <View style={styles.collabRow}>
                <UserAvatar user={pl.owner} size={u(34)} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.collabName}>{pl.owner.display_name || pl.owner.username}</Text>
                  <Text style={styles.muteSmall}>@{pl.owner.username} · Owner</Text>
                </View>
              </View>
              {pl.collabs.map((c) => (
                <View key={c.id} style={styles.collabRow}>
                  <UserAvatar user={c} size={u(34)} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.collabName}>{c.display_name || c.username}</Text>
                    <Text style={styles.muteSmall}>@{c.username} · Collaborator</Text>
                  </View>
                  {role === 'owner' && (
                    <Pressable onPress={() => removeCollab(c.id)} hitSlop={8}>
                      <Icon n="x" size={u(16)} color={C.text3} />
                    </Pressable>
                  )}
                  {role !== 'owner' && c.username === user?.username && (
                    <Pressable style={styles.smBtn} onPress={() => removeCollab(c.id, true)}>
                      <Text style={styles.smBtnTxt}>Leave</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </ScrollView>

            {role === 'owner' && (
              <View style={styles.linkBox}>
                <TextInput
                  style={styles.collabInput}
                  value={collabName}
                  onChangeText={setCollabName}
                  placeholder="Add by username"
                  placeholderTextColor={C.text3}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Pressable
                  style={[styles.smSolidBtn, (collabBusy || !collabName.trim()) && { opacity: 0.5 }]}
                  disabled={collabBusy || !collabName.trim()}
                  onPress={addCollab}
                >
                  <Text style={styles.smSolidTxt}>Add</Text>
                </Pressable>
              </View>
            )}

            <Pressable style={styles.doneBtn} onPress={() => setShareOpen(false)}>
              <Text style={styles.doneBtnTxt}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Delete confirm */}
      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={() => setDeleteOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setDeleteOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>Delete {pl.name}?</Text>
            <Text style={styles.muteSmall}>
              The playlist and its cover are removed. Your liked songs stay as they are.
            </Text>
            <View style={styles.actions}>
              <Pressable style={styles.smBtn} onPress={() => setDeleteOpen(false)}>
                <Text style={styles.smBtnTxt}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.smSolidBtn, { backgroundColor: C.danger }]} onPress={deleteList}>
                <Text style={styles.smSolidTxt}>Delete playlist</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: u(12) },
  scroll: { padding: u(14), gap: u(14), paddingBottom: u(32) },
  heroTint: { position: 'absolute', left: 0, right: 0, top: 0, height: u(240) },
  back: { flexDirection: 'row', alignItems: 'center', gap: u(5), alignSelf: 'flex-start' },
  backTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(13.5) },
  hero: { flexDirection: 'row', gap: u(14), alignItems: 'center' },
  heroText: { flex: 1, gap: u(5) },
  kicker: { color: C.text2, fontFamily: FONT.bold, fontSize: u(11), textTransform: 'uppercase' },
  title: { color: C.text, fontFamily: FONT.black, fontSize: u(24) },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: u(6), flexWrap: 'wrap' },
  ownerTxt: { color: C.text2, fontFamily: FONT.medium, fontSize: u(12.5), flexShrink: 1 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: u(12) },
  playBig: {
    width: u(48),
    height: u(48),
    borderRadius: u(24),
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actBtn: {
    width: u(42),
    height: u(42),
    borderRadius: u(21),
    backgroundColor: C.bg3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(6),
    paddingHorizontal: u(14),
    paddingVertical: u(9),
    borderRadius: R.pill,
    backgroundColor: C.bg3,
  },
  saveBtnSolid: { backgroundColor: C.accent },
  saveTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(13) },
  saveTxtSolid: { color: C.accentInk, fontFamily: FONT.bold },
  reorderBtns: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  emptyTxt: { color: C.text2, fontFamily: FONT.regular, fontSize: u(14), paddingVertical: u(16) },
  scrim: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg2,
    borderTopLeftRadius: u(18),
    borderTopRightRadius: u(18),
    borderTopWidth: 1,
    borderColor: C.line,
    padding: u(16),
    gap: u(12),
  },
  grab: { width: u(38), height: 4, borderRadius: 2, backgroundColor: C.lineStrong, alignSelf: 'center' },
  sheetTitle: { color: C.text, fontFamily: FONT.bold, fontSize: u(18) },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: u(12), paddingVertical: u(11) },
  menuTxt: { flex: 1, color: C.text, fontFamily: FONT.medium, fontSize: u(15) },
  menuTag: { color: C.text3, fontFamily: FONT.medium, fontSize: u(12) },
  seg: { flexDirection: 'row', backgroundColor: C.bg3, borderRadius: R.pill, padding: 3 },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: u(6),
    paddingVertical: u(8),
    borderRadius: R.pill,
  },
  segOn: { backgroundColor: C.bg4 },
  segTxt: { color: C.text2, fontFamily: FONT.semi, fontSize: u(13) },
  segTxtOn: { color: C.text },
  muteSmall: { color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5) },
  linkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(8),
    backgroundColor: C.bg3,
    borderRadius: R.input,
    paddingHorizontal: u(10),
    paddingVertical: u(6),
  },
  linkInput: { flex: 1, color: C.text2, fontFamily: FONT.regular, fontSize: u(12.5) },
  collabInput: { flex: 1, color: C.text, fontFamily: FONT.regular, fontSize: u(14), paddingVertical: u(4) },
  smSolidBtn: { backgroundColor: C.accent, paddingHorizontal: u(12), paddingVertical: u(7), borderRadius: R.pill },
  smSolidTxt: { color: C.accentInk, fontFamily: FONT.bold, fontSize: u(12.5) },
  smBtn: { backgroundColor: C.bg4, paddingHorizontal: u(12), paddingVertical: u(7), borderRadius: R.pill },
  smBtnTxt: { color: C.text, fontFamily: FONT.semi, fontSize: u(12.5) },
  subH: { color: C.text, fontFamily: FONT.bold, fontSize: u(14), marginTop: u(4) },
  collabRow: { flexDirection: 'row', alignItems: 'center', gap: u(10), paddingVertical: u(7) },
  collabName: { color: C.text, fontFamily: FONT.semi, fontSize: u(14) },
  doneBtn: { alignSelf: 'flex-end', paddingHorizontal: u(16), paddingVertical: u(8) },
  doneBtnTxt: { color: C.accent, fontFamily: FONT.bold, fontSize: u(14) },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: u(10) },
});
