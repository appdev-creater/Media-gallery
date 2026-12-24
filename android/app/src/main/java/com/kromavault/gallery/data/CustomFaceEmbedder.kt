package com.kromavault.gallery.data

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import android.content.Context
import android.graphics.Bitmap
import com.google.mlkit.vision.face.Face
import org.tensorflow.lite.Interpreter
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.MappedByteBuffer
import java.nio.channels.FileChannel
import kotlin.math.sqrt

/**
 * Unified offline runner & validator for user-uploaded ArcFace / MobileFaceNet face recognition
 * models in either TensorFlow Lite (.tflite) or ONNX (.onnx) format.
 *
 * Automatically handles NHWC ([1, H, W, 3]) and NCHW ([1, 3, H, W]) RGB inputs normalized to
 * [-1, 1] ((px - 127.5) / 128.0) and emits L2-normalized embedding vectors (e.g., 128-D or 512-D).
 */
object CustomFaceEmbedder {

    private const val MIN_MODEL_BYTES = 500_000L
    const val MAX_MODEL_BYTES = 180L * 1024L * 1024L

    private enum class ModelFormat { TFLITE, ONNX }

    private val lock = Any()

    @Volatile
    private var activeMode: RecognitionEngineMode = RecognitionEngineMode.FACENET_BUILTIN
    @Volatile
    private var activeModelPath: String? = null
    @Volatile
    private var activeEmbeddingDim: Int = FaceNetEmbedder.EMBEDDING_DIM

    private var cachedPath: String? = null
    private var cachedLastModified: Long = -1L
    private var cachedFormat: ModelFormat? = null
    private var cachedInputSize: Int = 112
    private var cachedIsNchw: Boolean = false
    private var cachedOutputDim: Int = 512
    private var cachedInputName: String? = null
    private var cachedTflite: Interpreter? = null
    private var cachedOrtSession: OrtSession? = null

    fun configure(mode: RecognitionEngineMode, modelPath: String?, embeddingDim: Int) {
        val validCustom = mode == RecognitionEngineMode.CUSTOM_ARCFACE &&
            !modelPath.isNullOrBlank() &&
            runCatching { File(modelPath).exists() }.getOrDefault(false) &&
            embeddingDim in 64..1024

        synchronized(lock) {
            if (validCustom) {
                if (cachedPath != modelPath) {
                    closeSessionsLocked()
                }
                activeMode = RecognitionEngineMode.CUSTOM_ARCFACE
                activeModelPath = modelPath
                activeEmbeddingDim = embeddingDim
            } else {
                activeMode = RecognitionEngineMode.FACENET_BUILTIN
                activeModelPath = null
                activeEmbeddingDim = FaceNetEmbedder.EMBEDDING_DIM
            }
        }
    }

    fun isCustomActive(): Boolean {
        return activeMode == RecognitionEngineMode.CUSTOM_ARCFACE && !activeModelPath.isNullOrBlank()
    }

    fun activeEmbeddingDim(): Int {
        return if (isCustomActive()) activeEmbeddingDim else FaceNetEmbedder.EMBEDDING_DIM
    }

    fun clearCache() {
        synchronized(lock) {
            closeSessionsLocked()
        }
    }

    private fun closeSessionsLocked() {
        runCatching { cachedTflite?.close() }
        runCatching { cachedOrtSession?.close() }
        cachedTflite = null
        cachedOrtSession = null
        cachedPath = null
        cachedLastModified = -1L
        cachedFormat = null
        cachedInputName = null
    }

    /**
     * Validates a candidate .tflite or .onnx face recognition model.
     * Returns Triple(isValid, embeddingDim, userMessage).
     */
    fun validateModelFile(file: File, displayName: String, context: Context? = null): Triple<Boolean, Int, String> {
        if (!file.exists() || !file.isFile) {
            return Triple(false, 0, "Model file not found")
        }
        val size = file.length()
        if (size < MIN_MODEL_BYTES) {
            return Triple(false, 0, "File is too small to be a valid face recognition model")
        }
        val limit = if (context != null) {
            ModelDeviceGuard.maxSafeModelBytes(context, ModelDeviceGuard.Slot.RECOGNITION)
        } else {
            MAX_MODEL_BYTES
        }
        if (size > limit) {
            return Triple(
                false,
                0,
                if (context != null) ModelDeviceGuard.safeSizeMessage(context, ModelDeviceGuard.Slot.RECOGNITION)
                else "Model file exceeds 180 MB limit"
            )
        }
        if (!ModelDeviceGuard.hasEnoughMemoryToLoad(context, size)) {
            return Triple(false, 0, "Not enough free memory on this phone to safely load this model")
        }

        val preferOnnx = displayName.endsWith(".onnx", ignoreCase = true) ||
            file.name.endsWith(".onnx", ignoreCase = true)
        val order = if (preferOnnx) {
            listOf(ModelFormat.ONNX, ModelFormat.TFLITE)
        } else {
            listOf(ModelFormat.TFLITE, ModelFormat.ONNX)
        }

        var lastError = "Unsupported model format (use .tflite or .onnx)"
        for (fmt in order) {
            when (fmt) {
                ModelFormat.TFLITE -> {
                    val res = validateTflite(file, context)
                    if (res.first) return res
                    lastError = res.third
                }
                ModelFormat.ONNX -> {
                    val res = validateOnnx(file, context)
                    if (res.first) return res
                    lastError = res.third
                }
            }
        }
        return Triple(false, 0, lastError)
    }

    private fun validateTflite(file: File, context: Context?): Triple<Boolean, Int, String> {
        var interp: Interpreter? = null
        return try {
            val buf = mapReadOnly(file) ?: return Triple(false, 0, "Could not read TFLite file")
            interp = Interpreter(buf, Interpreter.Options().apply {
                setNumThreads(ModelDeviceGuard.recommendedThreads(context))
            })
            val inShape = interp.getInputTensor(0).shape()
            val outShape = interp.getOutputTensor(0).shape()
            val parsed = parseInputShape(inShape.map { it.toLong() }.toLongArray())
                ?: return Triple(false, 0, "Unexpected TFLite input shape: ${inShape.contentToString()}")
            val outDim = parseOutputDim(outShape.map { it.toLong() }.toLongArray())
                ?: return Triple(false, 0, "Unexpected TFLite output shape: ${outShape.contentToString()}")
            Triple(true, outDim, "${parsed.first}x${parsed.first} · ${outDim}-D (TFLite)")
        } catch (t: Throwable) {
            Triple(false, 0, "Invalid TFLite model: ${t.message ?: "failed to load"}")
        } finally {
            runCatching { interp?.close() }
        }
    }

    private fun validateOnnx(file: File, context: Context?): Triple<Boolean, Int, String> {
        var session: OrtSession? = null
        return try {
            val env = OrtEnvironment.getEnvironment()
            val opts = OrtSession.SessionOptions().apply {
                setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                setIntraOpNumThreads(ModelDeviceGuard.recommendedThreads(context))
            }
            session = env.createSession(file.absolutePath, opts)
            val inputInfo = session.inputInfo.values.firstOrNull()?.info as? TensorInfo
                ?: return Triple(false, 0, "ONNX model has no tensor input")
            val outputInfo = session.outputInfo.values.firstOrNull()?.info as? TensorInfo
                ?: return Triple(false, 0, "ONNX model has no tensor output")
            val parsed = parseInputShape(inputInfo.shape)
                ?: return Triple(false, 0, "Unexpected ONNX input shape: ${inputInfo.shape.contentToString()}")
            val outDim = parseOutputDim(outputInfo.shape)
                ?: return Triple(false, 0, "Unexpected ONNX output shape: ${outputInfo.shape.contentToString()}")
            Triple(true, outDim, "${parsed.first}x${parsed.first} · ${outDim}-D (ONNX)")
        } catch (t: Throwable) {
            Triple(false, 0, "Invalid ONNX model: ${t.message ?: "failed to load"}")
        } finally {
            runCatching { session?.close() }
        }
    }

    /** Returns Pair(inputSize, isNchw) if shape is [B, H, W, 3] or [B, 3, H, W]. */
    private fun parseInputShape(shape: LongArray): Pair<Int, Boolean>? {
        if (shape.size != 4) return null
        val d1 = shape[1].toInt()
        val d2 = shape[2].toInt()
        val d3 = shape[3].toInt()
        return when {
            d1 == 3 && d2 == d3 && d2 in 80..256 -> d2 to true   // NCHW
            d3 == 3 && d1 == d2 && d1 in 80..256 -> d1 to false  // NHWC
            else -> null
        }
    }

    private fun parseOutputDim(shape: LongArray): Int? {
        return when {
            shape.size == 2 && shape[1].toInt() in 64..1024 -> shape[1].toInt()
            shape.size == 1 && shape[0].toInt() in 64..1024 -> shape[0].toInt()
            else -> null
        }
    }

    private fun ensureSessionLocked(context: Context?): Boolean {
        val path = activeModelPath ?: return false
        val file = File(path)
        if (!file.exists() || file.length() < MIN_MODEL_BYTES) return false
        val mod = file.lastModified()
        if ((cachedTflite != null || cachedOrtSession != null) &&
            cachedPath == path && cachedLastModified == mod
        ) {
            return true
        }
        if (!ModelDeviceGuard.hasEnoughMemoryToLoad(context, file.length())) return false
        closeSessionsLocked()

        val preferOnnx = path.endsWith(".onnx", ignoreCase = true)
        val order = if (preferOnnx) {
            listOf(ModelFormat.ONNX, ModelFormat.TFLITE)
        } else {
            listOf(ModelFormat.TFLITE, ModelFormat.ONNX)
        }

        for (fmt in order) {
            val loaded = when (fmt) {
                ModelFormat.TFLITE -> tryLoadTfliteLocked(file, mod, context)
                ModelFormat.ONNX -> tryLoadOnnxLocked(file, mod, context)
            }
            if (loaded) return true
        }
        return false
    }

    private fun tryLoadTfliteLocked(file: File, mod: Long, context: Context?): Boolean {
        return try {
            val buf = mapReadOnly(file) ?: return false
            val interp = Interpreter(buf, Interpreter.Options().apply {
                setNumThreads(ModelDeviceGuard.recommendedThreads(context))
            })
            val parsed = parseInputShape(interp.getInputTensor(0).shape().map { it.toLong() }.toLongArray())
            val outDim = parseOutputDim(interp.getOutputTensor(0).shape().map { it.toLong() }.toLongArray())
            if (parsed == null || outDim == null) {
                interp.close()
                return false
            }
            cachedTflite = interp
            cachedPath = file.absolutePath
            cachedLastModified = mod
            cachedFormat = ModelFormat.TFLITE
            cachedInputSize = parsed.first
            cachedIsNchw = parsed.second
            cachedOutputDim = outDim
            activeEmbeddingDim = outDim
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun tryLoadOnnxLocked(file: File, mod: Long, context: Context?): Boolean {
        return try {
            val env = OrtEnvironment.getEnvironment()
            val opts = OrtSession.SessionOptions().apply {
                setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                setIntraOpNumThreads(ModelDeviceGuard.recommendedThreads(context))
            }
            val session = env.createSession(file.absolutePath, opts)
            val inEntry = session.inputInfo.entries.firstOrNull() ?: run {
                session.close(); return false
            }
            val inputInfo = inEntry.value.info as? TensorInfo ?: run {
                session.close(); return false
            }
            val outputInfo = session.outputInfo.values.firstOrNull()?.info as? TensorInfo ?: run {
                session.close(); return false
            }
            val parsed = parseInputShape(inputInfo.shape)
            val outDim = parseOutputDim(outputInfo.shape)
            if (parsed == null || outDim == null) {
                session.close()
                return false
            }
            cachedOrtSession = session
            cachedInputName = inEntry.key
            cachedPath = file.absolutePath
            cachedLastModified = mod
            cachedFormat = ModelFormat.ONNX
            cachedInputSize = parsed.first
            cachedIsNchw = parsed.second
            cachedOutputDim = outDim
            activeEmbeddingDim = outDim
            true
        } catch (_: Throwable) {
            false
        }
    }

    fun getEmbedding(fullBitmap: Bitmap, face: Face, context: Context? = null): List<Float> {
        if (!isCustomActive() || fullBitmap.isRecycled || fullBitmap.width < 16 || fullBitmap.height < 16) {
            return emptyList()
        }
        synchronized(lock) {
            ModelDeviceGuard.markInFlight(context, ModelDeviceGuard.Slot.RECOGNITION)
            try {
                if (!ensureSessionLocked(context)) return emptyList()
                val inSize = cachedInputSize
                val isNchw = cachedIsNchw
                val outDim = cachedOutputDim
                val fmt = cachedFormat ?: return emptyList()

                val aligned = runCatching {
                    FaceNetEmbedder.cropAlignedFaceBitmap(fullBitmap, face, targetSize = inSize)
                }.getOrNull() ?: return emptyList()

                return try {
                    val nPixels = inSize * inSize
                    val intPixels = IntArray(nPixels)
                    aligned.getPixels(intPixels, 0, inSize, 0, 0, inSize, inSize)

                    val inputBuf = ByteBuffer.allocateDirect(nPixels * 3 * 4).order(ByteOrder.nativeOrder())
                    val floatBuf = inputBuf.asFloatBuffer()
                    if (isNchw) {
                        // Plane R, then G, then B normalized to [-1, 1]
                        for (i in 0 until nPixels) {
                            floatBuf.put((((intPixels[i] shr 16) and 0xFF) - 127.5f) / 128f)
                        }
                        for (i in 0 until nPixels) {
                            floatBuf.put((((intPixels[i] shr 8) and 0xFF) - 127.5f) / 128f)
                        }
                        for (i in 0 until nPixels) {
                            floatBuf.put(((intPixels[i] and 0xFF) - 127.5f) / 128f)
                        }
                    } else {
                        // Interleaved RGB normalized to [-1, 1]
                        for (i in 0 until nPixels) {
                            val px = intPixels[i]
                            floatBuf.put((((px shr 16) and 0xFF) - 127.5f) / 128f)
                            floatBuf.put((((px shr 8) and 0xFF) - 127.5f) / 128f)
                            floatBuf.put(((px and 0xFF) - 127.5f) / 128f)
                        }
                    }
                    floatBuf.rewind()
                    inputBuf.rewind()

                    val raw: FloatArray = when (fmt) {
                        ModelFormat.TFLITE -> {
                            val interp = cachedTflite ?: return emptyList()
                            val output = Array(1) { FloatArray(outDim) }
                            interp.run(inputBuf, output)
                            output[0]
                        }
                        ModelFormat.ONNX -> {
                            val session = cachedOrtSession ?: return emptyList()
                            val inputName = cachedInputName ?: return emptyList()
                            val env = OrtEnvironment.getEnvironment()
                            val shape = if (isNchw) {
                                longArrayOf(1L, 3L, inSize.toLong(), inSize.toLong())
                            } else {
                                longArrayOf(1L, inSize.toLong(), inSize.toLong(), 3L)
                            }
                            OnnxTensor.createTensor(env, floatBuf, shape).use { tensor ->
                                session.run(mapOf(inputName to tensor)).use { results ->
                                    val v = results.get(0).value
                                    when (v) {
                                        is Array<*> -> (v.firstOrNull() as? FloatArray) ?: return emptyList()
                                        is FloatArray -> v
                                        else -> return emptyList()
                                    }
                                }
                            }
                        }
                    }

                    l2Normalize(raw)
                } catch (_: Throwable) {
                    emptyList()
                } finally {
                    aligned.recycle()
                }
            } finally {
                ModelDeviceGuard.clearInFlight(context, ModelDeviceGuard.Slot.RECOGNITION)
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
            val n = v / norm
            if (!n.isFinite()) return emptyList()
            out.add(n)
        }
        return out
    }
}
