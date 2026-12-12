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

    suspend fun detectFaces(context: Context, uriString: String): List<DetectedFaceData> {
        val bitmap = ImageFilterEngine.loadDecodedBitmap(context, uriString, 1400)
            ?: return emptyList()

        return try {
            detectFacesInBitmap(bitmap)
        } finally {
            bitmap.recycle()
        }
    }

    suspend fun detectFacesInBitmap(bitmap: Bitmap): List<DetectedFaceData> =
        suspendCancellableCoroutine { cont ->
            val options = FaceDetectorOptions.Builder()
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                .setContourMode(FaceDetectorOptions.CONTOUR_MODE_ALL)
                .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
                .setMinFaceSize(0.08f)
                .build()

            val detector = FaceDetection.getClient(options)
            val image = InputImage.fromBitmap(bitmap, 0)
            val imgW = bitmap.width.toFloat().coerceAtLeast(1f)
            val imgH = bitmap.height.toFloat().coerceAtLeast(1f)

            detector.process(image)
                .addOnSuccessListener { faces ->
                    val parsed = faces.mapIndexed { idx, face ->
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

                        val sig = computeGeometricSignature(face, box.width().toFloat(), box.height().toFloat())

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
                    detector.close()
                    if (cont.isActive) cont.resume(parsed)
                }
                .addOnFailureListener {
                    detector.close()
                    if (cont.isActive) cont.resume(emptyList())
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

    fun faceSimilarity(sigA: List<Float>, sigB: List<Float>): Float {
        if (sigA.isEmpty() || sigB.isEmpty() || sigA.size != sigB.size) return 0f
        var dot = 0f
        var normA = 0f
        var normB = 0f
        for (i in sigA.indices) {
            val a = sigA[i]
            val b = sigB[i]
            dot += a * b
            normA += a * a
            normB += b * b
        }
        val denom = sqrt(normA) * sqrt(normB)
        if (denom <= 1e-5f) return 0f
        return (dot / denom).coerceIn(0f, 1f)
    }

    private fun computeGeometricSignature(face: Face, boxW: Float, boxH: Float): List<Float> {
        val scale = max(1f, hypot(boxW.toDouble(), boxH.toDouble()).toFloat())
        val leftEye = face.getLandmark(FaceLandmark.LEFT_EYE)?.position
        val rightEye = face.getLandmark(FaceLandmark.RIGHT_EYE)?.position
        val nose = face.getLandmark(FaceLandmark.NOSE_BASE)?.position
        val mouthLeft = face.getLandmark(FaceLandmark.MOUTH_LEFT)?.position
        val mouthRight = face.getLandmark(FaceLandmark.MOUTH_RIGHT)?.position
        val mouthBottom = face.getLandmark(FaceLandmark.MOUTH_BOTTOM)?.position
        val leftCheek = face.getLandmark(FaceLandmark.LEFT_CHEEK)?.position
        val rightCheek = face.getLandmark(FaceLandmark.RIGHT_CHEEK)?.position

        fun dist(a: android.graphics.PointF?, b: android.graphics.PointF?): Float {
            if (a == null || b == null) return 0f
            return hypot((a.x - b.x).toDouble(), (a.y - b.y).toDouble()).toFloat() / scale
        }

        val interEye = dist(leftEye, rightEye).coerceAtLeast(0.05f)
        val mouthW = dist(mouthLeft, mouthRight)
        val eyeToNoseL = dist(leftEye, nose)
        val eyeToNoseR = dist(rightEye, nose)
        val noseToMouth = dist(nose, mouthBottom)
        val cheekW = dist(leftCheek, rightCheek)
        val eyeToMouthL = dist(leftEye, mouthLeft)
        val eyeToMouthR = dist(rightEye, mouthRight)
        val aspect = (boxW / boxH.coerceAtLeast(1f)).coerceIn(0.4f, 1.8f)

        val vec = listOf(
            aspect,
            interEye,
            mouthW / interEye,
            ((eyeToNoseL + eyeToNoseR) * 0.5f) / interEye,
            noseToMouth / interEye,
            cheekW / interEye,
            ((eyeToMouthL + eyeToMouthR) * 0.5f) / interEye,
            abs(eyeToNoseL - eyeToNoseR) / interEye
        )
        val norm = sqrt(vec.sumOf { (it * it).toDouble() }).toFloat().coerceAtLeast(1e-4f)
        return vec.map { it / norm }
    }
}
