package __APP_ID__;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  private final Handler h = new Handler(Looper.getMainLooper());

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(BackgroundPlayerPlugin.class);   // must come before super.onCreate
    super.onCreate(savedInstanceState);
    WebView w = getBridge().getWebView();
    w.getSettings().setMediaPlaybackRequiresUserGesture(false); // next song may start while the screen is locked
  }

  // Android pauses a WebView when the app is hidden, which stops the YouTube player. Keep it running
  // (the foreground service in PlaybackService keeps the process alive).
  private void keepAlive() {
    WebView w = getBridge() != null ? getBridge().getWebView() : null;
    if (w == null) return;
    w.onResume();
    w.resumeTimers();
    w.dispatchWindowVisibilityChanged(View.VISIBLE);
  }

  @Override public void onPause() { super.onPause(); keepAlive(); h.postDelayed(this::keepAlive, 250); }
  @Override public void onStop()  { super.onStop();  keepAlive(); h.postDelayed(this::keepAlive, 250); }
}
