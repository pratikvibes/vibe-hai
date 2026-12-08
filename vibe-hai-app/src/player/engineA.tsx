import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { T } from '@/api/types';
import type { PlayerBridge } from '@/state/playerStore';

const HTML = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#000">
<div id="yt"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
var player = null, ready = false, pending = null, tick = null;
function post(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch(e){} }
function onYouTubeIframeAPIReady(){
  player = new YT.Player('yt', {
    height: '200', width: '200',
    host: 'https://www.youtube.com',
    playerVars: { playsinline: 1, controls: 0, rel: 0, enablejsapi: 1, origin: location.origin, widget_referrer: location.origin },
    events: {
      onReady: function(){
        ready = true;
        if (pending) { load(pending.id, pending.start, pending.play); pending = null; }
      },
      onStateChange: function(e){
        post({ type: 'state', code: e.data });
        if (e.data === 1 && !tick) {
          tick = setInterval(function(){
            if (!player || !player.getCurrentTime) return;
            post({ type: 'prog', cur: player.getCurrentTime() || 0, dur: player.getDuration() || 0 });
          }, 500);
        } else if (e.data !== 1 && tick) {
          clearInterval(tick); tick = null;
        }
      },
      onError: function(e){ post({ type: 'err', code: e.data }); }
    }
  });
}
function load(id, start, play){
  if (!ready || !player) { pending = { id: id, start: start, play: play }; return; }
  if (play) player.loadVideoById({ videoId: id, startSeconds: start || 0 });
  else player.cueVideoById({ videoId: id, startSeconds: start || 0 });
}
</script></body></html>`;

export const EngineAHost = React.forwardRef<
  PlayerBridge,
  {
    onPlaying: (v: boolean) => void;
    onBuffering: (v: boolean) => void;
    onProgress: (cur: number, dur: number) => void;
    onEnded: () => void;
    onError: (msg: string) => void;
  }
>(function EngineAHost(props, ref) {
  const webRef = useRef<WebView>(null);

  const run = (js: string) => {
    webRef.current?.injectJavaScript(`${js};true;`);
  };

  useImperativeHandle(ref, () => ({
    loadAndPlay: async (t: T, startSeconds = 0, autoplay = true) => {
      run(`load(${JSON.stringify(t.id)}, ${Number(startSeconds) || 0}, ${autoplay ? 'true' : 'false'})`);
    },
    play: async () => run('player && player.playVideo && player.playVideo()'),
    pause: async () => run('player && player.pauseVideo && player.pauseVideo()'),
    seekTo: async (s: number) => run(`player && player.seekTo && player.seekTo(${Number(s) || 0}, true)`),
    setVolume: async (v: number) => run(`player && player.setVolume && player.setVolume(${Math.round(v)})`),
    stop: async () => run('player && player.stopVideo && player.stopVideo()'),
  }));

  useEffect(() => () => run('player && player.stopVideo && player.stopVideo()'), []);

  return (
    <View style={styles.hidden} pointerEvents="none">
      <WebView
        ref={webRef}
        source={{ html: HTML, baseUrl: 'https://vibehai.us.ci' }}
        originWhitelist={['*']}
        userAgent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        onMessage={(ev) => {
          try {
            const m = JSON.parse(ev.nativeEvent.data);
            if (m.type === 'state') {
              if (m.code === 1) {
                props.onPlaying(true);
                props.onBuffering(false);
              } else if (m.code === 2) {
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
    </View>
  );
});

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    left: -9999,
    top: -9999,
    width: 200,
    height: 200,
    opacity: 0,
    zIndex: -1,
  },
});
