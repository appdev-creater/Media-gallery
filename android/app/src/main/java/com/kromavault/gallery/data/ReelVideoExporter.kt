package com.kromavault.gallery.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrixColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES20
import android.opengl.GLUtils
import android.view.Surface
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class ReelExportConfig(
    val clips: List<ReelClip>,
    val aspectRatio: ReelAspectRatio,
    val filterPreset: FilterPresetId,
    val filterIntensity: Float,
    val transitionStyle: ReelTransitionStyle,
    val cinemaBars: Boolean,
    val warmGlow: Boolean,
    val titleCaption: String,
    val audioTrack: MediaItem?
)

object ReelVideoExporter {

    private const val FPS = 30
    private const val BIT_RATE = 4_500_000

    fun exportReelMp4(
        context: Context,
        config: ReelExportConfig,
        onProgress: (Float) -> Unit
    ): File? {
        if (config.clips.isEmpty()) return null

        val outDir = File(context.filesDir, "exports")
        if (!outDir.exists()) outDir.mkdirs()

        val tempVideoFile = File(context.cacheDir, "reel_video_tmp_${System.currentTimeMillis()}.mp4")
        val finalFile = File(outDir, "KromaReel_${System.currentTimeMillis()}.mp4")

        val outW = config.aspectRatio.width
        val outH = config.aspectRatio.height

        // Preload photo bitmaps and open video retrievers safely
        val photoBitmaps = HashMap<String, Bitmap>()
        val videoRetrievers = HashMap<String, MediaMetadataRetriever>()

        try {
            config.clips.forEach { clip ->
                if (clip.media.kind == MediaKind.PHOTO && !photoBitmaps.containsKey(clip.media.id)) {
                    ImageFilterEngine.loadDecodedBitmap(context, clip.media.uriString, 1440)?.let { raw ->
                        val oriented = if (!clip.media.edits.isDefault) {
                            ImageFilterEngine.renderEditedBitmap(raw, clip.media.edits).also { raw.recycle() }
                        } else {
                            raw
                        }
                        photoBitmaps[clip.media.id] = oriented
                    }
                } else if (clip.media.kind == MediaKind.VIDEO && !videoRetrievers.containsKey(clip.media.id)) {
                    runCatching {
                        val r = MediaMetadataRetriever()
                        r.setDataSource(context, Uri.parse(clip.media.uriString))
                        videoRetrievers[clip.media.id] = r
                    }
                }
            }

            val totalDurationSec = config.clips.sumOf { it.durationSec.toDouble() }.toFloat().coerceAtLeast(1f)
            val totalFrames = (totalDurationSec * FPS).roundToInt().coerceAtLeast(FPS)

            val clipRanges = mutableListOf<Pair<ReelClip, IntRange>>()
            var frameCursor = 0
            config.clips.forEachIndexed { idx, clip ->
                val count = if (idx == config.clips.lastIndex) {
                    (totalFrames - frameCursor).coerceAtLeast(1)
                } else {
                    (clip.durationSec * FPS).roundToInt().coerceAtLeast(1)
                }
                clipRanges += clip to (frameCursor until (frameCursor + count))
                frameCursor += count
            }

            // Configure H.264 MediaCodec Surface encoder + EGL14
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, outW, outH).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, BIT_RATE)
                setInteger(MediaFormat.KEY_FRAME_RATE, FPS)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            }

            val encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            val inputSurface = encoder.createInputSurface()
            encoder.start()

            val eglHelper = EglSurfaceRenderer(inputSurface, outW, outH)
            val muxer = MediaMuxer(tempVideoFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            var videoTrackIndex = -1
            var muxerStarted = false
            val bufferInfo = MediaCodec.BufferInfo()

            val frameBmp = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(frameBmp)

            val filterEdits = ImageFilterEngine.presetDefaults(config.filterPreset)
            val filterPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
                if (config.filterPreset != FilterPresetId.ORIGINAL && config.filterIntensity > 0.01f) {
                    colorFilter = ColorMatrixColorFilter(
                        ImageFilterEngine.buildAndroidColorMatrix(filterEdits, config.filterIntensity)
                    )
                }
            }

            fun drainEncoder(endOfStream: Boolean) {
                if (endOfStream) encoder.signalEndOfInputStream()
                while (true) {
                    val outStatus = encoder.dequeueOutputBuffer(bufferInfo, 10_000L)
                    when {
                        outStatus == MediaCodec.INFO_TRY_AGAIN_LATER -> {
                            if (!endOfStream) break
                        }
                        outStatus == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                            if (!muxerStarted) {
                                videoTrackIndex = muxer.addTrack(encoder.outputFormat)
                                muxer.start()
                                muxerStarted = true
                            }
                        }
                        outStatus >= 0 -> {
                            val encodedBuf = encoder.getOutputBuffer(outStatus)
                            if (encodedBuf != null && bufferInfo.size > 0 && (bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && muxerStarted) {
                                encodedBuf.position(bufferInfo.offset)
                                encodedBuf.limit(bufferInfo.offset + bufferInfo.size)
                                muxer.writeSampleData(videoTrackIndex, encodedBuf, bufferInfo)
                            }
                            encoder.releaseOutputBuffer(outStatus, false)
                            if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break
                        }
                    }
                }
            }

            var cachedVideoClipId: String? = null
            var cachedVideoQuantizedUs = -1L
            var cachedVideoFrame: Bitmap? = null

            for (fIdx in 0 until totalFrames) {
                val rangeIdx = clipRanges.indexOfFirst { fIdx in it.second }.coerceAtLeast(0)
                val (clip, range) = clipRanges[rangeIdx]
                val clipLen = (range.last - range.first + 1).coerceAtLeast(1)
                val localProgress = (fIdx - range.first).toFloat() / clipLen.toFloat()

                val sourceBmp: Bitmap? = if (clip.media.kind == MediaKind.PHOTO) {
                    photoBitmaps[clip.media.id]
                } else {
                    val timeUs = (clip.videoStartMs * 1000L) + ((localProgress * clip.durationSec) * 1_000_000L).toLong()
                    // Sample video frames at ~15fps cadence for snappy offline rendering
                    val quantizedUs = (timeUs / 66_000L) * 66_000L
                    if (cachedVideoClipId != clip.media.id || cachedVideoQuantizedUs != quantizedUs || cachedVideoFrame == null) {
                        val retrieved = videoRetrievers[clip.media.id]?.getFrameAtTime(
                            quantizedUs,
                            MediaMetadataRetriever.OPTION_CLOSEST_SYNC
                        )
                        if (retrieved != null) {
                            cachedVideoFrame?.recycle()
                            cachedVideoFrame = retrieved
                            cachedVideoClipId = clip.media.id
                            cachedVideoQuantizedUs = quantizedUs
                        }
                    }
                    cachedVideoFrame
                }

                // Draw background & blurred backdrop fill
                canvas.drawColor(Color.BLACK)
                if (sourceBmp != null) {
                    drawClipFrame(
                        canvas = canvas,
                        bmp = sourceBmp,
                        outW = outW,
                        outH = outH,
                        localProgress = localProgress,
                        transitionStyle = config.transitionStyle,
                        paint = filterPaint
                    )
                }

                // Warm Glow overlay
                if (config.warmGlow) {
                    val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        shader = LinearGradient(
                            0f, 0f, outW.toFloat(), outH.toFloat(),
                            intArrayOf(Color.argb(46, 245, 158, 11), Color.TRANSPARENT, Color.argb(34, 236, 72, 153)),
                            floatArrayOf(0f, 0.5f, 1f),
                            Shader.TileMode.CLAMP
                        )
                    }
                    canvas.drawRect(0f, 0f, outW.toFloat(), outH.toFloat(), glowPaint)
                }

                // Vignette from filter or Cinema Bars
                if (filterEdits.vignette > 2f && config.filterIntensity > 0.05f) {
                    val vigAlpha = ((filterEdits.vignette / 100f) * 180f * config.filterIntensity).toInt().coerceIn(0, 200)
                    val vigPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        shader = RadialGradient(
                            outW / 2f, outH / 2f, max(outW, outH) * 0.72f,
                            intArrayOf(Color.TRANSPARENT, Color.TRANSPARENT, Color.argb(vigAlpha, 0, 0, 0)),
                            floatArrayOf(0f, 0.55f, 1f),
                            Shader.TileMode.CLAMP
                        )
                    }
                    canvas.drawRect(0f, 0f, outW.toFloat(), outH.toFloat(), vigPaint)
                }

                if (config.cinemaBars) {
                    val barH = outH * 0.09f
                    val barPaint = Paint().apply { color = Color.BLACK }
                    canvas.drawRect(0f, 0f, outW.toFloat(), barH, barPaint)
                    canvas.drawRect(0f, outH - barH, outW.toFloat(), outH.toFloat(), barPaint)
                }

                // Title Caption during opening 2.4s
                if (config.titleCaption.isNotBlank() && fIdx < FPS * 2.4f) {
                    val alpha = if (fIdx > FPS * 1.9f) {
                        ((FPS * 2.4f - fIdx) / (FPS * 0.5f) * 255f).toInt().coerceIn(0, 255)
                    } else {
                        255
                    }
                    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        color = Color.argb(alpha, 255, 255, 255)
                        textSize = outW * 0.056f
                        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                        textAlign = Paint.Align.CENTER
                        setShadowLayer(12f, 0f, 4f, Color.argb(alpha, 0, 0, 0))
                    }
                    canvas.drawText(config.titleCaption.trim(), outW / 2f, outH * 0.84f, textPaint)
                }

                eglHelper.drawBitmapFrame(frameBmp)
                val ptsNs = fIdx.toLong() * 1_000_000_000L / FPS.toLong()
                eglHelper.setPresentationTime(ptsNs)
                eglHelper.swapBuffers()
                drainEncoder(false)

                if (fIdx % 3 == 0) {
                    onProgress((fIdx.toFloat() / totalFrames.toFloat()) * 0.90f)
                }
            }

            drainEncoder(true)
            cachedVideoFrame?.recycle()
            frameBmp.recycle()

            eglHelper.release()
            encoder.stop()
            encoder.release()
            if (muxerStarted) {
                muxer.stop()
            }
            muxer.release()

            val totalUs = (totalFrames.toLong() * 1_000_000L) / FPS.toLong()
            val audioTrack = config.audioTrack
            if (audioTrack != null) {
                val audioOk = runCatching {
                    muxAudioWithVideo(context, tempVideoFile, Uri.parse(audioTrack.uriString), finalFile, totalUs)
                }.getOrDefault(false)
                if (!audioOk) {
                    tempVideoFile.copyTo(finalFile, overwrite = true)
                }
            } else {
                tempVideoFile.copyTo(finalFile, overwrite = true)
            }

            onProgress(1f)
            return finalFile
        } catch (_: Exception) {
            return null
        } finally {
            photoBitmaps.values.forEach { it.recycle() }
            videoRetrievers.values.forEach { runCatching { it.release() } }
            runCatching { tempVideoFile.delete() }
        }
    }

    private fun drawClipFrame(
        canvas: Canvas,
        bmp: Bitmap,
        outW: Int,
        outH: Int,
        localProgress: Float,
        transitionStyle: ReelTransitionStyle,
        paint: Paint
    ) {
        val srcW = bmp.width.toFloat().coerceAtLeast(1f)
        val srcH = bmp.height.toFloat().coerceAtLeast(1f)

        // Draw subtle dimmed cover backdrop so portrait photos in 16:9 or vice versa never leave ugly gaps
        val coverScale = max(outW / srcW, outH / srcH) * 1.08f
        val bgPaint = Paint(paint).apply { alpha = 85 }
        val bgM = Matrix().apply {
            postTranslate(-srcW / 2f, -srcH / 2f)
            postScale(coverScale, coverScale)
            postTranslate(outW / 2f, outH / 2f)
        }
        canvas.drawBitmap(bmp, bgM, bgPaint)

        // Foreground main fit + transition motion
        val fitScale = min(outW / srcW, outH / srcH)
        var extraScale = 1f
        var dx = 0f
        var dy = 0f
        var fadeAlpha = 255

        when (transitionStyle) {
            ReelTransitionStyle.KEN_BURNS_FADE -> {
                extraScale = 1f + localProgress * 0.14f
                dx = (localProgress - 0.5f) * outW * 0.04f
                if (localProgress < 0.14f) fadeAlpha = ((localProgress / 0.14f) * 255f).toInt()
            }
            ReelTransitionStyle.WHIP_SLIDE -> {
                if (localProgress < 0.18f) {
                    val p = 1f - (localProgress / 0.18f)
                    dx = p * p * outW * 0.8f
                }
                extraScale = 1.02f + localProgress * 0.06f
            }
            ReelTransitionStyle.ZOOM_PUNCH -> {
                extraScale = if (localProgress < 0.2f) {
                    1.28f - (localProgress / 0.2f) * 0.28f
                } else {
                    1f + localProgress * 0.08f
                }
                if (localProgress < 0.10f) fadeAlpha = ((localProgress / 0.10f) * 255f).toInt()
            }
            ReelTransitionStyle.FLIP_3D -> {
                extraScale = if (localProgress < 0.2f) 0.85f + (localProgress / 0.2f) * 0.15f else 1.04f
                if (localProgress < 0.15f) fadeAlpha = ((localProgress / 0.15f) * 255f).toInt()
            }
            ReelTransitionStyle.BEAT_CUT -> {
                extraScale = if (localProgress < 0.08f) 1.08f else 1f + localProgress * 0.04f
            }
        }

        val fgPaint = Paint(paint).apply { alpha = fadeAlpha.coerceIn(0, 255) }
        val finalScale = fitScale * extraScale
        val fgM = Matrix().apply {
            postTranslate(-srcW / 2f, -srcH / 2f)
            postScale(finalScale, finalScale)
            postTranslate(outW / 2f + dx, outH / 2f + dy)
        }
        canvas.drawBitmap(bmp, fgM, fgPaint)
    }

    private fun muxAudioWithVideo(
        context: Context,
        videoFile: File,
        audioUri: Uri,
        outputFile: File,
        maxDurationUs: Long
    ): Boolean {
        val videoEx = MediaExtractor()
        val audioEx = MediaExtractor()
        var muxer: MediaMuxer? = null

        return try {
            videoEx.setDataSource(videoFile.absolutePath)
            var vTrackIdx = -1
            var vFormat: MediaFormat? = null
            for (i in 0 until videoEx.trackCount) {
                val fmt = videoEx.getTrackFormat(i)
                if (fmt.getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true) {
                    vTrackIdx = i
                    vFormat = fmt
                    break
                }
            }
            if (vTrackIdx < 0 || vFormat == null) return false

            audioEx.setDataSource(context, audioUri, null)
            var aTrackIdx = -1
            var aFormat: MediaFormat? = null
            for (i in 0 until audioEx.trackCount) {
                val fmt = audioEx.getTrackFormat(i)
                val m = fmt.getString(MediaFormat.KEY_MIME) ?: ""
                if (m == MediaFormat.MIMETYPE_AUDIO_AAC) {
                    aTrackIdx = i
                    aFormat = fmt
                    break
                }
            }
            // Direct AAC mux supported out of the box without fragile software MP3 re-encoding
            if (aTrackIdx < 0 || aFormat == null) return false

            muxer = MediaMuxer(outputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val outVTrack = muxer.addTrack(vFormat)
            val outATrack = muxer.addTrack(aFormat)
            muxer.start()

            val buf = ByteBuffer.allocate(512 * 1024)
            val info = MediaCodec.BufferInfo()

            videoEx.selectTrack(vTrackIdx)
            while (true) {
                val sz = videoEx.readSampleData(buf, 0)
                if (sz < 0) break
                info.offset = 0
                info.size = sz
                info.presentationTimeUs = videoEx.sampleTime
                info.flags = if ((videoEx.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
                    MediaCodec.BUFFER_FLAG_KEY_FRAME
                } else 0
                muxer.writeSampleData(outVTrack, buf, info)
                videoEx.advance()
            }

            audioEx.selectTrack(aTrackIdx)
            while (true) {
                val sz = audioEx.readSampleData(buf, 0)
                if (sz < 0) break
                val pts = audioEx.sampleTime
                if (pts > maxDurationUs) break
                info.offset = 0
                info.size = sz
                info.presentationTimeUs = pts
                info.flags = 0
                muxer.writeSampleData(outATrack, buf, info)
                audioEx.advance()
            }

            true
        } catch (_: Exception) {
            false
        } finally {
            runCatching { videoEx.release() }
            runCatching { audioEx.release() }
            runCatching { muxer?.stop() }
            runCatching { muxer?.release() }
        }
    }

    private class EglSurfaceRenderer(
        private val surface: Surface,
        private val width: Int,
        private val height: Int
    ) {
        private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
        private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
        private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
        private var programId = 0
        private var textureId = 0
        private var posHandle = 0
        private var texHandle = 0
        private val vertexBuf: FloatBuffer
        private val texBuf: FloatBuffer

        init {
            eglDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            val version = IntArray(2)
            EGL14.eglInitialize(eglDisplay, version, 0, version, 1)

            val attribList = intArrayOf(
                EGL14.EGL_RED_SIZE, 8,
                EGL14.EGL_GREEN_SIZE, 8,
                EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                0x3142, 1, // EGL_RECORDABLE_ANDROID
                EGL14.EGL_NONE
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val numConfigs = IntArray(1)
            EGL14.eglChooseConfig(eglDisplay, attribList, 0, configs, 0, 1, numConfigs, 0)

            eglContext = EGL14.eglCreateContext(
                eglDisplay,
                configs[0],
                EGL14.EGL_NO_CONTEXT,
                intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE),
                0
            )
            eglSurface = EGL14.eglCreateWindowSurface(
                eglDisplay,
                configs[0],
                surface,
                intArrayOf(EGL14.EGL_NONE),
                0
            )
            EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)

            val quadVertices = floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)
            val quadTex = floatArrayOf(0f, 1f, 1f, 1f, 0f, 0f, 1f, 0f)
            vertexBuf = ByteBuffer.allocateDirect(quadVertices.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().apply {
                put(quadVertices)
                position(0)
            }
            texBuf = ByteBuffer.allocateDirect(quadTex.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().apply {
                put(quadTex)
                position(0)
            }

            val vShader = """
                attribute vec4 aPos;
                attribute vec2 aTex;
                varying vec2 vTex;
                void main() {
                    gl_Position = aPos;
                    vTex = aTex;
                }
            """.trimIndent()
            val fShader = """
                precision mediump float;
                varying vec2 vTex;
                uniform sampler2D uTex;
                void main() {
                    gl_FragColor = texture2D(uTex, vTex);
                }
            """.trimIndent()

            val vs = compileShader(GLES20.GL_VERTEX_SHADER, vShader)
            val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, fShader)
            programId = GLES20.glCreateProgram().also { p ->
                GLES20.glAttachShader(p, vs)
                GLES20.glAttachShader(p, fs)
                GLES20.glLinkProgram(p)
            }
            posHandle = GLES20.glGetAttribLocation(programId, "aPos")
            texHandle = GLES20.glGetAttribLocation(programId, "aTex")

            val texIds = IntArray(1)
            GLES20.glGenTextures(1, texIds, 0)
            textureId = texIds[0]
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, textureId)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glViewport(0, 0, width, height)
        }

        private fun compileShader(type: Int, src: String): Int {
            return GLES20.glCreateShader(type).also { s ->
                GLES20.glShaderSource(s, src)
                GLES20.glCompileShader(s)
            }
        }

        fun drawBitmapFrame(bmp: Bitmap) {
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
            GLES20.glUseProgram(programId)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, textureId)
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmp, 0)

            GLES20.glEnableVertexAttribArray(posHandle)
            GLES20.glVertexAttribPointer(posHandle, 2, GLES20.GL_FLOAT, false, 0, vertexBuf)
            GLES20.glEnableVertexAttribArray(texHandle)
            GLES20.glVertexAttribPointer(texHandle, 2, GLES20.GL_FLOAT, false, 0, texBuf)

            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
            GLES20.glDisableVertexAttribArray(posHandle)
            GLES20.glDisableVertexAttribArray(texHandle)
        }

        fun setPresentationTime(nsecs: Long) {
            EGLExt.eglPresentationTimeANDROID(eglDisplay, eglSurface, nsecs)
        }

        fun swapBuffers() {
            EGL14.eglSwapBuffers(eglDisplay, eglSurface)
        }

        fun release() {
            if (eglDisplay != EGL14.EGL_NO_DISPLAY) {
                EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
                EGL14.eglDestroySurface(eglDisplay, eglSurface)
                EGL14.eglDestroyContext(eglDisplay, eglContext)
                EGL14.eglReleaseThread()
                EGL14.eglTerminate(eglDisplay)
            }
            surface.release()
            eglDisplay = EGL14.EGL_NO_DISPLAY
            eglContext = EGL14.EGL_NO_CONTEXT
            eglSurface = EGL14.EGL_NO_SURFACE
        }
    }
}
