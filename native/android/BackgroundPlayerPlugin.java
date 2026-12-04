package __APP_ID__;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(
  name = "BackgroundPlayer",
  permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
  }
)
public class BackgroundPlayerPlugin extends Plugin {
  static BackgroundPlayerPlugin instance;

  private static class PendingSave {
    OutputStream os;
    Uri mediaUri;
    String filePath;
    String publicPath;
    String mime;
  }

  private final ConcurrentHashMap<String, PendingSave> saves = new ConcurrentHashMap<>();

  @Override public void load() { instance = this; }

  /** called by PlaybackService when a notification / lock-screen button is pressed */
  static void emit(String action, double position) {
    if (instance == null) return;
    JSObject o = new JSObject();
    o.put("action", action);
    if ("seek".equals(action)) o.put("position", position);
    instance.notifyListeners("action", o);
  }

  private boolean notificationsOn() { return NotificationManagerCompat.from(getContext()).areNotificationsEnabled(); }

  private boolean batteryOk() {
    PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
    return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
  }

  @PluginMethod
  public void update(PluginCall call) {
    try {
      Context c = getContext();
      Intent i = new Intent(c, PlaybackService.class).setAction(PlaybackService.A_UPDATE)
        .putExtra("title", call.getString("title", ""))
        .putExtra("artist", call.getString("artist", ""))
        .putExtra("thumb", call.getString("thumb", ""))
        .putExtra("playing", Boolean.TRUE.equals(call.getBoolean("playing", false)))
        .putExtra("position", call.getDouble("position", 0d))
        .putExtra("duration", call.getDouble("duration", 0d));
      if (PlaybackService.running) c.startService(i); else ContextCompat.startForegroundService(c, i);
      call.resolve();
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
  }

  @PluginMethod
  public void stop(PluginCall call) {
    try { getContext().stopService(new Intent(getContext(), PlaybackService.class)); } catch (Exception ignored) {}
    call.resolve();
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject o = new JSObject();
    o.put("notifications", notificationsOn());
    o.put("battery", batteryOk());
    call.resolve(o);
  }

  @PluginMethod
  public void requestNotifications(PluginCall call) {
    if (notificationsOn()) { JSObject o = new JSObject(); o.put("granted", true); call.resolve(o); return; }
    if (Build.VERSION.SDK_INT >= 33) requestPermissionForAlias("notifications", call, "notifCb");
    else { JSObject o = new JSObject(); o.put("granted", false); call.resolve(o); } // switched off in system settings
  }

  @PermissionCallback
  private void notifCb(PluginCall call) {
    JSObject o = new JSObject();
    o.put("granted", getPermissionState("notifications") == PermissionState.GRANTED && notificationsOn());
    call.resolve(o);
  }

  @PluginMethod
  public void requestBattery(PluginCall call) {
    Activity a = getActivity();
    try {
      // one-tap system dialog "Allow app to always run in background?"
      a.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + a.getPackageName())));
    } catch (Exception e) {
      try { a.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
    }
    call.resolve();
  }

  @PluginMethod
  public void openNotificationSettings(PluginCall call) {
    Activity a = getActivity();
    Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName());
    try { a.startActivity(i); } catch (Exception ignored) {}
    call.resolve();
  }

  @PluginMethod
  public void openBatterySettings(PluginCall call) {
    try { getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
    call.resolve();
  }

  private static String cleanFilename(String raw) {
    if (raw == null) return "Vibe Hai.mp3";
    String base = new File(raw).getName().replaceAll("[<>:\"/\\\\|?*\\x00-\\x1f]", " ").replaceAll("\\s+", " ").trim();
    if (base.isEmpty()) base = "Vibe Hai.mp3";
    return base.length() > 140 ? base.substring(0, 140) : base;
  }

  private static File uniqueFile(File dir, String name) {
    File f = new File(dir, name);
    if (!f.exists()) return f;
    int dot = name.lastIndexOf('.');
    String stem = dot > 0 ? name.substring(0, dot) : name;
    String ext = dot > 0 ? name.substring(dot) : "";
    for (int i = 1; i < 1000; i++) {
      File cand = new File(dir, stem + " (" + i + ")" + ext);
      if (!cand.exists()) return cand;
    }
    return new File(dir, stem + " " + System.currentTimeMillis() + ext);
  }

  private void startSaveInternal(PluginCall call) {
    String name = cleanFilename(call.getString("filename", "Vibe Hai.mp3"));
    String rawMime = call.getString("mimeType", "");
    String mime = (rawMime == null || rawMime.isEmpty())
      ? (name.toLowerCase().endsWith(".zip") ? "application/zip" : "audio/mpeg")
      : rawMime;
    PendingSave pending = new PendingSave();
    pending.mime = mime;

    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ContentResolver cr = getContext().getContentResolver();
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
        cv.put(MediaStore.Downloads.MIME_TYPE, mime);
        cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Vibe Hai");
        cv.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
        if (uri == null) { call.reject("Could not create file in Downloads"); return; }
        OutputStream rawOs = cr.openOutputStream(uri);
        if (rawOs == null) { cr.delete(uri, null, null); call.reject("Could not open Downloads stream"); return; }
        pending.mediaUri = uri;
        pending.os = new BufferedOutputStream(rawOs);
        pending.publicPath = "Downloads/Vibe Hai/" + name;
      } else {
        boolean hasPerm = getPermissionState("storage") == PermissionState.GRANTED;
        File baseDir = hasPerm
          ? new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Vibe Hai")
          : getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (baseDir == null) { call.reject("Storage directory unavailable"); return; }
        if (!baseDir.exists() && !baseDir.mkdirs()) { call.reject("Could not create Downloads folder"); return; }
        File target = uniqueFile(baseDir, name);
        pending.filePath = target.getAbsolutePath();
        pending.os = new BufferedOutputStream(new FileOutputStream(target));
        pending.publicPath = hasPerm ? ("Downloads/Vibe Hai/" + target.getName()) : target.getName();
      }

      String id = UUID.randomUUID().toString();
      saves.put(id, pending);
      JSObject out = new JSObject();
      out.put("id", id);
      out.put("path", pending.publicPath);
      call.resolve(out);
    } catch (Exception e) {
      cleanupPending(pending);
      call.reject("Save failed: " + e.getMessage());
    }
  }

  private void cleanupPending(PendingSave p) {
    if (p == null) return;
    try { if (p.os != null) p.os.close(); } catch (Exception ignored) {}
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && p.mediaUri != null) {
      try { getContext().getContentResolver().delete(p.mediaUri, null, null); } catch (Exception ignored) {}
    } else if (p.filePath != null) {
      try { new File(p.filePath).delete(); } catch (Exception ignored) {}
    }
  }

  @PluginMethod
  public void saveBegin(PluginCall call) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("storage") != PermissionState.GRANTED) {
      requestPermissionForAlias("storage", call, "storageCb");
      return;
    }
    startSaveInternal(call);
  }

  @PermissionCallback
  private void storageCb(PluginCall call) {
    startSaveInternal(call);
  }

  @PluginMethod
  public void saveChunk(PluginCall call) {
    String id = call.getString("id", "");
    String b64 = call.getString("data", "");
    PendingSave p = saves.get(id);
    if (p == null || p.os == null) { call.reject("Download session not found"); return; }
    try {
      if (b64 != null && !b64.isEmpty()) {
        byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
        p.os.write(bytes);
      }
      call.resolve();
    } catch (Exception e) {
      saves.remove(id);
      cleanupPending(p);
      call.reject("Write failed: " + e.getMessage());
    }
  }

  @PluginMethod
  public void saveEnd(PluginCall call) {
    String id = call.getString("id", "");
    PendingSave p = saves.remove(id);
    if (p == null || p.os == null) { call.reject("Download session not found"); return; }
    try {
      p.os.flush();
      p.os.close();
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && p.mediaUri != null) {
        ContentValues done = new ContentValues();
        done.put(MediaStore.Downloads.IS_PENDING, 0);
        getContext().getContentResolver().update(p.mediaUri, done, null, null);
      } else if (p.filePath != null) {
        MediaScannerConnection.scanFile(getContext(), new String[]{ p.filePath }, new String[]{ p.mime }, null);
      }
      JSObject out = new JSObject();
      out.put("ok", true);
      out.put("path", p.publicPath);
      call.resolve(out);
    } catch (Exception e) {
      cleanupPending(p);
      call.reject("Finalize failed: " + e.getMessage());
    }
  }

  @PluginMethod
  public void saveAbort(PluginCall call) {
    String id = call.getString("id", "");
    PendingSave p = saves.remove(id);
    cleanupPending(p);
    call.resolve();
  }
}
