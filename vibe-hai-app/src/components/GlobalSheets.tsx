import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from './Icon';
import { PlaylistCover } from './Cover';
import { MAX_LIST, countOf } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { getMergedLists, useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { formatSourceName, useDownloadsStore, type DlQuality } from '@/state/downloadsStore';
import { SkelBox } from './Skeletons';
import { C, FONT, R, u } from '@/theme/tokens';

function SheetBackdrop({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.grab} />
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function GlobalSheets() {
  const songMenu = useAppStore((s) => s.songMenu);
  const setSongMenu = useAppStore((s) => s.setSongMenu);
  const pickFor = useAppStore((s) => s.pickPlaylistFor);
  const setPickFor = useAppStore((s) => s.setPickPlaylistFor);
  const likes = useAppStore((s) => s.likes);
  const toggleLike = useAppStore((s) => s.toggleLike);
  const rawLists = useAppStore((s) => s.rawLists);
  const openListDetail = useAppStore((s) => s.openListDetail);
  const addToPlaylist = useAppStore((s) => s.addToPlaylist);
  const openPlaylist = useAppStore((s) => s.openPlaylist);
  const loadLists = useAppStore((s) => s.loadLists);

  const dlConfirm = useAppStore((s) => s.downloadConfirmFor);
  const setDlConfirm = useAppStore((s) => s.setDownloadConfirmFor);
  const plDl = useAppStore((s) => s.playlistDownloadFor);
  const setPlDl = useAppStore((s) => s.setPlaylistDownloadFor);
  const downloadsOpen = useAppStore((s) => s.downloadsOpen);
  const setDownloadsOpen = useAppStore((s) => s.setDownloadsOpen);

  const activityOpen = useAppStore((s) => s.activityOpen);
  const setActivityOpen = useAppStore((s) => s.setActivityOpen);
  const setUnreadActivity = useAppStore((s) => s.setUnreadActivity);

  const queue = usePlayerStore((s) => s.queue);
  const addNext = usePlayerStore((s) => s.addNext);
  const addQ = usePlayerStore((s) => s.addQ);
  const moveQ = usePlayerStore((s) => s.moveQ);
  const removeQ = usePlayerStore((s) => s.removeQ);

  const tasks = useDownloadsStore((s) => s.tasks);
  const quality = useDownloadsStore((s) => s.quality);
  const setQuality = useDownloadsStore((s) => s.setQuality);
  const enqueueSong = useDownloadsStore((s) => s.enqueueSong);
  const enqueuePlaylist = useDownloadsStore((s) => s.enqueuePlaylist);
  const pauseTask = useDownloadsStore((s) => s.pauseTask);
  const resumeTask = useDownloadsStore((s) => s.resumeTask);
  const retryTask = useDownloadsStore((s) => s.retryTask);
  const cancelTask = useDownloadsStore((s) => s.cancelTask);
  const clearFinished = useDownloadsStore((s) => s.clearFinished);

  const insets = useSafeAreaInsets();
  const [actItems, setActItems] = useState<any[] | null>(null);

  useEffect(() => {
    if (!activityOpen) return;
    setActItems(null);
    endpoints
      .activity()
      .then((d) => {
        setActItems(d.items || []);
        if (d.unread) {
          endpoints.markActivityRead().catch(() => {});
          setUnreadActivity(0);
        }
      })
      .catch(() => setActItems([]));
  }, [activityOpen, setUnreadActivity]);

  const lists = getMergedLists(rawLists, openListDetail);
  const isLikedSong = (id?: string) => !!id && likes.some((l) => l.id === id);

  return (
    <>
      {/* Song options sheet */}
      <SheetBackdrop visible={!!songMenu} onClose={() => setSongMenu(null)}>
        {songMenu && (
          <>
            <View style={styles.songHead}>
              <Image source={{ uri: songMenu.t.thumb }} style={styles.songImg} contentFit="cover" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.songTitle} numberOfLines={1}>{songMenu.t.title}</Text>
                <Text style={styles.songSub} numberOfLines={1}>{songMenu.t.artist}</Text>
              </View>
            </View>
            <ScrollView style={{ maxHeight: u(340) }}>
              <MenuBtn icon="next" label="Play next" onPress={() => { addNext(songMenu.t); setSongMenu(null); }} />
              <MenuBtn icon="queue" label="Add to queue" onPress={() => { addQ(songMenu.t); setSongMenu(null); }} />
              <MenuBtn icon="plus" label="Add to playlist" onPress={() => { setPickFor(songMenu.t); setSongMenu(null); }} />
              <MenuBtn
                icon={isLikedSong(songMenu.t.id) ? 'check' : 'heart'}
                label={isLikedSong(songMenu.t.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                onPress={() => { toggleLike(songMenu.t); setSongMenu(null); }}
              />
              <MenuBtn
                icon="mp3"
                label="Download MP3"
                onPress={() => { setDlConfirm(songMenu.t); setSongMenu(null); }}
              />
              {songMenu.ctx === 'queue' && (
                <>
                  {songMenu.i > 0 && (
                    <MenuBtn icon="up" label="Move up" onPress={() => { moveQ(songMenu.i, songMenu.i - 1); setSongMenu(null); }} />
                  )}
                  {songMenu.i < queue.length - 1 && (
                    <MenuBtn icon="down" label="Move down" onPress={() => { moveQ(songMenu.i, songMenu.i + 1); setSongMenu(null); }} />
                  )}
                  <MenuBtn danger icon="trash" label="Remove from queue" onPress={() => { removeQ(songMenu.i); setSongMenu(null); }} />
                </>
              )}
              {songMenu.ctx === 'list' &&
                openListDetail &&
                (openListDetail.role === 'owner' || openListDetail.role === 'collab') &&
                songMenu.t.row && (
                  <MenuBtn
                    danger
                    icon="trash"
                    label="Remove from this playlist"
                    onPress={async () => {
                      const plId = openListDetail.id;
                      await endpoints.removeTrackFromPlaylist(plId, songMenu.t.row!);
                      setSongMenu(null);
                      openPlaylist(plId);
                      loadLists();
                    }}
                  />
                )}
            </ScrollView>
          </>
        )}
      </SheetBackdrop>

      {/* Pick playlist sheet */}
      <SheetBackdrop visible={!!pickFor} onClose={() => setPickFor(null)}>
        <Text style={styles.sheetTitle}>Add to playlist</Text>
        <ScrollView style={{ maxHeight: u(300) }}>
          {lists
            .filter((p) => p.role !== 'saved')
            .map((p) => (
              <Pressable
                key={p.id}
                disabled={p.count >= MAX_LIST}
                style={({ pressed }) => [styles.menuBtn, pressed && styles.pressed, p.count >= MAX_LIST && { opacity: 0.45 }]}
                onPress={() => pickFor && addToPlaylist(p.id, pickFor)}
              >
                <PlaylistCover p={p} size={u(36)} radius={u(6)} />
                <Text style={styles.menuLabel} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.countTag}>{p.count >= MAX_LIST ? 'Full' : `${p.count}/${MAX_LIST}`}</Text>
              </Pressable>
            ))}
          {!lists.length && <Text style={styles.muteText}>You have no playlists yet.</Text>}
        </ScrollView>
        <View style={styles.actions}>
          <Pressable style={styles.btn} onPress={() => setPickFor(null)}>
            <Text style={styles.btnText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[styles.btn, styles.btnSolid]}
            onPress={() => {
              setPickFor(null);
              router.push('/playlist/new');
            }}
          >
            <Text style={styles.btnSolidText}>New playlist</Text>
          </Pressable>
        </View>
      </SheetBackdrop>

      {/* Single song MP3 download confirmation */}
      <SheetBackdrop visible={!!dlConfirm} onClose={() => setDlConfirm(null)}>
        {dlConfirm && (
          <>
            <View style={styles.songHead}>
              <Image source={{ uri: dlConfirm.thumb }} style={styles.songImg} contentFit="cover" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.songTitle} numberOfLines={1}>{dlConfirm.title}</Text>
                <Text style={styles.songSub} numberOfLines={1}>{dlConfirm.artist}</Text>
              </View>
            </View>
            <Text style={styles.sheetSub}>Quality · saved to Downloads/Vibe Hai</Text>
            <View style={styles.qRow}>
              {(['128', '192', '320'] as DlQuality[]).map((q) => (
                <Pressable
                  key={q}
                  style={[styles.qChip, quality === q && styles.qChipOn]}
                  onPress={() => setQuality(q)}
                >
                  <Text style={[styles.qText, quality === q && styles.qTextOn]}>{q} kbps</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actions}>
              <Pressable style={styles.btn} onPress={() => setDlConfirm(null)}>
                <Text style={styles.btnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.btn, styles.btnSolid]}
                onPress={() => {
                  enqueueSong(dlConfirm, quality);
                  setDlConfirm(null);
                  setDownloadsOpen(true);
                }}
              >
                <Text style={styles.btnSolidText}>Download MP3</Text>
              </Pressable>
            </View>
          </>
        )}
      </SheetBackdrop>

      {/* Playlist MP3 download confirmation */}
      <SheetBackdrop visible={!!plDl} onClose={() => setPlDl(null)}>
        {plDl && (
          <>
            <Text style={styles.sheetTitle}>Download {plDl.name}</Text>
            <Text style={styles.sheetSub}>
              {countOf(plDl.tracks.length)} · each MP3 is saved directly to Downloads/Vibe Hai
            </Text>
            <View style={styles.qRow}>
              {(['128', '192', '320'] as DlQuality[]).map((q) => (
                <Pressable
                  key={q}
                  style={[styles.qChip, quality === q && styles.qChipOn]}
                  onPress={() => setQuality(q)}
                >
                  <Text style={[styles.qText, quality === q && styles.qTextOn]}>{q} kbps</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actions}>
              <Pressable style={styles.btn} onPress={() => setPlDl(null)}>
                <Text style={styles.btnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.btn, styles.btnSolid]}
                onPress={() => {
                  enqueuePlaylist(plDl.name, plDl.tracks, quality);
                  setPlDl(null);
                }}
              >
                <Text style={styles.btnSolidText}>Download all</Text>
              </Pressable>
            </View>
          </>
        )}
      </SheetBackdrop>

      {/* Downloads manager sheet */}
      <SheetBackdrop visible={downloadsOpen} onClose={() => setDownloadsOpen(false)}>
        <View style={styles.rowBetween}>
          <Text style={styles.sheetTitle}>Downloads</Text>
          {tasks.some((t) => t.status === 'done' || t.status === 'error') && (
            <Pressable onPress={clearFinished}>
              <Text style={styles.linkText}>Clear finished</Text>
            </Pressable>
          )}
        </View>
        <ScrollView style={{ maxHeight: u(360) }}>
          {!tasks.length ? (
            <Text style={styles.muteText}>No downloads yet. Tap the MP3 icon on any song.</Text>
          ) : (
            tasks.map((t) => (
              <View key={t.id} style={styles.dlRow}>
                <Image source={{ uri: t.track.thumb }} style={styles.songImg} contentFit="cover" />
                <View style={{ flex: 1, minWidth: 0, gap: u(3) }}>
                  <Text style={styles.songTitle} numberOfLines={1}>{t.track.title}</Text>
                  <Text style={[styles.songSub, t.status === 'error' && { color: C.danger }]} numberOfLines={2}>
                    {t.status === 'queued' && 'Queued...'}
                    {t.status === 'fetching' && `Downloading · ${t.progress}%`}
                    {t.status === 'saving' && 'Saving to Downloads/Vibe Hai...'}
                    {t.status === 'paused' && `Paused · ${t.progress}%`}
                    {t.status === 'done' &&
                      (t.matchedSource
                        ? `Matched from ${formatSourceName(t.matchedSource)}${t.matchedTitle ? ': ' + t.matchedTitle : ''}`
                        : `Saved · ${t.savedPath || 'Downloads/Vibe Hai'}`)}
                    {t.status === 'error' && (t.error || 'Download failed')}
                  </Text>
                  {t.status === 'error' && (
                    <View style={styles.dlErrAct}>
                      <Pressable style={styles.miniBtn} onPress={() => retryTask(t.id, false)}>
                        <Text style={styles.miniBtnTxt}>Retry</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
                {t.status === 'fetching' && (
                  <Pressable onPress={() => pauseTask(t.id)} hitSlop={8}>
                    <Icon n="pause" size={u(18)} color={C.text2} />
                  </Pressable>
                )}
                {t.status === 'paused' && (
                  <Pressable onPress={() => resumeTask(t.id)} hitSlop={8}>
                    <Icon n="play" solid size={u(18)} color={C.accent} />
                  </Pressable>
                )}
                <Pressable onPress={() => cancelTask(t.id)} hitSlop={8}>
                  <Icon n="x" size={u(18)} color={C.text3} />
                </Pressable>
              </View>
            ))
          )}
        </ScrollView>
      </SheetBackdrop>

      {/* Activity notification dropdown (drops from the top, under the bell, like the website) */}
      <Modal
        visible={activityOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setActivityOpen(false)}
      >
        <Pressable style={styles.dropScrim} onPress={() => setActivityOpen(false)}>
          <Pressable
            style={[styles.dropPanel, { top: insets.top + u(52) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.dropCaret} />
            <View style={styles.rowBetween}>
              <Text style={styles.sheetTitle}>Activity</Text>
              <Text style={styles.countTag}>Last 30 days</Text>
            </View>
            <ScrollView style={{ maxHeight: u(340) }}>
              {!actItems ? (
                <View style={{ gap: u(14), paddingVertical: u(6) }}>
                  {[0, 1, 2, 3].map((i) => (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: u(10) }}>
                      <SkelBox w={u(16)} h={u(16)} r={8} />
                      <View style={{ flex: 1, gap: u(6) }}>
                        <SkelBox w={`${88 - (i % 2) * 18}%`} h={u(12)} />
                        <SkelBox w={`${46 + (i % 3) * 8}%`} h={u(10)} />
                      </View>
                    </View>
                  ))}
                </View>
              ) : !actItems.length ? (
                <Text style={styles.muteText}>Nothing yet. Playlists, follows and collaborators show up here.</Text>
              ) : (
                actItems.map((a) => (
                  <Pressable
                    key={a.id}
                    style={[styles.actRow, a.fresh && styles.actFresh]}
                    onPress={() => {
                      setActivityOpen(false);
                      if (a.kind === 'followed_you' || a.kind === 'you_followed') {
                        if (a.actor) router.push(`/u/${encodeURIComponent(a.actor)}` as any);
                      } else if (a.playlist_exists && a.playlist_id) {
                        router.push(`/playlist/${a.playlist_id}` as any);
                      }
                    }}
                  >
                    <Icon n="bell" size={u(16)} color={C.accent} />
                    <Text style={styles.actText}>
                      {a.kind === 'playlist_created' && `You created "${a.playlist_name}"`}
                      {a.kind === 'playlist_deleted' && `You deleted "${a.playlist_name}"`}
                      {a.kind === 'followed_you' && `@${a.actor} started following you`}
                      {a.kind === 'you_followed' && `You started following @${a.actor}`}
                      {a.kind === 'collab_joined' && `@${a.actor} joined "${a.playlist_name}" as a collaborator`}
                      {a.kind === 'collab_added_you' && `@${a.actor} added you to "${a.playlist_name}" as a collaborator`}
                    </Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function MenuBtn({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.menuBtn, pressed && styles.pressed]} onPress={onPress}>
      <Icon n={icon} size={u(18)} color={danger ? C.danger : C.text} />
      <Text style={[styles.menuLabel, danger && { color: C.danger }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dropScrim: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  dropPanel: {
    position: 'absolute',
    left: u(12),
    right: u(12),
    backgroundColor: C.bg2,
    borderRadius: u(14),
    borderWidth: 1,
    borderColor: C.line,
    padding: u(14),
    gap: u(10),
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  dropCaret: {
    position: 'absolute',
    top: -u(6),
    right: u(62),
    width: u(12),
    height: u(12),
    backgroundColor: C.bg2,
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: C.line,
    transform: [{ rotate: '45deg' }],
  },
  scrim: {
    flex: 1,
    backgroundColor: C.scrim,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: C.bg2,
    borderTopLeftRadius: u(18),
    borderTopRightRadius: u(18),
    borderTopWidth: 1,
    borderColor: C.line,
    paddingHorizontal: u(16),
    paddingBottom: u(24),
    paddingTop: u(10),
    gap: u(12),
  },
  grab: {
    width: u(38),
    height: 4,
    borderRadius: 2,
    backgroundColor: C.lineStrong,
    alignSelf: 'center',
    marginBottom: u(4),
  },
  sheetTitle: {
    color: C.text,
    fontFamily: FONT.bold,
    fontSize: u(18),
  },
  sheetSub: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(13),
  },
  songHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(12),
    paddingBottom: u(8),
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  songImg: {
    width: u(44),
    height: u(44),
    borderRadius: R.thumb,
    backgroundColor: C.bg3,
  },
  songTitle: {
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(15),
  },
  songSub: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(13),
  },
  menuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(12),
    paddingVertical: u(12),
    paddingHorizontal: u(8),
    borderRadius: R.thumb,
  },
  pressed: {
    backgroundColor: C.bg3,
  },
  menuLabel: {
    flex: 1,
    color: C.text,
    fontFamily: FONT.medium,
    fontSize: u(15),
  },
  countTag: {
    color: C.text3,
    fontFamily: FONT.medium,
    fontSize: u(12),
  },
  muteText: {
    color: C.text2,
    fontFamily: FONT.regular,
    fontSize: u(14),
    paddingVertical: u(16),
  },
  qRow: {
    flexDirection: 'row',
    gap: u(8),
  },
  qChip: {
    flex: 1,
    paddingVertical: u(10),
    borderRadius: R.btn,
    backgroundColor: C.bg3,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.line,
  },
  qChipOn: {
    borderColor: C.accent,
    backgroundColor: 'rgba(244, 86, 106, 0.14)',
  },
  qText: {
    color: C.text2,
    fontFamily: FONT.semi,
    fontSize: u(13),
  },
  qTextOn: {
    color: C.accent,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: u(10),
    marginTop: u(4),
  },
  btn: {
    paddingHorizontal: u(16),
    paddingVertical: u(10),
    borderRadius: R.pill,
    backgroundColor: C.bg3,
  },
  btnText: {
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(14),
  },
  btnSolid: {
    backgroundColor: C.accent,
  },
  btnSolidText: {
    color: C.accentInk,
    fontFamily: FONT.bold,
    fontSize: u(14),
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linkText: {
    color: C.accent,
    fontFamily: FONT.semi,
    fontSize: u(13),
  },
  dlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    paddingVertical: u(10),
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  dlErrAct: {
    flexDirection: 'row',
    gap: u(8),
    marginTop: u(4),
    flexWrap: 'wrap',
  },
  miniBtn: {
    paddingHorizontal: u(10),
    paddingVertical: u(5),
    borderRadius: R.pill,
    backgroundColor: C.bg3,
    borderWidth: 1,
    borderColor: C.line,
  },
  miniBtnTxt: {
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(12),
  },
  miniBtnAccent: {
    backgroundColor: 'rgba(244, 86, 106, 0.16)',
    borderColor: C.accent,
  },
  miniBtnAccentTxt: {
    color: C.accent,
    fontFamily: FONT.bold,
    fontSize: u(12),
  },
  actRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    paddingVertical: u(10),
    paddingHorizontal: u(8),
    borderRadius: R.thumb,
  },
  actFresh: {
    backgroundColor: 'rgba(244, 86, 106, 0.08)',
  },
  actText: {
    flex: 1,
    color: C.text,
    fontFamily: FONT.regular,
    fontSize: u(14),
    lineHeight: u(20),
  },
});
