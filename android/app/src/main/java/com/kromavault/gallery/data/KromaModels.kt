package com.kromavault.gallery.data

import androidx.compose.runtime.Immutable

enum class MainTab(val label: String) {
    PHOTOS("Photos"),
    FOLDERS("Folders"),
    FACES("Faces"),
    VAULT("Vault")
}

enum class MediaKind {
    PHOTO,
    VIDEO,
    AUDIO
}

enum class GridDensity(val label: String, val columns: Int) {
    COMPACT_4("4-Col", 4),
    STANDARD_3("3-Col", 3),
    CARDS_2("Cards", 2);

    fun nextCycle(): GridDensity = when (this) {
        COMPACT_4 -> STANDARD_3
        STANDARD_3 -> CARDS_2
        CARDS_2 -> COMPACT_4
    }
}

enum class ViewLayoutMode(val label: String) {
    GRID("Grid"),
    LIST("List")
}

enum class SortOrder(val label: String) {
    NEWEST("Newest First"),
    OLDEST("Oldest First"),
    LARGEST("Largest Size"),
    NAME_AZ("Name (A-Z)")
}

enum class OrientationFilter(val label: String) {
    ALL("All"),
    PORTRAIT("Portrait"),
    LANDSCAPE("Wide"),
    SQUARE("1:1")
}

enum class FilterPresetId(val label: String) {
    ORIGINAL("Original"),
    VIVID("Vivid"),
    MATTE("Matte Film"),
    MONOCHROME("Monochrome"),
    AMBER35("Amber 35mm"),
    COOL_SLATE("Cool Slate"),
    CINE_TEAL("Cine Teal"),
    NOIR("Silver Noir")
}

enum class SlideshowAnimation(val label: String) {
    KEN_BURNS("Ken Burns"),
    CROSSFADE("Crossfade"),
    SLIDE("Slide"),
    FLIP_3D("3D Flip"),
    IRIS_ZOOM("Iris Zoom"),
    BLUR_DISSOLVE("Blur Fade"),
    STACK_TOSS("Stack Toss"),
    WHIP_PAN("Whip Pan"),
    SPLIT_WIPE("Split Wipe")
}

enum class StageOverlayStyle(val label: String) {
    NONE("Clean"),
    CINEMA_BARS("Cinema Bars"),
    FILM_VIGNETTE("Vignette"),
    WARM_LEAK("Warm Glow")
}

enum class ReelAspectRatio(val label: String, val width: Int, val height: Int) {
    PORTRAIT_9_16("9:16 Reel", 720, 1280),
    SQUARE_1_1("1:1 Square", 720, 720),
    LANDSCAPE_16_9("16:9 Wide", 1280, 720)
}

enum class ReelTransitionStyle(val label: String) {
    KEN_BURNS_FADE("Ken Burns"),
    WHIP_SLIDE("Whip Slide"),
    ZOOM_PUNCH("Zoom Punch"),
    FLIP_3D("3D Flip"),
    BEAT_CUT("Beat Cut")
}

enum class CutoutEngineMode(val label: String) {
    CONTOUR("Contour"),
    SELFIE_MULTICLASS("AI Hair+Face")
}

@Immutable
data class CutoutModelSettings(
    val mode: CutoutEngineMode = CutoutEngineMode.CONTOUR,
    val customModelPath: String? = null,
    val customModelName: String? = null
) {
    val hasCustomModel: Boolean get() = !customModelPath.isNullOrBlank()
}

enum class RecognitionEngineMode(val label: String) {
    FACENET_BUILTIN("FaceNet-512"),
    CUSTOM_ARCFACE("Custom AI")
}

@Immutable
data class RecognitionModelSettings(
    val mode: RecognitionEngineMode = RecognitionEngineMode.FACENET_BUILTIN,
    val customModelPath: String? = null,
    val customModelName: String? = null,
    val customModelDim: Int = 512
) {
    val hasCustomModel: Boolean get() = !customModelPath.isNullOrBlank()
}

@Immutable
data class MediaEdits(
    val presetId: FilterPresetId = FilterPresetId.ORIGINAL,
    val brightness: Float = 0f,     // -100..100
    val contrast: Float = 0f,       // -100..100
    val saturation: Float = 0f,     // -100..100
    val warmth: Float = 0f,         // -100..100
    val vignette: Float = 0f,       // 0..100
    val rotationDeg: Int = 0,       // 0, 90, 180, 270
    val flipHorizontal: Boolean = false
) {
    val isDefault: Boolean
        get() = presetId == FilterPresetId.ORIGINAL &&
            brightness == 0f &&
            contrast == 0f &&
            saturation == 0f &&
            warmth == 0f &&
            vignette == 0f &&
            rotationDeg % 360 == 0 &&
            !flipHorizontal
}

@Immutable
data class NormalizedPoint(
    val x: Int, // 0..1000
    val y: Int  // 0..1000
)

@Immutable
data class NormalizedRect(
    val x: Int,      // 0..1000
    val y: Int,      // 0..1000
    val width: Int,  // 0..1000
    val height: Int  // 0..1000
)

@Immutable
data class DetectedFaceData(
    val id: String,
    val angleCategory: String,
    val yawDeg: Int,
    val pitchDeg: Int,
    val rollDeg: Int,
    val boundingBox: NormalizedRect,
    val faceMaskContour: List<NormalizedPoint>,
    val headContour: List<NormalizedPoint>,
    val signature: List<Float> = emptyList()
)

@Immutable
data class MediaItem(
    val id: String,
    val mediaStoreId: Long,
    val uriString: String,
    val title: String,
    val kind: MediaKind,
    val mimeType: String,
    val fileExtension: String,
    val width: Int,
    val height: Int,
    val durationSec: Int,
    val sizeBytes: Long,
    val bucketName: String,
    val customFolderId: String? = null,
    val createdAtMs: Long,
    val isFavorite: Boolean = false,
    val isVaulted: Boolean = false,
    val tags: List<String> = emptyList(),
    val edits: MediaEdits = MediaEdits(),
    val detectedFaces: List<DetectedFaceData> = emptyList(),
    val localFilePath: String? = null
)

@Immutable
data class GalleryFolder(
    val id: String,
    val name: String,
    val description: String,
    val isDeviceBucket: Boolean = false,
    val createdAtMs: Long = System.currentTimeMillis()
)

@Immutable
data class FaceProfile(
    val id: String,
    val name: String,
    val notes: String,
    val createdAtMs: Long,
    val anchorMediaId: String? = null,
    val signature: List<Float> = emptyList()
)

@Immutable
data class FaceAngleRecord(
    val id: String,
    val profileId: String,
    val sourceMediaId: String,
    val angleCategory: String,
    val cutoutFilePath: String,
    val hardnessPercent: Int,
    val createdAtMs: Long,
    val yawDeg: Int = 0,
    val pitchDeg: Int = 0,
    val rollDeg: Int = 0,
    val signature: List<Float> = emptyList()
)

@Immutable
data class AutoFaceBubble(
    val clusterId: String,
    val label: String,
    val linkedProfileId: String?,
    val anchorMediaId: String?,
    val thumbPath: String?,
    val signature: List<Float>,
    val refSignatures: List<List<Float>> = emptyList(),
    val mediaIds: Set<String>,
    val photoCount: Int
)

@Immutable
data class FaceIdentifyCandidate(
    val mediaItem: MediaItem,
    val face: DetectedFaceData,
    val faceThumbPath: String?,
    val targetClusterId: String,
    val targetLabel: String,
    val targetThumbPath: String?,
    val similarity: Float
)

@Immutable
data class FaceClusterMergeSuggestion(
    val primary: AutoFaceBubble,
    val secondary: AutoFaceBubble,
    val similarity: Float
)

@Immutable
data class ReelClip(
    val id: String,
    val media: MediaItem,
    val durationSec: Float = 2.5f,
    val videoStartMs: Long = 0L
)

enum class MediaTypeTab(val label: String) {
    ALL("All"),
    PHOTOS("Photos"),
    VIDEOS("Videos"),
    AUDIO("Audio"),
    FAVORITES("Favorites"),
    HAS_FACES("Has Faces")
}

@Immutable
data class GalleryFilterState(
    val query: String = "",
    val typeTab: MediaTypeTab = MediaTypeTab.ALL,
    val sortOrder: SortOrder = SortOrder.NEWEST,
    val orientation: OrientationFilter = OrientationFilter.ALL,
    val folderId: String = "all",
    val onlySinglePerson: Boolean = false,
    val selectedFaceProfileId: String? = null
) {
    val hasNonDefaultOptions: Boolean
        get() = sortOrder != SortOrder.NEWEST ||
            orientation != OrientationFilter.ALL ||
            folderId != "all" ||
            onlySinglePerson ||
            selectedFaceProfileId != null
}
