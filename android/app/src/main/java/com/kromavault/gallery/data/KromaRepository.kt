package com.kromavault.gallery.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

data class PersistedStoreState(
    val darkMode: Boolean = true,
    val gridDensity: GridDensity = GridDensity.STANDARD_3,
    val pinHash: String? = null,
    val favorites: Set<String> = emptySet(),
    val vaultedIds: Set<String> = emptySet(),
    val customTitles: Map<String, String> = emptyMap(),
    val customFoldersMap: Map<String, String> = emptyMap(),
    val tagsMap: Map<String, List<String>> = emptyMap(),
    val editsMap: Map<String, MediaEdits> = emptyMap(),
    val facesMap: Map<String, List<DetectedFaceData>> = emptyMap(),
    val customFolders: List<GalleryFolder> = emptyList(),
    val faceProfiles: List<FaceProfile> = emptyList(),
    val faceAngles: List<FaceAngleRecord> = emptyList(),
    val mergedClusterTargets: Map<String, String> = emptyMap(),
    val confirmedFaceMediaMap: Map<String, Set<String>> = emptyMap(),
    val rejectedFaceMediaMap: Map<String, Set<String>> = emptyMap(),
    val rejectedMergePairs: Set<String> = emptySet(),
    val faceIndexVersion: Int = 2,
    val cutoutEngineMode: CutoutEngineMode = CutoutEngineMode.CONTOUR,
    val customCutoutModelPath: String? = null,
    val customCutoutModelName: String? = null,
    val recognitionEngineMode: RecognitionEngineMode = RecognitionEngineMode.FACENET_BUILTIN,
    val customRecModelPath: String? = null,
    val customRecModelName: String? = null,
    val customRecModelDim: Int = 512
)

class KromaRepository(private val context: Context) {

    private val storeFile = File(context.filesDir, "kroma_store.json")

    fun sha256(pin: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest("kroma::$pin".toByteArray())
        return digest.joinToString("") { "%02x".format(it) }
    }

    @Synchronized
    fun loadStore(): PersistedStoreState {
        if (!storeFile.exists()) return PersistedStoreState()
        return try {
            if (storeFile.length() <= 0L || storeFile.length() > 32L * 1024L * 1024L) {
                return PersistedStoreState()
            }
            val root = JSONObject(storeFile.readText())
            val favorites = root.optJSONArray("favorites").toStringSet()
            val vaultedIds = root.optJSONArray("vaultedIds").toStringSet()

            val customTitles = mutableMapOf<String, String>()
            root.optJSONObject("customTitles")?.let { obj ->
                obj.keys().forEach { k -> customTitles[k] = obj.optString(k) }
            }

            val customFoldersMap = mutableMapOf<String, String>()
            root.optJSONObject("customFoldersMap")?.let { obj ->
                obj.keys().forEach { k -> customFoldersMap[k] = obj.optString(k) }
            }

            val tagsMap = mutableMapOf<String, List<String>>()
            root.optJSONObject("tagsMap")?.let { obj ->
                obj.keys().forEach { k -> tagsMap[k] = obj.optJSONArray(k).toStringList() }
            }

            val editsMap = mutableMapOf<String, MediaEdits>()
            root.optJSONObject("editsMap")?.let { obj ->
                obj.keys().forEach { k ->
                    obj.optJSONObject(k)?.let { e ->
                        editsMap[k] = MediaEdits(
                            presetId = runCatching { FilterPresetId.valueOf(e.optString("presetId", "ORIGINAL")) }
                                .getOrDefault(FilterPresetId.ORIGINAL),
                            brightness = e.optDouble("brightness", 0.0).toFloat(),
                            contrast = e.optDouble("contrast", 0.0).toFloat(),
                            saturation = e.optDouble("saturation", 0.0).toFloat(),
                            warmth = e.optDouble("warmth", 0.0).toFloat(),
                            vignette = e.optDouble("vignette", 0.0).toFloat(),
                            rotationDeg = e.optInt("rotationDeg", 0),
                            flipHorizontal = e.optBoolean("flipHorizontal", false)
                        )
                    }
                }
            }

            val facesMap = mutableMapOf<String, List<DetectedFaceData>>()
            root.optJSONObject("facesMap")?.let { obj ->
                obj.keys().forEach { k ->
                    val arr = obj.optJSONArray(k) ?: JSONArray()
                    val list = mutableListOf<DetectedFaceData>()
                    for (i in 0 until arr.length()) {
                        val f = arr.optJSONObject(i) ?: continue
                        val box = f.optJSONObject("box") ?: continue
                        list += DetectedFaceData(
                            id = f.optString("id"),
                            angleCategory = f.optString("angleCategory", "Front"),
                            yawDeg = f.optInt("yawDeg", 0),
                            pitchDeg = f.optInt("pitchDeg", 0),
                            rollDeg = f.optInt("rollDeg", 0),
                            boundingBox = NormalizedRect(
                                box.optInt("x"),
                                box.optInt("y"),
                                box.optInt("w"),
                                box.optInt("h")
                            ),
                            faceMaskContour = f.optJSONArray("faceMask").toPointsList(),
                            headContour = f.optJSONArray("head").toPointsList(),
                            signature = f.optJSONArray("signature").toFloatList()
                        )
                    }
                    facesMap[k] = list
                }
            }

            val folders = mutableListOf<GalleryFolder>()
            root.optJSONArray("customFolders")?.let { arr ->
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    folders += GalleryFolder(
                        id = o.optString("id"),
                        name = o.optString("name"),
                        description = o.optString("description"),
                        isDeviceBucket = false,
                        createdAtMs = o.optLong("createdAtMs", System.currentTimeMillis())
                    )
                }
            }

            val profiles = mutableListOf<FaceProfile>()
            root.optJSONArray("faceProfiles")?.let { arr ->
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    profiles += FaceProfile(
                        id = o.optString("id"),
                        name = o.optString("name"),
                        notes = o.optString("notes"),
                        createdAtMs = o.optLong("createdAtMs", System.currentTimeMillis()),
                        anchorMediaId = o.optString("anchorMediaId").takeIf { it.isNotBlank() },
                        signature = o.optJSONArray("signature").toFloatList()
                    )
                }
            }

            val angles = mutableListOf<FaceAngleRecord>()
            root.optJSONArray("faceAngles")?.let { arr ->
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    angles += FaceAngleRecord(
                        id = o.optString("id"),
                        profileId = o.optString("profileId"),
                        sourceMediaId = o.optString("sourceMediaId"),
                        angleCategory = o.optString("angleCategory"),
                        cutoutFilePath = o.optString("cutoutFilePath"),
                        hardnessPercent = o.optInt("hardnessPercent", 85),
                        createdAtMs = o.optLong("createdAtMs", System.currentTimeMillis()),
                        yawDeg = o.optInt("yawDeg", 0),
                        pitchDeg = o.optInt("pitchDeg", 0),
                        rollDeg = o.optInt("rollDeg", 0),
                        signature = o.optJSONArray("signature").toFloatList()
                    )
                }
            }

            val mergedClusterTargets = mutableMapOf<String, String>()
            root.optJSONObject("mergedClusterTargets")?.let { obj ->
                obj.keys().forEach { k ->
                    val v = obj.optString(k)
                    if (v.isNotBlank()) mergedClusterTargets[k] = v
                }
            }

            val confirmedFaceMediaMap = mutableMapOf<String, Set<String>>()
            root.optJSONObject("confirmedFaceMediaMap")?.let { obj ->
                obj.keys().forEach { k -> confirmedFaceMediaMap[k] = obj.optJSONArray(k).toStringSet() }
            }

            val rejectedFaceMediaMap = mutableMapOf<String, Set<String>>()
            root.optJSONObject("rejectedFaceMediaMap")?.let { obj ->
                obj.keys().forEach { k -> rejectedFaceMediaMap[k] = obj.optJSONArray(k).toStringSet() }
            }

            val rejectedMergePairs = root.optJSONArray("rejectedMergePairs").toStringSet()
            val storedIndexVersion = root.optInt("faceIndexVersion", 1)
            val effectiveFacesMap = if (storedIndexVersion < 2) emptyMap() else facesMap

            PersistedStoreState(
                darkMode = root.optBoolean("darkMode", true),
                gridDensity = runCatching {
                    GridDensity.valueOf(root.optString("gridDensity", GridDensity.STANDARD_3.name))
                }.getOrDefault(GridDensity.STANDARD_3),
                pinHash = root.optString("pinHash").takeIf { it.isNotBlank() },
                favorites = favorites,
                vaultedIds = vaultedIds,
                customTitles = customTitles,
                customFoldersMap = customFoldersMap,
                tagsMap = tagsMap,
                editsMap = editsMap,
                facesMap = effectiveFacesMap,
                customFolders = folders,
                faceProfiles = profiles,
                faceAngles = angles,
                mergedClusterTargets = mergedClusterTargets,
                confirmedFaceMediaMap = confirmedFaceMediaMap,
                rejectedFaceMediaMap = rejectedFaceMediaMap,
                rejectedMergePairs = rejectedMergePairs,
                faceIndexVersion = storedIndexVersion,
                cutoutEngineMode = runCatching {
                    CutoutEngineMode.valueOf(root.optString("cutoutEngineMode", CutoutEngineMode.CONTOUR.name))
                }.getOrDefault(CutoutEngineMode.CONTOUR),
                customCutoutModelPath = root.optString("customCutoutModelPath").takeIf { it.isNotBlank() },
                customCutoutModelName = root.optString("customCutoutModelName").takeIf { it.isNotBlank() },
                recognitionEngineMode = runCatching {
                    RecognitionEngineMode.valueOf(
                        root.optString("recognitionEngineMode", RecognitionEngineMode.FACENET_BUILTIN.name)
                    )
                }.getOrDefault(RecognitionEngineMode.FACENET_BUILTIN),
                customRecModelPath = root.optString("customRecModelPath").takeIf { it.isNotBlank() },
                customRecModelName = root.optString("customRecModelName").takeIf { it.isNotBlank() },
                customRecModelDim = root.optInt("customRecModelDim", 512).coerceIn(64, 1024)
            )
        } catch (_: Throwable) {
            PersistedStoreState()
        }
    }

    @Synchronized
    fun saveStore(state: PersistedStoreState) {
        try {
            val root = JSONObject().apply {
            put("darkMode", state.darkMode)
            put("gridDensity", state.gridDensity.name)
            if (!state.pinHash.isNullOrBlank()) put("pinHash", state.pinHash)
            put("favorites", JSONArray(state.favorites.toList()))
            put("vaultedIds", JSONArray(state.vaultedIds.toList()))
            put("customTitles", JSONObject(state.customTitles))
            put("customFoldersMap", JSONObject(state.customFoldersMap))

            val tagsObj = JSONObject()
            state.tagsMap.forEach { (k, v) -> tagsObj.put(k, JSONArray(v)) }
            put("tagsMap", tagsObj)

            val editsObj = JSONObject()
            state.editsMap.forEach { (k, e) ->
                if (!e.isDefault) {
                    editsObj.put(k, JSONObject().apply {
                        put("presetId", e.presetId.name)
                        put("brightness", e.brightness.toDouble())
                        put("contrast", e.contrast.toDouble())
                        put("saturation", e.saturation.toDouble())
                        put("warmth", e.warmth.toDouble())
                        put("vignette", e.vignette.toDouble())
                        put("rotationDeg", e.rotationDeg)
                        put("flipHorizontal", e.flipHorizontal)
                    })
                }
            }
            put("editsMap", editsObj)

            val facesObj = JSONObject()
            state.facesMap.forEach { (k, faces) ->
                if (faces.isNotEmpty()) {
                    val arr = JSONArray()
                    faces.forEach { f ->
                        arr.put(JSONObject().apply {
                            put("id", f.id)
                            put("angleCategory", f.angleCategory)
                            put("yawDeg", f.yawDeg)
                            put("pitchDeg", f.pitchDeg)
                            put("rollDeg", f.rollDeg)
                            put("box", JSONObject().apply {
                                put("x", f.boundingBox.x)
                                put("y", f.boundingBox.y)
                                put("w", f.boundingBox.width)
                                put("h", f.boundingBox.height)
                            })
                            put("faceMask", f.faceMaskContour.toJsonArray())
                            put("head", f.headContour.toJsonArray())
                            put("signature", f.signature.toJsonFloatArray())
                        })
                    }
                    facesObj.put(k, arr)
                }
            }
            put("facesMap", facesObj)

            put("customFolders", JSONArray().apply {
                state.customFolders.forEach { folder ->
                    put(JSONObject().apply {
                        put("id", folder.id)
                        put("name", folder.name)
                        put("description", folder.description)
                        put("createdAtMs", folder.createdAtMs)
                    })
                }
            })

            put("faceProfiles", JSONArray().apply {
                state.faceProfiles.forEach { p ->
                    put(JSONObject().apply {
                        put("id", p.id)
                        put("name", p.name)
                        put("notes", p.notes)
                        put("createdAtMs", p.createdAtMs)
                        if (!p.anchorMediaId.isNullOrBlank()) put("anchorMediaId", p.anchorMediaId)
                        put("signature", p.signature.toJsonFloatArray())
                    })
                }
            })

            put("faceAngles", JSONArray().apply {
                state.faceAngles.forEach { a ->
                    put(JSONObject().apply {
                        put("id", a.id)
                        put("profileId", a.profileId)
                        put("sourceMediaId", a.sourceMediaId)
                        put("angleCategory", a.angleCategory)
                        put("cutoutFilePath", a.cutoutFilePath)
                        put("hardnessPercent", a.hardnessPercent)
                        put("createdAtMs", a.createdAtMs)
                        put("yawDeg", a.yawDeg)
                        put("pitchDeg", a.pitchDeg)
                        put("rollDeg", a.rollDeg)
                        if (a.signature.isNotEmpty()) put("signature", a.signature.toJsonFloatArray())
                    })
                }
            })

            put("mergedClusterTargets", JSONObject(state.mergedClusterTargets))

            val confirmedObj = JSONObject()
            state.confirmedFaceMediaMap.forEach { (k, v) -> confirmedObj.put(k, JSONArray(v.toList())) }
            put("confirmedFaceMediaMap", confirmedObj)

            val rejectedObj = JSONObject()
            state.rejectedFaceMediaMap.forEach { (k, v) -> rejectedObj.put(k, JSONArray(v.toList())) }
            put("rejectedFaceMediaMap", rejectedObj)
            put("rejectedMergePairs", JSONArray(state.rejectedMergePairs.toList()))
            put("faceIndexVersion", 2)
            put("cutoutEngineMode", state.cutoutEngineMode.name)
            if (!state.customCutoutModelPath.isNullOrBlank()) {
                put("customCutoutModelPath", state.customCutoutModelPath)
            }
            if (!state.customCutoutModelName.isNullOrBlank()) {
                put("customCutoutModelName", state.customCutoutModelName)
            }
            put("recognitionEngineMode", state.recognitionEngineMode.name)
            if (!state.customRecModelPath.isNullOrBlank()) {
                put("customRecModelPath", state.customRecModelPath)
            }
            if (!state.customRecModelName.isNullOrBlank()) {
                put("customRecModelName", state.customRecModelName)
            }
            put("customRecModelDim", state.customRecModelDim)
            }
            storeFile.parentFile?.mkdirs()
            val tmpFile = File(storeFile.parentFile, "kroma_store.json.tmp")
            tmpFile.writeText(root.toString())
            if (!tmpFile.renameTo(storeFile)) {
                tmpFile.copyTo(storeFile, overwrite = true)
                tmpFile.delete()
            }
        } catch (_: Throwable) {
            // Never crash background thread on storage/JSON errors
        }
    }

    private fun JSONArray?.toStringSet(): Set<String> {
        if (this == null) return emptySet()
        val set = HashSet<String>()
        for (i in 0 until length()) {
            optString(i).takeIf { it.isNotBlank() }?.let { set.add(it) }
        }
        return set
    }

    private fun JSONArray?.toStringList(): List<String> {
        if (this == null) return emptyList()
        val list = mutableListOf<String>()
        for (i in 0 until length()) {
            optString(i).takeIf { it.isNotBlank() }?.let { list.add(it) }
        }
        return list
    }

    private fun JSONArray?.toPointsList(): List<NormalizedPoint> {
        if (this == null) return emptyList()
        val list = mutableListOf<NormalizedPoint>()
        for (i in 0 until length()) {
            val o = optJSONObject(i) ?: continue
            list += NormalizedPoint(o.optInt("x"), o.optInt("y"))
        }
        return list
    }

    private fun List<NormalizedPoint>.toJsonArray(): JSONArray = JSONArray().apply {
        forEach { pt ->
            put(JSONObject().apply {
                put("x", pt.x)
                put("y", pt.y)
            })
        }
    }

    private fun JSONArray?.toFloatList(): List<Float> {
        if (this == null) return emptyList()
        val list = mutableListOf<Float>()
        for (i in 0 until length()) {
            list += optDouble(i, 0.0).toFloat()
        }
        return list
    }

    private fun List<Float>.toJsonFloatArray(): JSONArray = JSONArray().apply {
        forEach { v ->
            val d = v.toDouble()
            if (d.isFinite()) {
                put(kotlin.math.round(d * 100000.0) / 100000.0)
            } else {
                put(0.0)
            }
        }
    }
}
