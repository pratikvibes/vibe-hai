import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { T } from '@/api/types';
import type { PlayerBridge } from '@/state/playerStore';
import { C } from '@/theme/tokens';

/**
 * Injected into BOTH the wrapper document and the nested YouTube iframe BEFORE any page script runs.
 * Spoofs the Page Visibility API and drops visibilitychange/pagehide/blur listeners so YouTube's
 * HTML5 player does not deliberately pause when Android backgrounds the activity or locks the screen.
 */
const BEFORE_LOAD_JS = `(function(){
  if (window.__vhBgPatch) return;
  window.__vhBgPatch = true;
  try {
    Object.defineProperty(document, 'hidden', { get: function(){ return false; }, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: function(){ return 'visible'; }, configurable: true });
    Object.defineProperty(document, 'webkitHidden', { get: function(){ return false; }, configurable: true });
    Object.defineProperty(document, 'webkitVisibilityState', { get: function(){ return 'visible'; }, configurable: true });
    Object.defineProperty(document, 'hasFocus', { value: function(){ return true; }, configurable: true });
  } catch (e) {}
  var blocked = {
    visibilitychange: 1,
    webkitvisibilitychange: 1,
    mozvisibilitychange: 1,
    msvisibilitychange: 1,
    pagehide: 1,
    freeze: 1,
    blur: 1
  };
  try {
    var docAdd = Document.prototype.addEventListener;
    Document.prototype.addEventListener = function(type, listener, opts) {
      if (blocked[String(type).toLowerCase()]) return;
      return docAdd.call(this, type, listener, opts);
    };
  } catch (e) {}
  try {
    var winAdd = Window.prototype.addEventListener;
    Window.prototype.addEventListener = function(type, listener, opts) {
      if (blocked[String(type).toLowerCase()]) return;
      return winAdd.call(this, type, listener, opts);
    };
  } catch (e) {}
  try {
    Object.defineProperty(document, 'onvisibilitychange', { get: function(){ return null; }, set: function(){}, configurable: true });
    Object.defineProperty(window, 'onpagehide', { get: function(){ return null; }, set: function(){}, configurable: true });
    Object.defineProperty(window, 'onblur', { get: function(){ return null; }, set: function(){}, configurable: true });
  } catch (e) {}
})();true;`;

const HTML = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<script>${BEFORE_LOAD_JS}</script></head>
<body style="margin:0;background:#07070A">
<div id="yt"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
var player = null, ready = false, pending = null, tick = null;
var wantPlay = false, recoverCount = 0, recoverTimer = null, stableTimer = null;

function post(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch(e){} }

function clearRecover(){
  if (recoverTimer) { clearTimeout(recoverTimer); recoverTimer = null; }
}

function scheduleRecover(delay){
  clearRecover();
  recoverTimer = setTimeout(function(){
    recoverTimer = null;
    if (!wantPlay || !player || !player.getPlayerState) return;
    try {
      var st = player.getPlayerState();
      if (st === 2 || st === -1 || st === 5) {
        player.playVideo();
      }
    } catch(e){}
  }, delay);
}

function onYouTubeIframeAPIReady(){
  player = new YT.Player('yt', {
    height: '200', width: '200',
    host: 'https://www.youtube.com',
    playerVars: {
      playsinline: 1,
      controls: 0,
      rel: 0,
      enablejsapi: 1,
      origin: location.origin,
      widget_referrer: location.origin
    },
    events: {
      onReady: function(){
        ready = true;
        if (pending) { load(pending.id, pending.start, pending.play); pending = null; }
      },
      onStateChange: function(e){
        if (e.data === 1) {
          clearRecover();
          if (stableTimer) clearTimeout(stableTimer);
          stableTimer = setTimeout(function(){ recoverCount = 0; }, 3500);
          post({ type: 'state', code: 1 });
          if (!tick) {
            tick = setInterval(function(){
              if (!player || !player.getCurrentTime) return;
              post({ type: 'prog', cur: player.getCurrentTime() || 0, dur: player.getDuration() || 0 });
            }, 500);
          }
          return;
        }
        if (tick) { clearInterval(tick); tick = null; }

        // WebView is non-interactive, so any PAUSED while wantPlay is true was forced by
        // Android backgrounding / screen lock / transient audio focus; nudge it back on.
        if (e.data === 2 && wantPlay) {
          if (recoverCount < 6) {
            recoverCount += 1;
            scheduleRecover(120 * recoverCount);
            return;
          }
          // Exhausted retries: accept paused honestly so UI & notification stay truthful
          wantPlay = false;
          recoverCount = 0;
          clearRecover();
          post({ type: 'state', code: 2, exhausted: true });
          return;
        }

        if (e.data === 0) {
          recoverCount = 0;
          clearRecover();
        }
        post({ type: 'state', code: e.data });
      },
      onError: function(e){
        wantPlay = false;
        recoverCount = 0;
        clearRecover();
        post({ type: 'err', code: e.data });
      }
    }
  });
}

function load(id, start, play){
  wantPlay = !!play;
  recoverCount = 0;
  clearRecover();
  if (!ready || !player) { pending = { id: id, start: start, play: play }; return; }
  if (play) player.loadVideoById({ videoId: id, startSeconds: start || 0 });
  else player.cueVideoById({ videoId: id, startSeconds: start || 0 });
}

function doPlay(){
  wantPlay = true;
  recoverCount = 0;
  clearRecover();
  if (player && player.playVideo) player.playVideo();
}

function doPause(){
  wantPlay = false;
  recoverCount = 0;
  clearRecover();
  if (player && player.pauseVideo) player.pauseVideo();
}

function doStop(){
  wantPlay = false;
  recoverCount = 0;
  clearRecover();
  if (player && player.stopVideo) player.stopVideo();
}

function nudgeBg(){
  if (!wantPlay) return;
  if (!player || !player.getPlayerState) return;
  try {
    var st = player.getPlayerState();
    if (st === 2 || st === -1 || st === 5) {
      player.playVideo();
    }
  } catch(e){}
}
</script></body></html>`;

export type EngineAHandle = PlayerBridge & {
  nudgeResume: () => void;
};

export const EngineAHost = React.forwardRef<
  EngineAHandle,
  {
    onPlaying: (v: boolean) => void;
    onBuffering: (v: boolean) => void;
    onProgress: (cur: number, dur: number) => void;
    onEnded: () => void;
    onError: (msg: string) => void;
  }
>(function EngineAHost(props, ref) {
  const webRef = useRef<WebView>(null);
  const wantPlayRef = useRef(false);
  const nudgeTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearNudges = () => {
    nudgeTimersRef.current.forEach((t) => clearTimeout(t));
    nudgeTimersRef.current = [];
  };

  const run = (js: string) => {
    webRef.current?.injectJavaScript(`${js};true;`);
  };

  const scheduleNudges = (delays: number[]) => {
    clearNudges();
    delays.forEach((ms) => {
      const id = setTimeout(() => {
        if (wantPlayRef.current) run('nudgeBg && nudgeBg()');
      }, ms);
      nudgeTimersRef.current.push(id);
    });
  };

  useImperativeHandle(ref, () => ({
    loadAndPlay: async (t: T, startSeconds = 0, autoplay = true) => {
      wantPlayRef.current = autoplay;
      clearNudges();
      run(`load(${JSON.stringify(t.id)}, ${Number(startSeconds) || 0}, ${autoplay ? 'true' : 'false'})`);
      if (autoplay) scheduleNudges([350, 900]);
    },
    play: async () => {
      wantPlayRef.current = true;
      run('doPlay && doPlay()');
      scheduleNudges([220, 650]);
    },
    pause: async () => {
      wantPlayRef.current = false;
      clearNudges();
      run('doPause && doPause()');
    },
    seekTo: async (s: number) => run(`player && player.seekTo && player.seekTo(${Number(s) || 0}, true)`),
    setVolume: async (v: number) =>
      run(`player && player.setVolume && player.setVolume(${Math.max(0, Math.min(100, Math.round(v)))})`),
    stop: async () => {
      wantPlayRef.current = false;
      clearNudges();
      run('doStop && doStop()');
    },
    nudgeResume: () => {
      if (wantPlayRef.current) scheduleNudges([150, 450]);
    },
  }));

  // Counteract Android WebView's automatic media pause when minimizing or locking the screen
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if ((st === 'background' || st === 'inactive') && wantPlayRef.current) {
        scheduleNudges([80, 300, 750, 1500]);
      } else if (st === 'active' && wantPlayRef.current) {
        scheduleNudges([120]);
      }
    });
    return () => {
      sub.remove();
      clearNudges();
      run('doStop && doStop()');
    };
  }, []);

  return (
    <View style={styles.hiddenWrap} pointerEvents="none" collapsable={false}>
      <WebView
        ref={webRef}
        source={{ html: HTML, baseUrl: 'https://vibehai.us.ci' }}
        originWhitelist={['*']}
        userAgent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
        injectedJavaScriptBeforeContentLoaded={BEFORE_LOAD_JS}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
        allowsInlineMediaPlayback
        allowsFullscreenVideo={false}
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        mixedContentMode="compatibility"
        style={styles.webview}
        onMessage={(ev) => {
          try {
            const m = JSON.parse(ev.nativeEvent.data);
            if (m.type === 'state') {
              if (m.code === 1) {
                props.onPlaying(true);
                props.onBuffering(false);
              } else if (m.code === 2) {
                wantPlayRef.current = false;
                props.onPlaying(false);
                props.onBuffering(false);
              } else if (m.code === 3) {
                props.onBuffering(true);
              } else if (m.code === 0) {
                props.onPlaying(false);
                props.onEnded();
              }
            } else if (m.type === 'prog') {
              props.onProgress(m.cur || 0, m.dur || 0);
            } else if (m.type === 'err') {
              wantPlayRef.current = false;
              clearNudges();
              props.onPlaying(false);
              const why: Record<number, string> = {
                2: 'bad video id',
                5: 'player cannot play it (html5)',
                100: 'video not found or private',
                101: 'owner blocked embedding',
                150: 'owner blocked embedding',
                153: 'player setup error (referrer)',
              };
              props.onError(`YouTube error ${m.code}: ${why[m.code] || 'unknown'}`);
            }
          } catch {}
        }}
      />
      {/* Solid dark mask matching app background so the 100%-opaque in-viewport WebView stays invisible */}
      <View style={styles.mask} pointerEvents="none" />
    </View>
  );
});

const styles = StyleSheet.create({
  hiddenWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 200,
    height: 200,
    zIndex: -1,
    overflow: 'hidden',
  },
  webview: {
    width: 200,
    height: 200,
    backgroundColor: C.bg0,
  },
  mask: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: C.bg0,
  },
});
