package com.kromavault.gallery.ui

import android.app.Application
import android.app.RecoverableSecurityException
import android.content.ContentUris
import android.content.IntentSender
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.kromavault.gallery.data.AutoFaceBubble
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
import com.kromavault.gallery.data.OrientationFilter
import com.kromavault.gallery.data.PersistedStoreState
import com.kromavault.gallery.data.SortOrder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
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
        DeviceMediaScanner.getPermissionStatus(application)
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
    private val _store = MutableStateFlow(repo.loadStore())
    val store: StateFlow<PersistedStoreState> = _store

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
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val unscannedFacePhotoCount: StateFlow<Int> = combine(allMedia, _scannedNoFaceIds) { items, noFaceSet ->
        items.count { item ->
            item.kind == MediaKind.PHOTO &&
                !item.isVaulted &&
                !noFaceSet.contains(item.id) &&
                (item.detectedFaces.isEmpty() || item.detectedFaces.any { f -> f.signature.size != FaceDetectorNative.SIGNATURE_DIM })
        }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, 0)

    val autoFaceBubbles: StateFlow<List<AutoFaceBubble>> = combine(allMedia, _store) { items, st ->
        buildAutoFaceBubbles(items, st)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val clusterMergeSuggestions: StateFlow<List<FaceClusterMergeSuggestion>> = combine(
        autoFaceBubbles,
        _filter
    ) { bubbles, flt ->
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        val valid = bubbles.filter { it.signature.size == sigDim }
        val sid = flt.selectedFaceProfileId ?: return@combine emptyList()
        val selected = valid.find { it.clusterId == sid || it.linkedProfileId == sid } ?: return@combine emptyList()

        valid
            .filter { it.clusterId != selected.clusterId }
            .map { other ->
                FaceClusterMergeSuggestion(
                    primary = selected,
                    secondary = other,
                    similarity = FaceDetectorNative.faceSimilarity(selected.signature, other.signature)
                )
            }
            .filter { it.similarity in 0.62f..0.88f }
            .sortedByDescending { it.similarity }
            .take(6)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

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

        val ctx = getApplication<Application>()
        val thumbDir = File(ctx.cacheDir, "face_thumbs")
        val candidates = mutableListOf<FaceIdentifyCandidate>()

        for (item in items) {
            if (item.isVaulted || item.kind != MediaKind.PHOTO || item.detectedFaces.isEmpty()) continue
            if (rejectedSet.contains(item.id) || confirmedSet.contains(item.id)) continue

            for (face in item.detectedFaces) {
                if (face.signature.size != sigDim) continue
                val simToTarget = FaceDetectorNative.faceSimilarity(face.signature, selectedBubble.signature)
                // Uncertain zone (0.62..0.83) where AI cannot confidently confirm alone -> let user compare like Google Photos
                if (simToTarget in 0.62f..0.83f) {
                    val thumb = File(thumbDir, "${item.id}_${face.id}.jpg")
                        .takeIf { it.exists() && it.length() > 100L }
                        ?.absolutePath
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
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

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
                targetProfile?.anchorMediaId?.let { add(it) }
                targetProfile?.id?.let { tpid ->
                    st.faceAngles.filter { it.profileId == tpid }.forEach { add(it.sourceMediaId) }
                }
            }
        } else {
            emptySet()
        }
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
                val targetSig = selectedBubble?.signature?.takeIf { it.size == sigDim }
                    ?: targetProfile?.signature?.takeIf { it.size == sigDim }
                    ?: emptyList()
                val matchedByFace = targetSig.size == sigDim && item.detectedFaces.any { face ->
                    if (face.signature.size != sigDim) return@any false
                    val simToTarget = FaceDetectorNative.faceSimilarity(face.signature, targetSig)
                    if (simToTarget < FaceDetectorNative.MATCH_SIM_THRESHOLD) return@any false
                    if (simToTarget >= 0.86f) return@any true
                    // Voronoi nearest-cluster guard: ensure this face doesn't clearly belong to a different person
                    val nearest = validClusterCentroids.maxByOrNull { cl ->
                        FaceDetectorNative.faceSimilarity(face.signature, cl.signature)
                    }
                    nearest == null ||
                        nearest.clusterId == selectedBubble?.clusterId ||
                        nearest.linkedProfileId == selectedBubble?.linkedProfileId ||
                        FaceDetectorNative.faceSimilarity(face.signature, nearest.signature) - simToTarget < 0.025f
                }
                if (!linkedDirect && !matchedByFace) return@filter false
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
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val vaultedMedia: StateFlow<List<MediaItem>> = combine(allMedia) { arr ->
        arr[0].filter { it.isVaulted }.sortedByDescending { it.createdAtMs }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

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
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    init {
        refreshPermissionsAndMedia()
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
                .collectLatest { pool ->
                    if (pool.size < 2) {
                        _bestShotHighlights.value = pool
                    } else {
                        val ctx = getApplication<Application>()
                        val picked = withContext(Dispatchers.IO) {
                            DeviceMediaScanner.pickBestShots(ctx, pool, targetCount = 8)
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
        val ctx = getApplication<Application>()
        val perms = DeviceMediaScanner.getPermissionStatus(ctx)
        _permissionStatus.value = perms
        viewModelScope.launch {
            _isLoadingMedia.value = true
            val scanned = withContext(Dispatchers.IO) {
                DeviceMediaScanner.scanDeviceMedia(ctx, limit = 800)
            }
            _rawMedia.value = scanned
            _isLoadingMedia.value = false
            if (perms.hasAnyVisual && scanned.isNotEmpty()) {
                scanGalleryFaces(maxPhotos = 60, silent = true)
            }
        }
    }

    private inline fun updateStore(crossinline transform: (PersistedStoreState) -> PersistedStoreState) {
        val next = transform(_store.value)
        _store.value = next
        viewModelScope.launch(Dispatchers.IO) {
            repo.saveStore(next)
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
            try {
                candidates.forEachIndexed { idx, item ->
                    val detected = withContext(Dispatchers.IO) {
                        FaceDetectorNative.detectFaces(ctx, item.uriString, mediaIdForThumbCache = item.id)
                    }
                    if (detected.isNotEmpty()) {
                        batch[item.id] = detected
                    } else {
                        newlyNoFace.add(item.id)
                    }
                    _faceScanProgress.value = (idx + 1) to candidates.size
                    if (batch.size >= 3) {
                        val flush = batch.toMap()
                        batch.clear()
                        updateStore { st -> st.copy(facesMap = st.facesMap + flush) }
                    }
                    if (newlyNoFace.size >= 6) {
                        _scannedNoFaceIds.value = _scannedNoFaceIds.value + newlyNoFace
                        newlyNoFace.clear()
                    }
                }
                if (batch.isNotEmpty()) {
                    val flush = batch.toMap()
                    updateStore { st -> st.copy(facesMap = st.facesMap + flush) }
                }
                if (newlyNoFace.isNotEmpty()) {
                    _scannedNoFaceIds.value = _scannedNoFaceIds.value + newlyNoFace
                }
                if (!silent) {
                    showToast("Processed ${candidates.size} photos for People search")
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
            val mediaIds: MutableSet<String>
        ) {
            fun addCentroidSample(sig: List<Float>, weight: Float) {
                if (sig.size != sigDim) return
                for (i in 0 until sigDim) {
                    centroidSum[i] += sig[i] * weight
                }
                centroidWeight += weight
                signature = FaceDetectorNative.normalizeL2(centroidSum)
            }
        }

        val clusters = mutableListOf<MutableCluster>()

        // 1. Seed clusters from saved named profiles (auto-refreshing signature to 48-dim from anchor photo if needed)
        st.faceProfiles.forEach { prof ->
            val savedCutout = st.faceAngles.firstOrNull {
                it.profileId == prof.id && File(it.cutoutFilePath).exists()
            }?.cutoutFilePath
            val initialMedia = buildSet {
                prof.anchorMediaId?.let { add(it) }
                st.faceAngles.filter { it.profileId == prof.id }.forEach { add(it.sourceMediaId) }
                st.confirmedFaceMediaMap[prof.id]?.let { addAll(it) }
            }.toMutableSet()

            val effectiveSig = prof.signature.takeIf { it.size == sigDim }
                ?: run {
                    val anchorItem = (prof.anchorMediaId ?: initialMedia.firstOrNull())?.let { mediaById[it] }
                    anchorItem?.detectedFaces?.firstOrNull { it.signature.size == sigDim }?.signature
                }.orEmpty()

            val sumArr = FloatArray(sigDim)
            var initWeight = 0f
            if (effectiveSig.size == sigDim) {
                for (i in 0 until sigDim) sumArr[i] = effectiveSig[i] * 2.5f
                initWeight = 2.5f
            }

            val anchorThumb = prof.anchorMediaId?.let { mid ->
                val anchorFace = mediaById[mid]?.detectedFaces?.firstOrNull()
                anchorFace?.let { f ->
                    File(thumbDir, "${mid}_${f.id}.jpg").takeIf { it.exists() && it.length() > 100L }?.absolutePath
                }
            }

            clusters += MutableCluster(
                clusterId = prof.id,
                label = prof.name,
                linkedProfileId = prof.id,
                anchorMediaId = prof.anchorMediaId,
                thumbPath = savedCutout ?: anchorThumb,
                thumbFrontScore = if (savedCutout != null) 999 else if (anchorThumb != null) 150 else -1,
                signature = effectiveSig,
                centroidSum = sumArr,
                centroidWeight = initWeight,
                mediaIds = initialMedia
            )
        }

        // 2. Two-pass clustering across all face-indexed photos:
        //    Pass 1: near-frontal faces seed clean centroids; Pass 2: angled faces join nearest centroid.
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
                if (!isSingleFace && face.boundingBox.width < 45) continue
                val isFrontal = kotlin.math.abs(face.yawDeg) <= 26 && kotlin.math.abs(face.pitchDeg) <= 22
                val frontScore = (100 - kotlin.math.abs(face.yawDeg) - kotlin.math.abs(face.pitchDeg)) +
                    if (isSingleFace) 40 else 0
                val thumb = File(thumbDir, "${item.id}_${face.id}.jpg")
                    .takeIf { it.exists() && it.length() > 100L }
                    ?.absolutePath
                allSamples += FaceSample(item, face, isSingleFace, isFrontal, frontScore, thumb)
            }
        }

        val orderedSamples = allSamples.filter { it.isFrontal } + allSamples.filter { !it.isFrontal }
        var unnamedIndex = 1

        for (sample in orderedSamples) {
            val item = sample.item
            val face = sample.face

            // Check explicit user confirmation first
            val confirmedCluster = clusters.firstOrNull { cl ->
                st.confirmedFaceMediaMap[cl.clusterId]?.contains(item.id) == true ||
                    (cl.linkedProfileId != null && st.confirmedFaceMediaMap[cl.linkedProfileId]?.contains(item.id) == true)
            }

            val bestScored = if (confirmedCluster != null) {
                confirmedCluster to 1f
            } else {
                clusters
                    .filter { cl ->
                        cl.signature.size == sigDim &&
                            st.rejectedFaceMediaMap[cl.clusterId]?.contains(item.id) != true &&
                            (cl.linkedProfileId == null || st.rejectedFaceMediaMap[cl.linkedProfileId]?.contains(item.id) != true)
                    }
                    .map { cl -> cl to FaceDetectorNative.faceSimilarity(face.signature, cl.signature) }
                    .maxByOrNull { it.second }
            }

            val threshold = if (sample.isFrontal) {
                FaceDetectorNative.CLUSTER_SIM_THRESHOLD
            } else {
                FaceDetectorNative.MATCH_SIM_THRESHOLD
            }

            val matchedCluster = bestScored?.takeIf { it.second >= threshold }?.first
            if (matchedCluster != null) {
                matchedCluster.mediaIds.add(item.id)
                if (matchedCluster.anchorMediaId == null) matchedCluster.anchorMediaId = item.id
                // Update centroid carefully with frontal/high-confidence faces so centroid never drifts
                if (sample.isFrontal && (bestScored.second >= 0.82f || confirmedCluster != null)) {
                    matchedCluster.addCentroidSample(face.signature, if (sample.isSingleFace) 1.5f else 1.0f)
                }
                if (sample.thumbPath != null &&
                    (matchedCluster.thumbPath == null || (matchedCluster.linkedProfileId == null && sample.frontScore > matchedCluster.thumbFrontScore))
                ) {
                    matchedCluster.thumbPath = sample.thumbPath
                    matchedCluster.thumbFrontScore = sample.frontScore
                }
            } else if (sample.isFrontal || sample.isSingleFace || face.boundingBox.width >= 55) {
                val rawAutoId = "cluster_${item.id}_${face.id}"
                val mergedTargetId = resolveMergedTarget(rawAutoId, st.mergedClusterTargets)
                val existingTarget = clusters.find { it.clusterId == mergedTargetId || it.linkedProfileId == mergedTargetId }
                if (existingTarget != null) {
                    if (st.rejectedFaceMediaMap[existingTarget.clusterId]?.contains(item.id) != true) {
                        existingTarget.mediaIds.add(item.id)
                        if (sample.isFrontal) existingTarget.addCentroidSample(face.signature, 1.2f)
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
                rollDeg = rollDeg
            )
            withContext(Dispatchers.Main) {
                updateStore { st ->
                    val filteredAngles = if (duplicate != null) {
                        st.faceAngles.filterNot { it.id == duplicate.id }
                    } else {
                        st.faceAngles
                    }
                    val updatedProfiles = if (faceSignature.isNotEmpty()) {
                        st.faceProfiles.map { p ->
                            if (p.id == profileId && p.signature.isEmpty()) {
                                p.copy(anchorMediaId = sourceMediaId, signature = faceSignature)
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
        scanUnscannedLimit: Int = 60,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): List<PersonAngleCandidate> {
        val ctx = getApplication<Application>()
        val st = _store.value
        val profile = st.faceProfiles.find { it.id == profileId } ?: return emptyList()
        val existingAngles = st.faceAngles.filter { it.profileId == profileId }

        var refSig = profile.signature
        if (refSig.isEmpty()) {
            val anchorMediaId = profile.anchorMediaId ?: existingAngles.firstOrNull()?.sourceMediaId
            val anchorItem = anchorMediaId?.let { mid -> allMedia.value.find { it.id == mid } }
            if (anchorItem != null) {
                val anchorFaces = detectFacesForItem(anchorItem)
                val firstSig = anchorFaces.firstOrNull { it.signature.isNotEmpty() }?.signature
                if (!firstSig.isNullOrEmpty()) {
                    refSig = firstSig
                    updateStore { cur ->
                        cur.copy(faceProfiles = cur.faceProfiles.map { p ->
                            if (p.id == profileId) p.copy(anchorMediaId = anchorItem.id, signature = firstSig) else p
                        })
                    }
                }
            }
        }

        val photos = allMedia.value.filter { it.kind == MediaKind.PHOTO && !it.isVaulted }
        val sigDim = FaceDetectorNative.SIGNATURE_DIM
        val toScan = photos
            .filter { it.detectedFaces.isEmpty() || it.detectedFaces.any { f -> f.signature.size != sigDim } }
            .take(scanUnscannedLimit)
        if (toScan.isNotEmpty()) {
            val scannedBatch = mutableMapOf<String, List<DetectedFaceData>>()
            toScan.forEachIndexed { idx, item ->
                val detected = withContext(Dispatchers.IO) {
                    FaceDetectorNative.detectFaces(ctx, item.uriString, mediaIdForThumbCache = item.id)
                }
                if (detected.isNotEmpty()) scannedBatch[item.id] = detected
                onProgress(idx + 1, toScan.size)
            }
            if (scannedBatch.isNotEmpty()) {
                updateStore { cur -> cur.copy(facesMap = cur.facesMap + scannedBatch) }
            }
        }

        val latestFacesMap = _store.value.facesMap
        val rawMatches = mutableListOf<PersonAngleCandidate>()
        for (item in photos) {
            val faces = latestFacesMap[item.id] ?: item.detectedFaces
            if (faces.isEmpty()) continue
            val isSolo = faces.size == 1
            val isAnchor = item.id == profile.anchorMediaId || existingAngles.any { it.sourceMediaId == item.id }
            val bestMatch = if (refSig.size == sigDim) {
                faces.mapNotNull { f ->
                    val sim = FaceDetectorNative.faceSimilarity(f.signature, refSig)
                    if (sim >= FaceDetectorNative.MATCH_SIM_THRESHOLD || isAnchor) f to sim else null
                }.maxByOrNull { it.second }
            } else if (isAnchor) {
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
                    strokes = emptyList()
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
                    rollDeg = cand.face.rollDeg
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
                st.copy(faceAngles = nonDup + st.faceAngles)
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
}
