package com.kromavault.gallery.data

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import java.io.File
import kotlin.math.max

/**
 * Protects older and low-RAM devices (especially Android 7 phones) from heavy uploaded AI models:
 * - Enforces RAM- and OS-aware safe file-size caps so oversized models are rejected early.
 * - Requires safe free RAM and free internal storage before importing or loading.
 * - Caps CPU threads on Android 7 / low-RAM devices to reduce heat and lag.
 * - Uses an in-flight crash marker so if Android kills the app (native OOM) while running a
 *   custom model, the next launch automatically reverts to the safe built-in model.
 */
object ModelDeviceGuard {

    private const val PREFS_NAME = "kroma_model_guard"
    private const val KEY_CUTOUT_IN_FLIGHT = "cutout_in_flight"
    private const val KEY_REC_IN_FLIGHT = "rec_in_flight"

    private const val MB = 1024L * 1024L
    private const val MIN_FREE_STORAGE_BYTES = 200L * MB
    private const val LOW_RAM_BYTES = 3584L * MB   // <= 3.5 GB RAM
    private const val MID_RAM_BYTES = 6144L * MB   // <= 6.0 GB RAM

    enum class Slot(val label: String, val prefKey: String) {
        CUTOUT("Face Cutout", KEY_CUTOUT_IN_FLIGHT),
        RECOGNITION("Face Search AI", KEY_REC_IN_FLIGHT)
    }

    private fun memoryInfo(context: Context): ActivityManager.MemoryInfo? {
        return try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return null
            ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        } catch (_: Throwable) {
            null
        }
    }

    fun isLowEndDevice(context: Context): Boolean {
        val info = memoryInfo(context)
        val lowRam = info != null && info.totalMem > 0L && info.totalMem <= LOW_RAM_BYTES
        val oldAndroid = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
        return lowRam || oldAndroid
    }

    fun recommendedThreads(context: Context?): Int {
        if (context == null) return 1
        return if (isLowEndDevice(context)) 1 else 2
    }

    fun maxSafeModelBytes(context: Context, slot: Slot): Long {
        val totalMem = memoryInfo(context)?.totalMem ?: LOW_RAM_BYTES
        val oldAndroid = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
        return when (slot) {
            Slot.CUTOUT -> when {
                oldAndroid || totalMem <= LOW_RAM_BYTES -> 35L * MB
                totalMem <= MID_RAM_BYTES -> 60L * MB
                else -> 150L * MB
            }
            Slot.RECOGNITION -> when {
                oldAndroid || totalMem <= LOW_RAM_BYTES -> 45L * MB
                totalMem <= MID_RAM_BYTES -> 90L * MB
                else -> 180L * MB
            }
        }
    }

    fun safeSizeMessage(context: Context, slot: Slot): String {
        val capMb = maxSafeModelBytes(context, slot) / MB
        val hint = if (slot == Slot.RECOGNITION) {
            "Use a lightweight model like w600k_mbf.onnx (~13 MB) or MobileFaceNet .tflite."
        } else {
            "Use selfie_multiclass_256x256.tflite (~16 MB)."
        }
        return "Too heavy for this phone (safe limit: ${capMb} MB). $hint"
    }

    fun hasEnoughFreeStorage(targetDir: File, additionalBytes: Long): Boolean {
        return try {
            targetDir.usableSpace >= additionalBytes + MIN_FREE_STORAGE_BYTES
        } catch (_: Throwable) {
            true
        }
    }

    fun hasEnoughMemoryToLoad(context: Context?, modelSizeBytes: Long): Boolean {
        if (context == null) return true
        val info = memoryInfo(context) ?: return true
        if (info.lowMemory) return false
        val needed = max(120L * MB, modelSizeBytes * 3L)
        return info.availMem <= 0L || info.availMem >= needed
    }

    fun markInFlight(context: Context?, slot: Slot) {
        if (context == null) return
        runCatching {
            context.applicationContext
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(slot.prefKey, true)
                .commit()
        }
    }

    fun clearInFlight(context: Context?, slot: Slot) {
        if (context == null) return
        runCatching {
            context.applicationContext
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(slot.prefKey, false)
                .commit()
        }
    }

    /**
     * Checks whether the previous process died unexpectedly while a custom model was active.
     * Clears the markers and returns the set of slots that should be auto-reverted to built-in.
     */
    fun consumeInterruptedSlots(context: Context): Set<Slot> {
        return try {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val tripped = mutableSetOf<Slot>()
            val editor = prefs.edit()
            Slot.entries.forEach { slot ->
                if (prefs.getBoolean(slot.prefKey, false)) {
                    tripped += slot
                    editor.putBoolean(slot.prefKey, false)
                }
            }
            if (tripped.isNotEmpty()) {
                editor.apply()
            }
            tripped
        } catch (_: Throwable) {
            emptySet()
        }
    }
}
