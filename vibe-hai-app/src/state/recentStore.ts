import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type RecentItem = { k: 't'; t: import('@/api/types').T } | { k: 'q'; q: string };

type RecentState = {
  recents: RecentItem[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (item: RecentItem) => void;
  remove: (key: string) => void;
  clear: () => void;
};

function sameRecent(a: RecentItem, b: RecentItem): boolean {
  return a.k === 't' && b.k === 't'
    ? a.t.id === b.t.id
    : a.k === 'q' && b.k === 'q' && a.q.toLowerCase() === b.q.toLowerCase();
}

export const useRecentStore = create<RecentState>((set, get) => ({
  recents: [],
  loaded: false,

  load: async () => {
    if (get().loaded) return;
    try {
      const raw = await AsyncStorage.getItem('vh_recent');
      if (raw) set({ recents: JSON.parse(raw), loaded: true });
      else set({ loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  add: (item) => {
    const next = [item, ...get().recents.filter((x) => !sameRecent(x, item))].slice(0, 12);
    set({ recents: next });
    AsyncStorage.setItem('vh_recent', JSON.stringify(next)).catch(() => {});
  },

  remove: (key) => {
    const next = get().recents.filter(
      (x) => !(x.k === 'q' && x.q === key) && !(x.k === 't' && x.t.id === key)
    );
    set({ recents: next });
    AsyncStorage.setItem('vh_recent', JSON.stringify(next)).catch(() => {});
  },

  clear: () => {
    set({ recents: [] });
    AsyncStorage.setItem('vh_recent', '[]').catch(() => {});
  },
}));
