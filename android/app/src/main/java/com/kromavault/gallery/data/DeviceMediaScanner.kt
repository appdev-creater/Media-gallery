package com.kromavault.gallery.data

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import java.io.File
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

data class MediaPermissionStatus(
    val hasFullVisual: Boolean,
    val hasLimitedVisual: Boolean,
    val hasAudio: Boolean
) {
    val hasAnyVisual: Boolean get() = hasFullVisual || hasLimitedVisual
}

object DeviceMediaScanner {

    fun requiredVisualPermissions(): Array<String> {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_AUDIO
            )
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> arrayOf(
                Manifest.permission.READ_EXTERNAL_STORAGE
            )
            else -> arrayOf(
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            )
        }
    }

    fun getPermissionStatus(context: Context): MediaPermissionStatus {
        val fullVisual = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_MEDIA_IMAGES
            ) == PackageManager.PERMISSION_GRANTED ||
                ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.READ_MEDIA_VIDEO
                ) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ) == PackageManager.PERMISSION_GRANTED
        }

        val limitedVisual = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && !fullVisual) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            false
        }

        val hasAudio = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_MEDIA_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ) == PackageManager.PERMISSION_GRANTED
        }

        return MediaPermissionStatus(
            hasFullVisual = fullVisual,
            hasLimitedVisual = limitedVisual,
            hasAudio = hasAudio
        )
    }

    fun scanDeviceMedia(context: Context, limit: Int = 800): List<MediaItem> {
        val status = getPermissionStatus(context)
        val results = mutableListOf<MediaItem>()

        if (status.hasAnyVisual) {
            results += queryStoreKind(context, MediaKind.PHOTO, min(limit, 500))
            results += queryStoreKind(context, MediaKind.VIDEO, min(limit, 200))
        }
        if (status.hasAudio) {
            results += queryStoreKind(context, MediaKind.AUDIO, 120)
        }

        // Also include app-saved local Reel exports that might still be indexing
        try {
            val reelDir = File(context.filesDir, "exports")
            if (reelDir.exists()) {
                val existingNames = results.mapTo(HashSet()) { it.title }
                reelDir.listFiles()?.filter { it.extension.equals("mp4", ignoreCase = true) }?.forEach { file ->
                    val baseTitle = file.nameWithoutExtension
                    if (!existingNames.contains(baseTitle)) {
                        results += MediaItem(
                            id = "local_reel_${file.name}",
                            mediaStoreId = -1L,
                            uriString = android.net.Uri.fromFile(file).toString(),
                            title = baseTitle,
                            kind = MediaKind.VIDEO,
                            mimeType = "video/mp4",
                            fileExtension = "mp4",
                            width = 720,
                            height = 1280,
                            durationSec = 10,
                            sizeBytes = file.length(),
                            bucketName = "Kroma Reels",
                            createdAtMs = file.lastModified(),
                            localFilePath = file.absolutePath
                        )
                    }
                }
            }
        } catch (_: Throwable) {
            // Skip inaccessible local exports directory
        }

        return results
            .distinctBy { it.id }
            .sortedByDescending { it.createdAtMs }
            .take(limit)
    }

    private fun queryStoreKind(
        context: Context,
        kind: MediaKind,
        maxCount: Int
    ): List<MediaItem> {
        val resolver = context.contentResolver
        val baseUri = when (kind) {
            MediaKind.PHOTO -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            MediaKind.VIDEO -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            MediaKind.AUDIO -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        }

        val projection = mutableListOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_MODIFIED,
            MediaStore.MediaColumns.DATE_ADDED
        )
        if (kind != MediaKind.AUDIO) {
            projection += MediaStore.MediaColumns.WIDTH
            projection += MediaStore.MediaColumns.HEIGHT
            projection += MediaStore.MediaColumns.BUCKET_DISPLAY_NAME
        }
        if (kind == MediaKind.VIDEO || kind == MediaKind.AUDIO) {
            projection += MediaStore.Audio.AudioColumns.DURATION
        }

        val list = mutableListOf<MediaItem>()
        try {
            val cursor = try {
                resolver.query(
                    baseUri,
                    projection.toTypedArray(),
                    null,
                    null,
                    "${MediaStore.MediaColumns.DATE_MODIFIED} DESC"
                )
            } catch (_: Exception) {
                resolver.query(baseUri, null, null, null, null)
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
                while (c.moveToNext() && count < maxCount) {
                    try {
                        val id = c.getLong(idCol)
                        val rawName = if (nameCol >= 0) c.getString(nameCol) else null
                        val safeName = rawName?.takeIf { it.isNotBlank() } ?: "media_$id"
                        val defaultMime = when (kind) {
                            MediaKind.PHOTO -> "image/jpeg"
                            MediaKind.VIDEO -> "video/mp4"
                            MediaKind.AUDIO -> "audio/mpeg"
                        }
                        val mime = (if (mimeCol >= 0) c.getString(mimeCol) else null) ?: defaultMime
                        val size = if (sizeCol >= 0) max(0L, c.getLong(sizeCol)) else 0L
                        val dMod = if (dateModCol >= 0) c.getLong(dateModCol) else 0L
                        val dAdd = if (dateAddCol >= 0) c.getLong(dateAddCol) else 0L
                        val dateSec = when {
                            dMod > 0L -> dMod
                            dAdd > 0L -> dAdd
                            else -> System.currentTimeMillis() / 1000L
                        }
                        val width = if (wCol >= 0) c.getInt(wCol).let { if (it > 0) it else 1080 } else 1080
                        val height = if (hCol >= 0) c.getInt(hCol).let { if (it > 0) it else 1440 } else 1080
                        val bucket = (if (bucketCol >= 0) c.getString(bucketCol) else null)
                            ?.takeIf { it.isNotBlank() }
                            ?: if (kind == MediaKind.AUDIO) "Audio" else "Phone Gallery"
                        val durationMs = if (durCol >= 0) c.getLong(durCol) else 0L
                        val defaultExt = when (kind) {
                            MediaKind.PHOTO -> "jpg"
                            MediaKind.VIDEO -> "mp4"
                            MediaKind.AUDIO -> "mp3"
                        }
                        val itemUri = ContentUris.withAppendedId(baseUri, id)
                        val prefix = when (kind) {
                            MediaKind.PHOTO -> "image"
                            MediaKind.VIDEO -> "video"
                            MediaKind.AUDIO -> "audio"
                        }

                        list += MediaItem(
                            id = "device_${prefix}_$id",
                            mediaStoreId = id,
                            uriString = itemUri.toString(),
                            title = safeName.substringBeforeLast('.').ifBlank { safeName },
                            kind = kind,
                            mimeType = mime,
                            fileExtension = safeName.substringAfterLast('.', defaultExt).lowercase(),
                            width = width,
                            height = height,
                            durationSec = if (durationMs > 0) max(1, (durationMs / 1000L).toInt()) else 0,
                            sizeBytes = size,
                            bucketName = bucket,
                            createdAtMs = dateSec * 1000L
                        )
                        count++
                    } catch (_: Throwable) {
                        // Skip malformed MediaStore entry
                    }
                }
            }
        } catch (_: Throwable) {
            // Skip inaccessible store
        }
        return list
    }

    /**
     * On-device "Best Shots" scorer for Short Video Reel creation:
     * Combines favorites, detected faces, crisp contrast/sharpness, short clip friendliness, and recency.
     */
    fun pickBestShots(
        context: Context,
        candidates: List<MediaItem>,
        targetCount: Int = 8
    ): List<MediaItem> {
        val visualCandidates = candidates.filter {
            !it.isVaulted && (it.kind == MediaKind.PHOTO || it.kind == MediaKind.VIDEO)
        }
        if (visualCandidates.size <= targetCount) {
            return visualCandidates.sortedBy { it.createdAtMs }
        }

        val newestMs = visualCandidates.maxOf { it.createdAtMs }
        val scored = visualCandidates.take(60).map { item ->
            var score = 0f
            if (item.isFavorite) score += 45f
            if (item.detectedFaces.isNotEmpty()) score += 28f + min(12f, item.detectedFaces.size * 4f)
            if (item.kind == MediaKind.VIDEO && item.durationSec in 2..25) score += 16f
            if (item.kind == MediaKind.PHOTO) score += 10f

            val mp = (item.width.toLong() * item.height.toLong()) / 1_000_000f
            score += min(14f, mp * 2.5f)

            val daysOld = max(0f, (newestMs - item.createdAtMs) / (1000f * 60f * 60f * 24f))
            score += max(0f, 18f - daysOld * 0.4f)

            // Fast thumbnail edge/contrast check for photos
            if (item.kind == MediaKind.PHOTO) {
                score += quickSharpnessScore(context, item)
            }
            item to score
        }

        return scored
            .sortedByDescending { it.second }
            .take(targetCount)
            .map { it.first }
            .sortedBy { it.createdAtMs }
    }

    private fun quickSharpnessScore(context: Context, item: MediaItem): Float {
        return try {
            val bmp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && item.mediaStoreId > 0) {
                context.contentResolver.loadThumbnail(
                    android.net.Uri.parse(item.uriString),
                    android.util.Size(96, 96),
                    null
                )
            } else {
                val opts = BitmapFactory.Options().apply { inSampleSize = 16 }
                context.contentResolver.openInputStream(android.net.Uri.parse(item.uriString))?.use {
                    BitmapFactory.decodeStream(it, null, opts)
                }
            } ?: return 0f

            val scaledRaw = Bitmap.createScaledBitmap(bmp, 48, 48, true)
            if (scaledRaw !== bmp && !bmp.isRecycled) bmp.recycle()
            val scaled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                scaledRaw.config == Bitmap.Config.HARDWARE
            ) {
                val copy = scaledRaw.copy(Bitmap.Config.ARGB_8888, false)
                if (!scaledRaw.isRecycled) scaledRaw.recycle()
                copy ?: return 0f
            } else {
                scaledRaw
            }
            val pixels = IntArray(48 * 48)
            scaled.getPixels(pixels, 0, 48, 0, 0, 48, 48)
            if (!scaled.isRecycled) scaled.recycle()

            var edgeSum = 0L
            for (y in 0 until 47) {
                for (x in 0 until 47) {
                    val p = pixels[y * 48 + x]
                    val right = pixels[y * 48 + x + 1]
                    val down = pixels[(y + 1) * 48 + x]
                    val lum = ((p shr 16 and 0xff) * 3 + (p shr 8 and 0xff) * 6 + (p and 0xff)) / 10
                    val lumR = ((right shr 16 and 0xff) * 3 + (right shr 8 and 0xff) * 6 + (right and 0xff)) / 10
                    val lumD = ((down shr 16 and 0xff) * 3 + (down shr 8 and 0xff) * 6 + (down and 0xff)) / 10
                    edgeSum += abs(lum - lumR) + abs(lum - lumD)
                }
            }
            val avgEdge = edgeSum.toFloat() / (47f * 47f)
            min(22f, avgEdge * 0.65f)
        } catch (_: Throwable) {
            0f
        }
    }
}
