package com.kromavault.gallery.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import com.google.mlkit.vision.face.Face
import com.google.mlkit.vision.face.FaceContour
import com.google.mlkit.vision.face.FaceLandmark
import org.tensorflow.lite.Interpreter
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.MappedByteBuffer
import java.nio.channels.FileChannel
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.max
import kotlin.math.sqrt

/**
 * On-device deep face recognition embedder using pre-trained VGGFace2 FaceNet-512 (Inception-ResNet-v1).
 * Outputs a 512-dimensional L2-normalized embedding vector directly from an eye-aligned 160x160 face crop.
 */
object FaceNetEmbedder {

    private const val MODEL_ASSET_NAME = "facenet_512.tflite"
    const val INPUT_SIZE = 160
    const val EMBEDDING_DIM = 512

    private val lock = Any()
    @Volatile
    private var interpreter: Interpreter? = null
    @Volatile
    private var loadAttempted = false

    private fun getInterpreter(context: Context): Interpreter? {
        interpreter?.let { return it }
        synchronized(lock) {
            interpreter?.let { return it }
            if (loadAttempted) return null
            loadAttempted = true
            return try {
                val modelBuffer = loadModelBuffer(context.applicationContext)
                try {
                    val opts = Interpreter.Options().apply {
                        setNumThreads(2)
                        setUseXNNPACK(true)
                    }
                    Interpreter(modelBuffer, opts).also { interpreter = it }
                } catch (_: Throwable) {
                    modelBuffer.rewind()
                    val fallbackOpts = Interpreter.Options().apply {
                        setNumThreads(2)
                    }
                    Interpreter(modelBuffer, fallbackOpts).also { interpreter = it }
                }
            } catch (_: Throwable) {
                null
            }
        }
    }

    private fun loadModelBuffer(context: Context): ByteBuffer {
        return try {
            val afd = context.assets.openFd(MODEL_ASSET_NAME)
            afd.use { descriptor ->
                FileInputStream(descriptor.fileDescriptor).channel.use { channel ->
                    val mapped: MappedByteBuffer = channel.map(
                        FileChannel.MapMode.READ_ONLY,
                        descriptor.startOffset,
                        descriptor.declaredLength
                    )
                    mapped
                }
            }
        } catch (_: Throwable) {
            val bytes = context.assets.open(MODEL_ASSET_NAME).use { it.readBytes() }
            ByteBuffer.allocateDirect(bytes.size)
                .order(ByteOrder.nativeOrder())
                .apply {
                    put(bytes)
                    rewind()
                }
        }
    }

    fun getFaceEmbedding(context: Context, fullBitmap: Bitmap, face: Face): List<Float> {
        if (fullBitmap.isRecycled || fullBitmap.width < 16 || fullBitmap.height < 16) return emptyList()
        val interp = getInterpreter(context) ?: return emptyList()

        val aligned = try {
            cropAlignedFaceBitmap(fullBitmap, face)
        } catch (_: Throwable) {
            null
        } ?: return emptyList()

        return try {
            val nPixels = INPUT_SIZE * INPUT_SIZE
            val intPixels = IntArray(nPixels)
            aligned.getPixels(intPixels, 0, INPUT_SIZE, 0, 0, INPUT_SIZE, INPUT_SIZE)

            val rgbFloats = FloatArray(nPixels * 3)
            var sum = 0.0
            var fIdx = 0
            for (i in 0 until nPixels) {
                val px = intPixels[i]
                val r = ((px shr 16) and 0xFF).toFloat()
                val g = ((px shr 8) and 0xFF).toFloat()
                val b = (px and 0xFF).toFloat()
                rgbFloats[fIdx++] = r
                rgbFloats[fIdx++] = g
                rgbFloats[fIdx++] = b
                sum += (r + g + b)
            }

            val totalChannels = rgbFloats.size
            val mean = (sum / totalChannels.toDouble()).toFloat()
            var sqDiffSum = 0.0
            for (i in 0 until totalChannels) {
                val d = rgbFloats[i] - mean
                sqDiffSum += d * d
            }
            val minStd = 1f / sqrt(totalChannels.toFloat())
            val rawStd = sqrt((sqDiffSum / totalChannels.toDouble())).toFloat()
            val std = if (rawStd.isFinite() && rawStd > minStd) rawStd else minStd

            val inputBuffer = ByteBuffer.allocateDirect(totalChannels * 4).order(ByteOrder.nativeOrder())
            for (i in 0 until totalChannels) {
                val v = (rgbFloats[i] - mean) / std
                inputBuffer.putFloat(if (v.isFinite()) v else 0f)
            }
            inputBuffer.rewind()

            val output = Array(1) { FloatArray(EMBEDDING_DIM) }
            synchronized(lock) {
                interp.run(inputBuffer, output)
            }
            l2Normalize(output[0])
        } catch (_: Throwable) {
            emptyList()
        } finally {
            aligned.recycle()
        }
    }

    private fun cropAlignedFaceBitmap(source: Bitmap, face: Face): Bitmap? {
        val box = face.boundingBox
        val boxW = box.width().toFloat()
        val boxH = box.height().toFloat()
        if (boxW < 12f || boxH < 12f) return null

        // Determine eye roll angle from actual eye landmarks (or contours) to level tilted faces
        val leftEyePt = face.getLandmark(FaceLandmark.LEFT_EYE)?.position
            ?: contourCenter(face.getContour(FaceContour.LEFT_EYE)?.points)
        val rightEyePt = face.getLandmark(FaceLandmark.RIGHT_EYE)?.position
            ?: contourCenter(face.getContour(FaceContour.RIGHT_EYE)?.points)

        var rotateDeg = 0f
        if (leftEyePt != null && rightEyePt != null) {
            val dx = leftEyePt.x - rightEyePt.x
            val dy = leftEyePt.y - rightEyePt.y
            if (dx > 4f) {
                val angle = Math.toDegrees(atan2(dy.toDouble(), dx.toDouble())).toFloat()
                if (abs(angle) in 1.5f..42f) {
                    rotateDeg = -angle
                }
            }
        }

        // Tight facial bounding box (~14% margin) matching VGGFace2 Inception-ResNet-v1 training distribution
        val cropCx = box.exactCenterX()
        val cropCy = box.exactCenterY() - boxH * 0.02f
        val cropW = (boxW * 1.24f).coerceAtLeast(16f)
        val cropH = (boxH * 1.24f).coerceAtLeast(16f)

        val matrix = Matrix().apply {
            setTranslate(-cropCx, -cropCy)
            if (rotateDeg != 0f) {
                postRotate(rotateDeg)
            }
            postScale(INPUT_SIZE / cropW, INPUT_SIZE / cropH)
            postTranslate(INPUT_SIZE * 0.5f, INPUT_SIZE * 0.5f)
        }

        val out = Bitmap.createBitmap(INPUT_SIZE, INPUT_SIZE, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        canvas.drawBitmap(source, matrix, paint)
        return out
    }

    private fun contourCenter(pts: List<android.graphics.PointF>?): android.graphics.PointF? {
        if (pts.isNullOrEmpty()) return null
        var sx = 0f
        var sy = 0f
        for (p in pts) {
            sx += p.x
            sy += p.y
        }
        return android.graphics.PointF(sx / pts.size, sy / pts.size)
    }

    private fun l2Normalize(raw: FloatArray): List<Float> {
        var sq = 0.0
        for (v in raw) {
            if (!v.isFinite()) return emptyList()
            sq += v * v
        }
        if (!sq.isFinite() || sq <= 0.0) return emptyList()
        val norm = sqrt(sq).toFloat()
        if (!norm.isFinite() || norm <= 1e-6f) return emptyList()
        val out = ArrayList<Float>(raw.size)
        for (v in raw) {
            val normalized = v / norm
            if (!normalized.isFinite()) return emptyList()
            out.add(normalized)
        }
        return out
    }
}
