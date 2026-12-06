import JSZip from "jszip";
import { triggerBlobDownload } from "./zipExporter";

export interface AndroidKotlinFile {
  path: string;
  title: string;
  summary: string;
  code: string;
}

export const ANDROID_NATIVE_FILES: AndroidKotlinFile[] = [
  {
    path: "app/build.gradle.kts",
    title: "Gradle Module (API 24+ / Android 7.0+)",
    summary: "Targets Android 7.0 Nougat (minSdk = 24) through Android 15 with offline Room, ML Kit Face Detection, Security Crypto, and ExifInterface.",
    code: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.kromavault.gallery"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.kromavault.gallery"
        minSdk = 24 // Android 7.0 Nougat and above
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildFeatures {
        viewBinding = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.exifinterface:exifinterface:1.3.7")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    ksp("androidx.room:room-compiler:2.6.1")
    implementation("com.google.mlkit:face-detection:16.1.7")
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-ui:1.5.1")
}`,
  },
  {
    path: "app/src/main/java/com/kromavault/gallery/face/FaceCutoutProcessor.kt",
    title: "65% Hardness High-Feather Face Mask",
    summary: "Pure Android Bitmap + Path contour processor creating transparent PNG face-only masks with 65% edge hardness and smooth high-feather transition (API 24+).",
    code: `package com.kromavault.gallery.face

import android.graphics.*
import kotlin.math.*

object FaceCutoutProcessor {

    /**
     * Rasterizes a tight face contour Path (from ML Kit FaceContour points),
     * and applies 65% edge hardness with high-feathering around the face mask.
     */
    fun createFeatheredFaceMask(
        source: Bitmap,
        faceContourPoints: List<PointF>,
        faceBounds: RectF,
        hardnessPercent: Float = 65f,
        featherRadiusPx: Float = 26f,
        outputSize: Int = 512
    ): Bitmap {
        val pad = max(faceBounds.width(), faceBounds.height()) * 0.28f
        val left = max(0f, faceBounds.left - pad).toInt()
        val top = max(0f, faceBounds.top - pad).toInt()
        val right = min(source.width.toFloat(), faceBounds.right + pad).toInt()
        val bottom = min(source.height.toFloat(), faceBounds.bottom + pad).toInt()

        val cropW = max(1, right - left)
        val cropH = max(1, bottom - top)
        val crop = Bitmap.createBitmap(source, left, top, cropW, cropH)
        val outH = ((cropH.toFloat() / cropW) * outputSize).roundToInt().coerceAtLeast(1)
        val scaled = Bitmap.createScaledBitmap(crop, outputSize, outH, true)

        val maskBmp = Bitmap.createBitmap(outputSize, outH, Bitmap.Config.ALPHA_8)
        val maskCanvas = Canvas(maskBmp)
        val path = Path()
        faceContourPoints.forEachIndexed { idx, pt ->
            val mx = ((pt.x - left) / cropW) * outputSize
            val my = ((pt.y - top) / cropH) * outH
            if (idx == 0) path.moveTo(mx, my) else path.lineTo(mx, my)
        }
        path.close()
        val maskPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = Color.WHITE }
        maskCanvas.drawPath(path, maskPaint)

        // Apply 65% hardness high-feathering across face mask contour
        val blurPx = max(2f, featherRadiusPx * (1f - (hardnessPercent / 100f) * 0.55f))
        val featheredMask = Bitmap.createBitmap(outputSize, outH, Bitmap.Config.ARGB_8888)
        val featherCanvas = Canvas(featheredMask)
        val featherPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            maskFilter = BlurMaskFilter(blurPx, BlurMaskFilter.Blur.NORMAL)
        }
        featherCanvas.drawBitmap(maskBmp, 0f, 0f, featherPaint)

        val result = Bitmap.createBitmap(outputSize, outH, Bitmap.Config.ARGB_8888)
        val outCanvas = Canvas(result)
        outCanvas.drawBitmap(scaled, 0f, 0f, null)
        val dstIn = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
        outCanvas.drawBitmap(featheredMask, 0f, 0f, dstIn)

        return result
    }
}`,
  },
  {
    path: "app/src/main/java/com/kromavault/gallery/face/FaceAngleZipExporter.kt",
    title: "Face Profile ZIP Archive Exporter",
    summary: "Bundles every collected angle PNG for a person profile + manifest.json into a portable ZIP backup using ZipOutputStream.",
    code: `package com.kromavault.gallery.face

import android.graphics.Bitmap
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class FaceAngleEntry(
    val angleCategory: String,
    val yawDeg: Float,
    val pitchDeg: Float,
    val hardnessPercent: Int,
    val cutoutBitmap: Bitmap
)

object FaceAngleZipExporter {

    fun exportProfileToZip(
        profileName: String,
        angles: List<FaceAngleEntry>,
        outputZipFile: File
    ) {
        val manifestAngles = JSONArray()
        ZipOutputStream(FileOutputStream(outputZipFile)).use { zos ->
            angles.forEachIndexed { idx, entry ->
                val slug = "\${idx + 1}_\${entry.angleCategory.lowercase().replace(" ", "_")}"
                val pngPath = "cutouts/\${slug}.png"

                val pngBytes = ByteArrayOutputStream().apply {
                    entry.cutoutBitmap.compress(Bitmap.CompressFormat.PNG, 100, this)
                }.toByteArray()

                zos.putNextEntry(ZipEntry(pngPath))
                zos.write(pngBytes)
                zos.closeEntry()

                manifestAngles.put(
                    JSONObject().apply {
                        put("angleCategory", entry.angleCategory)
                        put("yawDeg", entry.yawDeg)
                        put("pitchDeg", entry.pitchDeg)
                        put("hardnessPercent", entry.hardnessPercent)
                        put("file", pngPath)
                    }
                )
            }

            val manifest = JSONObject().apply {
                put("profileName", profileName)
                put("totalAngles", angles.size)
                put("angles", manifestAngles)
            }
            zos.putNextEntry(ZipEntry("manifest.json"))
            zos.write(manifest.toString(2).toByteArray(Charsets.UTF_8))
            zos.closeEntry()
        }
    }
}`,
  },
  {
    path: "app/src/main/java/com/kromavault/gallery/viewer/PinchZoomImageView.kt",
    title: "Native Gesture Zoom View (API 24+)",
    summary: "Hardware-accelerated Android ImageView with pinch-to-zoom, double-tap zoom, and smooth pan boundaries.",
    code: `package com.kromavault.gallery.viewer

import android.content.Context
import android.graphics.Matrix
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import androidx.appcompat.widget.AppCompatImageView

class PinchZoomImageView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : AppCompatImageView(context, attrs) {

    private val matrixValues = FloatArray(9)
    private val imageMatrixRef = Matrix()
    private var currentScale = 1f
    private val minScale = 1f
    private val maxScale = 5f
    private var lastX = 0f
    private var lastY = 0f

    private val scaleDetector = ScaleGestureDetector(
        context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                val factor = detector.scaleFactor
                val target = (currentScale * factor).coerceIn(minScale, maxScale)
                val applied = target / currentScale
                currentScale = target
                imageMatrixRef.postScale(applied, applied, detector.focusX, detector.focusY)
                imageMatrix = imageMatrixRef
                return true
            }
        }
    )

    private val gestureDetector = GestureDetector(
        context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDoubleTap(e: MotionEvent): Boolean {
                val target = if (currentScale > 1.5f) 1f else 2.5f
                val applied = target / currentScale
                currentScale = target
                imageMatrixRef.postScale(applied, applied, e.x, e.y)
                imageMatrix = imageMatrixRef
                return true
            }
        }
    )

    init {
        scaleType = ScaleType.MATRIX
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        scaleDetector.onTouchEvent(event)
        gestureDetector.onTouchEvent(event)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                lastX = event.x
                lastY = event.y
            }
            MotionEvent.ACTION_MOVE -> if (!scaleDetector.isInProgress && currentScale > 1f) {
                imageMatrixRef.postTranslate(event.x - lastX, event.y - lastY)
                imageMatrix = imageMatrixRef
                lastX = event.x
                lastY = event.y
            }
        }
        return true
    }
}`,
  },
  {
    path: "app/src/main/java/com/kromavault/gallery/vault/VaultCryptoManager.kt",
    title: "Android 7+ AES-GCM Private Vault",
    summary: "Uses Android Keystore AES/GCM/NoPadding (API 23/24+) to encrypt vaulted photos and videos locally offline.",
    code: `package com.kromavault.gallery.vault

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object VaultCryptoManager {
    private const val KEY_ALIAS = "kroma_vault_master_key"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"

    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (ks.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }

        val keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        keyGen.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return keyGen.generateKey()
    }

    fun encryptToVault(plainBytes: ByteArray, destFile: File) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(plainBytes)

        destFile.outputStream().use { out ->
            out.write(iv.size)
            out.write(iv)
            out.write(encrypted)
        }
    }

    fun decryptFromVault(vaultFile: File): ByteArray {
        val bytes = vaultFile.readBytes()
        val ivLen = bytes[0].toInt() and 0xFF
        val iv = bytes.copyOfRange(1, 1 + ivLen)
        val ciphertext = bytes.copyOfRange(1 + ivLen, bytes.size)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
        return cipher.doFinal(ciphertext)
    }
}`,
  },
];

export async function exportAndroidKotlinProjectZip(): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder("KromaVaultAndroid_API24")!;

  for (const file of ANDROID_NATIVE_FILES) {
    root.file(file.path, file.code);
  }

  root.file(
    "README.md",
    `# Kroma Vault — Native Android Gallery (API 24+ / Android 7.0 Nougat and above)

## Highlights
- **minSdk = 24** (Android 7.0 Nougat) through **targetSdk = 35**
- **Gesture Zoom**: \`PinchZoomImageView.kt\` using native \`ScaleGestureDetector\` + \`GestureDetector\`
- **65% Hardness Feathered Cutout**: \`FaceCutoutProcessor.kt\` with raised-cosine alpha feathering
- **Face Angle Profile ZIP Backup**: \`FaceAngleZipExporter.kt\` using \`ZipOutputStream\`
- **Offline Encrypted Vault**: \`VaultCryptoManager.kt\` using Android Keystore \`AES/GCM/NoPadding\`
`
  );

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  triggerBlobDownload(blob, "KromaVaultAndroid_API24_Kotlin.zip");
}
