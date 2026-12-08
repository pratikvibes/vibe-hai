package expo.modules.vibesaver

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.MediaStore
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/**
 * Custom Android WebView that never reports GONE/INVISIBLE window visibility to Chromium,
 * preventing Android from freezing HTML5 audio/video playback when switching apps or locking screen.
 */
private class BackgroundWebView(context: Context) : WebView(context) {
  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(View.VISIBLE)
  }

  override fun onVisibilityChanged(changedView: View, visibility: Int) {
    super.onVisibilityChanged(changedView, View.VISIBLE)
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(true)
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(true)
  }

  override fun getWindowVisibility(): Int = View.VISIBLE
}

class VibeSaverModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var bgWebView: BackgroundWebView? = null
  private var wakeLock: PowerManager.WakeLock? = null

  private inner class JsBridge {
    @JavascriptInterface
    fun postMessage(data: String?) {
      if (data == null) return
      try {
        sendEvent("onBgWebViewMessage", mapOf("data" to data))
      } catch (_: Exception) {
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("VibeSaver")

    Events("onBgWebViewMessage")

    Function("hasBgWebView") {
      true
    }

    Function("bgWebViewInit") { html: String, baseUrl: String ->
      mainHandler.post {
        initBgWebViewOnMain(html, baseUrl)
      }
    }

    Function("bgWebViewEval") { js: String ->
      mainHandler.post {
        try {
          bgWebView?.evaluateJavascript(js, null)
        } catch (_: Exception) {
        }
      }
    }

    Function("bgWebViewSetWakeLock") { enable: Boolean ->
      mainHandler.post {
        setWakeLockOnMain(enable)
      }
    }

    Function("bgWebViewDestroy") {
      mainHandler.post {
        destroyBgWebViewOnMain()
      }
    }

    OnActivityEntersBackground {
      mainHandler.post {
        try {
          bgWebView?.onResume()
          bgWebView?.resumeTimers()
        } catch (_: Exception) {
        }
      }
    }

    OnActivityEntersForeground {
      mainHandler.post {
        try {
          val wv = bgWebView ?: return@post
          attachBehindDecorIfNeeded(wv)
          wv.onResume()
          wv.resumeTimers()
        } catch (_: Exception) {
        }
      }
    }

    OnDestroy {
      mainHandler.post {
        destroyBgWebViewOnMain()
      }
    }

    // true when Android battery optimisation is OFF for this app (background audio is not throttled)
    Function("isIgnoringBatteryOptimizations") {
      val context = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
      pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false
    }

    AsyncFunction("saveFile") { cachePath: String, filename: String, mimeType: String ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_NO_CONTEXT", "Android context unavailable", null)

      val sourcePath = cachePath.removePrefix("file://")
      val sourceFile = File(sourcePath)
      if (!sourceFile.exists() || !sourceFile.isFile || sourceFile.length() <= 0L) {
        throw CodedException("ERR_MISSING_SOURCE", "Downloaded file missing or empty", null)
      }

      val cleanName = cleanFilename(filename)
      val resolvedMime = mimeType.ifBlank {
        if (cleanName.lowercase().endsWith(".zip")) "application/zip" else "audio/mpeg"
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, cleanName)
          put(MediaStore.Downloads.MIME_TYPE, resolvedMime)
          put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Vibe Hai")
          put(MediaStore.Downloads.IS_PENDING, 1)
        }

        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
          ?: throw CodedException("ERR_MEDIASTORE_INSERT", "Could not create file in Downloads", null)

        try {
          val rawOut = resolver.openOutputStream(uri)
            ?: throw CodedException("ERR_MEDIASTORE_STREAM", "Could not open Downloads stream", null)

          BufferedInputStream(FileInputStream(sourceFile), 32 * 1024).use { input ->
            BufferedOutputStream(rawOut, 32 * 1024).use { output ->
              input.copyTo(output, 32 * 1024)
              output.flush()
            }
          }

          val done = ContentValues().apply {
            put(MediaStore.Downloads.IS_PENDING, 0)
          }
          resolver.update(uri, done, null, null)
          return@AsyncFunction "Downloads/Vibe Hai/$cleanName"
        } catch (e: Exception) {
          try {
            resolver.delete(uri, null, null)
          } catch (_: Exception) {
          }
          if (e is CodedException) throw e
          throw CodedException("ERR_SAVE_FAILED", e.message ?: "Save failed", e)
        }
      } else {
        val hasStoragePerm = ContextCompat.checkSelfPermission(
          context,
          Manifest.permission.WRITE_EXTERNAL_STORAGE
        ) == PackageManager.PERMISSION_GRANTED

        val baseDir = if (hasStoragePerm) {
          File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            "Vibe Hai"
          )
        } else {
          context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
        } ?: throw CodedException("ERR_STORAGE_UNAVAILABLE", "Storage directory unavailable", null)

        if (!baseDir.exists() && !baseDir.mkdirs()) {
          throw CodedException("ERR_MKDIR_FAILED", "Could not create Downloads folder", null)
        }

        val target = uniqueFile(baseDir, cleanName)
        try {
          BufferedInputStream(FileInputStream(sourceFile), 32 * 1024).use { input ->
            BufferedOutputStream(FileOutputStream(target), 32 * 1024).use { output ->
              input.copyTo(output, 32 * 1024)
              output.flush()
            }
          }
          MediaScannerConnection.scanFile(
            context,
            arrayOf(target.absolutePath),
            arrayOf(resolvedMime),
            null
          )
          return@AsyncFunction if (hasStoragePerm) {
            "Downloads/Vibe Hai/${target.name}"
          } else {
            target.name
          }
        } catch (e: Exception) {
          try {
            if (target.exists()) target.delete()
          } catch (_: Exception) {
          }
          throw CodedException("ERR_SAVE_FAILED", e.message ?: "Save failed", e)
        }
      }
    }
  }

  @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
  private fun initBgWebViewOnMain(html: String, baseUrl: String) {
    try {
      val existing = bgWebView
      val wv = if (existing != null) {
        existing
      } else {
        val ctx = appContext.reactContext?.applicationContext
          ?: appContext.currentActivity?.applicationContext
          ?: return
        BackgroundWebView(ctx).apply {
          isClickable = false
          isFocusable = false
          setBackgroundColor(0xFF07070A.toInt())
          settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
            userAgentString =
              "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
          }
          try {
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
          } catch (_: Exception) {
          }
          webViewClient = WebViewClient()
          webChromeClient = WebChromeClient()
          addJavascriptInterface(JsBridge(), "VibeBgBridge")
          measure(
            View.MeasureSpec.makeMeasureSpec(200, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(200, View.MeasureSpec.EXACTLY)
          )
          layout(0, 0, 200, 200)
        }.also {
          bgWebView = it
        }
      }

      attachBehindDecorIfNeeded(wv)
      wv.onResume()
      wv.resumeTimers()
      wv.loadDataWithBaseURL(baseUrl, html, "text/html", "UTF-8", baseUrl)
    } catch (_: Exception) {
    }
  }

  private fun attachBehindDecorIfNeeded(wv: BackgroundWebView) {
    try {
      if (wv.parent != null) return
      val decor = appContext.currentActivity?.window?.decorView as? ViewGroup ?: return
      decor.addView(wv, 0, FrameLayout.LayoutParams(200, 200))
    } catch (_: Exception) {
    }
  }

  @SuppressLint("WakelockTimeout")
  private fun setWakeLockOnMain(enable: Boolean) {
    try {
      if (enable) {
        if (wakeLock == null) {
          val ctx = appContext.reactContext?.applicationContext ?: return
          val pm = ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
          wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VibeHai::BgAudio").apply {
            setReferenceCounted(false)
          }
        }
        val wl = wakeLock
        if (wl != null && !wl.isHeld) {
          // 6-hour safety timeout so a crashed session can never drain battery forever
          wl.acquire(6L * 60L * 60L * 1000L)
        }
      } else {
        val wl = wakeLock
        if (wl != null && wl.isHeld) {
          wl.release()
        }
      }
    } catch (_: Exception) {
    }
  }

  private fun destroyBgWebViewOnMain() {
    setWakeLockOnMain(false)
    val wv = bgWebView ?: return
    bgWebView = null
    try {
      (wv.parent as? ViewGroup)?.removeView(wv)
      wv.stopLoading()
      wv.loadUrl("about:blank")
      wv.removeJavascriptInterface("VibeBgBridge")
      wv.destroy()
    } catch (_: Exception) {
    }
  }

  private fun cleanFilename(raw: String?): String {
    if (raw.isNullOrBlank()) return "Vibe Hai.mp3"
    val base = File(raw).name
      .replace(Regex("[<>:\"/\\\\|?*\\x00-\\x1f]"), " ")
      .replace(Regex("\\s+"), " ")
      .trim()
      .ifEmpty { "Vibe Hai.mp3" }
    return if (base.length > 140) base.substring(0, 140) else base
  }

  private fun uniqueFile(dir: File, name: String): File {
    val initial = File(dir, name)
    if (!initial.exists()) return initial
    val dot = name.lastIndexOf('.')
    val stem = if (dot > 0) name.substring(0, dot) else name
    val ext = if (dot > 0) name.substring(dot) else ""
    for (i in 1 until 1000) {
      val candidate = File(dir, "$stem ($i)$ext")
      if (!candidate.exists()) return candidate
    }
    return File(dir, "$stem ${System.currentTimeMillis()}$ext")
  }
}
