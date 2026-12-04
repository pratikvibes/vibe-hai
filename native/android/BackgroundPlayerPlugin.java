package __APP_ID__;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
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

@CapacitorPlugin(
  name = "BackgroundPlayer",
  permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class BackgroundPlayerPlugin extends Plugin {
  static BackgroundPlayerPlugin instance;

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
}
