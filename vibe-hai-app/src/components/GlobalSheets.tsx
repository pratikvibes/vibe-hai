import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from './Icon';
import { PlaylistCover } from './Cover';
import { MAX_LIST } from '@/api/types';
import { endpoints } from '@/api/endpoints';
import { getMergedLists, useAppStore } from '@/state/appStore';
import { usePlayerStore } from '@/state/playerStore';
import { formatSourceName, useDownloadsStore, type DlTask } from '@/state/downloadsStore';
import { SkelBox } from './Skeletons';
import { C, FONT, R, u } from '@/theme/tokens';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {}
}

function TryingPulseDot() {
  const pulse = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 580, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 580, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        styles.tlPulseInner,
        {
          opacity: pulse,
          transform: [{ scale: pulse.interpolate({ inputRange: [0.55, 1], outputRange: [0.82, 1.12] }) }],
        },
      ]}
    />
  );
}

function summarizeTaskAttempts(t: DlTask): string {
  const list = t.attempts || [];
  if (!list.length) return '';
  const failed = list.filter((a) => a.status === 'failed').length;
  const worked = list.find((a) => a.status === 'worked');
  const trying = list.find((a) => a.status === 'trying');
  if (trying) {
    return failed > 0 ? `${failed} failed · Trying ${trying.service}` : `Trying ${trying.service}...`;
  }
  if (worked) {
    return failed > 0 ? `${failed} failed · ${worked.service} worked` : `${worked.service} worked`;
  }
  if (failed > 0) {
    return `${failed} ${failed === 1 ? 'source' : 'sources'} failed`;
  }
  return '';
}

function MobileTimeline({ task }: { task: DlTask }) {
  const attempts = task.attempts || [];
  const hasWorked = attempts.some((a) => a.status === 'worked');
  const busy = task.status === 'queued' || task.status === 'fetching' || task.status === 'saving';

  const deliveryNode: { key: string; service: string; status: 'trying' | 'failed' | 'worked'; detail?: string } | null =
    task.status === 'done'
      ? {
          key: '__saved__',
          service: 'Saved to device',
          status: 'worked',
          detail: task.savedPath || 'Downloads/Vibe Hai',
        }
      : hasWorked && (task.status === 'fetching' || task.status === 'saving')
      ? {
          key: '__saving__',
          service:
            task.status === 'saving'
              ? 'Saving to Downloads/Vibe Hai'
              : `Downloading audio (${task.progress}%)`,
          status: 'trying',
        }
      : null;

  const nodes: { key: string; service: string; status: 'trying' | 'failed' | 'worked'; detail?: string }[] =
    attempts.length > 0
      ? [
          ...attempts.map((a, idx) => ({
            key: `${a.service}-${idx}`,
            service: a.service,
            status: a.status,
            detail: a.detail,
          })),
          ...(deliveryNode ? [deliveryNode] : []),
        ]
      : busy
      ? [
          {
            key: '__connect__',
            service: task.stageText || 'Connecting to sources',
            status: 'trying',
            detail: 'Checking available audio providers',
          },
        ]
      : task.status === 'error'
      ? [
          {
            key: '__err__',
            service: 'Download failed',
            status: 'failed',
            detail: task.error || 'Could not fetch MP3',
          },
        ]
      : [];

  if (!nodes.length) return null;

  return (
    <View style={styles.tlBox}>
      {nodes.map((node, idx) => {
        const isLast = idx === nodes.length - 1;
        return (
          <View key={node.key} style={styles.tlRow}>
            <View style={styles.tlRail}>
              <View
                style={[
                  styles.tlDot,
                  node.status === 'failed' && styles.tlDotFailed,
                  node.status === 'trying' && styles.tlDotTrying,
                  node.status === 'worked' && styles.tlDotWorked,
                ]}
              >
                {node.status === 'worked' ? (
                  <Text style={[styles.tlGlyph, { color: C.ok }]}>✓</Text>
                ) : node.status === 'failed' ? (
                  <Text style={[styles.tlGlyph, { color: C.danger }]}>✕</Text>
                ) : (
                  <TryingPulseDot />
                )}
              </View>
              {!isLast && (
                <View
                  style={[
                    styles.tlLine,
                    node.status === 'worked' && styles.tlLineWorked,
                    node.status === 'failed' && styles.tlLineFailed,
                  ]}
                />
              )}
            </View>
            <View style={[styles.tlBody, isLast && { paddingBottom: 0 }]}>
              <View style={styles.tlHead}>
                <Text
                  style={[styles.tlName, node.status === 'failed' && { color: C.text2 }]}
                  numberOfLines={1}
                >
                  {node.service}
                </Text>
                <Text
                  style={[
                    styles.tlState,
                    node.status === 'failed' && { color: C.danger },
                    node.status === 'trying' && { color: C.accent },
                    node.status === 'worked' && { color: C.ok },
                  ]}
                >
                  {node.status === 'worked' ? 'Worked' : node.status === 'failed' ? 'Failed' : 'Trying...'}
                </Text>
              </View>
              {!!node.detail && (
                <Text style={styles.tlDetail} numberOfLines={2}>
                  {node.detail}
                </Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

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
  const enqueueSong = useDownloadsStore((s) => s.enqueueSong);
  const pauseTask = useDownloadsStore((s) => s.pauseTask);
  const resumeTask = useDownloadsStore((s) => s.resumeTask);
  const retryTask = useDownloadsStore((s) => s.retryTask);
  const cancelTask = useDownloadsStore((s) => s.cancelTask);
  const clearFinished = useDownloadsStore((s) => s.clearFinished);

  const insets = useSafeAreaInsets();
  const [actItems, setActItems] = useState<any[] | null>(null);
  const [expandedDlId, setExpandedDlId] = useState<string | null>(null);
  const lastTopDlRef = useRef<string | null>(null);

  useEffect(() => {
    const topId = tasks[0]?.id || null;
    if (topId && topId !== lastTopDlRef.current) {
      lastTopDlRef.current = topId;
      setExpandedDlId(topId);
      return;
    }
    if (!topId) {
      lastTopDlRef.current = null;
      setExpandedDlId(null);
      return;
    }
    if (expandedDlId && !tasks.some((t) => t.id === expandedDlId)) {
      setExpandedDlId(topId);
    }
  }, [tasks, expandedDlId]);

  const toggleDlExpand = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedDlId((prev) => (prev === id ? null : id));
  };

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
                onPress={() => {
                  enqueueSong(songMenu.t);
                  setSongMenu(null);
                  setDownloadsOpen(true);
                }}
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

      {/* Downloads manager sheet */}
      <SheetBackdrop visible={downloadsOpen} onClose={() => setDownloadsOpen(false)}>
        <View style={styles.rowBetween}>
          <Text style={styles.sheetTitle}>Downloads</Text>
          {tasks.some((t) => t.status === 'done' || t.status === 'error') && (
            <Pressable onPress={clearFinished} hitSlop={8}>
              <Text style={styles.linkText}>Clear finished</Text>
            </Pressable>
          )}
        </View>
        <ScrollView style={{ maxHeight: u(420) }} contentContainerStyle={{ gap: u(8), paddingBottom: u(4) }}>
          {!tasks.length ? (
            <Text style={styles.muteText}>No downloads yet. Tap the MP3 icon on any song.</Text>
          ) : (
            tasks.map((t) => {
              const isOpen = expandedDlId === t.id;
              const isBusy = t.status === 'queued' || t.status === 'fetching' || t.status === 'saving';
              const summary = summarizeTaskAttempts(t);
              return (
                <View key={t.id} style={[styles.dlCard, isOpen && styles.dlCardOpen]}>
                  <Pressable
                    style={styles.dlRow}
                    onPress={() => toggleDlExpand(t.id)}
                  >
                    <Image source={{ uri: t.track.thumb }} style={styles.songImg} contentFit="cover" />
                    <View style={{ flex: 1, minWidth: 0, gap: u(3) }}>
                      <Text style={styles.songTitle} numberOfLines={1}>{t.track.title}</Text>
                      <Text style={[styles.songSub, t.status === 'error' && { color: C.danger }]} numberOfLines={1}>
                        {t.status === 'queued' && 'Queued...'}
                        {t.status === 'fetching' && (summary || t.stageText || `Downloading · ${t.progress}%`)}
                        {t.status === 'saving' && (t.stageText || 'Saving to Downloads/Vibe Hai...')}
                        {t.status === 'paused' && `Paused · ${t.progress}%`}
                        {t.status === 'done' &&
                          (summary ||
                            (t.matchedSource
                              ? `Saved via ${formatSourceName(t.matchedSource)}`
                              : `Saved · ${t.savedPath || 'Downloads/Vibe Hai'}`))}
                        {t.status === 'error' && (summary || t.error || 'Download failed')}
                      </Text>
                      {isBusy && (
                        <View style={styles.dlMeter}>
                          <View style={[styles.dlMeterFill, { width: `${Math.max(6, Math.min(100, t.progress))}%` }]} />
                        </View>
                      )}
                    </View>
                    <View style={styles.dlRowActions}>
                      {t.status === 'fetching' && t.resumable && (
                        <Pressable onPress={() => pauseTask(t.id)} hitSlop={8}>
                          <Icon n="pause" size={u(17)} color={C.text2} />
                        </Pressable>
                      )}
                      {t.status === 'paused' && (
                        <Pressable onPress={() => resumeTask(t.id)} hitSlop={8}>
                          <Icon n="play" solid size={u(17)} color={C.accent} />
                        </Pressable>
                      )}
                      {t.status === 'error' && (
                        <Pressable style={styles.miniBtn} onPress={() => retryTask(t.id, false)} hitSlop={4}>
                          <Text style={styles.miniBtnTxt}>Retry</Text>
                        </Pressable>
                      )}
                      {t.status === 'done' && (
                        <Icon n="check" size={u(17)} color={C.ok} />
                      )}
                      <Pressable onPress={() => cancelTask(t.id)} hitSlop={8}>
                        <Icon n="x" size={u(17)} color={C.text3} />
                      </Pressable>
                      <Icon n={isOpen ? 'up' : 'down'} size={u(15)} color={isOpen ? C.text : C.text3} />
                    </View>
                  </Pressable>
                  {isOpen && <MobileTimeline task={t} />}
                </View>
              );
            })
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
  dlCard: {
    borderRadius: R.card,
    backgroundColor: C.bg1,
    borderWidth: 1,
    borderColor: C.line,
    overflow: 'hidden',
  },
  dlCardOpen: {
    borderColor: 'rgba(244, 86, 106, 0.42)',
  },
  dlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(10),
    paddingHorizontal: u(10),
    paddingVertical: u(10),
    minHeight: u(60),
  },
  dlRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(8),
  },
  dlMeter: {
    height: 3,
    borderRadius: 2,
    backgroundColor: C.bg4,
    overflow: 'hidden',
    marginTop: u(3),
  },
  dlMeterFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: C.accent,
  },
  tlBox: {
    borderTopWidth: 1,
    borderTopColor: C.line,
    backgroundColor: C.bg0,
    paddingHorizontal: u(12),
    paddingVertical: u(12),
  },
  tlRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: u(10),
  },
  tlRail: {
    width: u(20),
    alignItems: 'center',
  },
  tlDot: {
    width: u(18),
    height: u(18),
    borderRadius: u(9),
    borderWidth: 1.5,
    borderColor: C.lineStrong,
    backgroundColor: C.bg2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  tlDotFailed: {
    borderColor: 'rgba(255, 107, 107, 0.55)',
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
  },
  tlDotTrying: {
    borderColor: C.accent,
    backgroundColor: 'rgba(244, 86, 106, 0.16)',
  },
  tlDotWorked: {
    borderColor: 'rgba(47, 194, 168, 0.65)',
    backgroundColor: 'rgba(47, 194, 168, 0.16)',
  },
  tlPulseInner: {
    width: u(7),
    height: u(7),
    borderRadius: u(4),
    backgroundColor: C.accent,
  },
  tlGlyph: {
    fontFamily: FONT.bold,
    fontSize: u(10),
    lineHeight: u(12),
  },
  tlLine: {
    width: 1.5,
    flex: 1,
    minHeight: u(14),
    marginVertical: 3,
    backgroundColor: C.line,
  },
  tlLineWorked: {
    backgroundColor: 'rgba(47, 194, 168, 0.45)',
  },
  tlLineFailed: {
    backgroundColor: 'rgba(255, 107, 107, 0.24)',
  },
  tlBody: {
    flex: 1,
    minWidth: 0,
    paddingBottom: u(12),
  },
  tlHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: u(8),
  },
  tlName: {
    flex: 1,
    color: C.text,
    fontFamily: FONT.semi,
    fontSize: u(13),
  },
  tlState: {
    color: C.text2,
    fontFamily: FONT.semi,
    fontSize: u(11.5),
  },
  tlDetail: {
    marginTop: u(2),
    color: C.text3,
    fontFamily: FONT.regular,
    fontSize: u(11.5),
    lineHeight: u(16),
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
