package com.kromavault.gallery.data

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Looper
import android.provider.MediaStore
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

object MediaExportHelper {

    fun sanitizeFileName(raw: String): String {
        val cleaned = raw.trim().replace(Regex("[\\\\/:*?\"<>|]+"), "_")
        return cleaned.ifBlank { "kroma_file_${System.currentTimeMillis()}" }
    }

    fun saveBitmapToDownloads(
        context: Context,
        bitmap: Bitmap,
        fileName: String,
        isPng: Boolean = false
    ): Boolean {
        val bos = ByteArrayOutputStream()
        bitmap.compress(
            if (isPng) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG,
            if (isPng) 100 else 94,
            bos
        )
        val mime = if (isPng) "image/png" else "image/jpeg"
        val ext = if (isPng) ".png" else ".jpg"
        val finalName = if (fileName.endsWith(ext, true)) fileName else "$fileName$ext"
        return saveBytesToDownloads(context, bos.toByteArray(), finalName, mime)
    }

    fun saveFileToDownloads(
        context: Context,
        sourceFile: File,
        fileName: String,
        mimeType: String
    ): Boolean {
        return try {
            val bytes = FileInputStream(sourceFile).use { it.readBytes() }
            saveBytesToDownloads(context, bytes, fileName, mimeType)
        } catch (_: Exception) {
            false
        }
    }

    fun saveVideoFileToGallery(
        context: Context,
        sourceFile: File,
        displayName: String
    ): Uri? {
        val safeName = sanitizeFileName(
            if (displayName.endsWith(".mp4", ignoreCase = true)) displayName else "$displayName.mp4"
        )
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/SmritiNilay")
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                    ?: return null
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(sourceFile).use { it.copyTo(out) }
                }
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                context.contentResolver.update(uri, values, null, null)
                uri
            } else {
                @Suppress("DEPRECATION")
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES),
                    "SmritiNilay"
                )
                if (!dir.exists()) dir.mkdirs()
                val outFile = File(dir, safeName)
                FileInputStream(sourceFile).use { input ->
                    FileOutputStream(outFile).use { output -> input.copyTo(output) }
                }
                Uri.fromFile(outFile)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun writeBytesToDownloads(
        context: Context,
        bytes: ByteArray,
        fileName: String,
        mimeType: String,
        subfolder: String? = null
    ): Boolean {
        val safeName = sanitizeFileName(fileName)
        val safeSubfolder = subfolder?.let { sanitizeFileName(it) }?.takeIf { it.isNotBlank() }
        val relativeDir = if (safeSubfolder != null) {
            "${Environment.DIRECTORY_DOWNLOADS}/SmritiNilay/$safeSubfolder"
        } else {
            "${Environment.DIRECTORY_DOWNLOADS}/SmritiNilay"
        }
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relativeDir)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return false
                context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                context.contentResolver.update(uri, values, null, null)
            } else {
                @Suppress("DEPRECATION")
                val baseDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "SmritiNilay"
                )
                val dir = if (safeSubfolder != null) File(baseDir, safeSubfolder) else baseDir
                if (!dir.exists() && !dir.mkdirs()) return false
                FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun saveBytesToDownloads(
        context: Context,
        bytes: ByteArray,
        fileName: String,
        mimeType: String,
        subfolder: String? = null,
        showToast: Boolean = true
    ): Boolean {
        val safeName = sanitizeFileName(fileName)
        val safeSubfolder = subfolder?.let { sanitizeFileName(it) }?.takeIf { it.isNotBlank() }
        val ok = writeBytesToDownloads(context, bytes, safeName, mimeType, safeSubfolder)
        if (ok && showToast && Looper.myLooper() == Looper.getMainLooper()) {
            val pathLabel = if (safeSubfolder != null) {
                "Downloads/SmritiNilay/$safeSubfolder/$safeName"
            } else {
                "Downloads/SmritiNilay/$safeName"
            }
            Toast.makeText(context, "Saved to $pathLabel", Toast.LENGTH_SHORT).show()
        }
        return ok
    }

    fun saveMediaItemsToDownloads(context: Context, items: List<MediaItem>): Int {
        var count = 0
        items.forEach { item ->
            val ext = item.fileExtension.ifBlank { "bin" }
            val name = "${item.title}.$ext"
            try {
                if (item.kind == MediaKind.PHOTO && !item.edits.isDefault) {
                    val bmp = ImageFilterEngine.loadDecodedBitmap(context, item.uriString, 2200)
                    if (bmp != null) {
                        val edited = ImageFilterEngine.renderEditedBitmap(bmp, item.edits)
                        if (saveBitmapToDownloads(context, edited, item.title, isPng = false)) count++
                        edited.recycle()
                        bmp.recycle()
                        return@forEach
                    }
                }
                val bytes = readItemBytes(context, item) ?: return@forEach
                if (saveBytesToDownloads(context, bytes, name, item.mimeType)) count++
            } catch (_: Exception) {
                // Continue batch
            }
        }
        return count
    }

    fun exportMediaZipToDownloads(
        context: Context,
        items: List<MediaItem>,
        zipName: String = "SmritiNilay_Selection_${System.currentTimeMillis()}.zip"
    ): Boolean {
        if (items.isEmpty()) return false
        return try {
            val bos = ByteArrayOutputStream()
            ZipOutputStream(bos).use { zos ->
                val usedNames = HashSet<String>()
                items.forEachIndexed { idx, item ->
                    val bytes = readItemBytes(context, item) ?: return@forEachIndexed
                    val base = sanitizeFileName(item.title)
                    val ext = item.fileExtension.ifBlank { "bin" }
                    var entryName = "$base.$ext"
                    if (!usedNames.add(entryName)) {
                        entryName = "${base}_${idx + 1}.$ext"
                        usedNames.add(entryName)
                    }
                    zos.putNextEntry(ZipEntry(entryName))
                    zos.write(bytes)
                    zos.closeEntry()
                }
            }
            saveBytesToDownloads(context, bos.toByteArray(), zipName, "application/zip")
        } catch (_: Exception) {
            false
        }
    }

    fun exportFaceAnglesZip(
        context: Context,
        profiles: List<FaceProfile>,
        angles: List<FaceAngleRecord>,
        zipName: String,
        showToast: Boolean = true
    ): Boolean {
        if (angles.isEmpty()) return false
        val profileMap = profiles.associateBy { it.id }
        return try {
            var written = 0
            val bos = ByteArrayOutputStream()
            ZipOutputStream(bos).use { zos ->
                val used = HashSet<String>()
                angles.forEachIndexed { idx, rec ->
                    val file = File(rec.cutoutFilePath)
                    if (!file.exists()) return@forEachIndexed
                    val bytes = runCatching { file.readBytes() }.getOrNull() ?: return@forEachIndexed
                    val profName = sanitizeFileName(profileMap[rec.profileId]?.name ?: "Person")
                    val angleSlug = sanitizeFileName(rec.angleCategory.replace(" ", "_"))
                    var entry = "$profName/${angleSlug}_${idx + 1}.png"
                    if (!used.add(entry)) {
                        entry = "$profName/${angleSlug}_${rec.id}.png"
                        used.add(entry)
                    }
                    zos.putNextEntry(ZipEntry(entry))
                    zos.write(bytes)
                    zos.closeEntry()
                    written++
                }
            }
            if (written == 0) return false
            saveBytesToDownloads(
                context = context,
                bytes = bos.toByteArray(),
                fileName = zipName,
                mimeType = "application/zip",
                showToast = showToast
            )
        } catch (_: Exception) {
            false
        }
    }

    fun exportFaceAnglesToFolder(
        context: Context,
        profile: FaceProfile,
        angles: List<FaceAngleRecord>,
        folderName: String = "${sanitizeFileName(profile.name)}_masks"
    ): Int {
        if (angles.isEmpty()) return 0
        val safeFolder = sanitizeFileName(folderName)
        val used = HashSet<String>()
        var savedCount = 0
        angles.forEachIndexed { idx, rec ->
            val file = File(rec.cutoutFilePath)
            if (!file.exists()) return@forEachIndexed
            val bytes = runCatching { file.readBytes() }.getOrNull() ?: return@forEachIndexed
            val angleSlug = sanitizeFileName(rec.angleCategory.replace(" ", "_"))
            var entryName = "${angleSlug}_${idx + 1}.png"
            if (!used.add(entryName)) {
                entryName = "${angleSlug}_${rec.id}.png"
                used.add(entryName)
            }
            if (writeBytesToDownloads(context, bytes, entryName, "image/png", safeFolder)) {
                savedCount++
            }
        }
        return savedCount
    }

    fun shareMediaItems(context: Context, items: List<MediaItem>) {
        if (items.isEmpty()) return
        val shareDir = File(context.cacheDir, "shared")
        if (!shareDir.exists()) shareDir.mkdirs()

        val uris = ArrayList<Uri>()
        items.forEachIndexed { idx, item ->
            val file = File(shareDir, "${sanitizeFileName(item.title)}_${idx}.${item.fileExtension.ifBlank { "jpg" }}")
            try {
                if (item.kind == MediaKind.PHOTO && !item.edits.isDefault) {
                    val bmp = ImageFilterEngine.loadDecodedBitmap(context, item.uriString, 2000)
                    if (bmp != null) {
                        val edited = ImageFilterEngine.renderEditedBitmap(bmp, item.edits)
                        FileOutputStream(file).use { edited.compress(Bitmap.CompressFormat.JPEG, 94, it) }
                        edited.recycle()
                        bmp.recycle()
                        uris += FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                        return@forEachIndexed
                    }
                }
                val bytes = readItemBytes(context, item) ?: return@forEachIndexed
                FileOutputStream(file).use { it.write(bytes) }
                uris += FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            } catch (_: Exception) {
                // Skip unreadable
            }
        }

        if (uris.isEmpty()) {
            Toast.makeText(context, "Unable to prepare files for sharing", Toast.LENGTH_SHORT).show()
            return
        }

        val intent = if (uris.size == 1) {
            Intent(Intent.ACTION_SEND).apply {
                type = items.first().mimeType.ifBlank { "*/*" }
                putExtra(Intent.EXTRA_STREAM, uris.first())
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        } else {
            Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                type = "*/*"
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        }
        context.startActivity(Intent.createChooser(intent, "Share via"))
    }

    fun shareSingleFile(context: Context, file: File, mimeType: String, title: String) {
        val shareUri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, shareUri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, title))
    }

    private fun readItemBytes(context: Context, item: MediaItem): ByteArray? {
        if (item.localFilePath != null) {
            val f = File(item.localFilePath)
            if (f.exists()) return f.readBytes()
        }
        return context.contentResolver.openInputStream(Uri.parse(item.uriString))?.use { it.readBytes() }
    }

    fun openSetAsWallpaper(context: Context, item: MediaItem) {
        try {
            val uri = Uri.parse(item.uriString)
            val intent = Intent(Intent.ACTION_ATTACH_DATA).apply {
                addCategory(Intent.CATEGORY_DEFAULT)
                setDataAndType(uri, "image/*")
                putExtra("mimeType", "image/*")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(Intent.createChooser(intent, "Set Photo As").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            })
        } catch (_: Exception) {
            Toast.makeText(context, "Could not open wallpaper picker", Toast.LENGTH_SHORT).show()
        }
    }
}
