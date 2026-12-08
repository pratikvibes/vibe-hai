import React, { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { T } from '@/api/types';
import { registerPlayerBridge, usePlayerStore } from '@/state/playerStore';
import { createDirectEngine, type DirectEngineController } from './directEngine';
import { createEngineBBridge } from './engineB';
import { EngineAHost, type EngineAHandle } from './engineA';
import {
  clearNotification,
  markNotificationDetached,
  syncNotificationPlaying,
  syncNotificationPosition,
  syncNotificationProgress,
  syncNotificationTrack,
} from './mediaNotification';
import {
  ensureNotificationPermission,
  promptKeepMusicPlayingOnce,
} from '@/native/backgroundPrompt';

type ActiveEngine = 'none' | 'native' | 'webview';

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
  const directRef = useRef<DirectEngineController | null>(null);
  const activeModeRef = useRef<ActiveEngine>('none');
  const loadSeqRef = useRef(0);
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
      const startWebViewFallback = async (t: T, start = 0, autoplay = true, seq?: number) => {
        if (seq !== undefined && seq !== loadSeqRef.current) return;
        activeModeRef.current = 'webview';
        directRef.current?.deactivateForWebView();
        // Load full-duration silent companion BEFORE starting YouTube audio so ExoPlayer
        // finishes starting first and WebView always holds audio focus afterward.
        if (autoplay) {
          await syncNotificationTrack(t, true, start).catch(() => {});
        }
        if (seq !== undefined && seq !== loadSeqRef.current) return;
        await engineARef.current?.loadAndPlay(t, start, autoplay);
      };

      const direct = createDirectEngine({
        onPlaying: (v) => {
          if (activeModeRef.current === 'native') setPlaying(v);
        },
        onBuffering: (v) => {
          if (activeModeRef.current === 'native') setBuffering(v);
        },
        onProgress: (c, d) => {
          if (activeModeRef.current === 'native') setProgress(c, d);
        },
        onEnded: () => {
          if (activeModeRef.current === 'native') next(true).catch(() => {});
        },
        getNextForPreload: () => usePlayerStore.getState().peekNext(),
        onAdvance: (id) => {
          if (activeModeRef.current === 'native') {
            usePlayerStore.getState().advanceNative(id);
          }
        },
        onFallbackToWebView: (t, start, autoplay) => {
          const seq = ++loadSeqRef.current;
          startWebViewFallback(t, start, autoplay, seq).catch(() => {});
        },
      });
      directRef.current = direct;
      direct.setRepeatOne(usePlayerStore.getState().repeat === 'one');

      registerPlayerBridge({
        loadAndPlay: async (t, start = 0, autoplay = true) => {
          const seq = ++loadSeqRef.current;
          // Stop any active WebView playback immediately and detach silent companion
          if (activeModeRef.current === 'webview') {
            await engineARef.current?.stop().catch(() => {});
          }
          markNotificationDetached();
          activeModeRef.current = 'native';

          const vol = usePlayerStore.getState().vol;
          const startedNative = await direct.tryLoadAndPlay(t, start, autoplay, vol);
          if (seq !== loadSeqRef.current) return;
          if (startedNative) return;

          // Seamless automatic fallback to YouTube WebView if direct audio stream failed
          await startWebViewFallback(t, start, autoplay, seq);
        },
        play: async () => {
          if (activeModeRef.current === 'native') {
            await direct.play();
            return;
          }
          const st = usePlayerStore.getState();
          const curTrack = st.queue[st.idx];
          if (activeModeRef.current === 'webview') {
            if (curTrack) {
              await syncNotificationTrack(curTrack, true, st.cur, st.dur || curTrack.duration).catch(() => {});
            }
            await engineARef.current?.play();
            engineARef.current?.nudgeResume();
          } else if (curTrack) {
            // Cold state: try native first
            const seq = ++loadSeqRef.current;
            markNotificationDetached();
            activeModeRef.current = 'native';
            const ok = await direct.tryLoadAndPlay(curTrack, st.cur, true, st.vol);
            if (seq === loadSeqRef.current && !ok) {
              await startWebViewFallback(curTrack, st.cur, true, seq);
            }
          }
        },
        pause: async () => {
          if (activeModeRef.current === 'native') {
            await direct.pause();
            return;
          }
          if (activeModeRef.current === 'webview') {
            await engineARef.current?.pause();
            await syncNotificationPlaying(false).catch(() => {});
          }
        },
        seekTo: async (s) => {
          if (activeModeRef.current === 'native') {
            await direct.seekTo(s);
            return;
          }
          if (activeModeRef.current === 'webview') {
            await engineARef.current?.seekTo(s);
            syncNotificationPosition(s).catch(() => {});
          }
        },
        setVolume: async (v) => {
          await Promise.all([
            direct.setVolume(v).catch(() => {}),
            engineARef.current?.setVolume(v).catch(() => {}),
          ]);
        },
        stop: async () => {
          loadSeqRef.current += 1;
          activeModeRef.current = 'none';
          markNotificationDetached();
          await Promise.all([
            direct.stop().catch(() => {}),
            engineARef.current?.stop().catch(() => {}),
          ]);
          await clearNotification().catch(() => {});
        },
        invalidatePreload: () => {
          direct.invalidatePreload();
        },
        setRepeatOne: (on) => {
          direct.setRepeatOne(on);
        },
      });

      return () => {
        loadSeqRef.current += 1;
        activeModeRef.current = 'none';
        direct.dispose();
        directRef.current = null;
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
        if (activeModeRef.current !== 'webview') return;
        setPlaying(v);
        const st = usePlayerStore.getState();
        const curTrack = st.queue[st.idx];
        if (v && curTrack) {
          syncNotificationTrack(curTrack, true, st.cur, st.dur || curTrack.duration).catch(() => {});
        } else {
          syncNotificationPlaying(false).catch(() => {});
        }
      }}
      onBuffering={(v) => {
        if (activeModeRef.current !== 'webview') return;
        setBuffering(v);
      }}
      onProgress={(c, d) => {
        if (activeModeRef.current !== 'webview') return;
        setProgress(c, d);
        const st = usePlayerStore.getState();
        syncNotificationProgress(st.queue[st.idx], c, d, st.playing, () => {
          engineARef.current?.nudgeResume();
        });
      }}
      onEnded={() => {
        if (activeModeRef.current !== 'webview') return;
        next(true).catch(() => {});
      }}
      onError={(msg) => {
        if (activeModeRef.current !== 'webview') return;
        setStreamError(msg);
        syncNotificationPlaying(false).catch(() => {});
      }}
    />
  );
}
