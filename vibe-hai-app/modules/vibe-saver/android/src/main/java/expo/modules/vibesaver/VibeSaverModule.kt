package expo.modules.vibesaver

import android.Manifest
import android.content.ContentValues
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

class VibeSaverModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("VibeSaver")

    // true when Android battery optimisation is OFF for this app (background audio is not throttled)
    Function("isIgnoringBatteryOptimizations") {
      val context = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as? android.os.PowerManager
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
