package com.kromavault.gallery.ui

import android.app.Application
import android.app.RecoverableSecurityException
import android.content.ContentUris
import android.content.IntentSender
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.kromavault.gallery.data.AutoFaceBubble
import com.kromavault.gallery.data.CustomFaceEmbedder
import com.kromavault.gallery.data.CutoutEngineMode
import com.kromavault.gallery.data.DetectedFaceData
import com.kromavault.gallery.data.DeviceMediaScanner
import com.kromavault.gallery.data.FaceAngleRecord
import com.kromavault.gallery.data.FaceClusterMergeSuggestion
import com.kromavault.gallery.data.FaceDetectorNative
import com.kromavault.gallery.data.FaceIdentifyCandidate
import com.kromavault.gallery.data.FaceProfile
import com.kromavault.gallery.data.GalleryFilterState
import com.kromavault.gallery.data.GalleryFolder
import com.kromavault.gallery.data.GridDensity
import com.kromavault.gallery.data.ImageFilterEngine
import com.kromavault.gallery.data.KromaRepository
import com.kromavault.gallery.data.MediaEdits
import com.kromavault.gallery.data.MediaExportHelper
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.data.MediaPermissionStatus
import com.kromavault.gallery.data.MediaTypeTab
import com.kromavault.gallery.data.ModelDeviceGuard
import com.kromavault.gallery.data.OrientationFilter
import com.kromavault.gallery.data.PersistedStoreState
import com.kromavault.gallery.data.RecognitionEngineMode
import com.kromavault.gallery.data.SelfieCutoutSegmenter
import com.kromavault.gallery.data.SortOrder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

data class PersonAngleCandidate(
    val item: MediaItem,
    val face: DetectedFaceData,
    val similarity: Float,
    val isSoloPhoto: Boolean
)

class KromaViewModel(application: Application) : AndroidViewModel(application) {

    private val repo = KromaRepository(application)

    private val _permissionStatus = MutableStateFlow(
        runCatching { DeviceMediaScanner.getPermissionStatus(application) }
            .getOrDefault(MediaPermissionStatus(hasFullVisual = false, hasLimitedVisual = false, hasAudio = false))
    )
    val permissionStatus: StateFlow<MediaPermissionStatus> = _permissionStatus

    private val _isLoadingMedia = MutableStateFlow(false)
    val isLoadingMedia: StateFlow<Boolean> = _isLoadingMedia

    private val _isScanningFaces = MutableStateFlow(false)
    val isScanningFaces: StateFlow<Boolean> = _isScanningFaces

    private val _faceScanProgress = MutableStateFlow(0 to 0)
    val faceScanProgress: StateFlow<Pair<Int, Int>> = _faceScanProgress

    private val _scannedNoFaceIds = MutableStateFlow<Set<String>>(emptySet())

    private val _rawMedia = MutableStateFlow<List<MediaItem>>(emptyList())
    private val _store = MutableStateFlow(PersistedStoreState())
    val store: StateFlow<PersistedStoreState> = _store
    private val saveMutex = Mutex()
    @Volatile
    private var pendingSaveNeeded = false
    @Volatile
    private var storeLoaded = false
    @Volatile
    private var scanInFlight = false
    @Volatile
    private var initialStartupScanScheduled = false

    private val _filter = MutableStateFlow(GalleryFilterState())
    val filter: StateFlow<GalleryFilterState> = _filter

    private val _vaultUnlocked = MutableStateFlow(false)
    val vaultUnlocked: StateFlow<Boolean> = _vaultUnlocked

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage

    private val _bestShotHighlights = MutableStateFlow<List<MediaItem>>(emptyList())
    val bestShotHighlights: StateFlow<List<MediaItem>> = _bestShotHighlights

    val allMedia: StateFlow<List<MediaItem>> = combine(_rawMedia, _store) { raw, st ->
        raw.map { item ->
            item.copy(
                title = st.customTitles[item.id] ?: item.title,
                isFavorite = st.favorites.contains(item.id),
                isVaulted = st.vaultedIds.contains(item.id),
                customFolderId = st.customFoldersMap[item.id],
                tags = st.tagsMap[item.id] ?: emptyList(),
                edits = st.editsMap[item.id] ?: MediaEdits(),
                detectedFaces = st.facesMap[item.id] ?: emptyList()
            )
        }
    }.catch { emit(emptyList()) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val unscannedFacePhotoCount: StateFlow<Int> = combine(allMedia, _scannedNoFaceIds) { items, noFaceSet ->
        items.count { item ->
            item.kind == MediaKind.PHOTO &&
                !item.isVaulted &&
                !noFaceSet.contains(item.id) &&
                (item.detectedFaces.isEmpty() || item.detectedFaces.any { f -> f.signature.size != FaceDetectorNative.SIGNATURE_DIM })
        }
    }.catch { emit(0) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, 0)

    val autoFaceBubbles: StateFlow<List<AutoFaceBubble>> = combine(allMedia, _store) { items, st ->
        try {
            buildAutoFaceBubbles(items, st)
        } catch (_: Throwable) {
            emptyList()
        }
    }
        .flowOn(Dispatchers.Default)
        .catch { emit(emptyList()) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val clusterMergeSuggestions: StateFlow<List<FaceClusterMergeSuggestion>> = combine(
        autoFaceBubbles,
        _filter,
        _store
    ) { bubbles, flt, st ->
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        val valid = bubbles.filter { it.signature.size == sigDim }
        val sid = flt.selectedFaceProfileId ?: return@combine emptyList()
        val selected = valid.find { it.clusterId == sid || it.linkedProfileId == sid } ?: return@combine emptyList()
        val selectedBank = (selected.refSignatures + listOf(selected.signature)).filter { it.size == sigDim }

        valid
            .filter { it.clusterId != selected.clusterId }
            .filter { other ->
                !st.rejectedMergePairs.contains(clusterMergePairKey(selected.clusterId, other.clusterId))
            }
            .map { other ->
                val otherBank = (other.refSignatures + listOf(other.signature)).filter { it.size == sigDim }
                val sim = selectedBank.maxOfOrNull { s ->
                    FaceDetectorNative.maxFaceSimilarity(s, otherBank)
                } ?: FaceDetectorNative.faceSimilarity(selected.signature, other.signature)
                FaceClusterMergeSuggestion(
                    primary = selected,
                    secondary = other,
                    similarity = sim
                )
            }
            .filter { it.similarity in FaceDetectorNative.COMPARE_MIN_THRESHOLD..0.94f }
            .sortedByDescending { it.similarity }
            .take(6)
    }
        .flowOn(Dispatchers.Default)
        .catch { emit(emptyList()) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val faceIdentifyCandidates: StateFlow<List<FaceIdentifyCandidate>> = combine(
        allMedia,
        autoFaceBubbles,
        _store,
        _filter
    ) { items, bubbles, st, flt ->
        val sid = flt.selectedFaceProfileId ?: return@combine emptyList()
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        val validBubbles = bubbles.filter { it.signature.size == sigDim }
        val selectedBubble = validBubbles.find { it.clusterId == sid || it.linkedProfileId == sid }
            ?: return@combine emptyList()

        val targetId = selectedBubble.linkedProfileId ?: selectedBubble.clusterId
        val rejectedSet = st.rejectedFaceMediaMap[targetId].orEmpty() +
            st.rejectedFaceMediaMap[selectedBubble.clusterId].orEmpty()
        val confirmedSet = st.confirmedFaceMediaMap[targetId].orEmpty() +
            st.confirmedFaceMediaMap[selectedBubble.clusterId].orEmpty()
        val alreadyIncludedSet = selectedBubble.mediaIds + confirmedSet
        val targetBank = (selectedBubble.refSignatures + listOf(selectedBubble.signature))
            .filter { it.size == sigDim }
            .distinct()
        if (targetBank.isEmpty()) return@combine emptyList()

        val ctx = getApplication<Application>()
        val thumbDir = File(ctx.cacheDir, "face_thumbs")
        val thumbFiles = thumbDir.list()?.toHashSet().orEmpty()
        val candidates = mutableListOf<FaceIdentifyCandidate>()

        for (item in items) {
            if (item.isVaulted || item.kind != MediaKind.PHOTO || item.detectedFaces.isEmpty()) continue
            if (rejectedSet.contains(item.id) || alreadyIncludedSet.contains(item.id)) continue

            for (face in item.detectedFaces) {
                if (face.signature.size != sigDim) continue
                if (item.detectedFaces.size > 1 && face.boundingBox.width < 36) continue
                val simToTarget = FaceDetectorNative.maxFaceSimilarity(face.signature, targetBank)
                val centroidSim = if (selectedBubble.signature.size == sigDim) {
                    FaceDetectorNative.faceSimilarity(face.signature, selectedBubble.signature)
                } else simToTarget
                if (centroidSim < FaceDetectorNative.CENTROID_FLOOR_THRESHOLD) continue

                // Skip faces that strongly belong to a different person's cluster
                val belongsElsewhere = validBubbles.any { other ->
                    other.clusterId != selectedBubble.clusterId &&
                        other.linkedProfileId != selectedBubble.linkedProfileId &&
                        FaceDetectorNative.faceSimilarity(face.signature, other.signature) >=
                        maxOf(FaceDetectorNative.CLUSTER_SIM_THRESHOLD, simToTarget + 0.08f)
                }
                if (belongsElsewhere) continue

                // Uncertain zone where AI cannot confidently confirm alone -> let user compare like Google Photos
                if (simToTarget in FaceDetectorNative.COMPARE_MIN_THRESHOLD..FaceDetectorNative.COMPARE_MAX_THRESHOLD) {
                    val thumbName = "${item.id}_${face.id}.jpg"
                    val thumb = if (thumbFiles.contains(thumbName)) File(thumbDir, thumbName).absolutePath else null
                    candidates += FaceIdentifyCandidate(
                        mediaItem = item,
                        face = face,
                        faceThumbPath = thumb,
                        targetClusterId = targetId,
                        targetLabel = selectedBubble.label,
                        targetThumbPath = selectedBubble.thumbPath,
                        similarity = simToTarget
                    )
                }
            }
        }
        candidates
            .sortedByDescending { it.similarity }
            .distinctBy { it.mediaItem.id }
            .take(12)
    }
        .flowOn(Dispatchers.Default)
        .catch { emit(emptyList()) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val visibleGalleryMedia: StateFlow<List<MediaItem>> = combine(
        allMedia,
        _filter,
        _store,
        autoFaceBubbles
    ) { items, flt, st, bubbles ->
        val q = flt.query.trim().lowercase()
        val nonVaulted = items.filter { !it.isVaulted }
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        val selectedBubble = flt.selectedFaceProfileId?.let { bid ->
            val resolvedBid = resolveMergedTarget(bid, st.mergedClusterTargets)
            bubbles.find { it.clusterId == resolvedBid || it.linkedProfileId == resolvedBid || it.clusterId == bid || it.linkedProfileId == bid }
        }
        val targetProfile = flt.selectedFaceProfileId?.let { pid ->
            st.faceProfiles.find { it.id == pid || it.id == selectedBubble?.linkedProfileId }
        }
        val targetKey = selectedBubble?.linkedProfileId ?: selectedBubble?.clusterId ?: flt.selectedFaceProfileId
        val targetRejectedIds = if (targetKey != null) {
            st.rejectedFaceMediaMap[targetKey].orEmpty() +
                (selectedBubble?.clusterId?.let { st.rejectedFaceMediaMap[it] }.orEmpty())
        } else {
            emptySet()
        }
        val targetConfirmedIds = if (targetKey != null) {
            st.confirmedFaceMediaMap[targetKey].orEmpty() +
                (selectedBubble?.clusterId?.let { st.confirmedFaceMediaMap[it] }.orEmpty())
        } else {
            emptySet()
        }
        val targetSourceIds = if (flt.selectedFaceProfileId != null) {
            buildSet {
                selectedBubble?.mediaIds?.let { addAll(it) }
                addAll(targetConfirmedIds)
                if (selectedBubble == null) {
                    targetProfile?.anchorMediaId?.let { add(it) }
                    targetProfile?.id?.let { tpid ->
                        st.faceAngles.filter { it.profileId == tpid }.forEach { add(it.sourceMediaId) }
                    }
                }
            }
        } else {
            emptySet()
        }
        val targetBank = (
            selectedBubble?.refSignatures.orEmpty() +
                listOfNotNull(
                    selectedBubble?.signature?.takeIf { it.size == sigDim },
                    targetProfile?.signature?.takeIf { it.size == sigDim }
                )
            ).filter { it.size == sigDim }.distinct()
        val validClusterCentroids = bubbles.filter { it.signature.size == sigDim }

        val filtered = nonVaulted.filter { item ->
            val typeOk = when (flt.typeTab) {
                MediaTypeTab.ALL -> true
                MediaTypeTab.PHOTOS -> item.kind == MediaKind.PHOTO
                MediaTypeTab.VIDEOS -> item.kind == MediaKind.VIDEO
                MediaTypeTab.AUDIO -> item.kind == MediaKind.AUDIO
                MediaTypeTab.FAVORITES -> item.isFavorite
                MediaTypeTab.HAS_FACES -> item.detectedFaces.isNotEmpty()
            }
            if (!typeOk) return@filter false

            if (flt.onlySinglePerson) {
                if (item.kind != MediaKind.PHOTO || item.detectedFaces.size != 1) return@filter false
            }

            if (flt.selectedFaceProfileId != null) {
                if (item.kind != MediaKind.PHOTO) return@filter false
                if (targetRejectedIds.contains(item.id)) return@filter false
                val linkedDirect = targetSourceIds.contains(item.id)
                if (selectedBubble != null) {
                    // Use the exact bubble cluster + user-confirmed set so bubble count & grid never disagree
                    if (!linkedDirect) return@filter false
                } else {
                    val matchedByFace = targetBank.isNotEmpty() && item.detectedFaces.any { face ->
                        if (face.signature.size != sigDim) return@any false
                        val simToTarget = FaceDetectorNative.maxFaceSimilarity(face.signature, targetBank)
                        if (simToTarget < FaceDetectorNative.CLUSTER_SIM_THRESHOLD) return@any false
                        var bestOtherCluster: AutoFaceBubble? = null
                        var bestOtherSim = 0f
                        for (cl in validClusterCentroids) {
                            val clBank = cl.refSignatures.ifEmpty { listOf(cl.signature) }
                            val s = FaceDetectorNative.maxFaceSimilarity(face.signature, clBank)
                            if (s > bestOtherSim) {
                                bestOtherSim = s
                                bestOtherCluster = cl
                            }
                        }
                        bestOtherCluster == null || bestOtherSim - simToTarget < 0.02f
                    }
                    if (!linkedDirect && !matchedByFace) return@filter false
                }
            }

            val folderOk = when {
                flt.folderId == "all" -> true
                flt.folderId.startsWith("bucket:") -> {
                    item.bucketName == flt.folderId.removePrefix("bucket:")
                }
                else -> item.customFolderId == flt.folderId
            }
            if (!folderOk) return@filter false

            val orientOk = when (flt.orientation) {
                OrientationFilter.ALL -> true
                OrientationFilter.PORTRAIT -> item.height > item.width
                OrientationFilter.LANDSCAPE -> item.width > item.height
                OrientationFilter.SQUARE -> item.width == item.height
            }
            if (!orientOk) return@filter false

            if (q.isNotEmpty()) {
                val matchTitle = item.title.lowercase().contains(q)
                val matchBucket = item.bucketName.lowercase().contains(q)
                val matchTags = item.tags.any { it.lowercase().contains(q) }
                if (!matchTitle && !matchBucket && !matchTags) return@filter false
            }
            true
        }

        when (flt.sortOrder) {
            SortOrder.NEWEST -> filtered.sortedByDescending { it.createdAtMs }
            SortOrder.OLDEST -> filtered.sortedBy { it.createdAtMs }
            SortOrder.LARGEST -> filtered.sortedByDescending { it.sizeBytes }
            SortOrder.NAME_AZ -> filtered.sortedBy { it.title.lowercase() }
        }
    }
        .flowOn(Dispatchers.Default)
        .catch { emit(emptyList()) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val vaultedMedia: StateFlow<List<MediaItem>> = combine(allMedia) { arr ->
        arr[0].filter { it.isVaulted }.sortedByDescending { it.createdAtMs }
    }.catch { emit(emptyList()) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val folders: StateFlow<List<GalleryFolder>> = combine(allMedia, _store) { items, st ->
        val custom = st.customFolders
        val bucketNames = items
            .filter { !it.isVaulted }
            .map { it.bucketName }
            .distinct()
            .sorted()
        val deviceFolders = bucketNames.map { bucket ->
            GalleryFolder(
                id = "bucket:$bucket",
                name = bucket,
                description = "Phone album ($bucket)",
                isDeviceBucket = true
            )
        }
        custom + deviceFolders
    }.catch { emit(emptyList()) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    init {
        viewModelScope.launch {
            val loaded = withContext(Dispatchers.IO) {
                try {
                    repo.loadStore()
                } catch (_: Throwable) {
                    PersistedStoreState()
                }
            }
            val guardCtx = getApplication<Application>()
            val interrupted = ModelDeviceGuard.consumeInterruptedSlots(guardCtx)
            var safeLoaded = loaded
            val recoveryNotes = mutableListOf<String>()
            if (ModelDeviceGuard.Slot.CUTOUT in interrupted && safeLoaded.cutoutEngineMode != CutoutEngineMode.CONTOUR) {
                safeLoaded = safeLoaded.copy(cutoutEngineMode = CutoutEngineMode.CONTOUR)
                recoveryNotes += "Face Cutout switched to Contour"
            }
            if (ModelDeviceGuard.Slot.RECOGNITION in interrupted &&
                safeLoaded.recognitionEngineMode != RecognitionEngineMode.FACENET_BUILTIN
            ) {
                safeLoaded = safeLoaded.copy(
                    recognitionEngineMode = RecognitionEngineMode.FACENET_BUILTIN,
                    facesMap = emptyMap(),
                    mergedClusterTargets = emptyMap()
                )
                recoveryNotes += "Face Search switched to FaceNet-512"
            }
            CustomFaceEmbedder.configure(
                mode = safeLoaded.recognitionEngineMode,
                modelPath = safeLoaded.customRecModelPath,
                embeddingDim = safeLoaded.customRecModelDim
            )
            _store.value = safeLoaded
            if (recoveryNotes.isNotEmpty()) {
                scheduleStoreSave()
                showToast("Heavy model stopped safely — ${recoveryNotes.joinToString(", ")}")
            }
            storeLoaded = true
            if (loaded.faceIndexVersion < 2) {
                val ctx = getApplication<Application>()
                withContext(Dispatchers.IO) {
                    runCatching {
                        File(ctx.cacheDir, "face_thumbs").listFiles()?.forEach { it.delete() }
                    }
                }
                updateStore { it.copy(faceIndexVersion = 2) }
            }
            refreshPermissionsAndMedia()
        }
        viewModelScope.launch {
            allMedia
                .map { items ->
                    items.filter {
                        !it.isVaulted && (it.kind == MediaKind.PHOTO || it.kind == MediaKind.VIDEO)
                    }.take(80)
                }
                .distinctUntilChangedBy { list ->
                    list.map { Triple(it.id, it.isFavorite, it.detectedFaces.size) }
                }
                .catch { emit(emptyList()) }
                .collectLatest { pool ->
                    if (pool.size < 2) {
                        _bestShotHighlights.value = pool
                    } else {
                        val ctx = getApplication<Application>()
                        val picked = withContext(Dispatchers.IO) {
                            try {
                                DeviceMediaScanner.pickBestShots(ctx, pool, targetCount = 8)
                            } catch (_: Throwable) {
                                pool.take(8)
                            }
                        }
                        _bestShotHighlights.value = picked
                    }
                }
        }
    }

    fun showToast(msg: String) {
        _toastMessage.value = msg
    }

    fun clearToast() {
        _toastMessage.value = null
    }

    fun refreshPermissionsAndMedia() {
        if (scanInFlight) return
        val ctx = getApplication<Application>()
        val perms = runCatching { DeviceMediaScanner.getPermissionStatus(ctx) }
            .getOrDefault(MediaPermissionStatus(hasFullVisual = false, hasLimitedVisual = false, hasAudio = false))
        _permissionStatus.value = perms
        scanInFlight = true
        viewModelScope.launch {
            try {
                _isLoadingMedia.value = true
                val scanned = withContext(Dispatchers.IO) {
                    try {
                        DeviceMediaScanner.scanDeviceMedia(ctx, limit = 800)
                    } catch (_: Throwable) {
                        emptyList()
                    }
                }
                _rawMedia.value = scanned
                _isLoadingMedia.value = false
                if (storeLoaded && perms.hasAnyVisual && scanned.isNotEmpty()) {
                    if (!initialStartupScanScheduled) {
                        initialStartupScanScheduled = true
                        delay(1500L)
                    }
                    scanGalleryFaces(maxPhotos = 400, silent = true)
                }
            } catch (_: Throwable) {
                _isLoadingMedia.value = false
            } finally {
                scanInFlight = false
            }
        }
    }

    private fun updateStore(
        persistNow: Boolean = true,
        transform: (PersistedStoreState) -> PersistedStoreState
    ) {
        _store.update { cur -> transform(cur) }
        if (persistNow) {
            scheduleStoreSave()
        }
    }

    private fun scheduleStoreSave() {
        pendingSaveNeeded = true
        viewModelScope.launch(Dispatchers.IO) {
            saveMutex.withLock {
                while (pendingSaveNeeded) {
                    pendingSaveNeeded = false
                    val snapshot = _store.value
                    runCatching { repo.saveStore(snapshot) }
                }
            }
        }
    }

    fun updateFilter(transform: (GalleryFilterState) -> GalleryFilterState) {
        _filter.value = transform(_filter.value)
    }

    fun toggleDarkMode() {
        updateStore { it.copy(darkMode = !it.darkMode) }
    }

    fun setGridDensity(density: GridDensity) {
        updateStore { it.copy(gridDensity = density) }
    }

    fun cycleGridDensity(): GridDensity {
        val next = _store.value.gridDensity.nextCycle()
        setGridDensity(next)
        return next
    }

    fun toggleFavorite(ids: Collection<String>) {
        if (ids.isEmpty()) return
        updateStore { st ->
            val currentFavs = st.favorites.toMutableSet()
            val allAlreadyFav = ids.all { currentFavs.contains(it) }
            if (allAlreadyFav) {
                currentFavs.removeAll(ids.toSet())
            } else {
                currentFavs.addAll(ids)
            }
            st.copy(favorites = currentFavs)
        }
    }

    fun setVaulted(ids: Collection<String>, vaulted: Boolean) {
        if (ids.isEmpty()) return
        updateStore { st ->
            val set = st.vaultedIds.toMutableSet()
            if (vaulted) set.addAll(ids) else set.removeAll(ids.toSet())
            st.copy(vaultedIds = set)
        }
        showToast(if (vaulted) "Moved ${ids.size} item(s) to Vault" else "Restored ${ids.size} item(s)")
    }

    fun renameItem(id: String, newTitle: String) {
        val clean = newTitle.trim()
        if (clean.isEmpty()) return
        updateStore { st ->
            st.copy(customTitles = st.customTitles + (id to clean))
        }
        showToast("Renamed")
    }

    fun updateTags(id: String, tags: List<String>) {
        updateStore { st ->
            st.copy(tagsMap = st.tagsMap + (id to tags))
        }
    }

    fun moveItemsToFolder(ids: Collection<String>, folderId: String) {
        if (ids.isEmpty()) return
        updateStore { st ->
            val map = st.customFoldersMap.toMutableMap()
            if (folderId == "all") {
                ids.forEach { map.remove(it) }
            } else {
                ids.forEach { map[it] = folderId }
            }
            st.copy(customFoldersMap = map)
        }
        showToast("Moved ${ids.size} item(s)")
    }

    fun saveItemEdits(id: String, edits: MediaEdits) {
        updateStore { st ->
            val map = st.editsMap.toMutableMap()
            if (edits.isDefault) map.remove(id) else map[id] = edits
            st.copy(editsMap = map)
        }
        showToast("Photo edits saved")
    }

    fun createFolder(name: String, description: String) {
        val clean = name.trim()
        if (clean.isEmpty()) return
        val folder = GalleryFolder(
            id = "folder_${UUID.randomUUID()}",
            name = clean,
            description = description.trim()
        )
        updateStore { st ->
            st.copy(customFolders = listOf(folder) + st.customFolders)
        }
        showToast("Folder \"$clean\" created")
    }

    fun deleteFolder(folderId: String) {
        updateStore { st ->
            val map = st.customFoldersMap.filterValues { it != folderId }
            st.copy(
                customFolders = st.customFolders.filterNot { it.id == folderId },
                customFoldersMap = map
            )
        }
        if (_filter.value.folderId == folderId) {
            _filter.value = _filter.value.copy(folderId = "all")
        }
    }

    fun createFaceProfile(name: String, notes: String) {
        val clean = name.trim()
        if (clean.isEmpty()) return
        val profile = FaceProfile(
            id = "person_${UUID.randomUUID()}",
            name = clean,
            notes = notes.trim(),
            createdAtMs = System.currentTimeMillis()
        )
        updateStore { st ->
            st.copy(faceProfiles = listOf(profile) + st.faceProfiles)
        }
        showToast("Profile \"$clean\" created")
    }

    fun renameFaceProfile(id: String, name: String) {
        val clean = name.trim()
        if (clean.isEmpty()) return
        updateStore { st ->
            st.copy(
                faceProfiles = st.faceProfiles.map {
                    if (it.id == id) it.copy(name = clean) else it
                }
            )
        }
    }

    fun deleteFaceProfile(id: String) {
        val toDelete = _store.value.faceAngles.filter { it.profileId == id }
        viewModelScope.launch(Dispatchers.IO) {
            toDelete.forEach { rec ->
                runCatching { File(rec.cutoutFilePath).delete() }
            }
        }
        updateStore { st ->
            st.copy(
                faceProfiles = st.faceProfiles.filterNot { it.id == id },
                faceAngles = st.faceAngles.filterNot { it.profileId == id }
            )
        }
    }

    fun promoteClusterToProfile(clusterId: String, name: String): String? {
        val clean = name.trim()
        if (clean.isEmpty()) return null
        val bubble = autoFaceBubbles.value.find { it.clusterId == clusterId }
        if (bubble?.linkedProfileId != null) {
            renameFaceProfile(bubble.linkedProfileId, clean)
            return bubble.linkedProfileId
        }
        val pid = "person_${UUID.randomUUID()}"
        val profile = FaceProfile(
            id = pid,
            name = clean,
            notes = "",
            createdAtMs = System.currentTimeMillis(),
            anchorMediaId = bubble?.anchorMediaId,
            signature = bubble?.signature.orEmpty()
        )
        updateStore { st ->
            st.copy(faceProfiles = listOf(profile) + st.faceProfiles)
        }
        if (_filter.value.selectedFaceProfileId == clusterId) {
            _filter.value = _filter.value.copy(selectedFaceProfileId = pid)
        }
        showToast("Saved \"$clean\"")
        return pid
    }

    suspend fun detectFacesForItem(item: MediaItem): List<DetectedFaceData> {
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        if (item.detectedFaces.isNotEmpty() && item.detectedFaces.all { it.signature.size == sigDim }) {
            return item.detectedFaces
        }
        val ctx = getApplication<Application>()
        val detected = withContext(Dispatchers.IO) {
            FaceDetectorNative.detectFaces(ctx, item.uriString, mediaIdForThumbCache = item.id)
        }
        if (detected.isNotEmpty()) {
            updateStore { st ->
                st.copy(facesMap = st.facesMap + (item.id to detected))
            }
        }
        return detected
    }

    fun scanGalleryFaces(maxPhotos: Int = 120, silent: Boolean = true, scanAll: Boolean = false) {
        if (_isScanningFaces.value) return
        val ctx = getApplication<Application>()
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        viewModelScope.launch {
            val noFaceSet = _scannedNoFaceIds.value
            val allPending = allMedia.value
                .filter { item ->
                    item.kind == MediaKind.PHOTO &&
                        !item.isVaulted &&
                        !noFaceSet.contains(item.id) &&
                        (item.detectedFaces.isEmpty() || item.detectedFaces.any { f -> f.signature.size != sigDim })
                }
            val candidates = if (scanAll) allPending else allPending.take(maxPhotos)
            if (candidates.isEmpty()) {
                if (!silent) showToast("All gallery photos are face-indexed")
                return@launch
            }
            _isScanningFaces.value = true
            _faceScanProgress.value = 0 to candidates.size
            val batch = mutableMapOf<String, List<DetectedFaceData>>()
            val newlyNoFace = mutableSetOf<String>()
            var photosSinceDiskSave = 0
            try {
                candidates.forEachIndexed { idx, item ->
                    val detected = withContext(Dispatchers.IO) {
                        try {
                            FaceDetectorNative.detectFaces(
                                ctx,
                                item.uriString,
                                mediaIdForThumbCache = item.id,
                                maxDecodeDim = 960
                            )
                        } catch (_: Throwable) {
                            emptyList()
                        }
                    }
                    if (detected.isNotEmpty()) {
                        batch[item.id] = detected
                    } else {
                        newlyNoFace.add(item.id)
                    }
                    _faceScanProgress.value = (idx + 1) to candidates.size
                    if (batch.size >= 5) {
                        val flush = batch.toMap()
                        batch.clear()
                        photosSinceDiskSave += flush.size
                        val shouldPersist = photosSinceDiskSave >= 15
                        if (shouldPersist) photosSinceDiskSave = 0
                        updateStore(persistNow = shouldPersist) { st -> st.copy(facesMap = st.facesMap + flush) }
                    }
                    if (newlyNoFace.size >= 8) {
                        _scannedNoFaceIds.value = _scannedNoFaceIds.value + newlyNoFace
                        newlyNoFace.clear()
                    }
                }
                if (batch.isNotEmpty()) {
                    val flush = batch.toMap()
                    batch.clear()
                    photosSinceDiskSave = 0
                    updateStore(persistNow = true) { st -> st.copy(facesMap = st.facesMap + flush) }
                } else if (photosSinceDiskSave > 0) {
                    photosSinceDiskSave = 0
                    scheduleStoreSave()
                }
                if (newlyNoFace.isNotEmpty()) {
                    _scannedNoFaceIds.value = _scannedNoFaceIds.value + newlyNoFace
                }
                if (!silent) {
                    showToast("Processed ${candidates.size} photos for People search")
                }
            } catch (_: Throwable) {
                // Keep partial results safely persisted without crashing UI
                if (batch.isNotEmpty()) {
                    val flush = batch.toMap()
                    updateStore(persistNow = true) { st -> st.copy(facesMap = st.facesMap + flush) }
                }
            } finally {
                _isScanningFaces.value = false
            }
        }
    }

    fun confirmFaceMatch(targetId: String, mediaId: String) {
        updateStore { st ->
            val nextConfirmed = st.confirmedFaceMediaMap.toMutableMap()
            nextConfirmed[targetId] = nextConfirmed[targetId].orEmpty() + mediaId

            val nextRejected = st.rejectedFaceMediaMap.toMutableMap()
            val curRej = nextRejected[targetId].orEmpty() - mediaId
            if (curRej.isEmpty()) nextRejected.remove(targetId) else nextRejected[targetId] = curRej

            st.copy(
                confirmedFaceMediaMap = nextConfirmed,
                rejectedFaceMediaMap = nextRejected
            )
        }
        showToast("Confirmed person match")
    }

    fun rejectFaceMatch(targetId: String, mediaId: String) {
        updateStore { st ->
            val nextRejected = st.rejectedFaceMediaMap.toMutableMap()
            nextRejected[targetId] = nextRejected[targetId].orEmpty() + mediaId

            val nextConfirmed = st.confirmedFaceMediaMap.toMutableMap()
            val curConf = nextConfirmed[targetId].orEmpty() - mediaId
            if (curConf.isEmpty()) nextConfirmed.remove(targetId) else nextConfirmed[targetId] = curConf

            st.copy(
                confirmedFaceMediaMap = nextConfirmed,
                rejectedFaceMediaMap = nextRejected
            )
        }
        showToast("Removed from this person")
    }

    fun mergeFaceClusters(sourceClusterId: String, targetClusterId: String) {
        if (sourceClusterId == targetClusterId) return
        val resolvedTarget = resolveMergedTarget(targetClusterId, _store.value.mergedClusterTargets)
        if (resolvedTarget == sourceClusterId) return
        updateStore { st ->
            val nextMerges = st.mergedClusterTargets.toMutableMap()
            nextMerges[sourceClusterId] = resolvedTarget
            // Repoint any prior merges pointing to sourceClusterId
            nextMerges.keys.toList().forEach { k ->
                if (nextMerges[k] == sourceClusterId) nextMerges[k] = resolvedTarget
            }

            val nextConf = st.confirmedFaceMediaMap.toMutableMap()
            val movedConf = nextConf.remove(sourceClusterId).orEmpty()
            if (movedConf.isNotEmpty()) {
                nextConf[resolvedTarget] = nextConf[resolvedTarget].orEmpty() + movedConf
            }

            val nextRej = st.rejectedFaceMediaMap.toMutableMap()
            val movedRej = nextRej.remove(sourceClusterId).orEmpty()
            if (movedRej.isNotEmpty()) {
                nextRej[resolvedTarget] = nextRej[resolvedTarget].orEmpty() + movedRej
            }

            st.copy(
                mergedClusterTargets = nextMerges,
                confirmedFaceMediaMap = nextConf,
                rejectedFaceMediaMap = nextRej
            )
        }
        if (_filter.value.selectedFaceProfileId == sourceClusterId) {
            _filter.value = _filter.value.copy(selectedFaceProfileId = resolvedTarget)
        }
        showToast("Merged as same person")
    }

    fun rejectClusterMerge(clusterA: String, clusterB: String) {
        if (clusterA == clusterB) return
        val key = clusterMergePairKey(clusterA, clusterB)
        updateStore { st ->
            st.copy(rejectedMergePairs = st.rejectedMergePairs + key)
        }
        showToast("Kept as different people")
    }

    private fun clusterMergePairKey(a: String, b: String): String {
        return if (a <= b) "$a|$b" else "$b|$a"
    }

    private fun resolveMergedTarget(id: String, merges: Map<String, String>): String {
        var cur = id
        val visited = HashSet<String>()
        while (merges.containsKey(cur) && !visited.contains(cur)) {
            visited.add(cur)
            cur = merges[cur] ?: break
        }
        return cur
    }

    private fun buildAutoFaceBubbles(
        items: List<MediaItem>,
        st: PersistedStoreState
    ): List<AutoFaceBubble> {
        val ctx = getApplication<Application>()
        val thumbDir = File(ctx.cacheDir, "face_thumbs")
        val thumbFiles = thumbDir.list()?.toHashSet().orEmpty()
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        val mediaById = items.associateBy { it.id }

        class MutableCluster(
            val clusterId: String,
            val label: String,
            val linkedProfileId: String?,
            var anchorMediaId: String?,
            var thumbPath: String?,
            var thumbFrontScore: Int,
            var signature: List<Float>,
            val centroidSum: FloatArray,
            var centroidWeight: Float,
            val refSignatures: MutableList<List<Float>>,
            val mediaIds: MutableSet<String>
        ) {
            fun addCentroidSample(sig: List<Float>, weight: Float, addToBank: Boolean = true) {
                if (sig.size != sigDim) return
                for (i in 0 until sigDim) {
                    centroidSum[i] += sig[i] * weight
                }
                centroidWeight += weight
                signature = FaceDetectorNative.normalizeL2(centroidSum)
                val maxBank = if (linkedProfileId != null) 10 else 4
                if (addToBank && refSignatures.size < maxBank) {
                    val alreadyCovered = refSignatures.any {
                        FaceDetectorNative.faceSimilarity(it, sig) >= 0.92f
                    }
                    if (!alreadyCovered) {
                        refSignatures.add(sig)
                    }
                }
            }

            fun similarityTo(faceSig: List<Float>): Float {
                val centroidSim = FaceDetectorNative.faceSimilarity(faceSig, signature)
                if (signature.size == sigDim && centroidSim < FaceDetectorNative.CENTROID_FLOOR_THRESHOLD) {
                    return centroidSim
                }
                val bankSim = FaceDetectorNative.maxFaceSimilarity(faceSig, refSignatures)
                return maxOf(centroidSim, bankSim)
            }
        }

        val clusters = mutableListOf<MutableCluster>()

        // 1. Seed clusters from saved named profiles + saved Face Masks (multi-angle bank)
        st.faceProfiles.forEach { prof ->
            val profAngles = st.faceAngles.filter { it.profileId == prof.id }
            val rejectedSet = st.rejectedFaceMediaMap[prof.id].orEmpty()
            val confirmedSet = st.confirmedFaceMediaMap[prof.id].orEmpty()
            val savedCutout = profAngles.firstOrNull { File(it.cutoutFilePath).exists() }?.cutoutFilePath

            // Resolve every saved mask's signature accurately using stored sig or exact pose match (never blind firstOrNull on group photos!)
            val angleResolvedSigs = profAngles.mapNotNull { ang ->
                if (ang.signature.size == sigDim) {
                    ang.signature
                } else {
                    val srcFaces = mediaById[ang.sourceMediaId]?.detectedFaces
                        ?.filter { it.signature.size == sigDim }
                        .orEmpty()
                    when {
                        srcFaces.isEmpty() -> null
                        srcFaces.size == 1 -> srcFaces.first().signature
                        else -> srcFaces
                            .map { f ->
                                f to FaceDetectorNative.angleDistanceDeg(
                                    f.yawDeg, f.pitchDeg, f.rollDeg,
                                    ang.yawDeg, ang.pitchDeg, ang.rollDeg
                                )
                            }
                            .filter { it.second <= 26f }
                            .minByOrNull { it.second }
                            ?.first?.signature
                    }
                }
            }

            val effectiveSig = prof.signature.takeIf { it.size == sigDim }
                ?: angleResolvedSigs.firstOrNull()
                ?: run {
                    val anchorItem = prof.anchorMediaId?.let { mediaById[it] }
                    val validFaces = anchorItem?.detectedFaces?.filter { it.signature.size == sigDim }.orEmpty()
                    // Only recover automatically from anchor photo if it's a solo shot (so we never pick a baby in a group shot!)
                    if (validFaces.size == 1) validFaces.first().signature else null
                }
                ?: emptyList()

            val bank = mutableListOf<List<Float>>()
            if (effectiveSig.size == sigDim) bank += effectiveSig
            angleResolvedSigs.forEach { s ->
                if (s.size == sigDim && bank.size < 10 && bank.none { FaceDetectorNative.faceSimilarity(it, s) >= 0.96f }) {
                    bank += s
                }
            }

            val sumArr = FloatArray(sigDim)
            var initWeight = 0f
            if (effectiveSig.size == sigDim) {
                for (i in 0 until sigDim) sumArr[i] = effectiveSig[i] * 2.5f
                initWeight = 2.5f
            } else if (bank.isNotEmpty()) {
                for (s in bank) {
                    for (i in 0 until sigDim) sumArr[i] += s[i] * 1.5f
                    initWeight += 1.5f
                }
            }
            val seedCentroid = if (initWeight > 0f) FaceDetectorNative.normalizeL2(sumArr) else effectiveSig

            val initialMedia = buildSet {
                confirmedSet.filterNot { rejectedSet.contains(it) }.forEach { add(it) }
                val candidateAnchors = buildList {
                    prof.anchorMediaId?.let { add(it) }
                    profAngles.forEach { add(it.sourceMediaId) }
                }.distinct()
                candidateAnchors.forEach { mid ->
                    if (rejectedSet.contains(mid)) return@forEach
                    val mItem = mediaById[mid]
                    val mFaces = mItem?.detectedFaces.orEmpty()
                    val safeMatch = when {
                        mFaces.isEmpty() -> true
                        mFaces.size == 1 -> bank.isEmpty() ||
                            mFaces.first().signature.size != sigDim ||
                            FaceDetectorNative.maxFaceSimilarity(mFaces.first().signature, bank) >= FaceDetectorNative.COMPARE_MIN_THRESHOLD
                        else -> bank.isNotEmpty() && mFaces.any { f ->
                            FaceDetectorNative.maxFaceSimilarity(f.signature, bank) >= FaceDetectorNative.MATCH_SIM_THRESHOLD
                        }
                    }
                    if (safeMatch) add(mid)
                }
            }.toMutableSet()

            val anchorThumb = prof.anchorMediaId?.let { mid ->
                val mFaces = mediaById[mid]?.detectedFaces.orEmpty()
                val bestFace = when {
                    mFaces.isEmpty() -> null
                    mFaces.size == 1 -> mFaces.first()
                    bank.isNotEmpty() -> mFaces.maxByOrNull { f -> FaceDetectorNative.maxFaceSimilarity(f.signature, bank) }
                        ?.takeIf { f -> FaceDetectorNative.maxFaceSimilarity(f.signature, bank) >= FaceDetectorNative.MATCH_SIM_THRESHOLD }
                    else -> null
                }
                bestFace?.let { f ->
                    val name = "${mid}_${f.id}.jpg"
                    if (thumbFiles.contains(name)) File(thumbDir, name).absolutePath else null
                }
            }

            clusters += MutableCluster(
                clusterId = prof.id,
                label = prof.name,
                linkedProfileId = prof.id,
                anchorMediaId = prof.anchorMediaId,
                thumbPath = savedCutout ?: anchorThumb,
                thumbFrontScore = if (savedCutout != null) 999 else if (anchorThumb != null) 150 else -1,
                signature = seedCentroid,
                centroidSum = sumArr,
                centroidWeight = initWeight,
                refSignatures = bank,
                mediaIds = initialMedia
            )
        }

        // 2. Two-pass clustering across all face-indexed photos:
        //    Pass 1: near-frontal faces seed clean centroids; Pass 2: angled faces join nearest centroid / mask bank.
        val photosWithFaces = items
            .filter { !it.isVaulted && it.kind == MediaKind.PHOTO && it.detectedFaces.isNotEmpty() }
            .sortedByDescending { it.createdAtMs }

        data class FaceSample(
            val item: MediaItem,
            val face: DetectedFaceData,
            val isSingleFace: Boolean,
            val isFrontal: Boolean,
            val frontScore: Int,
            val thumbPath: String?
        )

        val allSamples = mutableListOf<FaceSample>()
        for (item in photosWithFaces) {
            val isSingleFace = item.detectedFaces.size == 1
            for (face in item.detectedFaces) {
                if (face.signature.size != sigDim) continue
                if (!isSingleFace && (face.boundingBox.width < 50 || face.boundingBox.height < 50)) continue
                if (isSingleFace && face.boundingBox.width < 36) continue
                val isFrontal = kotlin.math.abs(face.yawDeg) <= 24 && kotlin.math.abs(face.pitchDeg) <= 20
                val frontScore = (100 - kotlin.math.abs(face.yawDeg) - kotlin.math.abs(face.pitchDeg)) +
                    if (isSingleFace) 40 else 0
                val thumbName = "${item.id}_${face.id}.jpg"
                val thumb = if (thumbFiles.contains(thumbName)) File(thumbDir, thumbName).absolutePath else null
                allSamples += FaceSample(item, face, isSingleFace, isFrontal, frontScore, thumb)
            }
        }

        // Seed clearest solo frontal faces first, then frontal group faces, then angled poses
        val orderedSamples = allSamples
            .filter { it.isFrontal && it.isSingleFace }
            .sortedByDescending { it.face.boundingBox.width } +
            allSamples
                .filter { it.isFrontal && !it.isSingleFace }
                .sortedByDescending { it.face.boundingBox.width } +
            allSamples
                .filter { !it.isFrontal }
                .sortedByDescending { it.face.boundingBox.width }
        var unnamedIndex = 1

        for (sample in orderedSamples) {
            val item = sample.item
            val face = sample.face

            // Check explicit user confirmation first (if solo or matches best face in photo)
            val confirmedCluster = clusters.firstOrNull { cl ->
                st.confirmedFaceMediaMap[cl.clusterId]?.contains(item.id) == true ||
                    (cl.linkedProfileId != null && st.confirmedFaceMediaMap[cl.linkedProfileId]?.contains(item.id) == true)
            }

            val scoredClusters = if (confirmedCluster != null && sample.isSingleFace) {
                listOf(confirmedCluster to 1f)
            } else if (confirmedCluster != null && confirmedCluster.similarityTo(face.signature) >= FaceDetectorNative.COMPARE_MIN_THRESHOLD) {
                listOf(confirmedCluster to 1f)
            } else {
                clusters
                    .filter { cl ->
                        cl.signature.size == sigDim &&
                            st.rejectedFaceMediaMap[cl.clusterId]?.contains(item.id) != true &&
                            (cl.linkedProfileId == null || st.rejectedFaceMediaMap[cl.linkedProfileId]?.contains(item.id) != true)
                    }
                    .map { cl -> cl to cl.similarityTo(face.signature) }
                    .sortedByDescending { it.second }
            }

            val bestScored = scoredClusters.firstOrNull()
            val secondBestScore = scoredClusters.getOrNull(1)?.second ?: 0f

            val threshold = if (sample.isFrontal) {
                FaceDetectorNative.CLUSTER_SIM_THRESHOLD
            } else {
                FaceDetectorNative.MATCH_SIM_THRESHOLD
            }

            // Ambiguity guard: if two clusters are close in score and below 0.76, leave for Google-Photos Compare prompt instead of guessing
            val isAmbiguous = bestScored != null &&
                bestScored.second < 0.76f &&
                (bestScored.second - secondBestScore) < 0.04f &&
                confirmedCluster == null

            val matchedCluster = bestScored?.takeIf { !isAmbiguous && it.second >= threshold }?.first
            if (matchedCluster != null) {
                matchedCluster.mediaIds.add(item.id)
                if (matchedCluster.anchorMediaId == null) matchedCluster.anchorMediaId = item.id
                // Expand centroid & multi-angle bank ONLY on high-confidence solo frontal shots or explicit user confirmations
                if ((sample.isSingleFace && sample.isFrontal && bestScored.second >= 0.74f) ||
                    (confirmedCluster == matchedCluster)
                ) {
                    matchedCluster.addCentroidSample(
                        face.signature,
                        if (sample.isSingleFace) 1.5f else 1.0f,
                        addToBank = true
                    )
                }
                if (sample.thumbPath != null &&
                    (matchedCluster.thumbPath == null || (matchedCluster.linkedProfileId == null && sample.frontScore > matchedCluster.thumbFrontScore))
                ) {
                    matchedCluster.thumbPath = sample.thumbPath
                    matchedCluster.thumbFrontScore = sample.frontScore
                }
            } else if ((sample.isFrontal && sample.isSingleFace) || (sample.isFrontal && face.boundingBox.width >= 60)) {
                val rawAutoId = "cluster_${item.id}_${face.id}"
                val mergedTargetId = resolveMergedTarget(rawAutoId, st.mergedClusterTargets)
                val existingTarget = clusters.find { it.clusterId == mergedTargetId || it.linkedProfileId == mergedTargetId }
                if (existingTarget != null) {
                    if (st.rejectedFaceMediaMap[existingTarget.clusterId]?.contains(item.id) != true) {
                        existingTarget.mediaIds.add(item.id)
                        if (sample.isSingleFace && sample.isFrontal) {
                            existingTarget.addCentroidSample(face.signature, 1.2f, addToBank = true)
                        }
                    }
                } else {
                    val sumArr = FloatArray(sigDim)
                    val w = if (sample.isFrontal) 2.0f else 1.0f
                    for (i in 0 until sigDim) sumArr[i] = face.signature[i] * w
                    clusters += MutableCluster(
                        clusterId = mergedTargetId,
                        label = "Person ${unnamedIndex++}",
                        linkedProfileId = null,
                        anchorMediaId = item.id,
                        thumbPath = sample.thumbPath,
                        thumbFrontScore = sample.frontScore,
                        signature = face.signature,
                        centroidSum = sumArr,
                        centroidWeight = w,
                        refSignatures = mutableListOf(face.signature),
                        mediaIds = mutableSetOf(item.id)
                    )
                }
            }
        }

        // Remove any explicitly rejected photos from cluster counts
        clusters.forEach { cl ->
            val rej = st.rejectedFaceMediaMap[cl.clusterId].orEmpty() +
                (cl.linkedProfileId?.let { st.rejectedFaceMediaMap[it] }.orEmpty())
            if (rej.isNotEmpty()) cl.mediaIds.removeAll(rej)
        }

        return clusters
            .filter { it.linkedProfileId != null || it.mediaIds.isNotEmpty() }
            .distinctBy { it.clusterId }
            .sortedWith(
                compareByDescending<MutableCluster> { it.linkedProfileId != null }
                    .thenByDescending { it.mediaIds.size }
            )
            .map { cl ->
                AutoFaceBubble(
                    clusterId = cl.clusterId,
                    label = cl.label,
                    linkedProfileId = cl.linkedProfileId,
                    anchorMediaId = cl.anchorMediaId,
                    thumbPath = cl.thumbPath,
                    signature = cl.signature,
                    refSignatures = cl.refSignatures.toList(),
                    mediaIds = cl.mediaIds.toSet(),
                    photoCount = cl.mediaIds.size
                )
            }
    }

    fun saveFaceAngleCutout(
        profileId: String,
        sourceMediaId: String,
        angleCategory: String,
        cutoutBitmap: Bitmap,
        hardnessPercent: Int,
        yawDeg: Int = 0,
        pitchDeg: Int = 0,
        rollDeg: Int = 0,
        faceSignature: List<Float> = emptyList(),
        replaceExistingId: String? = null
    ) {
        val ctx = getApplication<Application>()
        val recId = "angle_${UUID.randomUUID()}"
        viewModelScope.launch(Dispatchers.IO) {
            val filePath = FaceDetectorNative.saveCutoutPng(ctx, cutoutBitmap, recId)
            val existingForProfile = _store.value.faceAngles.filter { it.profileId == profileId }
            val duplicate = existingForProfile.find { it.id == replaceExistingId }
                ?: FaceDetectorNative.findDuplicateAngle(existingForProfile, yawDeg, pitchDeg, rollDeg)
            if (duplicate != null) {
                runCatching { File(duplicate.cutoutFilePath).delete() }
            }
            val record = FaceAngleRecord(
                id = recId,
                profileId = profileId,
                sourceMediaId = sourceMediaId,
                angleCategory = angleCategory,
                cutoutFilePath = filePath,
                hardnessPercent = hardnessPercent,
                createdAtMs = System.currentTimeMillis(),
                yawDeg = yawDeg,
                pitchDeg = pitchDeg,
                rollDeg = rollDeg,
                signature = faceSignature
            )
            withContext(Dispatchers.Main) {
                updateStore { st ->
                    val filteredAngles = if (duplicate != null) {
                        st.faceAngles.filterNot { it.id == duplicate.id }
                    } else {
                        st.faceAngles
                    }
                    val updatedProfiles = if (faceSignature.size == FaceDetectorNative.SIGNATURE_DIM) {
                        st.faceProfiles.map { p ->
                            if (p.id == profileId && p.signature.size != FaceDetectorNative.SIGNATURE_DIM) {
                                p.copy(anchorMediaId = p.anchorMediaId ?: sourceMediaId, signature = faceSignature)
                            } else {
                                p
                            }
                        }
                    } else {
                        st.faceProfiles
                    }
                    st.copy(
                        faceProfiles = updatedProfiles,
                        faceAngles = listOf(record) + filteredAngles
                    )
                }
                showToast(
                    if (duplicate != null) "Replaced existing angle mask (no duplicate)"
                    else "Saved unique angle mask"
                )
            }
        }
    }

    suspend fun findUniqueAnglesForPerson(
        profileId: String,
        scanUnscannedLimit: Int = 120,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): List<PersonAngleCandidate> {
        val ctx = getApplication<Application>()
        val st = _store.value
        val profile = st.faceProfiles.find { it.id == profileId } ?: return emptyList()
        val existingAngles = st.faceAngles.filter { it.profileId == profileId }
        val sigDim = FaceDetectorNative.SIGNATURE_DIM

        val refBank = mutableListOf<List<Float>>()
        if (profile.signature.size == sigDim) refBank += profile.signature
        existingAngles.forEach { ang ->
            if (ang.signature.size == sigDim) {
                refBank += ang.signature
            } else {
                val srcItem = allMedia.value.find { it.id == ang.sourceMediaId }
                if (srcItem != null) {
                    val srcFaces = detectFacesForItem(srcItem).filter { it.signature.size == sigDim }
                    val matchedFace = if (srcFaces.size == 1) {
                        srcFaces.first()
                    } else {
                        srcFaces.minByOrNull { f ->
                            FaceDetectorNative.angleDistanceDeg(
                                f.yawDeg, f.pitchDeg, f.rollDeg,
                                ang.yawDeg, ang.pitchDeg, ang.rollDeg
                            )
                        }?.takeIf { f ->
                            FaceDetectorNative.angleDistanceDeg(
                                f.yawDeg, f.pitchDeg, f.rollDeg,
                                ang.yawDeg, ang.pitchDeg, ang.rollDeg
                            ) <= 26f
                        }
                    }
                    if (matchedFace != null) refBank += matchedFace.signature
                }
            }
        }

        if (refBank.isEmpty()) {
            val anchorMediaId = profile.anchorMediaId ?: existingAngles.firstOrNull()?.sourceMediaId
            val anchorItem = anchorMediaId?.let { mid -> allMedia.value.find { it.id == mid } }
            if (anchorItem != null) {
                val anchorFaces = detectFacesForItem(anchorItem)
                val firstSig = anchorFaces.firstOrNull { it.signature.size == sigDim }?.signature
                if (!firstSig.isNullOrEmpty()) {
                    refBank += firstSig
                }
            }
        }

        if (refBank.isNotEmpty() && profile.signature.size != sigDim) {
            updateStore { cur ->
                cur.copy(faceProfiles = cur.faceProfiles.map { p ->
                    if (p.id == profileId) p.copy(signature = refBank.first()) else p
                })
            }
        }

        val photos = allMedia.value.filter { it.kind == MediaKind.PHOTO && !it.isVaulted }
        val toScan = photos
            .filter { it.detectedFaces.isEmpty() || it.detectedFaces.any { f -> f.signature.size != sigDim } }
            .take(scanUnscannedLimit)
        if (toScan.isNotEmpty()) {
            val scannedBatch = mutableMapOf<String, List<DetectedFaceData>>()
            toScan.forEachIndexed { idx, item ->
                val detected = withContext(Dispatchers.IO) {
                    FaceDetectorNative.detectFaces(
                        ctx,
                        item.uriString,
                        mediaIdForThumbCache = item.id,
                        maxDecodeDim = 960
                    )
                }
                if (detected.isNotEmpty()) scannedBatch[item.id] = detected
                onProgress(idx + 1, toScan.size)
            }
            if (scannedBatch.isNotEmpty()) {
                updateStore { cur -> cur.copy(facesMap = cur.facesMap + scannedBatch) }
            }
        }

        val latestFacesMap = _store.value.facesMap
        val rejectedIds = _store.value.rejectedFaceMediaMap[profileId].orEmpty()
        val rawMatches = mutableListOf<PersonAngleCandidate>()
        for (item in photos) {
            if (rejectedIds.contains(item.id)) continue
            val faces = latestFacesMap[item.id] ?: item.detectedFaces
            if (faces.isEmpty()) continue
            val isSolo = faces.size == 1
            val isAnchor = item.id == profile.anchorMediaId || existingAngles.any { it.sourceMediaId == item.id }
            val bestMatch = if (refBank.isNotEmpty()) {
                faces.mapNotNull { f ->
                    val sim = FaceDetectorNative.maxFaceSimilarity(f.signature, refBank)
                    if (sim >= FaceDetectorNative.MATCH_SIM_THRESHOLD || (isAnchor && isSolo)) f to sim else null
                }.maxByOrNull { it.second }
            } else if (isAnchor && isSolo) {
                faces.firstOrNull()?.let { it to 1f }
            } else {
                null
            }
            if (bestMatch != null) {
                rawMatches += PersonAngleCandidate(
                    item = item,
                    face = bestMatch.first,
                    similarity = bestMatch.second,
                    isSoloPhoto = isSolo
                )
            }
        }

        // Prioritize solo ("Only Person") shots + best match + highest resolution, then keep only unique angles (>=13 deg apart)
        val prioritized = rawMatches.sortedWith(
            compareByDescending<PersonAngleCandidate> { it.isSoloPhoto }
                .thenByDescending { it.similarity }
                .thenByDescending { it.item.width * it.item.height }
        )

        val unique = mutableListOf<PersonAngleCandidate>()
        for (cand in prioritized) {
            val dupInSaved = FaceDetectorNative.findDuplicateAngle(
                existing = existingAngles,
                yawDeg = cand.face.yawDeg,
                pitchDeg = cand.face.pitchDeg,
                rollDeg = cand.face.rollDeg
            )
            if (dupInSaved != null) continue

            val dupInBatch = unique.any { picked ->
                FaceDetectorNative.angleDistanceDeg(
                    picked.face.yawDeg, picked.face.pitchDeg, picked.face.rollDeg,
                    cand.face.yawDeg, cand.face.pitchDeg, cand.face.rollDeg
                ) < 13f
            }
            if (!dupInBatch) {
                unique += cand
            }
        }
        return unique
    }

    suspend fun batchSaveUniqueAngles(
        profileId: String,
        candidates: List<PersonAngleCandidate>,
        includeHeadAndHair: Boolean = true,
        hardnessPercent: Int = 88
    ): Int {
        if (candidates.isEmpty()) return 0
        val ctx = getApplication<Application>()
        val createdRecords = mutableListOf<FaceAngleRecord>()
        val activeCutoutMode = _store.value.cutoutEngineMode
        val activeCutoutModelPath = _store.value.customCutoutModelPath
        withContext(Dispatchers.IO) {
            for (cand in candidates) {
                val full = ImageFilterEngine.loadDecodedBitmap(ctx, cand.item.uriString, 1400) ?: continue
                val (cropped, cropRect) = FaceDetectorNative.cropAroundFace(full, cand.face, includeHeadAndHair)
                full.recycle()
                val cutout = FaceDetectorNative.generateFaceCutoutBitmap(
                    croppedSource = cropped,
                    cropNormRect = cropRect,
                    face = cand.face,
                    includeHeadAndHair = includeHeadAndHair,
                    featherPercent = hardnessPercent,
                    strokes = emptyList(),
                    cutoutEngineMode = activeCutoutMode,
                    customCutoutModelPath = activeCutoutModelPath,
                    context = ctx
                )
                cropped.recycle()
                val recId = "angle_${UUID.randomUUID()}"
                val filePath = FaceDetectorNative.saveCutoutPng(ctx, cutout, recId)
                cutout.recycle()
                createdRecords += FaceAngleRecord(
                    id = recId,
                    profileId = profileId,
                    sourceMediaId = cand.item.id,
                    angleCategory = cand.face.angleCategory,
                    cutoutFilePath = filePath,
                    hardnessPercent = hardnessPercent,
                    createdAtMs = System.currentTimeMillis(),
                    yawDeg = cand.face.yawDeg,
                    pitchDeg = cand.face.pitchDeg,
                    rollDeg = cand.face.rollDeg,
                    signature = cand.face.signature
                )
            }
        }
        if (createdRecords.isNotEmpty()) {
            updateStore { st ->
                val curExisting = st.faceAngles.filter { it.profileId == profileId }
                val nonDup = createdRecords.filter { rec ->
                    FaceDetectorNative.findDuplicateAngle(
                        curExisting,
                        rec.yawDeg,
                        rec.pitchDeg,
                        rec.rollDeg
                    ) == null
                }
                val fallbackSig = nonDup.firstOrNull { it.signature.size == FaceDetectorNative.SIGNATURE_DIM }?.signature
                val updatedProfiles = if (fallbackSig != null) {
                    st.faceProfiles.map { p ->
                        if (p.id == profileId && p.signature.size != FaceDetectorNative.SIGNATURE_DIM) {
                            p.copy(signature = fallbackSig)
                        } else p
                    }
                } else {
                    st.faceProfiles
                }
                st.copy(
                    faceProfiles = updatedProfiles,
                    faceAngles = nonDup + st.faceAngles
                )
            }
            showToast("Saved ${createdRecords.size} unique angle mask(s)")
        }
        return createdRecords.size
    }

    fun deleteFaceAngle(angleId: String) {
        val target = _store.value.faceAngles.find { it.id == angleId }
        if (target != null) {
            viewModelScope.launch(Dispatchers.IO) {
                runCatching { File(target.cutoutFilePath).delete() }
            }
        }
        updateStore { st ->
            st.copy(faceAngles = st.faceAngles.filterNot { it.id == angleId })
        }
    }

    fun setVaultPin(pin: String) {
        val hash = repo.sha256(pin)
        updateStore { it.copy(pinHash = hash) }
        _vaultUnlocked.value = true
        showToast("Vault PIN set")
    }

    fun verifyVaultPin(pin: String): Boolean {
        val stored = _store.value.pinHash ?: return false
        val ok = repo.sha256(pin) == stored
        if (ok) _vaultUnlocked.value = true
        return ok
    }

    fun lockVault() {
        _vaultUnlocked.value = false
    }

    fun resetVaultPin() {
        _vaultUnlocked.value = false
        updateStore { it.copy(pinHash = null) }
    }

    suspend fun pickBestShots(fromItems: List<MediaItem>? = null, count: Int = 8): List<MediaItem> {
        val ctx = getApplication<Application>()
        val pool = fromItems?.takeIf { it.isNotEmpty() } ?: visibleGalleryMedia.value
        return withContext(Dispatchers.IO) {
            DeviceMediaScanner.pickBestShots(ctx, pool, targetCount = count)
        }
    }

    fun deleteMediaItems(
        items: List<MediaItem>,
        onNeedPermissionSender: (IntentSender) -> Unit
    ) {
        val ctx = getApplication<Application>()
        val localFiles = items.filter { it.localFilePath != null }
        val storeItems = items.filter { it.localFilePath == null && it.mediaStoreId > 0L }

        if (localFiles.isNotEmpty()) {
            viewModelScope.launch(Dispatchers.IO) {
                localFiles.forEach { it.localFilePath?.let { path -> File(path).delete() } }
                withContext(Dispatchers.Main) { refreshPermissionsAndMedia() }
            }
        }

        if (storeItems.isEmpty()) return

        val uris = storeItems.map { item ->
            val base = when (item.kind) {
                MediaKind.PHOTO -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                MediaKind.VIDEO -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                MediaKind.AUDIO -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            }
            ContentUris.withAppendedId(base, item.mediaStoreId)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val pending = MediaStore.createDeleteRequest(ctx.contentResolver, uris)
            onNeedPermissionSender(pending.intentSender)
        } else {
            viewModelScope.launch(Dispatchers.IO) {
                var deleted = 0
                uris.forEach { uri ->
                    try {
                        deleted += ctx.contentResolver.delete(uri, null, null)
                    } catch (sec: SecurityException) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && sec is RecoverableSecurityException) {
                            withContext(Dispatchers.Main) {
                                onNeedPermissionSender(sec.userAction.actionIntent.intentSender)
                            }
                            return@launch
                        }
                    }
                }
                withContext(Dispatchers.Main) {
                    if (deleted > 0) {
                        showToast("Deleted $deleted file(s)")
                        refreshPermissionsAndMedia()
                    }
                }
            }
        }
    }

    fun setCutoutEngineMode(mode: CutoutEngineMode) {
        if (mode == CutoutEngineMode.SELFIE_MULTICLASS) {
            val path = _store.value.customCutoutModelPath
            if (path.isNullOrBlank() || !File(path).exists()) {
                showToast("Upload selfie_multiclass .tflite model first")
                return
            }
        }
        updateStore { it.copy(cutoutEngineMode = mode) }
        showToast(
            if (mode == CutoutEngineMode.SELFIE_MULTICLASS) {
                "Face cutout switched to AI Hair+Face"
            } else {
                "Face cutout switched to Contour"
            }
        )
    }

    fun importCutoutModel(uri: Uri) {
        val ctx = getApplication<Application>()
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val displayName = resolveDocumentDisplayName(ctx, uri) ?: "selfie_cutout_model.tflite"
                val modelsDir = File(ctx.filesDir, "models")
                if (!modelsDir.exists()) modelsDir.mkdirs()
                val tmpFile = File(modelsDir, "selfie_cutout_model.tflite.tmp")
                val finalFile = File(modelsDir, "selfie_cutout_model.tflite")

                val safeMaxBytes = ModelDeviceGuard.maxSafeModelBytes(ctx, ModelDeviceGuard.Slot.CUTOUT)
                if (!ModelDeviceGuard.hasEnoughFreeStorage(modelsDir, 0L)) {
                    withContext(Dispatchers.Main) {
                        showToast("Low phone storage — free at least 200 MB before uploading a model")
                    }
                    return@launch
                }

                var copiedBytes = 0L
                val inputStream = ctx.contentResolver.openInputStream(uri)
                if (inputStream == null) {
                    withContext(Dispatchers.Main) { showToast("Could not open selected file") }
                    return@launch
                }
                inputStream.use { input ->
                    tmpFile.outputStream().use { output ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            copiedBytes += read
                            if (copiedBytes > safeMaxBytes) {
                                tmpFile.delete()
                                withContext(Dispatchers.Main) {
                                    showToast(ModelDeviceGuard.safeSizeMessage(ctx, ModelDeviceGuard.Slot.CUTOUT))
                                }
                                return@launch
                            }
                            if (copiedBytes % (2L * 1024L * 1024L) < read &&
                                !ModelDeviceGuard.hasEnoughFreeStorage(modelsDir, 0L)
                            ) {
                                tmpFile.delete()
                                withContext(Dispatchers.Main) {
                                    showToast("Low phone storage — stopped safely to protect your phone")
                                }
                                return@launch
                            }
                            output.write(buf, 0, read)
                        }
                    }
                }

                val (ok, info) = SelfieCutoutSegmenter.validateModelFile(tmpFile, context = ctx)
                if (!ok) {
                    tmpFile.delete()
                    withContext(Dispatchers.Main) { showToast(info) }
                    return@launch
                }

                SelfieCutoutSegmenter.clearCache()
                if (finalFile.exists()) finalFile.delete()
                if (!tmpFile.renameTo(finalFile)) {
                    tmpFile.copyTo(finalFile, overwrite = true)
                    tmpFile.delete()
                }

                updateStore {
                    it.copy(
                        cutoutEngineMode = CutoutEngineMode.SELFIE_MULTICLASS,
                        customCutoutModelPath = finalFile.absolutePath,
                        customCutoutModelName = displayName
                    )
                }
                withContext(Dispatchers.Main) {
                    showToast("AI cutout model loaded ($info)")
                }
            } catch (t: Throwable) {
                withContext(Dispatchers.Main) {
                    showToast("Model import failed: ${t.message ?: "unknown error"}")
                }
            }
        }
    }

    fun removeCutoutModel() {
        val path = _store.value.customCutoutModelPath
        SelfieCutoutSegmenter.clearCache()
        if (!path.isNullOrBlank()) {
            runCatching { File(path).delete() }
        }
        updateStore {
            it.copy(
                cutoutEngineMode = CutoutEngineMode.CONTOUR,
                customCutoutModelPath = null,
                customCutoutModelName = null
            )
        }
        showToast("Uploaded AI model removed (using Contour)")
    }

    fun setRecognitionEngineMode(mode: RecognitionEngineMode) {
        val cur = _store.value
        if (mode == RecognitionEngineMode.CUSTOM_ARCFACE) {
            val path = cur.customRecModelPath
            if (path.isNullOrBlank() || !File(path).exists()) {
                showToast("Upload an ArcFace or MobileFaceNet model first")
                return
            }
        }
        if (cur.recognitionEngineMode == mode) return

        val dim = if (mode == RecognitionEngineMode.CUSTOM_ARCFACE) cur.customRecModelDim else 512
        CustomFaceEmbedder.configure(
            mode = mode,
            modelPath = cur.customRecModelPath,
            embeddingDim = dim
        )
        _scannedNoFaceIds.value = emptySet()
        updateStore {
            it.copy(
                recognitionEngineMode = mode,
                facesMap = emptyMap(),
                mergedClusterTargets = emptyMap()
            )
        }
        showToast(
            if (mode == RecognitionEngineMode.CUSTOM_ARCFACE) {
                "Switched to ${cur.customRecModelName ?: "Custom AI"} (${dim}-D) — rescanning faces"
            } else {
                "Switched to FaceNet-512 — rescanning faces"
            }
        )
        scanGalleryFaces(maxPhotos = 400, silent = false, scanAll = true)
    }

    fun importRecognitionModel(uri: Uri) {
        val ctx = getApplication<Application>()
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val displayName = resolveDocumentDisplayName(ctx, uri) ?: "custom_face_rec.tflite"
                val ext = if (displayName.endsWith(".onnx", ignoreCase = true)) "onnx" else "tflite"
                val modelsDir = File(ctx.filesDir, "models")
                if (!modelsDir.exists()) modelsDir.mkdirs()
                val tmpFile = File(modelsDir, "custom_face_rec.$ext.tmp")
                val finalFile = File(modelsDir, "custom_face_rec.$ext")

                val safeMaxBytes = ModelDeviceGuard.maxSafeModelBytes(ctx, ModelDeviceGuard.Slot.RECOGNITION)
                if (!ModelDeviceGuard.hasEnoughFreeStorage(modelsDir, 0L)) {
                    withContext(Dispatchers.Main) {
                        showToast("Low phone storage — free at least 200 MB before uploading a model")
                    }
                    return@launch
                }

                var copiedBytes = 0L
                val inputStream = ctx.contentResolver.openInputStream(uri)
                if (inputStream == null) {
                    withContext(Dispatchers.Main) { showToast("Could not open selected file") }
                    return@launch
                }
                inputStream.use { input ->
                    tmpFile.outputStream().use { output ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            copiedBytes += read
                            if (copiedBytes > safeMaxBytes) {
                                tmpFile.delete()
                                withContext(Dispatchers.Main) {
                                    showToast(ModelDeviceGuard.safeSizeMessage(ctx, ModelDeviceGuard.Slot.RECOGNITION))
                                }
                                return@launch
                            }
                            if (copiedBytes % (2L * 1024L * 1024L) < read &&
                                !ModelDeviceGuard.hasEnoughFreeStorage(modelsDir, 0L)
                            ) {
                                tmpFile.delete()
                                withContext(Dispatchers.Main) {
                                    showToast("Low phone storage — stopped safely to protect your phone")
                                }
                                return@launch
                            }
                            output.write(buf, 0, read)
                        }
                    }
                }

                val (ok, outDim, info) = CustomFaceEmbedder.validateModelFile(tmpFile, displayName, context = ctx)
                if (!ok) {
                    tmpFile.delete()
                    withContext(Dispatchers.Main) { showToast(info) }
                    return@launch
                }

                CustomFaceEmbedder.clearCache()
                // Clean up older custom file with a different extension if present
                listOf("tflite", "onnx").forEach { oldExt ->
                    val oldFile = File(modelsDir, "custom_face_rec.$oldExt")
                    if (oldFile.exists() && oldFile.absolutePath != finalFile.absolutePath) {
                        runCatching { oldFile.delete() }
                    }
                }
                if (finalFile.exists()) finalFile.delete()
                if (!tmpFile.renameTo(finalFile)) {
                    tmpFile.copyTo(finalFile, overwrite = true)
                    tmpFile.delete()
                }

                CustomFaceEmbedder.configure(
                    mode = RecognitionEngineMode.CUSTOM_ARCFACE,
                    modelPath = finalFile.absolutePath,
                    embeddingDim = outDim
                )
                _scannedNoFaceIds.value = emptySet()
                updateStore {
                    it.copy(
                        recognitionEngineMode = RecognitionEngineMode.CUSTOM_ARCFACE,
                        customRecModelPath = finalFile.absolutePath,
                        customRecModelName = displayName,
                        customRecModelDim = outDim,
                        facesMap = emptyMap(),
                        mergedClusterTargets = emptyMap()
                    )
                }
                withContext(Dispatchers.Main) {
                    showToast("Loaded $info — rescanning faces")
                    scanGalleryFaces(maxPhotos = 400, silent = false, scanAll = true)
                }
            } catch (t: Throwable) {
                withContext(Dispatchers.Main) {
                    showToast("Model import failed: ${t.message ?: "unknown error"}")
                }
            }
        }
    }

    fun removeRecognitionModel() {
        val path = _store.value.customRecModelPath
        CustomFaceEmbedder.clearCache()
        if (!path.isNullOrBlank()) {
            runCatching { File(path).delete() }
        }
        CustomFaceEmbedder.configure(
            mode = RecognitionEngineMode.FACENET_BUILTIN,
            modelPath = null,
            embeddingDim = 512
        )
        _scannedNoFaceIds.value = emptySet()
        updateStore {
            it.copy(
                recognitionEngineMode = RecognitionEngineMode.FACENET_BUILTIN,
                customRecModelPath = null,
                customRecModelName = null,
                customRecModelDim = 512,
                facesMap = emptyMap(),
                mergedClusterTargets = emptyMap()
            )
        }
        showToast("Removed custom model — switched back to FaceNet-512")
        scanGalleryFaces(maxPhotos = 400, silent = false, scanAll = true)
    }

    private fun resolveDocumentDisplayName(ctx: Application, uri: Uri): String? {
        return try {
            ctx.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) cursor.getString(idx)?.takeIf { it.isNotBlank() } else null
                } else {
                    null
                }
            }
        } catch (_: Throwable) {
            null
        }
    }
}
