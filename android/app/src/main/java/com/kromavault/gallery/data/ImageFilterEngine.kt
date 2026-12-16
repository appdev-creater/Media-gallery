package com.kromavault.gallery.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.media.ExifInterface
import android.net.Uri
import kotlin.math.max
import kotlin.math.min

object ImageFilterEngine {

    fun presetDefaults(presetId: FilterPresetId): MediaEdits = when (presetId) {
        FilterPresetId.ORIGINAL -> MediaEdits(presetId = presetId)
        FilterPresetId.VIVID -> MediaEdits(
            presetId = presetId,
            brightness = 6f,
            contrast = 18f,
            saturation = 28f,
            warmth = 8f,
            vignette = 8f
        )
        FilterPresetId.MATTE -> MediaEdits(
            presetId = presetId,
            brightness = 8f,
            contrast = -12f,
            saturation = -16f,
            warmth = 12f,
            vignette = 22f
        )
        FilterPresetId.MONOCHROME -> MediaEdits(
            presetId = presetId,
            brightness = 2f,
            contrast = 22f,
            saturation = -100f,
            vignette = 18f
        )
        FilterPresetId.AMBER35 -> MediaEdits(
            presetId = presetId,
            brightness = 4f,
            contrast = 12f,
            saturation = 8f,
            warmth = 36f,
            vignette = 26f
        )
        FilterPresetId.COOL_SLATE -> MediaEdits(
            presetId = presetId,
            brightness = 0f,
            contrast = 14f,
            saturation = -18f,
            warmth = -32f,
            vignette = 15f
        )
        FilterPresetId.CINE_TEAL -> MediaEdits(
            presetId = presetId,
            brightness = -2f,
            contrast = 24f,
            saturation = 12f,
            warmth = -18f,
            vignette = 30f
        )
        FilterPresetId.NOIR -> MediaEdits(
            presetId = presetId,
            brightness = -6f,
            contrast = 42f,
            saturation = -100f,
            vignette = 42f
        )
    }

    fun buildAndroidColorMatrix(edits: MediaEdits, intensity: Float = 1f): ColorMatrix {
        val factor = intensity.coerceIn(0f, 1f)
        val cm = ColorMatrix()

        // Saturation
        val sat = (1f + (edits.saturation / 100f) * factor).coerceIn(0f, 2.2f)
        val satMatrix = ColorMatrix().apply { setSaturation(sat) }
        cm.postConcat(satMatrix)

        // Contrast + Brightness + Warmth
        val contrast = (1f + (edits.contrast / 100f) * 0.85f * factor).coerceIn(0.25f, 2.2f)
        val translate = ((1f - contrast) * 128f) + (edits.brightness * 1.1f * factor)
        val warmShift = edits.warmth * 0.45f * factor

        val adjustMatrix = ColorMatrix(
            floatArrayOf(
                contrast, 0f, 0f, 0f, translate + warmShift,
                0f, contrast, 0f, 0f, translate + warmShift * 0.15f,
                0f, 0f, contrast, 0f, translate - warmShift,
                0f, 0f, 0f, 1f, 0f
            )
        )
        cm.postConcat(adjustMatrix)
        return cm
    }

    fun buildComposeColorMatrix(
        edits: MediaEdits,
        intensity: Float = 1f
    ): androidx.compose.ui.graphics.ColorMatrix {
        return androidx.compose.ui.graphics.ColorMatrix(buildAndroidColorMatrix(edits, intensity).array)
    }

    fun loadDecodedBitmap(
        context: Context,
        uriString: String,
        maxDimension: Int = 1800
    ): Bitmap? {
        return try {
            val uri = Uri.parse(uriString)
            val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, boundsOpts)
            }
            val srcW = boundsOpts.outWidth
            val srcH = boundsOpts.outHeight
            if (srcW <= 0 || srcH <= 0) return null

            var inSampleSize = 1
            while (max(srcW / inSampleSize, srcH / inSampleSize) > maxDimension) {
                inSampleSize *= 2
            }

            val orientation = try {
                context.contentResolver.openInputStream(uri)?.use { exifStream ->
                    ExifInterface(exifStream).getAttributeInt(
                        ExifInterface.TAG_ORIENTATION,
                        ExifInterface.ORIENTATION_NORMAL
                    )
                } ?: ExifInterface.ORIENTATION_NORMAL
            } catch (_: Throwable) {
                ExifInterface.ORIENTATION_NORMAL
            }

            val decodeOpts = BitmapFactory.Options().apply {
                this.inSampleSize = inSampleSize
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            val raw = context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, decodeOpts)
            } ?: return null

            applyExifOrientation(raw, orientation)
        } catch (_: Throwable) {
            null
        }
    }

    private fun applyExifOrientation(bitmap: Bitmap, orientation: Int): Bitmap {
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.setScale(-1f, 1f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.setRotate(180f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.setScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> {
                matrix.setRotate(90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.setRotate(90f)
            ExifInterface.ORIENTATION_TRANSVERSE -> {
                matrix.setRotate(-90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.setRotate(270f)
            else -> return bitmap
        }
        return try {
            val rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            if (rotated !== bitmap) bitmap.recycle()
            rotated
        } catch (_: Throwable) {
            bitmap
        }
    }

    fun renderEditedBitmap(
        source: Bitmap,
        edits: MediaEdits,
        intensity: Float = 1f
    ): Bitmap {
        val rot = ((edits.rotationDeg % 360) + 360) % 360
        val rotatedW = if (rot == 90 || rot == 270) source.height else source.width
        val rotatedH = if (rot == 90 || rot == 270) source.width else source.height

        val out = Bitmap.createBitmap(
            max(1, rotatedW),
            max(1, rotatedH),
            Bitmap.Config.ARGB_8888
        )
        val canvas = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            colorFilter = ColorMatrixColorFilter(buildAndroidColorMatrix(edits, intensity))
        }

        val matrix = Matrix().apply {
            postTranslate(-source.width / 2f, -source.height / 2f)
            if (edits.flipHorizontal) {
                postScale(-1f, 1f)
            }
            if (rot != 0) {
                postRotate(rot.toFloat())
            }
            postTranslate(rotatedW / 2f, rotatedH / 2f)
        }
        canvas.drawBitmap(source, matrix, paint)

        val vig = (edits.vignette * intensity).coerceIn(0f, 100f)
        if (vig > 1f) {
            val radius = max(rotatedW, rotatedH) * 0.72f
            val alpha = ((vig / 100f) * 195).toInt().coerceIn(0, 210)
            val vigPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = RadialGradient(
                    rotatedW / 2f,
                    rotatedH / 2f,
                    max(1f, radius),
                    intArrayOf(Color.TRANSPARENT, Color.TRANSPARENT, Color.argb(alpha, 0, 0, 0)),
                    floatArrayOf(0f, 0.55f, 1f),
                    Shader.TileMode.CLAMP
                )
            }
            canvas.drawRect(0f, 0f, rotatedW.toFloat(), rotatedH.toFloat(), vigPaint)
        }
        return out
    }
}
