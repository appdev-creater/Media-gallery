package com.kromavault.gallery.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.Face
import com.google.mlkit.vision.face.FaceContour
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import com.google.mlkit.vision.face.FaceLandmark
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import java.io.FileOutputStream
import kotlin.coroutines.resume
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

data class BrushStroke(
    val points: List<Pair<Float, Float>>, // normalized 0..1 inside cropped cutout bitmap
    val isErase: Boolean,
    val radiusFraction: Float
)

object FaceDetectorNative {

    suspend fun detectFaces(
        context: Context,
        uriString: String,
        mediaIdForThumbCache: String? = null,
        maxDecodeDim: Int = 1400
    ): List<DetectedFaceData> {
        val bitmap = ImageFilterEngine.loadDecodedBitmap(context, uriString, maxDecodeDim)
            ?: return emptyList()

        return try {
            val faces = detectFacesInBitmap(bitmap)
            if (mediaIdForThumbCache != null && faces.isNotEmpty()) {
                faces.forEach { face ->
                    saveFaceThumbFromBitmap(
                        context = context,
                        full = bitmap,
                        boundingBox = face.boundingBox,
                        cacheKey = "${mediaIdForThumbCache}_${face.id}"
                    )
                }
            }
            faces
        } finally {
            bitmap.recycle()
        }
    }

    suspend fun detectFacesInBitmap(bitmap: Bitmap): List<DetectedFaceData> {
        if (bitmap.isRecycled || bitmap.width < 8 || bitmap.height < 8) return emptyList()
        val rawFaces = suspendCancellableCoroutine<List<Face>> { cont ->
            val options = FaceDetectorOptions.Builder()
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                .setContourMode(FaceDetectorOptions.CONTOUR_MODE_ALL)
                .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
                .setMinFaceSize(0.08f)
                .build()

            val detector = FaceDetection.getClient(options)
            val image = InputImage.fromBitmap(bitmap, 0)

            detector.process(image)
                .addOnSuccessListener { faces ->
                    detector.close()
                    if (cont.isActive) cont.resume(faces)
                }
                .addOnFailureListener {
                    detector.close()
                    if (cont.isActive) cont.resume(emptyList())
                }
        }
        if (rawFaces.isEmpty() || bitmap.isRecycled) return emptyList()

        val imgW = bitmap.width.toFloat().coerceAtLeast(1f)
        val imgH = bitmap.height.toFloat().coerceAtLeast(1f)

        return rawFaces.mapIndexed { idx, face ->
            val box = face.boundingBox
            val nx = ((box.left / imgW) * 1000f).roundToInt().coerceIn(0, 990)
            val ny = ((box.top / imgH) * 1000f).roundToInt().coerceIn(0, 990)
            val nw = ((box.width() / imgW) * 1000f).roundToInt().coerceIn(20, 1000 - nx)
            val nh = ((box.height() / imgH) * 1000f).roundToInt().coerceIn(20, 1000 - ny)

            val yawDeg = (-face.headEulerAngleY).roundToInt().coerceIn(-90, 90)
            val pitchDeg = face.headEulerAngleX.roundToInt().coerceIn(-45, 45)
            val rollDeg = face.headEulerAngleZ.roundToInt().coerceIn(-45, 45)

            val rawContour = face.getContour(FaceContour.FACE)?.points
            val faceMaskContour = mutableListOf<NormalizedPoint>()
            val headContour = mutableListOf<NormalizedPoint>()

            if (rawContour != null && rawContour.size >= 8) {
                val step = max(1, rawContour.size / 22)
                val cx = nx + nw / 2f
                val cy = ny + nh / 2f
                rawContour.filterIndexed { i, _ -> i % step == 0 }.forEach { pt ->
                    val px = ((pt.x / imgW) * 1000f).roundToInt().coerceIn(2, 998)
                    val py = ((pt.y / imgH) * 1000f).roundToInt().coerceIn(2, 998)
                    faceMaskContour += NormalizedPoint(px, py)

                    val dx = px - cx
                    val dy = py - cy
                    val hx = (cx + dx * 1.16f).roundToInt().coerceIn(2, 998)
                    val hy = (cy + dy * if (dy < 0) 1.34f else 1.06f)
                        .roundToInt()
                        .coerceIn(2, 998)
                    headContour += NormalizedPoint(hx, hy)
                }
            }

            val sig = runCatching { computeFaceSignature(face, bitmap, box) }.getOrDefault(emptyList())

            DetectedFaceData(
                id = "face_${idx + 1}_${nx}_${ny}",
                angleCategory = formatAngleLabel(yawDeg, pitchDeg, rollDeg),
                yawDeg = yawDeg,
                pitchDeg = pitchDeg,
                rollDeg = rollDeg,
                boundingBox = NormalizedRect(nx, ny, nw, nh),
                faceMaskContour = faceMaskContour,
                headContour = headContour,
                signature = sig
            )
        }
    }

    fun cropAroundFace(
        source: Bitmap,
        face: DetectedFaceData,
        includeHeadAndHair: Boolean
    ): Pair<Bitmap, NormalizedRect> {
        val box = face.boundingBox
        val padX = if (includeHeadAndHair) (box.width * 0.28f).roundToInt() else (box.width * 0.16f).roundToInt()
        val padTop = if (includeHeadAndHair) (box.height * 0.42f).roundToInt() else (box.height * 0.16f).roundToInt()
        val padBot = if (includeHeadAndHair) (box.height * 0.18f).roundToInt() else (box.height * 0.14f).roundToInt()

        val nx1 = max(0, box.x - padX)
        val ny1 = max(0, box.y - padTop)
        val nx2 = min(1000, box.x + box.width + padX)
        val ny2 = min(1000, box.y + box.height + padBot)

        val px = ((nx1 / 1000f) * source.width).roundToInt().coerceIn(0, max(0, source.width - 1))
        val py = ((ny1 / 1000f) * source.height).roundToInt().coerceIn(0, max(0, source.height - 1))
        val pw = (((nx2 - nx1) / 1000f) * source.width).roundToInt().coerceIn(1, source.width - px)
        val ph = (((ny2 - ny1) / 1000f) * source.height).roundToInt().coerceIn(1, source.height - py)

        val cropped = Bitmap.createBitmap(source, px, py, pw, ph)
        return cropped to NormalizedRect(nx1, ny1, nx2 - nx1, ny2 - ny1)
    }

    fun generateFaceCutoutBitmap(
        croppedSource: Bitmap,
        cropNormRect: NormalizedRect,
        face: DetectedFaceData,
        includeHeadAndHair: Boolean,
        featherPercent: Int,
        strokes: List<BrushStroke>
    ): Bitmap {
        val w = croppedSource.width.coerceAtLeast(1)
        val h = croppedSource.height.coerceAtLeast(1)

        val maskBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val maskCanvas = Canvas(maskBmp)

        val contour = if (includeHeadAndHair && face.headContour.size >= 6) {
            face.headContour
        } else {
            face.faceMaskContour
        }

        val maskPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            style = Paint.Style.FILL
            val blurRadius = ((100 - featherPercent.coerceIn(5, 100)) / 100f) * (min(w, h) * 0.08f)
            if (blurRadius > 0.5f) {
                maskFilter = BlurMaskFilter(blurRadius, BlurMaskFilter.Blur.NORMAL)
            }
        }

        if (contour.size >= 6) {
            val path = Path()
            contour.forEachIndexed { idx, pt ->
                val lx = ((pt.x - cropNormRect.x) / cropNormRect.width.toFloat().coerceAtLeast(1f)) * w
                val ly = ((pt.y - cropNormRect.y) / cropNormRect.height.toFloat().coerceAtLeast(1f)) * h
                if (idx == 0) path.moveTo(lx, ly) else path.lineTo(lx, ly)
            }
            path.close()
            maskCanvas.drawPath(path, maskPaint)
        } else {
            val cx = ((face.boundingBox.x + face.boundingBox.width / 2f - cropNormRect.x) /
                cropNormRect.width.toFloat().coerceAtLeast(1f)) * w
            val cy = ((face.boundingBox.y + face.boundingBox.height / 2f - cropNormRect.y) /
                cropNormRect.height.toFloat().coerceAtLeast(1f)) * h
            val rx = (face.boundingBox.width / cropNormRect.width.toFloat().coerceAtLeast(1f)) * w * 0.52f
            val ry = (face.boundingBox.height / cropNormRect.height.toFloat().coerceAtLeast(1f)) * h * 0.60f
            maskCanvas.drawOval(cx - rx, cy - ry, cx + rx, cy + ry, maskPaint)
        }

        // Apply custom brush / eraser strokes
        strokes.forEach { stroke ->
            if (stroke.points.isEmpty()) return@forEach
            val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeCap = Paint.Cap.ROUND
                strokeJoin = Paint.Join.ROUND
                strokeWidth = (stroke.radiusFraction * min(w, h)).coerceAtLeast(6f)
                if (stroke.isErase) {
                    color = android.graphics.Color.TRANSPARENT
                    xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)
                } else {
                    color = android.graphics.Color.WHITE
                }
            }
            val p = Path()
            stroke.points.forEachIndexed { idx, (fx, fy) ->
                val x = fx * w
                val y = fy * h
                if (idx == 0) p.moveTo(x, y) else p.lineTo(x, y)
            }
            if (stroke.points.size == 1) {
                val (fx, fy) = stroke.points.first()
                maskCanvas.drawCircle(fx * w, fy * h, strokePaint.strokeWidth / 2f, strokePaint)
            } else {
                maskCanvas.drawPath(p, strokePaint)
            }
        }

        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val outCanvas = Canvas(out)
        outCanvas.drawBitmap(croppedSource, 0f, 0f, null)
        val xferPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
        }
        outCanvas.drawBitmap(maskBmp, 0f, 0f, xferPaint)
        maskBmp.recycle()
        return out
    }

    fun saveCutoutPng(context: Context, bitmap: Bitmap, fileId: String): String {
        val dir = File(context.filesDir, "face_masks")
        if (!dir.exists()) dir.mkdirs()
        val file = File(dir, "$fileId.png")
        FileOutputStream(file).use { out ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        }
        return file.absolutePath
    }

    fun formatAngleLabel(yawDeg: Int, pitchDeg: Int, rollDeg: Int): String {
        val base = when {
            pitchDeg >= 18 -> "High"
            pitchDeg <= -18 -> "Low"
            yawDeg <= -48 -> "Profile Left"
            yawDeg < -14 -> "3/4 Left"
            yawDeg >= 48 -> "Profile Right"
            yawDeg > 14 -> "3/4 Right"
            else -> "Front"
        }
        val extra = when {
            abs(rollDeg) >= 18 -> " Tilt ${rollDeg}°"
            else -> ""
        }
        return "$base (${yawDeg}°/${pitchDeg}°)$extra"
    }

    fun angleDistanceDeg(
        yaw1: Int,
        pitch1: Int,
        roll1: Int,
        yaw2: Int,
        pitch2: Int,
        roll2: Int
    ): Float {
        val dy = (yaw1 - yaw2).toFloat()
        val dp = (pitch1 - pitch2).toFloat()
        val dr = (roll1 - roll2).toFloat() * 0.45f
        return sqrt(dy * dy + dp * dp + dr * dr)
    }

    fun findDuplicateAngle(
        existing: List<FaceAngleRecord>,
        yawDeg: Int,
        pitchDeg: Int,
        rollDeg: Int,
        thresholdDeg: Float = 13f
    ): FaceAngleRecord? {
        return existing
            .map { rec -> rec to angleDistanceDeg(rec.yawDeg, rec.pitchDeg, rec.rollDeg, yawDeg, pitchDeg, rollDeg) }
            .filter { it.second <= thresholdDeg }
            .minByOrNull { it.second }
            ?.first
    }

    fun ensureFaceThumbCache(
        context: Context,
        uriString: String,
        boundingBox: NormalizedRect,
        cacheKey: String
    ): String? {
        val dir = File(context.cacheDir, "face_thumbs")
        if (!dir.exists()) dir.mkdirs()
        val outFile = File(dir, "$cacheKey.jpg")
        if (outFile.exists() && outFile.length() > 100L) {
            return outFile.absolutePath
        }
        val full = ImageFilterEngine.loadDecodedBitmap(context, uriString, 900) ?: return null
        return try {
            saveFaceThumbFromBitmap(context, full, boundingBox, cacheKey)
        } finally {
            full.recycle()
        }
    }

    private fun saveFaceThumbFromBitmap(
        context: Context,
        full: Bitmap,
        boundingBox: NormalizedRect,
        cacheKey: String
    ): String? {
        val dir = File(context.cacheDir, "face_thumbs")
        if (!dir.exists()) dir.mkdirs()
        val outFile = File(dir, "$cacheKey.jpg")
        if (outFile.exists() && outFile.length() > 100L) {
            return outFile.absolutePath
        }
        return try {
            val w = full.width.coerceAtLeast(1)
            val h = full.height.coerceAtLeast(1)
            val padX = (boundingBox.width * 0.24f).roundToInt()
            val padY = (boundingBox.height * 0.28f).roundToInt()
            val nx1 = max(0, boundingBox.x - padX)
            val ny1 = max(0, boundingBox.y - padY)
            val nx2 = min(1000, boundingBox.x + boundingBox.width + padX)
            val ny2 = min(1000, boundingBox.y + boundingBox.height + (padY * 0.7f).roundToInt())

            val px = ((nx1 / 1000f) * w).roundToInt().coerceIn(0, max(0, w - 1))
            val py = ((ny1 / 1000f) * h).roundToInt().coerceIn(0, max(0, h - 1))
            val pw = (((nx2 - nx1) / 1000f) * w).roundToInt().coerceIn(1, w - px)
            val ph = (((ny2 - ny1) / 1000f) * h).roundToInt().coerceIn(1, h - py)

            val cropped = Bitmap.createBitmap(full, px, py, pw, ph)
            val side = 180
            val scaled = Bitmap.createScaledBitmap(cropped, side, side, true)
            if (scaled !== cropped) cropped.recycle()
            FileOutputStream(outFile).use { out ->
                scaled.compress(Bitmap.CompressFormat.JPEG, 88, out)
            }
            scaled.recycle()
            outFile.absolutePath
        } catch (_: Exception) {
            null
        }
    }

    const val SIGNATURE_DIM = 64
    private const val GEOM_DIM = 24
    const val CLUSTER_SIM_THRESHOLD = 0.70f
    const val MATCH_SIM_THRESHOLD = 0.65f
    const val COMPARE_MIN_THRESHOLD = 0.46f
    const val COMPARE_MAX_THRESHOLD = 0.74f

    fun maxFaceSimilarity(sig: List<Float>, bank: List<List<Float>>): Float {
        if (sig.size != SIGNATURE_DIM || bank.isEmpty()) return 0f
        var best = 0f
        for (ref in bank) {
            if (ref.size == SIGNATURE_DIM) {
                val s = faceSimilarity(sig, ref)
                if (s > best) best = s
            }
        }
        return best
    }

    fun faceSimilarity(sigA: List<Float>, sigB: List<Float>): Float {
        if (sigA.size != SIGNATURE_DIM || sigB.size != SIGNATURE_DIM) return 0f
        val cosGeom = sliceCosine(sigA, sigB, 0, GEOM_DIM).coerceIn(0f, 1f)
        val cosTex = sliceCosine(sigA, sigB, GEOM_DIM, SIGNATURE_DIM).coerceIn(0f, 1f)
        if (cosGeom < 0.15f || cosTex < 0.10f) {
            return (min(cosGeom, cosTex) * 0.8f).coerceIn(0f, 1f)
        }
        val linear = 0.42f * cosGeom + 0.58f * cosTex
        val harmonic = sqrt((cosGeom * cosTex).toDouble()).toFloat()
        return (linear * 0.68f + harmonic * 0.32f).coerceIn(0f, 1f)
    }

    private fun sliceCosine(a: List<Float>, b: List<Float>, start: Int, end: Int): Float {
        var dot = 0f
        var na = 0f
        var nb = 0f
        for (i in start until end) {
            val x = a[i]
            val y = b[i]
            dot += x * y
            na += x * x
            nb += y * y
        }
        val denom = sqrt(na) * sqrt(nb)
        if (denom <= 1e-5f) return 0f
        return (dot / denom).coerceIn(-1f, 1f)
    }

    fun normalizeL2(vec: FloatArray): List<Float> {
        if (vec.size == SIGNATURE_DIM) {
            // Normalize geometry block (0..23) and texture block (24..63) independently
            normalizeSlice(vec, 0, GEOM_DIM)
            normalizeSlice(vec, GEOM_DIM, SIGNATURE_DIM)
            return vec.toList()
        }
        normalizeSlice(vec, 0, vec.size)
        return vec.toList()
    }

    private fun normalizeSlice(arr: FloatArray, start: Int, end: Int) {
        var sq = 0.0
        for (i in start until end) sq += arr[i] * arr[i]
        val norm = sqrt(sq).toFloat().coerceAtLeast(1e-4f)
        for (i in start until end) arr[i] /= norm
    }

    private fun computeFaceSignature(
        face: Face,
        bitmap: Bitmap,
        box: android.graphics.Rect
    ): List<Float> {
        val boxW = box.width().toFloat().coerceAtLeast(1f)
        val boxH = box.height().toFloat().coerceAtLeast(1f)
        val cx = box.exactCenterX()
        val cy = box.exactCenterY()

        val rollRad = Math.toRadians((-face.headEulerAngleZ).toDouble())
        val cosRoll = kotlin.math.cos(rollRad).toFloat()
        val sinRoll = kotlin.math.sin(rollRad).toFloat()
        val yawDegAbs = abs(face.headEulerAngleY).coerceIn(0f, 60f)
        val yawComp = (1f / kotlin.math.cos(Math.toRadians(yawDegAbs.toDouble())).toFloat().coerceAtLeast(0.50f))
            .coerceIn(1f, 1.85f)

        fun rotatePoint(pt: android.graphics.PointF?): android.graphics.PointF? {
            if (pt == null) return null
            val dx = pt.x - cx
            val dy = pt.y - cy
            return android.graphics.PointF(
                cx + dx * cosRoll - dy * sinRoll,
                cy + dx * sinRoll + dy * cosRoll
            )
        }

        fun contourCenter(type: Int): android.graphics.PointF? {
            val pts = face.getContour(type)?.points ?: return null
            if (pts.isEmpty()) return null
            var sx = 0f
            var sy = 0f
            pts.forEach { p ->
                val r = rotatePoint(p)!!
                sx += r.x
                sy += r.y
            }
            return android.graphics.PointF(sx / pts.size, sy / pts.size)
        }

        val leftEye = rotatePoint(face.getLandmark(FaceLandmark.LEFT_EYE)?.position)
            ?: contourCenter(FaceContour.LEFT_EYE)
        val rightEye = rotatePoint(face.getLandmark(FaceLandmark.RIGHT_EYE)?.position)
            ?: contourCenter(FaceContour.RIGHT_EYE)
        val nose = rotatePoint(face.getLandmark(FaceLandmark.NOSE_BASE)?.position)
            ?: contourCenter(FaceContour.NOSE_BOTTOM)
        val mouthLeft = rotatePoint(face.getLandmark(FaceLandmark.MOUTH_LEFT)?.position)
        val mouthRight = rotatePoint(face.getLandmark(FaceLandmark.MOUTH_RIGHT)?.position)
        val mouthBottom = rotatePoint(face.getLandmark(FaceLandmark.MOUTH_BOTTOM)?.position)
            ?: contourCenter(FaceContour.LOWER_LIP_BOTTOM)
        val leftCheek = rotatePoint(face.getLandmark(FaceLandmark.LEFT_CHEEK)?.position)
        val rightCheek = rotatePoint(face.getLandmark(FaceLandmark.RIGHT_CHEEK)?.position)

        val eyeMid = if (leftEye != null && rightEye != null) {
            android.graphics.PointF((leftEye.x + rightEye.x) * 0.5f, (leftEye.y + rightEye.y) * 0.5f)
        } else null

        val rawInterEyePx = if (leftEye != null && rightEye != null) {
            hypot((rightEye.x - leftEye.x).toDouble(), (rightEye.y - leftEye.y).toDouble()).toFloat()
        } else 0f
        val eyeSpanPx = max(8f, if (rawInterEyePx > 4f) rawInterEyePx * yawComp else boxW * 0.36f)
        val faceVerticalSpanPx = if (eyeMid != null && mouthBottom != null) {
            max(10f, abs(mouthBottom.y - eyeMid.y))
        } else {
            boxH * 0.48f
        }

        fun distNorm(a: android.graphics.PointF?, b: android.graphics.PointF?): Float {
            if (a == null || b == null) return 0f
            val dx = (a.x - b.x) * yawComp
            val dy = a.y - b.y
            return hypot(dx.toDouble(), dy.toDouble()).toFloat() / eyeSpanPx
        }

        fun horizSpanNorm(a: android.graphics.PointF?, b: android.graphics.PointF?): Float {
            if (a == null || b == null) return 0f
            return (abs(a.x - b.x) * yawComp) / eyeSpanPx
        }

        val leftEyePts = face.getContour(FaceContour.LEFT_EYE)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()
        val rightEyePts = face.getContour(FaceContour.RIGHT_EYE)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()
        val leftBrowPts = face.getContour(FaceContour.LEFT_EYEBROW_TOP)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()
        val rightBrowPts = face.getContour(FaceContour.RIGHT_EYEBROW_TOP)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()
        val noseBottomPts = face.getContour(FaceContour.NOSE_BOTTOM)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()
        val upperLipTop = face.getContour(FaceContour.UPPER_LIP_TOP)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()
        val lowerLipBot = face.getContour(FaceContour.LOWER_LIP_BOTTOM)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()
        val faceOvalPts = face.getContour(FaceContour.FACE)?.points?.mapNotNull { rotatePoint(it) }.orEmpty()

        fun contourSpanX(pts: List<android.graphics.PointF>): Float =
            if (pts.size < 2) 0f else ((pts.maxOf { it.x } - pts.minOf { it.x }) * yawComp) / eyeSpanPx

        fun contourSpanY(pts: List<android.graphics.PointF>): Float =
            if (pts.size < 2) 0f else (pts.maxOf { it.y } - pts.minOf { it.y }) / eyeSpanPx

        val eyeAspect = run {
            val lAsp = if (leftEyePts.size >= 4) contourSpanY(leftEyePts) / contourSpanX(leftEyePts).coerceAtLeast(0.1f) else 0.34f
            val rAsp = if (rightEyePts.size >= 4) contourSpanY(rightEyePts) / contourSpanX(rightEyePts).coerceAtLeast(0.1f) else 0.34f
            (lAsp + rAsp) * 0.5f
        }
        val eyeWidthRatio = run {
            val lW = if (leftEyePts.size >= 4) contourSpanX(leftEyePts) else 0.32f
            val rW = if (rightEyePts.size >= 4) contourSpanX(rightEyePts) else 0.32f
            (lW + rW) * 0.5f
        }
        val browHeight = run {
            val lB = if (leftBrowPts.isNotEmpty() && leftEye != null) (leftEye.y - leftBrowPts.minOf { it.y }) / eyeSpanPx else 0.25f
            val rB = if (rightBrowPts.isNotEmpty() && rightEye != null) (rightEye.y - rightBrowPts.minOf { it.y }) / eyeSpanPx else 0.25f
            (lB + rB) * 0.5f
        }
        val browInnerGap = if (leftBrowPts.isNotEmpty() && rightBrowPts.isNotEmpty()) {
            (abs(rightBrowPts.minOf { it.x } - leftBrowPts.maxOf { it.x }) * yawComp) / eyeSpanPx
        } else 0.42f

        val noseWidth = if (noseBottomPts.size >= 2) contourSpanX(noseBottomPts) else 0.55f
        val noseToLip = if (nose != null && upperLipTop.isNotEmpty()) {
            abs(upperLipTop.minOf { it.y } - nose.y) / eyeSpanPx
        } else 0.26f
        val lipThickness = if (upperLipTop.isNotEmpty() && lowerLipBot.isNotEmpty()) {
            abs(lowerLipBot.maxOf { it.y } - upperLipTop.minOf { it.y }) / eyeSpanPx
        } else 0.32f

        val mouthW = horizSpanNorm(mouthLeft, mouthRight).takeIf { it > 0.1f } ?: contourSpanX(upperLipTop).takeIf { it > 0.1f } ?: 0.95f
        val cheekW = horizSpanNorm(leftCheek, rightCheek).takeIf { it > 0.1f } ?: 1.48f
        val eyeToNose = (distNorm(leftEye, nose) + distNorm(rightEye, nose)) * 0.5f
        val noseToMouth = distNorm(nose, mouthBottom)
        val eyeToMouth = (distNorm(leftEye, mouthLeft) + distNorm(rightEye, mouthRight)) * 0.5f
        val vertToEyeRatio = (faceVerticalSpanPx / eyeSpanPx).coerceIn(0.65f, 1.75f)
        val aspect = ((boxW * yawComp) / boxH).coerceIn(0.50f, 1.45f)

        // 8-band vertical facial contour width profile (cheekbone -> jaw -> chin shape)
        val faceProfileBands = FloatArray(8)
        var chinToMouthRatio = 0.45f
        if (faceOvalPts.size >= 16) {
            val minY = faceOvalPts.minOf { it.y }
            val maxY = faceOvalPts.maxOf { it.y }
            val ovalH = (maxY - minY).coerceAtLeast(10f)
            if (mouthBottom != null) {
                chinToMouthRatio = ((maxY - mouthBottom.y) / eyeSpanPx).coerceIn(0.15f, 0.85f)
            }
            for (b in 0 until 8) {
                val bandLo = minY + (b / 8f) * ovalH
                val bandHi = minY + ((b + 1) / 8f) * ovalH
                val pts = faceOvalPts.filter { it.y in bandLo..bandHi }
                val bandW = if (pts.size >= 2) {
                    ((pts.maxOf { it.x } - pts.minOf { it.x }) * yawComp) / eyeSpanPx
                } else {
                    1.65f - abs(b - 3.5f) * 0.18f
                }
                val expected = 1.75f - abs(b - 3.2f) * 0.16f
                faceProfileBands[b] = (bandW - expected) * 1.6f
            }
        }

        val geom = FloatArray(GEOM_DIM)
        geom[0] = (aspect - 0.80f) * 2.2f
        geom[1] = (vertToEyeRatio - 1.12f) * 2.8f
        geom[2] = (mouthW - 0.98f) * 2.1f
        geom[3] = (cheekW - 1.48f) * 1.9f
        geom[4] = (eyeToNose - 0.78f) * 2.2f
        geom[5] = (noseToMouth - 0.54f) * 2.2f
        geom[6] = (eyeToMouth - 1.22f) * 2.0f
        geom[7] = (chinToMouthRatio - 0.45f) * 2.2f
        geom[8] = (noseWidth - 0.54f) * 2.4f
        geom[9] = (noseToLip - 0.25f) * 2.6f
        geom[10] = (lipThickness - 0.30f) * 2.2f
        geom[11] = (eyeAspect - 0.34f) * 2.8f
        geom[12] = (eyeWidthRatio - 0.33f) * 2.8f
        geom[13] = (browHeight - 0.26f) * 2.4f
        geom[14] = (browInnerGap - 0.42f) * 2.2f
        geom[15] = ((eyeMid?.let { (box.bottom - it.y) / eyeSpanPx } ?: 1.55f) - 1.55f) * 1.6f
        for (b in 0 until 8) {
            geom[16 + b] = faceProfileBands[b]
        }

        // Part B (24..63, 40 dims): True Eye-Aligned, Face-Mask-Clipped Local-Contrast Texture
        // Rotate eyeMid/anchor back to bitmap coordinates (+rollRad)
        val invCos = cosRoll
        val invSin = -sinRoll
        val anchorRotX = eyeMid?.x ?: cx
        val anchorRotY = if (eyeMid != null && mouthBottom != null) {
            eyeMid.y * 0.52f + mouthBottom.y * 0.48f
        } else {
            box.top + boxH * 0.48f
        }
        val dxA = anchorRotX - cx
        val dyA = anchorRotY - cy
        val bmpAnchorX = cx + dxA * invCos - dyA * invSin
        val bmpAnchorY = cy + dxA * invSin + dyA * invCos

        // Elliptical face-mask crop strictly inside facial skin/features (no hair/background)
        val halfW = if (rawInterEyePx > 4f) rawInterEyePx * 1.05f else boxW * 0.36f
        val halfH = faceVerticalSpanPx * 1.15f
        val bmpW = bitmap.width.coerceAtLeast(1)
        val bmpH = bitmap.height.coerceAtLeast(1)

        val gridN = 16
        val luma = Array(gridN) { FloatArray(gridN) }
        val rbDiff = Array(gridN) { FloatArray(gridN) }
        val gbDiff = Array(gridN) { FloatArray(gridN) }
        val maskValid = Array(gridN) { BooleanArray(gridN) }

        for (gy in 0 until gridN) {
            val v = -1f + ((gy + 0.5f) / gridN) * 2f
            for (gx in 0 until gridN) {
                val u = -1f + ((gx + 0.5f) / gridN) * 2f
                // Strict elliptical face mask clip (top cheeks/brows to chin, ignoring corners/background)
                val ellip = (u * u) / 0.96f + ((v - 0.04f) * (v - 0.04f)) / 1.04f
                if (ellip > 1.0f) continue
                maskValid[gy][gx] = true

                val lx = u * halfW
                val ly = v * halfH
                val bx = (bmpAnchorX + lx * invCos - ly * invSin).roundToInt().coerceIn(0, bmpW - 1)
                val by = (bmpAnchorY + lx * invSin + ly * invCos).roundToInt().coerceIn(0, bmpH - 1)
                val px = bitmap.getPixel(bx, by)
                val r = ((px shr 16) and 0xFF) / 255f
                val g = ((px shr 8) and 0xFF) / 255f
                val b = (px and 0xFF) / 255f
                luma[gy][gx] = sqrt((0.299f * r + 0.587f * g + 0.114f * b).toDouble()).toFloat() // gamma compression
                rbDiff[gy][gx] = r - b
                gbDiff[gy][gx] = g - 0.5f * (r + b)
            }
        }

        // Local 5x5 difference-of-box illumination normalization inside face mask (kills side-shadows!)
        val normLuma = Array(gridN) { FloatArray(gridN) }
        for (gy in 0 until gridN) {
            for (gx in 0 until gridN) {
                if (!maskValid[gy][gx]) continue
                var sum = 0f
                var cnt = 0
                for (dy in -2..2) {
                    val ny = gy + dy
                    if (ny !in 0 until gridN) continue
                    for (dx in -2..2) {
                        val nx = gx + dx
                        if (nx in 0 until gridN && maskValid[ny][nx]) {
                            sum += luma[ny][nx]
                            cnt++
                        }
                    }
                }
                val localMean = if (cnt > 0) sum / cnt else luma[gy][gx]
                normLuma[gy][gx] = (luma[gy][gx] - localMean).coerceIn(-0.35f, 0.35f)
            }
        }

        // Aggregate into 4x4 face-masked blocks:
        // 16 local-contrast luma means + 16 oriented edge gradient pairs (horiz/vert) + 8 chroma offsets = 40 dims
        val tex = FloatArray(SIGNATURE_DIM - GEOM_DIM)
        var tPos = 0
        val chromaMeanRb = run {
            var s = 0f
            var c = 0
            for (y in 0 until gridN) for (x in 0 until gridN) if (maskValid[y][x]) { s += rbDiff[y][x]; c++ }
            if (c > 0) s / c else 0f
        }
        val chromaMeanGb = run {
            var s = 0f
            var c = 0
            for (y in 0 until gridN) for (x in 0 until gridN) if (maskValid[y][x]) { s += gbDiff[y][x]; c++ }
            if (c > 0) s / c else 0f
        }

        val edgeEnergyH = FloatArray(16)
        val quadRb = FloatArray(4)
        val quadGb = FloatArray(4)
        val quadCnt = IntArray(4)

        for (by in 0 until 4) {
            for (bx in 0 until 4) {
                var sumL = 0f
                var sumGx = 0f
                var sumGy = 0f
                var cnt = 0
                val qIdx = (by / 2) * 2 + (bx / 2)
                for (sy in 0 until 4) {
                    val py = by * 4 + sy
                    for (sx in 0 until 4) {
                        val px = bx * 4 + sx
                        if (!maskValid[py][px]) continue
                        sumL += normLuma[py][px]
                        val rx = (px + 1).coerceAtMost(gridN - 1)
                        val lx = (px - 1).coerceAtLeast(0)
                        val dyP = (py + 1).coerceAtMost(gridN - 1)
                        val uyP = (py - 1).coerceAtLeast(0)
                        if (maskValid[py][rx] && maskValid[py][lx]) {
                            sumGx += abs(normLuma[py][rx] - normLuma[py][lx])
                        }
                        if (maskValid[dyP][px] && maskValid[uyP][px]) {
                            sumGy += abs(normLuma[dyP][px] - normLuma[uyP][px])
                        }
                        quadRb[qIdx] += (rbDiff[py][px] - chromaMeanRb)
                        quadGb[qIdx] += (gbDiff[py][px] - chromaMeanGb)
                        quadCnt[qIdx]++
                        cnt++
                    }
                }
                val bIdx = by * 4 + bx
                tex[tPos++] = if (cnt > 0) (sumL / cnt) * 14f else 0f
                edgeEnergyH[bIdx] = if (cnt > 0) ((sumGx - sumGy) / cnt) * 9f else 0f
            }
        }
        for (i in 0 until 16) tex[tPos++] = edgeEnergyH[i]
        for (q in 0 until 4) {
            val c = quadCnt[q].coerceAtLeast(1)
            tex[tPos++] = (quadRb[q] / c) * 6f
            tex[tPos++] = (quadGb[q] / c) * 6f
        }

        val combined = FloatArray(SIGNATURE_DIM)
        for (i in 0 until GEOM_DIM) combined[i] = geom[i]
        for (i in 0 until (SIGNATURE_DIM - GEOM_DIM)) combined[GEOM_DIM + i] = tex[i]
        return normalizeL2(combined)
    }
}
