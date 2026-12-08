import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { endpoints } from '@/api/endpoints';
import { getAppVersion, getToken, setLogoutHandler, setToken } from '@/api/client';
import type { PlaylistDetail, PlaylistSummary, T, User } from '@/api/types';

export type Ctx = 'search' | 'queue' | 'liked' | 'list';
export type SongMenuState = { t: T; i: number; ctx: Ctx } | null;
export type UpdateInfo = { apkUrl: string; latestVersion: string; size?: string; force: boolean } | null;

function cmpSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

type AppState = {
  authStatus: 'checking' | 'authed' | 'guest';
  user: User | null;
  authSlow: boolean;
  authFailed: boolean;
  online: boolean;
  updateBanner: UpdateInfo;

  likes: T[];
  likesReady: boolean;
  rawLists: PlaylistSummary[];
  listsReady: boolean;
  openListDetail: PlaylistDetail | null;

  reduceMotion: boolean;
  toast: string;
  toastAct: { label: string; fn: () => void } | null;

  songMenu: SongMenuState;
  pickPlaylistFor: T | null;
  nowPlayingOpen: boolean;
  activityOpen: boolean;
  unreadActivity: number;
  downloadsOpen: boolean;
  downloadConfirmFor: T | null;
  playlistDownloadFor: { name: string; tracks: T[] } | null;

  setOnline: (v: boolean) => void;
  setUser: (u: User | null) => void;
  setAuthStatus: (s: 'checking' | 'authed' | 'guest') => void;
  bootstrap: () => Promise<void>;
  checkUpdate: () => Promise<void>;
  dismissUpdate: () => void;
  logout: () => Promise<void>;

  loadLikes: () => Promise<void>;
  loadLists: () => Promise<void>;
  openPlaylist: (id: number) => Promise<PlaylistDetail | null>;
  setOpenListDetail: (pl: PlaylistDetail | null) => void;
  isLiked: (id: string) => boolean;
  toggleLike: (t: T) => Promise<void>;
  addToPlaylist: (playlistId: number, t: T) => Promise<void>;

  say: (msg: string, act?: { label: string; fn: () => void }) => void;
  clearToast: () => void;
  setReduceMotion: (on: boolean) => void;
  tapHaptic: () => void;

  setSongMenu: (m: SongMenuState) => void;
  setPickPlaylistFor: (t: T | null) => void;
  setNowPlayingOpen: (v: boolean) => void;
  setActivityOpen: (v: boolean) => void;
  refreshActivityCount: () => Promise<void>;
  setUnreadActivity: (n: number) => void;
  setDownloadsOpen: (v: boolean) => void;
  setDownloadConfirmFor: (t: T | null) => void;
  setPlaylistDownloadFor: (v: { name: string; tracks: T[] } | null) => void;
};

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let slowTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  authStatus: 'checking',
  user: null,
  authSlow: false,
  authFailed: false,
  online: true,
  updateBanner: null,

  likes: [],
  likesReady: false,
  rawLists: [],
  listsReady: false,
  openListDetail: null,

  reduceMotion: false,
  toast: '',
  toastAct: null,

  songMenu: null,
  pickPlaylistFor: null,
  nowPlayingOpen: false,
  activityOpen: false,
  unreadActivity: 0,
  downloadsOpen: false,
  downloadConfirmFor: null,
  playlistDownloadFor: null,

  setOnline: (online) => {
    const prev = get().online;
    set({ online });
    if (prev === false && online === true) {
      get().say('Back online');
    }
  },

  setUser: (user) => set({ user }),
  setAuthStatus: (authStatus) => set({ authStatus }),

  bootstrap: async () => {
    setLogoutHandler(() => {
      set({ user: null, authStatus: 'guest' });
    });

    try {
      const motion = await AsyncStorage.getItem('vh_motion');
      if (motion === '1') set({ reduceMotion: true });
    } catch {}

    set({ authSlow: false, authFailed: false });
    if (slowTimer) clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      if (get().authStatus === 'checking') set({ authSlow: true });
    }, 3500);

    const res = await endpoints.me();
    if (slowTimer) clearTimeout(slowTimer);

    if (res.error && !res.user) {
      // Check if we actually had a token; if no token, go directly to guest auth screens
      set({ authFailed: true, authSlow: false });
    }

    if (res.user) {
      set({ user: res.user, authStatus: 'authed', authFailed: false, authSlow: false });
      get().loadLikes();
      get().loadLists();
      get().refreshActivityCount();
      get().checkUpdate();
    } else if (!res.error) {
      await setToken(null);
      set({ user: null, authStatus: 'guest', authFailed: false, authSlow: false });
    } else {
      // On network failure when checking me: if no token stored at all, show login
      const tok = await getToken();
      if (!tok) {
        set({ user: null, authStatus: 'guest', authFailed: false, authSlow: false });
      }
    }
  },

  checkUpdate: async () => {
    try {
      const info = await endpoints.version();
      if (info?.error || !info?.apkUrl) return;
      const current = getAppVersion();
      const force = info.minVersion ? cmpSemver(current, info.minVersion) < 0 : false;
      const hasNewer = info.latestVersion ? cmpSemver(current, info.latestVersion) < 0 : false;
      if (force || hasNewer) {
        set({
          updateBanner: {
            apkUrl: info.apkUrl,
            latestVersion: info.latestVersion,
            size: info.size,
            force,
          },
        });
      }
    } catch {}
  },

  dismissUpdate: () => set({ updateBanner: null }),

  logout: async () => {
    await endpoints.logout().catch(() => {});
    await setToken(null);
    set({
      user: null,
      authStatus: 'guest',
      likes: [],
      rawLists: [],
      likesReady: false,
      listsReady: false,
      openListDetail: null,
      songMenu: null,
      nowPlayingOpen: false,
    });
  },

  loadLikes: async () => {
    const d = await endpoints.likes();
    if (!d.error) set({ likes: d.tracks || [], likesReady: true });
    else set({ likesReady: true });
  },

  loadLists: async () => {
    const d = await endpoints.playlists();
    if (!d.error) set({ rawLists: d.playlists || [], listsReady: true });
    else set({ listsReady: true });
  },

  openPlaylist: async (id) => {
    const d = await endpoints.playlist(id);
    if (!d.error) {
      set({ openListDetail: d });
      return d;
    }
    return null;
  },

  setOpenListDetail: (openListDetail) => set({ openListDetail }),

  isLiked: (id) => get().likes.some((l) => l.id === id),

  toggleLike: async (t) => {
    get().tapHaptic();
    const { likes, isLiked, say } = get();
    if (isLiked(t.id)) {
      set({ likes: likes.filter((l) => l.id !== t.id) });
      await endpoints.unlike(t.id);
    } else {
      set({ likes: [t, ...likes] });
      endpoints.event({
        kind: 'like',
        id: t.id,
        title: t.title,
        artist: t.artist,
        thumb: t.thumb,
        duration: t.duration || 0,
        seconds: 0,
        prev: '',
        auto: false,
        query: '',
      }).catch(() => {});
      await endpoints.like(t);
      say('Added to Liked Songs');
    }
  },

  addToPlaylist: async (playlistId, t) => {
    const d = await endpoints.addTrackToPlaylist(playlistId, t);
    set({ pickPlaylistFor: null });
    if (d.error) {
      get().say(d.error);
      return;
    }
    get().say('Added to playlist');
    get().loadLists();
    if (get().openListDetail?.id === playlistId) {
      get().openPlaylist(playlistId);
    }
  },

  say: (msg, act) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: msg, toastAct: act || null });
    toastTimer = setTimeout(() => {
      set({ toast: '', toastAct: null });
    }, act ? 6000 : 2400);
  },

  clearToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: '', toastAct: null });
  },

  setReduceMotion: (on) => {
    set({ reduceMotion: on });
    AsyncStorage.setItem('vh_motion', on ? '1' : '0').catch(() => {});
  },

  tapHaptic: () => {
    if (!get().reduceMotion) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  },

  setSongMenu: (songMenu) => set({ songMenu }),
  setPickPlaylistFor: (pickPlaylistFor) => set({ pickPlaylistFor }),
  setNowPlayingOpen: (nowPlayingOpen) => set({ nowPlayingOpen }),
  setActivityOpen: (activityOpen) => set({ activityOpen }),
  refreshActivityCount: async () => {
    const d = await endpoints.activityCount();
    if (typeof d.unread === 'number') set({ unreadActivity: d.unread });
  },
  setUnreadActivity: (unreadActivity) => set({ unreadActivity }),
  setDownloadsOpen: (downloadsOpen) => set({ downloadsOpen }),
  setDownloadConfirmFor: (downloadConfirmFor) => set({ downloadConfirmFor }),
  setPlaylistDownloadFor: (playlistDownloadFor) => set({ playlistDownloadFor }),
}));

export function getMergedLists(rawLists: PlaylistSummary[], open: PlaylistDetail | null): PlaylistSummary[] {
  if (!open || !Array.isArray(open.tracks)) return rawLists;
  return rawLists.map((p) =>
    p.id !== open.id
      ? p
      : {
          ...p,
          name: open.name,
          cover: open.cover ?? null,
          first_thumb: open.tracks.find((t) => t.thumb)?.thumb ?? null,
          role: open.role === 'viewer' ? 'saved' : open.role,
          is_public: open.is_public,
          slug: open.slug,
          count: open.tracks.length,
          secs: open.tracks.reduce((a, t) => a + (t.duration || 0), 0),
        }
  );
}
