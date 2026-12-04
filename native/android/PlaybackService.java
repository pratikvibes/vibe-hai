package __APP_ID__;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.media.app.NotificationCompat.MediaStyle;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Foreground service: keeps the app alive with the screen off and shows the media notification / lock-screen player.
 *  It does not play sound itself: the YouTube player in the WebView does. */
public class PlaybackService extends Service {
  static final String A_UPDATE = "__APP_ID__.UPDATE", A_PLAY = "__APP_ID__.PLAY", A_PAUSE = "__APP_ID__.PAUSE",
    A_NEXT = "__APP_ID__.NEXT", A_PREV = "__APP_ID__.PREV";
  private static final String CH = "vh_playback";
  private static final int ID = 7;
  static volatile boolean running = false;

  private final Handler main = new Handler(Looper.getMainLooper());
  private MediaSessionCompat session;
  private PowerManager.WakeLock wl;
  private String title = "", artist = "", thumb = "", artFor = "";
  private boolean playing = false, started = false;
  private long posMs = 0, durMs = 0;
  private Bitmap art;

  @Override public void onCreate() {
    super.onCreate();
    running = true;
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationChannel ch = new NotificationChannel(CH, "Music playback", NotificationManager.IMPORTANCE_LOW);
      ch.setShowBadge(false); ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
      ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
    }
    session = new MediaSessionCompat(this, "VibeHai");
    session.setCallback(new MediaSessionCompat.Callback() {
      @Override public void onPlay() { BackgroundPlayerPlugin.emit("play", 0); }
      @Override public void onPause() { BackgroundPlayerPlugin.emit("pause", 0); }
      @Override public void onSkipToNext() { BackgroundPlayerPlugin.emit("next", 0); }
      @Override public void onSkipToPrevious() { BackgroundPlayerPlugin.emit("prev", 0); }
      @Override public void onSeekTo(long p) { BackgroundPlayerPlugin.emit("seek", p / 1000.0); }
    });
    session.setActive(true);
    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
    if (pm != null) { wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VibeHai:playback"); wl.setReferenceCounted(false); wl.acquire(6 * 60 * 60 * 1000L); }
  }

  @Override public int onStartCommand(Intent in, int flags, int startId) {
    String a = in == null ? null : in.getAction();
    if (A_PLAY.equals(a)) BackgroundPlayerPlugin.emit("play", 0);
    else if (A_PAUSE.equals(a)) BackgroundPlayerPlugin.emit("pause", 0);
    else if (A_NEXT.equals(a)) BackgroundPlayerPlugin.emit("next", 0);
    else if (A_PREV.equals(a)) BackgroundPlayerPlugin.emit("prev", 0);
    else if (A_UPDATE.equals(a)) {
      title = in.getStringExtra("title"); artist = in.getStringExtra("artist");
      String t = in.getStringExtra("thumb"); thumb = t == null ? "" : t;
      playing = in.getBooleanExtra("playing", false);
      posMs = (long) (in.getDoubleExtra("position", 0) * 1000); durMs = (long) (in.getDoubleExtra("duration", 0) * 1000);
      if (!thumb.equals(artFor)) { art = null; artFor = thumb; loadArt(thumb); }
      render();
    } else if (!started) { stopSelf(); return START_NOT_STICKY; } // restarted with nothing to show
    return START_NOT_STICKY;
  }

  private void loadArt(final String url) {
    if (url.isEmpty()) return;
    new Thread(() -> {
      try {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(8000);
        InputStream s = c.getInputStream(); Bitmap b = BitmapFactory.decodeStream(s); s.close();
        if (b != null) { final Bitmap f = b.getWidth() > 640 ? Bitmap.createScaledBitmap(b, 640, Math.max(1, b.getHeight() * 640 / b.getWidth()), true) : b;
          main.post(() -> { if (url.equals(artFor)) { art = f; render(); } }); }
      } catch (Exception ignored) {}
    }).start();
  }

  private PendingIntent btn(String action, int code) {
    return PendingIntent.getService(this, code, new Intent(this, PlaybackService.class).setAction(action), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }

  private void render() {
    session.setMetadata(new MediaMetadataCompat.Builder()
      .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title).putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
      .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durMs).putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, art).build());
    session.setPlaybackState(new PlaybackStateCompat.Builder()
      .setActions(PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE
        | PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS | PlaybackStateCompat.ACTION_SEEK_TO)
      .setState(playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED, posMs, playing ? 1f : 0f).build());

    Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    Notification n = new NotificationCompat.Builder(this, CH)
      .setSmallIcon(R.drawable.ic_stat_music)
      .setContentTitle(title).setContentText(artist).setLargeIcon(art)
      .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOnlyAlertOnce(true).setShowWhen(false).setOngoing(playing)
      .setPriority(NotificationCompat.PRIORITY_LOW).setCategory(NotificationCompat.CATEGORY_TRANSPORT)
      .addAction(android.R.drawable.ic_media_previous, "Previous", btn(A_PREV, 1))
      .addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pause" : "Play", btn(playing ? A_PAUSE : A_PLAY, 2))
      .addAction(android.R.drawable.ic_media_next, "Next", btn(A_NEXT, 3))
      .setStyle(new MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
      .build();

    if (playing || !started) {
      if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
      else startForeground(ID, n);
      started = true;
    } else {
      // paused: leave foreground mode so the notification can be swiped away, but keep showing it
      if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_DETACH); else stopForeground(false);
      ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(ID, n);
    }
  }

  @Override public void onTaskRemoved(Intent rootIntent) { // app swiped away from recents: stop everything
    stopForeground(true); stopSelf(); super.onTaskRemoved(rootIntent);
  }

  @Override public void onDestroy() {
    running = false;
    try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception ignored) {}
    if (session != null) { session.setActive(false); session.release(); }
    super.onDestroy();
  }

  @Nullable @Override public IBinder onBind(Intent intent) { return null; }
}
