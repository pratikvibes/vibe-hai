import React, { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { registerPlayerBridge, usePlayerStore } from '@/state/playerStore';
import { createEngineBBridge } from './engineB';
import { EngineAHost, type EngineAHandle } from './engineA';
import {
  clearNotification,
  syncNotificationPlaying,
  syncNotificationPosition,
  syncNotificationProgress,
  syncNotificationTrack,
} from './mediaNotification';
import {
  ensureNotificationPermission,
  promptKeepMusicPlayingOnce,
} from '@/native/backgroundPrompt';

export default function PlayerHost() {
  const engineMode = usePlayerStore((s) => s.engineMode);
  const setPlaying = usePlayerStore((s) => s.setPlaying);
  const setBuffering = usePlayerStore((s) => s.setBuffering);
  const setProgress = usePlayerStore((s) => s.setProgress);
  const setStreamError = usePlayerStore((s) => s.setStreamError);
  const next = usePlayerStore((s) => s.next);
  const savePositionNow = usePlayerStore((s) => s.savePositionNow);
  const playing = usePlayerStore((s) => s.playing);

  const engineARef = useRef<EngineAHandle>(null);
  const promptedBg = useRef(false);

  // Ask for the notification permission as soon as the player mounts (Android 13+): without it the
  // media notification / lock-screen controls never appear. Battery prompt follows on first play.
  useEffect(() => {
    ensureNotificationPermission().catch(() => {});
  }, []);

  useEffect(() => {
    if (playing && !promptedBg.current) {
      promptedBg.current = true;
      promptKeepMusicPlayingOnce().catch(() => {});
    }
  }, [playing]);

  // Persist position periodically and on background transition
  useEffect(() => {
    const iv = setInterval(() => {
      if (usePlayerStore.getState().playing) savePositionNow();
    }, 3000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') savePositionNow();
    });
    return () => {
      clearInterval(iv);
      sub.remove();
    };
  }, [savePositionNow]);

  useEffect(() => {
    if (engineMode === 'iframe') {
      registerPlayerBridge({
        loadAndPlay: async (t, start = 0, autoplay = true) => {
          // Load full-duration silent companion BEFORE starting YouTube audio so ExoPlayer
          // finishes starting first and WebView always holds audio focus afterward.
          if (autoplay) {
            await syncNotificationTrack(t, true, start).catch(() => {});
          }
          await engineARef.current?.loadAndPlay(t, start, autoplay);
        },
        play: async () => {
          const st = usePlayerStore.getState();
          const curTrack = st.queue[st.idx];
          if (curTrack) {
            await syncNotificationTrack(curTrack, true, st.cur, st.dur || curTrack.duration).catch(() => {});
          }
          await engineARef.current?.play();
          engineARef.current?.nudgeResume();
        },
        pause: async () => {
          await engineARef.current?.pause();
          await syncNotificationPlaying(false).catch(() => {});
        },
        seekTo: async (s) => {
          await engineARef.current?.seekTo(s);
          syncNotificationPosition(s).catch(() => {});
        },
        setVolume: async (v) => engineARef.current?.setVolume(v),
        stop: async () => {
          await engineARef.current?.stop();
          await clearNotification().catch(() => {});
        },
      });
      return () => {
        engineARef.current?.stop().catch(() => {});
        clearNotification().catch(() => {});
        registerPlayerBridge(null);
      };
    }

    const { bridge, dispose } = createEngineBBridge({
      onPlaying: setPlaying,
      onBuffering: setBuffering,
      onProgress: (c, d) => setProgress(c, d),
      onEnded: () => {
        next(true).catch(() => {});
      },
      onError: (msg) => setStreamError(msg),
      getNextForPreload: () => usePlayerStore.getState().peekNext(),
      onAdvance: (id) => usePlayerStore.getState().advanceNative(id),
    });

    bridge.setRepeatOne?.(usePlayerStore.getState().repeat === 'one');
    registerPlayerBridge(bridge);
    return () => {
      dispose();
      bridge.stop().catch(() => {});
      registerPlayerBridge(null);
    };
  }, [engineMode, next, setBuffering, setPlaying, setProgress, setStreamError]);

  if (engineMode !== 'iframe') return null;

  return (
    <EngineAHost
      ref={engineARef}
      onPlaying={(v) => {
        setPlaying(v);
        const st = usePlayerStore.getState();
        const curTrack = st.queue[st.idx];
        if (v && curTrack) {
          syncNotificationTrack(curTrack, true, st.cur, st.dur || curTrack.duration).catch(() => {});
        } else {
          syncNotificationPlaying(false).catch(() => {});
        }
      }}
      onBuffering={setBuffering}
      onProgress={(c, d) => {
        setProgress(c, d);
        const st = usePlayerStore.getState();
        syncNotificationProgress(st.queue[st.idx], c, d, st.playing, () => {
          engineARef.current?.nudgeResume();
        });
      }}
      onEnded={() => next(true).catch(() => {})}
      onError={(msg) => {
        setStreamError(msg);
        syncNotificationPlaying(false).catch(() => {});
      }}
    />
  );
}
