package com.kromavault.gallery.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import org.tensorflow.lite.Interpreter
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.MappedByteBuffer
import java.nio.channels.FileChannel
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Offline TFLite runner for a user-uploaded MediaPipe Selfie Multiclass segmentation model
 * (default: selfie_multiclass_256x256.tflite, input [1, 256, 256, 3] float32 RGB in 0..1,
 * output [1, 256, 256, 6] probabilities: 0=background, 1=hair, 2=body-skin, 3=face-skin,
 * 4=clothes, 5=others/accessories).
 *
 * Designed for 100% automatic face/head cutouts without manual brushing, compatible with Android 7+.
 */
object SelfieCutoutSegmenter {

    private const val MIN_MODEL_BYTES = 500_000L
    const val MAX_MODEL_BYTES = 150L * 1024L * 1024L
    private const val NUM_CLASSES = 6

    private val lock = Any()
    @Volatile
    private var cachedPath: String? = null
    @Volatile
    private var cachedLastModified: Long = -1L
    @Volatile
    private var cachedInterpreter: Interpreter? = null
    @Volatile
    private var cachedInputSize: Int = 256
    @Volatile
    private var cachedOutputSize: Int = 256

    fun clearCache() {
        synchronized(lock) {
            runCatching { cachedInterpreter?.close() }
            cachedInterpreter = null
            cachedPath = null
            cachedLastModified = -1L
        }
    }

    /**
     * Verifies a candidate .tflite file can be opened by TFLite and matches the expected
     * selfie multiclass input/output tensor signature.
     */
    fun validateModelFile(file: File, context: Context? = null): Pair<Boolean, String> {
        if (!file.exists() || !file.isFile) {
            return false to "Model file not found"
        }
        val size = file.length()
        if (size < MIN_MODEL_BYTES) {
            return false to "File is too small to be a valid segmentation model"
        }
        val limit = if (context != null) {
            ModelDeviceGuard.maxSafeModelBytes(context, ModelDeviceGuard.Slot.CUTOUT)
        } else {
            MAX_MODEL_BYTES
        }
        if (size > limit) {
            return false to (if (context != null) {
                ModelDeviceGuard.safeSizeMessage(context, ModelDeviceGuard.Slot.CUTOUT)
            } else {
                "Model file exceeds 150 MB limit"
            })
        }
        if (!ModelDeviceGuard.hasEnoughMemoryToLoad(context, size)) {
            return false to "Not enough free memory on this phone to safely load this model"
        }
        var tempInterpreter: Interpreter? = null
        return try {
            val buffer = mapReadOnly(file) ?: return false to "Could not read model file"
            val opts = Interpreter.Options().apply {
                setNumThreads(ModelDeviceGuard.recommendedThreads(context))
            }
            tempInterpreter = Interpreter(buffer, opts)
            val inShape = tempInterpreter.getInputTensor(0).shape()
            val outShape = tempInterpreter.getOutputTensor(0).shape()

            val validIn = inShape.size == 4 && inShape[0] == 1 &&
                inShape[1] == inShape[2] && inShape[1] in 128..1024 && inShape[3] == 3
            val validOut = outShape.size == 4 && outShape[0] == 1 &&
                outShape[1] == outShape[2] && outShape[1] in 64..1024 && outShape[3] == NUM_CLASSES

            if (!validIn || !validOut) {
                return false to "Expected selfie_multiclass model (RGB -> 6 classes), got " +
                    "${inShape.contentToString()} -> ${outShape.contentToString()}"
            }
            true to "Ready (${inShape[1]}x${inShape[2]} · 6 classes)"
        } catch (t: Throwable) {
            false to "Invalid TFLite model: ${t.message ?: "failed to load"}"
        } finally {
            runCatching { tempInterpreter?.close() }
        }
    }

    private fun getOrLoadInterpreter(modelPath: String, context: Context? = null): Triple<Interpreter, Int, Int>? {
        val file = File(modelPath)
        if (!file.exists() || file.length() < MIN_MODEL_BYTES) return null
        if (!ModelDeviceGuard.hasEnoughMemoryToLoad(context, file.length())) return null
        val mod = file.lastModified()

        synchronized(lock) {
            val cur = cachedInterpreter
            if (cur != null && cachedPath == modelPath && cachedLastModified == mod) {
                return Triple(cur, cachedInputSize, cachedOutputSize)
            }
            runCatching { cachedInterpreter?.close() }
            cachedInterpreter = null

            return try {
                val buffer = mapReadOnly(file) ?: return null
                val opts = Interpreter.Options().apply {
                    setNumThreads(ModelDeviceGuard.recommendedThreads(context))
                }
                val interp = Interpreter(buffer, opts)
                val inShape = interp.getInputTensor(0).shape()
                val outShape = interp.getOutputTensor(0).shape()
                if (inShape.size != 4 || inShape[3] != 3 || outShape.size != 4 || outShape[3] != NUM_CLASSES) {
                    interp.close()
                    return null
                }
                cachedInterpreter = interp
                cachedPath = modelPath
                cachedLastModified = mod
                cachedInputSize = inShape[1]
                cachedOutputSize = outShape[1]
                Triple(interp, cachedInputSize, cachedOutputSize)
            } catch (_: Throwable) {
                null
            }
        }
    }

    private fun mapReadOnly(file: File): MappedByteBuffer? {
        return try {
            FileInputStream(file).channel.use { ch ->
                ch.map(FileChannel.MapMode.READ_ONLY, 0L, ch.size())
            }
        } catch (_: Throwable) {
            null
        }
    }

    /**
     * Generates an ARGB_8888 alpha mask matching [croppedSource] dimensions using the uploaded
     * selfie_multiclass model. Returns null if the model is unavailable or inference fails so the
     * caller can gracefully fall back to the built-in contour mask.
     */
    fun buildAlphaMask(
        modelPath: String,
        croppedSource: Bitmap,
        cropNormRect: NormalizedRect,
        face: DetectedFaceData,
        includeHeadAndHair: Boolean,
        hardnessPercent: Int,
        context: Context? = null
    ): Bitmap? {
        if (croppedSource.isRecycled || croppedSource.width < 16 || croppedSource.height < 16) return null
        ModelDeviceGuard.markInFlight(context, ModelDeviceGuard.Slot.CUTOUT)
        val loaded = getOrLoadInterpreter(modelPath, context) ?: run {
            ModelDeviceGuard.clearInFlight(context, ModelDeviceGuard.Slot.CUTOUT)
            return null
        }
        val (interp, inSize, outSize) = loaded

        var scaledIn: Bitmap? = null
        var rawMask: Bitmap? = null
        var softMask: Bitmap? = null
        return try {
            scaledIn = if (croppedSource.width == inSize && croppedSource.height == inSize) {
                croppedSource
            } else {
                Bitmap.createScaledBitmap(croppedSource, inSize, inSize, true)
            }

            val nIn = inSize * inSize
            val pixels = IntArray(nIn)
            scaledIn.getPixels(pixels, 0, inSize, 0, 0, inSize, inSize)

            val inputBuffer = ByteBuffer.allocateDirect(nIn * 3 * 4).order(ByteOrder.nativeOrder())
            for (i in 0 until nIn) {
                val px = pixels[i]
                inputBuffer.putFloat(((px shr 16) and 0xFF) / 255f)
                inputBuffer.putFloat(((px shr 8) and 0xFF) / 255f)
                inputBuffer.putFloat((px and 0xFF) / 255f)
            }
            inputBuffer.rewind()

            val nOut = outSize * outSize
            val outputBuffer = ByteBuffer.allocateDirect(nOut * NUM_CLASSES * 4).order(ByteOrder.nativeOrder())
            synchronized(lock) {
                interp.run(inputBuffer, outputBuffer)
            }
            outputBuffer.rewind()

            val logits = FloatArray(nOut * NUM_CLASSES)
            outputBuffer.asFloatBuffer().get(logits)

            // Detect whether model emits raw logits or already-normalized probabilities.
            val sampleSum = logits[0] + logits[1] + logits[2] + logits[3] + logits[4] + logits[5]
            val needsSoftmax = sampleSum < 0.90f || sampleSum > 1.10f ||
                logits[0] < -0.01f || logits[1] < -0.01f || logits[3] < -0.01f

            // Map hardness slider (20..100) to soft alpha ramp width and cutoff.
            val h = hardnessPercent.coerceIn(20, 100) / 100f
            val lowCutoff = 0.20f + h * 0.26f       // 0.25 at soft -> 0.46 at sharp
            val rampWidth = (0.48f - h * 0.40f).coerceAtLeast(0.06f) // wide feather -> crisp edge

            // Compute face box center/radii in mask space (0..1) for group-photo isolation
            val cw = cropNormRect.width.toFloat().coerceAtLeast(1f)
            val ch = cropNormRect.height.toFloat().coerceAtLeast(1f)
            val faceCx = ((face.boundingBox.x + face.boundingBox.width * 0.5f) - cropNormRect.x) / cw
            val faceCy = ((face.boundingBox.y + face.boundingBox.height * 0.5f) - cropNormRect.y) / ch
            val faceRx = (face.boundingBox.width / cw).coerceAtLeast(0.15f)
            val faceRy = (face.boundingBox.height / ch).coerceAtLeast(0.15f)

            val alphaOut = FloatArray(nOut)
            val classProbs = FloatArray(NUM_CLASSES)

            for (y in 0 until outSize) {
                val fy = (y + 0.5f) / outSize
                for (x in 0 until outSize) {
                    val fx = (x + 0.5f) / outSize
                    val idx = y * outSize + x
                    val base = idx * NUM_CLASSES

                    if (needsSoftmax) {
                        var maxLogit = Float.NEGATIVE_INFINITY
                        for (c in 0 until NUM_CLASSES) {
                            val v = logits[base + c]
                            if (v > maxLogit) maxLogit = v
                        }
                        var expSum = 0f
                        for (c in 0 until NUM_CLASSES) {
                            val e = exp((logits[base + c] - maxLogit).toDouble()).toFloat()
                            classProbs[c] = e
                            expSum += e
                        }
                        val inv = if (expSum > 1e-6f) 1f / expSum else 0f
                        for (c in 0 until NUM_CLASSES) classProbs[c] *= inv
                    } else {
                        for (c in 0 until NUM_CLASSES) classProbs[c] = logits[base + c]
                    }

                    val pHair = classProbs[1]
                    val pBodySkin = classProbs[2]
                    val pFaceSkin = classProbs[3]
                    val pOthers = classProbs[5]

                    var fgProb = if (includeHeadAndHair) {
                        // Keep hair + face + accessories (glasses/hats/earrings).
                        // Allow tiny upper-neck/ear body-skin strictly near the jaw center.
                        val neckDistX = abs(fx - faceCx) / (faceRx * 0.58f)
                        val neckY = (fy - (faceCy + faceRy * 0.35f)) / (faceRy * 0.45f)
                        val earOrUpperNeck = if (neckDistX <= 1f && fy >= faceCy - faceRy * 0.3f && neckY <= 1f) {
                            1f - max(0f, neckY).coerceIn(0f, 1f)
                        } else {
                            0f
                        }
                        (pHair + pFaceSkin + pOthers + pBodySkin * earOrUpperNeck * 0.85f).coerceIn(0f, 1f)
                    } else {
                        // Face only: keep facial skin + glasses/face accessories, exclude hair/body/clothes.
                        (pFaceSkin + pOthers * 0.6f).coerceIn(0f, 1f)
                    }

                    // Smooth spatial guard: suppresses neighboring people's hair/shoulders at crop corners.
                    val gx = (fx - faceCx) / (if (includeHeadAndHair) faceRx * 1.18f else faceRx * 0.80f)
                    val gyTop = (faceCy - fy) / (if (includeHeadAndHair) faceRy * 1.28f else faceRy * 0.78f)
                    val gyBot = (fy - faceCy) / (if (includeHeadAndHair) faceRy * 0.90f else faceRy * 0.72f)
                    val gy = if (fy < faceCy) gyTop else gyBot
                    val radial = sqrt(gx * gx + gy * gy)
                    if (radial > 0.88f) {
                        val fade = 1f - ((radial - 0.88f) / 0.34f).coerceIn(0f, 1f)
                        fgProb *= fade * fade
                    }

                    // Soft edge ramp driven by Edge Hardness slider
                    val t = ((fgProb - lowCutoff) / rampWidth).coerceIn(0f, 1f)
                    // Smoothstep for natural transition without harsh staircase pixels
                    alphaOut[idx] = t * t * (3f - 2f * t)
                }
            }

            // Light 3x3 speckle removal / edge smoothing pass
            val maskColors = IntArray(nOut)
            val softenMix = (1f - h) * 0.65f + 0.15f
            for (y in 0 until outSize) {
                val y0 = max(0, y - 1)
                val y1 = min(outSize - 1, y + 1)
                for (x in 0 until outSize) {
                    val x0 = max(0, x - 1)
                    val x1 = min(outSize - 1, x + 1)
                    val idx = y * outSize + x
                    val center = alphaOut[idx]
                    var sum = 0f
                    var cnt = 0
                    for (ny in y0..y1) {
                        val row = ny * outSize
                        for (nx in x0..x1) {
                            sum += alphaOut[row + nx]
                            cnt++
                        }
                    }
                    val avg = sum / cnt
                    val finalA = (center * (1f - softenMix) + avg * softenMix).coerceIn(0f, 1f)
                    val aByte = (finalA * 255f).toInt().coerceIn(0, 255)
                    maskColors[idx] = Color.argb(aByte, 255, 255, 255)
                }
            }

            rawMask = Bitmap.createBitmap(maskColors, outSize, outSize, Bitmap.Config.ARGB_8888)
            softMask = Bitmap.createScaledBitmap(rawMask, croppedSource.width, croppedSource.height, true)

            // Guarantee we never output an empty mask if the photo confuses the model
            var opaqueCount = 0
            for (i in maskColors.indices step 4) {
                if ((maskColors[i] ushr 24) > 120) opaqueCount++
            }
            if (opaqueCount < (maskColors.size / 4) / 40) {
                softMask.recycle()
                softMask = null
                return null
            }

            // Extra gentle contour safety clip in Face Only mode so stray background skin doesn't survive
            if (!includeHeadAndHair && face.faceMaskContour.size >= 6) {
                val guide = Bitmap.createBitmap(croppedSource.width, croppedSource.height, Bitmap.Config.ARGB_8888)
                val gCanvas = Canvas(guide)
                val path = Path()
                face.faceMaskContour.forEachIndexed { idx, pt ->
                    val lx = ((pt.x - cropNormRect.x) / cw) * croppedSource.width
                    val ly = ((pt.y - cropNormRect.y) / ch) * croppedSource.height
                    if (idx == 0) path.moveTo(lx, ly) else path.lineTo(lx, ly)
                }
                path.close()
                val gPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = Color.WHITE
                    style = Paint.Style.FILL
                    strokeWidth = min(croppedSource.width, croppedSource.height) * 0.08f
                    style = Paint.Style.FILL_AND_STROKE
                }
                gCanvas.drawPath(path, gPaint)
                val merged = Canvas(softMask)
                merged.drawBitmap(guide, 0f, 0f, Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
                })
                guide.recycle()
            }

            // Clear outCheck lint unused warning naturally — return mask
            val result = softMask
            softMask = null
            result
        } catch (_: Throwable) {
            null
        } finally {
            ModelDeviceGuard.clearInFlight(context, ModelDeviceGuard.Slot.CUTOUT)
            if (scaledIn != null && scaledIn !== croppedSource) scaledIn.recycle()
            rawMask?.recycle()
            softMask?.recycle()
        }
    }
}
