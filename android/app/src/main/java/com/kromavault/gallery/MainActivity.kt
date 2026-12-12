package com.kromavault.gallery

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.util.Size
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.Face
import com.google.mlkit.vision.face.FaceContour
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    @Volatile
    private var webCanHandleBack: Boolean = false
    private val backgroundExecutor = Executors.newCachedThreadPool()

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult

        if (result.resultCode != Activity.RESULT_OK || result.data == null) {
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }

        val data = result.data!!
        val uris = mutableListOf<Uri>()
        val clipData = data.clipData
        if (clipData != null) {
            for (i in 0 until clipData.itemCount) {
                clipData.getItemAt(i).uri?.let { uris.add(it) }
            }
        } else {
            data.data?.let { uris.add(it) }
        }

        callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    private var lastPermissionRequestStartedAt: Long = 0L

    private val mediaPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        val elapsedMs = System.currentTimeMillis() - lastPermissionRequestStartedAt
        val fullVisual = hasFullVisualMediaPermission()
        val limitedVisual = hasLimitedVisualMediaPermission()
        val granted = fullVisual || limitedVisual

        // If user explicitly tapped Allow and Android immediately suppressed the dialog (permanently denied),
        // open App Info Settings so they can enable Photos & videos directly.
        if (!granted && elapsedMs < 350L && userTriggeredPermissionRequest) {
            userTriggeredPermissionRequest = false
            openAppPermissionsSettings()
        } else {
            userTriggeredPermissionRequest = false
        }

        webView.post {
            webView.evaluateJavascript(
                "window.__onKromaMediaPermissionResult && window.__onKromaMediaPermissionResult($granted);",
                null
            )
        }
    }

    @Volatile
    private var userTriggeredPermissionRequest: Boolean = false

    private fun requiredMediaPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO
            )
        } else {
            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
    }

    private fun hasFullVisualMediaPermission(): Boolean {
        val perms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            listOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO
            )
        } else {
            listOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        return perms.any { perm ->
            ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun hasLimitedVisualMediaPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return false
        if (hasFullVisualMediaPermission()) return false
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasAudioReadPermission(): Boolean {
        val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_AUDIO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        return ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasMediaReadPermission(): Boolean {
        return hasFullVisualMediaPermission() || hasLimitedVisualMediaPermission()
    }

    private fun openAppPermissionsSettings() {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", packageName, null)
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            // Ignore if settings activity unavailable
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, true)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.BLACK
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.BLACK
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/device-media/", DeviceMediaPathHandler(contentResolver))
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Prevent Android 15 edge-to-edge system bars or soft keyboard from overlapping WebView UI
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            windowInsets
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowContentAccess = true
            settings.allowFileAccess = false
            settings.mediaPlaybackRequiresUserGesture = false
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.setSupportZoom(false)
            settings.builtInZoomControls = false
            settings.displayZoomControls = false

            addJavascriptInterface(KromaAndroidBridge(), "KromaAndroidBridge")

            setDownloadListener { url, _, contentDisposition, mimeType, _ ->
                if (url.startsWith("data:")) {
                    val commaIdx = url.indexOf(',')
                    if (commaIdx > 0) {
                        val header = url.substring(5, commaIdx)
                        val resolvedMime = header.substringBefore(';').ifBlank { mimeType ?: "application/octet-stream" }
                        val b64 = url.substring(commaIdx + 1)
                        val ext = resolvedMime.substringAfter('/', "bin")
                        val suggested = contentDisposition
                            ?.substringAfter("filename=", "")
                            ?.trim('"', ' ')
                            ?.ifBlank { null }
                            ?: "kroma_download_${System.currentTimeMillis()}.$ext"
                        saveDecodedBytes(Base64.decode(b64, Base64.DEFAULT), suggested, resolvedMime)
                    }
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val uri = request.url
                    if (uri.host == "appassets.androidplatform.net" &&
                        (uri.path.isNullOrEmpty() || uri.path == "/")
                    ) {
                        return assetLoader.shouldInterceptRequest(
                            Uri.parse("https://appassets.androidplatform.net/index.html")
                        )
                    }
                    return assetLoader.shouldInterceptRequest(uri)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    if (uri.host == "appassets.androidplatform.net") {
                        return false
                    }
                    if (uri.scheme == "http" || uri.scheme == "https") {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        return true
                    }
                    return false
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback

                    val mimeTypes = fileChooserParams.acceptTypes
                        .flatMap { it.split(',') }
                        .map { it.trim() }
                        .filter { it.isNotBlank() }
                        .toTypedArray()

                    val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        type = if (mimeTypes.size == 1) mimeTypes[0] else "*/*"
                        if (mimeTypes.size > 1) {
                            putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes)
                        }
                        if (fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        }
                    }

                    return try {
                        fileChooserLauncher.launch(Intent.createChooser(intent, "Select Media"))
                        true
                    } catch (_: Exception) {
                        this@MainActivity.filePathCallback = null
                        false
                    }
                }
            }
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webCanHandleBack) {
                        webView.evaluateJavascript(
                            "window.__kromaHandleAndroidBack && window.__kromaHandleAndroidBack();",
                            null
                        )
                    } else if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        )

        webView.loadUrl("https://appassets.androidplatform.net/index.html")
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            webView.post {
                webView.evaluateJavascript(
                    "window.__onKromaAppResumed && window.__onKromaAppResumed();",
                    null
                )
            }
        }
    }

    override fun onDestroy() {
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        backgroundExecutor.shutdownNow()
        webView.destroy()
        super.onDestroy()
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.trim().replace(Regex("[\\\\/:*?\"<>|]+"), "_")
        return cleaned.ifBlank { "kroma_file_${System.currentTimeMillis()}" }
    }

    private fun decodeBase64Payload(raw: String): ByteArray {
        val commaIdx = raw.indexOf(',')
        val clean = if (commaIdx >= 0) raw.substring(commaIdx + 1) else raw
        return Base64.decode(clean, Base64.DEFAULT)
    }

    private fun saveDecodedBytes(bytes: ByteArray, fileName: String, mimeType: String): String {
        val safeName = sanitizeFileName(fileName)
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(
                        MediaStore.MediaColumns.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/KromaVault"
                    )
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("MediaStore insert returned null")
                contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(bytes)
                }
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                contentResolver.update(uri, values, null, null)
            } else {
                @Suppress("DEPRECATION")
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "KromaVault"
                )
                try {
                    if (!dir.exists()) dir.mkdirs()
                    val outFile = File(dir, safeName)
                    FileOutputStream(outFile).use { it.write(bytes) }
                } catch (_: SecurityException) {
                    val appDownloads = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                        ?: File(filesDir, "downloads")
                    if (!appDownloads.exists()) appDownloads.mkdirs()
                    FileOutputStream(File(appDownloads, safeName)).use { it.write(bytes) }
                }
            }

            runOnUiThread {
                Toast.makeText(
                    this,
                    "Saved to Downloads/KromaVault/$safeName",
                    Toast.LENGTH_SHORT
                ).show()
            }
            JSONObject().apply {
                put("ok", true)
                put("fileName", safeName)
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("error", e.message ?: "Failed to save file")
            }.toString()
        }
    }

    private inner class DeviceMediaPathHandler(
        private val resolver: ContentResolver
    ) : WebViewAssetLoader.PathHandler {
        override fun handle(path: String): WebResourceResponse? {
            val parts = path.trimStart('/').split('/')
            if (parts.size < 3) return null
            val kind = parts[0] // "thumb" or "file"
            val mediaKind = parts[1] // "image", "video", or "audio"
            val id = parts[2].toLongOrNull() ?: return null

            val baseUri = when (mediaKind) {
                "video" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
                else -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            }
            val itemUri = ContentUris.withAppendedId(baseUri, id)

            return try {
                if (kind == "thumb") {
                    val bmp: Bitmap? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        resolver.loadThumbnail(itemUri, Size(420, 420), null)
                    } else {
                        @Suppress("DEPRECATION")
                        if (mediaKind == "video") {
                            MediaStore.Video.Thumbnails.getThumbnail(
                                resolver,
                                id,
                                MediaStore.Video.Thumbnails.MINI_KIND,
                                null
                            )
                        } else {
                            MediaStore.Images.Thumbnails.getThumbnail(
                                resolver,
                                id,
                                MediaStore.Images.Thumbnails.MINI_KIND,
                                null
                            )
                        }
                    }
                    if (bmp != null) {
                        val bos = ByteArrayOutputStream()
                        bmp.compress(Bitmap.CompressFormat.JPEG, 86, bos)
                        bmp.recycle()
                        WebResourceResponse(
                            "image/jpeg",
                            null,
                            200,
                            "OK",
                            mapOf("Access-Control-Allow-Origin" to "*"),
                            ByteArrayInputStream(bos.toByteArray())
                        )
                    } else {
                        null
                    }
                } else {
                    val stream = resolver.openInputStream(itemUri) ?: return null
                    val mime = resolver.getType(itemUri)
                        ?: if (mediaKind == "video") "video/mp4" else "image/jpeg"
                    WebResourceResponse(
                        mime,
                        null,
                        200,
                        "OK",
                        mapOf("Access-Control-Allow-Origin" to "*"),
                        stream
                    )
                }
            } catch (_: Exception) {
                null
            }
        }
    }

    private inner class KromaAndroidBridge {

        @JavascriptInterface
        fun getPlatformInfo(): String {
            return JSONObject().apply {
                put("isAndroidApp", true)
                put("sdkInt", Build.VERSION.SDK_INT)
                put("hasMediaPermission", hasMediaReadPermission())
                put("offlineFaceDetector", true)
            }.toString()
        }

        @JavascriptInterface
        fun setCanNavigateBack(canGoBack: Boolean) {
            webCanHandleBack = canGoBack
        }

        @JavascriptInterface
        fun hasMediaPermission(): Boolean {
            return hasMediaReadPermission()
        }

        @JavascriptInterface
        fun getMediaAccessInfo(): String {
            return JSONObject().apply {
                put("hasFullVisual", hasFullVisualMediaPermission())
                put("hasLimitedVisual", hasLimitedVisualMediaPermission())
                put("hasAudio", hasAudioReadPermission())
                put("hasAnyVisual", hasMediaReadPermission())
            }.toString()
        }

        @JavascriptInterface
        fun openAppSettings() {
            runOnUiThread {
                openAppPermissionsSettings()
            }
        }

        @JavascriptInterface
        fun requestMediaPermission() {
            if (hasFullVisualMediaPermission()) {
                webView.post {
                    webView.evaluateJavascript(
                        "window.__onKromaMediaPermissionResult && window.__onKromaMediaPermissionResult(true);",
                        null
                    )
                }
                return
            }
            userTriggeredPermissionRequest = true
            lastPermissionRequestStartedAt = System.currentTimeMillis()
            runOnUiThread {
                mediaPermissionLauncher.launch(requiredMediaPermissions())
            }
        }

        @JavascriptInterface
        fun listDeviceMediaAsync(requestId: String, limit: Int) {
            backgroundExecutor.execute {
                val safeLimit = limit.coerceIn(1, 500)
                val items = mutableListOf<Pair<Long, JSONObject>>()

                fun queryMediaStore(kind: String, maxForKind: Int) {
                    val uri = when (kind) {
                        "video" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                        "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
                        else -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                    }
                    val projection = mutableListOf(
                        MediaStore.MediaColumns._ID,
                        MediaStore.MediaColumns.DISPLAY_NAME,
                        MediaStore.MediaColumns.MIME_TYPE,
                        MediaStore.MediaColumns.SIZE,
                        MediaStore.MediaColumns.DATE_MODIFIED,
                        MediaStore.MediaColumns.DATE_ADDED
                    )
                    if (kind != "audio") {
                        projection.add(MediaStore.MediaColumns.WIDTH)
                        projection.add(MediaStore.MediaColumns.HEIGHT)
                        projection.add(MediaStore.MediaColumns.BUCKET_DISPLAY_NAME)
                    }
                    if (kind == "video" || kind == "audio") {
                        projection.add(MediaStore.Audio.AudioColumns.DURATION)
                    }

                    try {
                        val cursor = try {
                            contentResolver.query(
                                uri,
                                projection.toTypedArray(),
                                null,
                                null,
                                "${MediaStore.MediaColumns.DATE_MODIFIED} DESC"
                            )
                        } catch (_: Exception) {
                            contentResolver.query(uri, null, null, null, null)
                        }
                        cursor?.use { c ->
                            val idCol = c.getColumnIndex(MediaStore.MediaColumns._ID)
                            if (idCol < 0) return@use
                            val nameCol = c.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
                            val mimeCol = c.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
                            val sizeCol = c.getColumnIndex(MediaStore.MediaColumns.SIZE)
                            val dateModCol = c.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED)
                            val dateAddCol = c.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED)
                            val wCol = c.getColumnIndex(MediaStore.MediaColumns.WIDTH)
                            val hCol = c.getColumnIndex(MediaStore.MediaColumns.HEIGHT)
                            val bucketCol = c.getColumnIndex(MediaStore.MediaColumns.BUCKET_DISPLAY_NAME)
                            val durCol = c.getColumnIndex(MediaStore.Audio.AudioColumns.DURATION)

                            var count = 0
                            while (c.moveToNext() && count < maxForKind) {
                                try {
                                    val id = c.getLong(idCol)
                                    val name = if (nameCol >= 0) c.getString(nameCol) else null
                                    val safeName = name?.takeIf { it.isNotBlank() } ?: "media_$id"
                                    val mime = if (mimeCol >= 0) c.getString(mimeCol) else null
                                    val defaultMime = when (kind) {
                                        "video" -> "video/mp4"
                                        "audio" -> "audio/mpeg"
                                        else -> "image/jpeg"
                                    }
                                    val size = if (sizeCol >= 0) c.getLong(sizeCol) else 0L
                                    val dateMod = if (dateModCol >= 0) c.getLong(dateModCol) else 0L
                                    val dateAdd = if (dateAddCol >= 0) c.getLong(dateAddCol) else 0L
                                    val dateSec = when {
                                        dateMod > 0L -> dateMod
                                        dateAdd > 0L -> dateAdd
                                        else -> System.currentTimeMillis() / 1000L
                                    }
                                    val width = if (wCol >= 0) c.getInt(wCol).let { if (it > 0) it else 1080 } else 1000
                                    val height = if (hCol >= 0) c.getInt(hCol).let { if (it > 0) it else 1440 } else 1000
                                    val bucket = if (bucketCol >= 0) {
                                        c.getString(bucketCol)?.takeIf { it.isNotBlank() }
                                    } else {
                                        null
                                    } ?: if (kind == "audio") "Audio" else "Phone Gallery"
                                    val durationMs = if (durCol >= 0) c.getLong(durCol) else 0L
                                    val defaultExt = when (kind) {
                                        "video" -> "mp4"
                                        "audio" -> "mp3"
                                        else -> "jpg"
                                    }

                                    val mediaType = if (kind == "image") "photo" else kind
                                    val obj = JSONObject().apply {
                                        put("id", "device_${kind}_$id")
                                        put("title", safeName.substringBeforeLast('.').ifBlank { safeName })
                                        put("type", mediaType)
                                        put("src", "https://appassets.androidplatform.net/device-media/file/$kind/$id")
                                        if (kind != "audio") {
                                            put("thumbnailSrc", "https://appassets.androidplatform.net/device-media/thumb/$kind/$id")
                                        }
                                        put("mimeType", mime ?: defaultMime)
                                        put("fileExtension", safeName.substringAfterLast('.', defaultExt).lowercase())
                                        put("width", width)
                                        put("height", height)
                                        if ((kind == "video" || kind == "audio") && durationMs > 0) {
                                            put("durationSec", max(1, (durationMs / 1000L).toInt()))
                                        }
                                        put("sizeBytes", max(0L, size))
                                        put("bucketName", bucket)
                                        put("createdAt", dateSec * 1000L)
                                    }
                                    items.add(dateSec to obj)
                                    count++
                                } catch (_: Exception) {
                                    // Skip malformed MediaStore row without aborting whole gallery
                                }
                            }
                        }
                    } catch (_: Exception) {
                        // Skip inaccessible store
                    }
                }

                if (hasMediaReadPermission()) {
                    queryMediaStore("image", min(safeLimit, 350))
                    queryMediaStore("video", min(safeLimit, 150))
                }
                if (hasAudioReadPermission()) {
                    queryMediaStore("audio", 50)
                }

                val sorted = items.sortedByDescending { it.first }.take(safeLimit)
                val jsonArray = JSONArray()
                sorted.forEach { jsonArray.put(it.second) }
                val payload = jsonArray.toString()
                    .replace("\u2028", "\\u2028")
                    .replace("\u2029", "\\u2029")

                webView.post {
                    webView.evaluateJavascript(
                        "window.__onKromaDeviceMedia && window.__onKromaDeviceMedia(${JSONObject.quote(requestId)}, ${JSONObject.quote(payload)});",
                        null
                    )
                }
            }
        }

        @JavascriptInterface
        fun saveFileBase64(base64Data: String, fileName: String, mimeType: String): String {
            return try {
                val bytes = decodeBase64Payload(base64Data)
                saveDecodedBytes(bytes, fileName, mimeType)
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Failed to decode file")
                }.toString()
            }
        }

        @JavascriptInterface
        fun shareFileBase64(base64Data: String, fileName: String, mimeType: String, title: String): Boolean {
            return try {
                val bytes = decodeBase64Payload(base64Data)
                val safeName = sanitizeFileName(fileName)
                val shareDir = File(cacheDir, "shared")
                if (!shareDir.exists()) shareDir.mkdirs()
                val outFile = File(shareDir, safeName)
                FileOutputStream(outFile).use { it.write(bytes) }

                val contentUri = FileProvider.getUriForFile(
                    this@MainActivity,
                    "${packageName}.fileprovider",
                    outFile
                )

                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = mimeType.ifBlank { "*/*" }
                    putExtra(Intent.EXTRA_STREAM, contentUri)
                    putExtra(Intent.EXTRA_SUBJECT, title)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }

                runOnUiThread {
                    startActivity(Intent.createChooser(shareIntent, title.ifBlank { "Share Media" }))
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun detectFacesAsync(requestId: String, base64Jpeg: String) {
            backgroundExecutor.execute {
                try {
                    val bytes = decodeBase64Payload(base64Jpeg)
                    val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                        ?: throw IllegalArgumentException("Could not decode image bitmap")

                    val imgW = bitmap.width.toFloat().coerceAtLeast(1f)
                    val imgH = bitmap.height.toFloat().coerceAtLeast(1f)
                    val image = InputImage.fromBitmap(bitmap, 0)

                    val options = FaceDetectorOptions.Builder()
                        .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                        .setContourMode(FaceDetectorOptions.CONTOUR_MODE_ALL)
                        .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
                        .setMinFaceSize(0.08f)
                        .build()

                    val detector = FaceDetection.getClient(options)
                    detector.process(image)
                        .addOnSuccessListener { faces ->
                            val resultJson = buildFacesResponseJson(faces, imgW, imgH)
                            bitmap.recycle()
                            detector.close()
                            webView.post {
                                webView.evaluateJavascript(
                                    "window.__onKromaAndroidFaces && window.__onKromaAndroidFaces(${JSONObject.quote(requestId)}, ${JSONObject.quote(resultJson)});",
                                    null
                                )
                            }
                        }
                        .addOnFailureListener { err ->
                            bitmap.recycle()
                            detector.close()
                            val errJson = JSONObject().apply {
                                put("error", err.message ?: "ML Kit face detection failed")
                            }.toString()
                            webView.post {
                                webView.evaluateJavascript(
                                    "window.__onKromaAndroidFaces && window.__onKromaAndroidFaces(${JSONObject.quote(requestId)}, ${JSONObject.quote(errJson)});",
                                    null
                                )
                            }
                        }
                } catch (e: Exception) {
                    val errJson = JSONObject().apply {
                        put("error", e.message ?: "Face detection error")
                    }.toString()
                    webView.post {
                        webView.evaluateJavascript(
                            "window.__onKromaAndroidFaces && window.__onKromaAndroidFaces(${JSONObject.quote(requestId)}, ${JSONObject.quote(errJson)});",
                            null
                        )
                    }
                }
            }
        }
    }

    private fun buildFacesResponseJson(faces: List<Face>, imgW: Float, imgH: Float): String {
        val facesArray = JSONArray()

        faces.forEachIndexed { idx, face ->
            val box = face.boundingBox
            val nx = ((box.left / imgW) * 1000f).roundToInt().coerceIn(0, 990)
            val ny = ((box.top / imgH) * 1000f).roundToInt().coerceIn(0, 990)
            val nw = ((box.width() / imgW) * 1000f).roundToInt().coerceIn(20, 1000 - nx)
            val nh = ((box.height() / imgH) * 1000f).roundToInt().coerceIn(20, 1000 - ny)

            val yawDeg = (-face.headEulerAngleY).roundToInt().coerceIn(-90, 90)
            val pitchDeg = face.headEulerAngleX.roundToInt().coerceIn(-45, 45)
            val rollDeg = face.headEulerAngleZ.roundToInt().coerceIn(-45, 45)

            val angleCategory = when {
                pitchDeg >= 18 -> "High Angle"
                pitchDeg <= -18 -> "Low Angle"
                yawDeg <= -48 -> "Profile Left"
                yawDeg < -14 -> "Three-Quarter Left"
                yawDeg >= 48 -> "Profile Right"
                yawDeg > 14 -> "Three-Quarter Right"
                else -> "Front"
            }

            val rawContour = face.getContour(FaceContour.FACE)?.points
            val faceMaskArray = JSONArray()
            val headArray = JSONArray()

            if (rawContour != null && rawContour.size >= 8) {
                val step = max(1, rawContour.size / 20)
                val sampled = rawContour.filterIndexed { i, _ -> i % step == 0 }
                val cx = nx + nw / 2f
                val cy = ny + nh / 2f

                sampled.forEach { pt ->
                    val px = ((pt.x / imgW) * 1000f).roundToInt().coerceIn(2, 998)
                    val py = ((pt.y / imgH) * 1000f).roundToInt().coerceIn(2, 998)
                    faceMaskArray.put(JSONObject().apply {
                        put("x", px)
                        put("y", py)
                    })

                    // Expand slightly upward & outward for full head + hair contour option
                    val dx = px - cx
                    val dy = py - cy
                    val hx = (cx + dx * 1.15f).roundToInt().coerceIn(2, 998)
                    val hy = (cy + dy * if (dy < 0) 1.32f else 1.05f).roundToInt().coerceIn(2, 998)
                    headArray.put(JSONObject().apply {
                        put("x", hx)
                        put("y", hy)
                    })
                }
            }

            facesArray.put(JSONObject().apply {
                put("suggestedName", "Subject ${idx + 1}")
                put("descriptorSummary", "On-device face · $angleCategory")
                put("angleCategory", angleCategory)
                put("yawDeg", yawDeg)
                put("pitchDeg", pitchDeg)
                put("rollDeg", rollDeg)
                put("confidence", 95)
                put("boundingBox", JSONObject().apply {
                    put("x", nx)
                    put("y", ny)
                    put("width", nw)
                    put("height", nh)
                })
                put("faceCenter", JSONObject().apply {
                    put("x", min(999, nx + nw / 2))
                    put("y", min(999, ny + nh / 2))
                })
                if (faceMaskArray.length() >= 6) {
                    put("faceMaskContour", faceMaskArray)
                    put("headContour", headArray)
                }
            })
        }

        return JSONObject().apply {
            put("sceneTags", JSONArray().apply {
                put("portrait")
                put("on-device")
            })
            put("faces", facesArray)
        }.toString()
    }
}
