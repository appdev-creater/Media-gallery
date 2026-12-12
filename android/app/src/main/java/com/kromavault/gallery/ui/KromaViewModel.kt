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
import com.kromavault.gallery.data.DetectedFaceData
import com.kromavault.gallery.data.DeviceMediaScanner
import com.kromavault.gallery.data.FaceAngleRecord
import com.kromavault.gallery.data.FaceDetectorNative
import com.kromavault.gallery.data.FaceProfile
import com.kromavault.gallery.data.GalleryFilterState
import com.kromavault.gallery.data.GalleryFolder
import com.kromavault.gallery.data.GridDensity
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
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

class KromaViewModel(application: Application) : AndroidViewModel(application) {

    private val repo = KromaRepository(application)

    private val _permissionStatus = MutableStateFlow(
        DeviceMediaScanner.getPermissionStatus(application)
    )
    val permissionStatus: StateFlow<MediaPermissionStatus> = _permissionStatus

    private val _isLoadingMedia = MutableStateFlow(false)
    val isLoadingMedia: StateFlow<Boolean> = _isLoadingMedia

    private val _rawMedia = MutableStateFlow<List<MediaItem>>(emptyList())
    private val _store = MutableStateFlow(repo.loadStore())
    val store: StateFlow<PersistedStoreState> = _store

    private val _filter = MutableStateFlow(GalleryFilterState())
    val filter: StateFlow<GalleryFilterState> = _filter

    private val _vaultUnlocked = MutableStateFlow(false)
    val vaultUnlocked: StateFlow<Boolean> = _vaultUnlocked

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage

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

    val visibleGalleryMedia: StateFlow<List<MediaItem>> = combine(allMedia, _filter) { items, flt ->
        val q = flt.query.trim().lowercase()
        val nonVaulted = items.filter { !it.isVaulted }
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
    }

    fun showToast(msg: String) {
        _toastMessage.value = msg
    }

    fun clearToast() {
        _toastMessage.value = null
    }

    fun refreshPermissionsAndMedia() {
        val ctx = getApplication<Application>()
        _permissionStatus.value = DeviceMediaScanner.getPermissionStatus(ctx)
        viewModelScope.launch {
            _isLoadingMedia.value = true
            val scanned = withContext(Dispatchers.IO) {
                DeviceMediaScanner.scanDeviceMedia(ctx, limit = 800)
            }
            _rawMedia.value = scanned
            _isLoadingMedia.value = false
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

    suspend fun detectFacesForItem(item: MediaItem): List<DetectedFaceData> {
        if (item.detectedFaces.isNotEmpty()) return item.detectedFaces
        val ctx = getApplication<Application>()
        val detected = withContext(Dispatchers.IO) {
            FaceDetectorNative.detectFaces(ctx, item.uriString)
        }
        if (detected.isNotEmpty()) {
            updateStore { st ->
                st.copy(facesMap = st.facesMap + (item.id to detected))
            }
        }
        return detected
    }

    fun saveFaceAngleCutout(
        profileId: String,
        sourceMediaId: String,
        angleCategory: String,
        cutoutBitmap: Bitmap,
        hardnessPercent: Int
    ) {
        val ctx = getApplication<Application>()
        val recId = "angle_${UUID.randomUUID()}"
        viewModelScope.launch(Dispatchers.IO) {
            val filePath = FaceDetectorNative.saveCutoutPng(ctx, cutoutBitmap, recId)
            val record = FaceAngleRecord(
                id = recId,
                profileId = profileId,
                sourceMediaId = sourceMediaId,
                angleCategory = angleCategory,
                cutoutFilePath = filePath,
                hardnessPercent = hardnessPercent,
                createdAtMs = System.currentTimeMillis()
            )
            withContext(Dispatchers.Main) {
                updateStore { st ->
                    st.copy(faceAngles = listOf(record) + st.faceAngles)
                }
                showToast("Saved face mask cutout")
            }
        }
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
