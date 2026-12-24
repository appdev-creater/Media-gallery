package com.kromavault.gallery

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Face
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.kromavault.gallery.data.CutoutModelSettings
import com.kromavault.gallery.data.DetectedFaceData
import com.kromavault.gallery.data.DeviceMediaScanner
import com.kromavault.gallery.data.MainTab
import com.kromavault.gallery.data.MediaExportHelper
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.data.MediaTypeTab
import com.kromavault.gallery.data.RecognitionModelSettings
import com.kromavault.gallery.ui.KromaViewModel
import com.kromavault.gallery.ui.screens.FaceCutoutScreen
import com.kromavault.gallery.ui.screens.FacesScreen
import com.kromavault.gallery.ui.screens.FoldersScreen
import com.kromavault.gallery.ui.screens.MediaViewerScreen
import com.kromavault.gallery.ui.screens.PhotoEditorScreen
import com.kromavault.gallery.ui.screens.PhotosScreen
import com.kromavault.gallery.ui.screens.PhotosScreenActions
import com.kromavault.gallery.ui.screens.ReelStudioScreen
import com.kromavault.gallery.ui.screens.SlideshowScreen
import com.kromavault.gallery.ui.screens.VaultScreen
import com.kromavault.gallery.ui.theme.KromaVaultTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {

    private var onAppResumedCallback: (() -> Unit)? = null
    private var skipInitialResumeRefresh = true

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        runCatching { enableEdgeToEdge() }
        setContent {
            val vm: KromaViewModel = viewModel()
            onAppResumedCallback = { vm.refreshPermissionsAndMedia() }
            KromaAppRoot(vm)
        }
    }

    override fun onResume() {
        super.onResume()
        if (skipInitialResumeRefresh) {
            skipInitialResumeRefresh = false
            return
        }
        onAppResumedCallback?.invoke()
    }
}

private data class CutoutLaunchState(
    val item: MediaItem,
    val face: DetectedFaceData,
    val targetProfileId: String?,
    val targetAngle: String?
)

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun KromaAppRoot(vm: KromaViewModel) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val store by vm.store.collectAsState()
    val allMedia by vm.allMedia.collectAsState()
    val autoFaceBubbles by vm.autoFaceBubbles.collectAsState()
    val bestShotHighlights by vm.bestShotHighlights.collectAsState()
    val visibleGalleryMedia by vm.visibleGalleryMedia.collectAsState()
    val vaultedMedia by vm.vaultedMedia.collectAsState()
    val folders by vm.folders.collectAsState()
    val filter by vm.filter.collectAsState()
    val permissionStatus by vm.permissionStatus.collectAsState()
    val isLoadingMedia by vm.isLoadingMedia.collectAsState()
    val isScanningFaces by vm.isScanningFaces.collectAsState()
    val faceScanProgress by vm.faceScanProgress.collectAsState()
    val unscannedFacePhotoCount by vm.unscannedFacePhotoCount.collectAsState()
    val faceIdentifyCandidates by vm.faceIdentifyCandidates.collectAsState()
    val clusterMergeSuggestions by vm.clusterMergeSuggestions.collectAsState()
    val vaultUnlocked by vm.vaultUnlocked.collectAsState()
    val toastMsg by vm.toastMessage.collectAsState()

    val snackbarHostState = remember { SnackbarHostState() }
    LaunchedEffect(toastMsg) {
        val msg = toastMsg ?: return@LaunchedEffect
        Toast.makeText(context, msg, Toast.LENGTH_SHORT).show()
        vm.clearToast()
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        vm.refreshPermissionsAndMedia()
    }

    val deleteSenderLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult()
    ) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            vm.showToast("Deleted from device")
            vm.refreshPermissionsAndMedia()
        }
    }

    val cutoutModelLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            vm.importCutoutModel(uri)
        }
    }

    val recognitionModelLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            vm.importRecognitionModel(uri)
        }
    }

    // Modal / Full-screen Overlay States
    var viewerItems by remember { mutableStateOf<List<MediaItem>?>(null) }
    var viewerInitialId by remember { mutableStateOf<String?>(null) }
    var editorItem by remember { mutableStateOf<MediaItem?>(null) }
    var slideshowItems by remember { mutableStateOf<List<MediaItem>?>(null) }
    var reelInitialClips by remember { mutableStateOf<List<MediaItem>?>(null) }
    var cutoutState by remember { mutableStateOf<CutoutLaunchState?>(null) }
    var pendingMaskPhoto by remember { mutableStateOf<MediaItem?>(null) }
    var pendingTargetProfileId by remember { mutableStateOf<String?>(null) }
    var openedFolderFromFoldersTab by remember { mutableStateOf(false) }

    LaunchedEffect(filter.folderId) {
        if (filter.folderId == "all") {
            openedFolderFromFoldersTab = false
        }
    }

    val audioTracks = remember(allMedia) {
        allMedia.filter { it.kind == MediaKind.AUDIO }
    }

    val pagerState = rememberPagerState(initialPage = 0) { MainTab.entries.size }
    val currentTab = MainTab.entries[pagerState.currentPage.coerceIn(0, MainTab.entries.lastIndex)]

    // Hardware Back returns to Photos tab before closing app
    BackHandler(
        enabled = viewerItems == null &&
            editorItem == null &&
            slideshowItems == null &&
            reelInitialClips == null &&
            cutoutState == null &&
            pagerState.currentPage != 0
    ) {
        scope.launch { pagerState.animateScrollToPage(0) }
    }

    val openReelStudio: (List<MediaItem>?) -> Unit = { explicitItems ->
        if (!explicitItems.isNullOrEmpty()) {
            reelInitialClips = explicitItems
        } else {
            scope.launch {
                val best = vm.pickBestShots(count = 8)
                if (best.isEmpty()) {
                    vm.showToast("No photos or videos available for Reel")
                } else {
                    reelInitialClips = best
                }
            }
        }
    }

    KromaVaultTheme(darkTheme = store.darkMode) {
        Box(modifier = Modifier.fillMaxSize()) {
            Scaffold(
                snackbarHost = { SnackbarHost(snackbarHostState) },
                bottomBar = {
                    NavigationBar(
                        containerColor = MaterialTheme.colorScheme.surface
                    ) {
                        MainTab.entries.forEachIndexed { idx, tab ->
                            val icon = when (tab) {
                                MainTab.PHOTOS -> Icons.Rounded.PhotoLibrary
                                MainTab.FOLDERS -> Icons.Rounded.Folder
                                MainTab.FACES -> Icons.Rounded.Face
                                MainTab.VAULT -> Icons.Rounded.Lock
                            }
                            NavigationBarItem(
                                selected = pagerState.currentPage == idx,
                                onClick = {
                                    if (tab != MainTab.PHOTOS) {
                                        openedFolderFromFoldersTab = false
                                    }
                                    scope.launch { pagerState.animateScrollToPage(idx) }
                                },
                                icon = { Icon(icon, contentDescription = tab.label, modifier = Modifier.size(21.dp)) },
                                label = { Text(tab.label, fontSize = 11.sp) }
                            )
                        }
                    }
                }
            ) { innerPadding ->
                HorizontalPager(
                    state = pagerState,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                ) { pageIdx ->
                    when (MainTab.entries[pageIdx]) {
                        MainTab.PHOTOS -> PhotosScreen(
                            items = visibleGalleryMedia,
                            folders = folders,
                            autoFaceBubbles = autoFaceBubbles,
                            bestShotHighlights = bestShotHighlights,
                            filter = filter,
                            gridDensity = store.gridDensity,
                            darkMode = store.darkMode,
                            permissionStatus = permissionStatus,
                            isLoadingMedia = isLoadingMedia,
                            isScanningFaces = isScanningFaces,
                            faceScanProgress = faceScanProgress,
                            unscannedFacePhotoCount = unscannedFacePhotoCount,
                            faceIdentifyCandidates = faceIdentifyCandidates,
                            clusterMergeSuggestions = clusterMergeSuggestions,
                            cutoutModelSettings = CutoutModelSettings(
                                mode = store.cutoutEngineMode,
                                customModelPath = store.customCutoutModelPath,
                                customModelName = store.customCutoutModelName
                            ),
                            recognitionModelSettings = RecognitionModelSettings(
                                mode = store.recognitionEngineMode,
                                customModelPath = store.customRecModelPath,
                                customModelName = store.customRecModelName,
                                customModelDim = store.customRecModelDim
                            ),
                            isActivePage = pagerState.currentPage == MainTab.PHOTOS.ordinal,
                            actions = remember(context, visibleGalleryMedia) {
                                PhotosScreenActions(
                                    onRequestPermissions = {
                                        permissionLauncher.launch(DeviceMediaScanner.requiredVisualPermissions())
                                    },
                                    onOpenAppSettings = {
                                        val intent = Intent(
                                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                            Uri.fromParts("package", context.packageName, null)
                                        ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                                        context.startActivity(intent)
                                    },
                                    onUpdateFilter = { vm.updateFilter(it) },
                                    onExitFolder = {
                                        val returnToFolders = openedFolderFromFoldersTab
                                        openedFolderFromFoldersTab = false
                                        vm.updateFilter { it.copy(folderId = "all") }
                                        if (returnToFolders) {
                                            scope.launch { pagerState.animateScrollToPage(MainTab.FOLDERS.ordinal) }
                                        }
                                    },
                                    onCycleGridDensity = { vm.cycleGridDensity() },
                                    onSetGridDensity = { vm.setGridDensity(it) },
                                    onToggleDarkMode = { vm.toggleDarkMode() },
                                    onScanGalleryFaces = { scanAll -> vm.scanGalleryFaces(silent = !scanAll, scanAll = scanAll) },
                                    onPromoteClusterToProfile = { cid, name ->
                                        vm.promoteClusterToProfile(cid, name)
                                    },
                                    onConfirmFaceMatch = { tid, mid -> vm.confirmFaceMatch(tid, mid) },
                                    onRejectFaceMatch = { tid, mid -> vm.rejectFaceMatch(tid, mid) },
                                    onMergeFaceClusters = { src, dst -> vm.mergeFaceClusters(src, dst) },
                                    onRejectClusterMerge = { src, dst -> vm.rejectClusterMerge(src, dst) },
                                    onOpenPersonEveryAngle = { pid ->
                                        pendingTargetProfileId = pid
                                        scope.launch { pagerState.animateScrollToPage(MainTab.FACES.ordinal) }
                                    },
                                    onOpenViewer = { item ->
                                        viewerItems = visibleGalleryMedia
                                        viewerInitialId = item.id
                                    },
                                    onEditItem = { item -> editorItem = item },
                                    onMakeFaceMask = { item ->
                                        pendingMaskPhoto = item
                                        scope.launch { pagerState.animateScrollToPage(MainTab.FACES.ordinal) }
                                    },
                                    onLaunchSlideshow = { list -> slideshowItems = list },
                                    onOpenReelStudio = openReelStudio,
                                    onToggleFavorite = { ids -> vm.toggleFavorite(ids) },
                                    onMoveToFolder = { ids, fid -> vm.moveItemsToFolder(ids, fid) },
                                    onVaultItems = { ids -> vm.setVaulted(ids, true) },
                                    onShareItems = { items -> MediaExportHelper.shareMediaItems(context, items) },
                                    onSetAsWallpaper = { item -> MediaExportHelper.openSetAsWallpaper(context, item) },
                                    onSaveZip = { items ->
                                        scope.launch {
                                            val ok = withContext(Dispatchers.IO) {
                                                MediaExportHelper.exportMediaZipToDownloads(context, items)
                                            }
                                            if (!ok) vm.showToast("Could not create ZIP")
                                        }
                                    },
                                    onDeleteItems = { items ->
                                        vm.deleteMediaItems(items) { sender ->
                                            deleteSenderLauncher.launch(IntentSenderRequest.Builder(sender).build())
                                        }
                                    },
                                    onSetCutoutEngineMode = { mode -> vm.setCutoutEngineMode(mode) },
                                    onUploadCutoutModel = { cutoutModelLauncher.launch(arrayOf("*/*")) },
                                    onRemoveCutoutModel = { vm.removeCutoutModel() },
                                    onSetRecognitionEngineMode = { mode -> vm.setRecognitionEngineMode(mode) },
                                    onUploadRecognitionModel = { recognitionModelLauncher.launch(arrayOf("*/*")) },
                                    onRemoveRecognitionModel = { vm.removeRecognitionModel() },
                                    onNotify = { vm.showToast(it) }
                                )
                            }
                        )

                        MainTab.FOLDERS -> FoldersScreen(
                            folders = folders,
                            media = allMedia,
                            darkMode = store.darkMode,
                            onToggleDarkMode = { vm.toggleDarkMode() },
                            onCreateFolder = { name, desc -> vm.createFolder(name, desc) },
                            onDeleteFolder = { id -> vm.deleteFolder(id) },
                            onOpenFolder = { folderId ->
                                openedFolderFromFoldersTab = true
                                vm.updateFilter { it.copy(folderId = folderId) }
                                scope.launch { pagerState.animateScrollToPage(MainTab.PHOTOS.ordinal) }
                            },
                            onStartSlideshow = { list -> slideshowItems = list },
                            onCreateReel = { list -> openReelStudio(list) }
                        )

                        MainTab.FACES -> FacesScreen(
                            profiles = store.faceProfiles,
                            angles = store.faceAngles,
                            media = allMedia,
                            darkMode = store.darkMode,
                            initialPickedPhotoForMask = pendingMaskPhoto,
                            onConsumeInitialPickedPhoto = { pendingMaskPhoto = null },
                            initialTargetProfileId = pendingTargetProfileId,
                            onConsumeInitialTargetProfileId = { pendingTargetProfileId = null },
                            onToggleDarkMode = { vm.toggleDarkMode() },
                            onCreateProfile = { name, notes -> vm.createFaceProfile(name, notes) },
                            onRenameProfile = { id, name -> vm.renameFaceProfile(id, name) },
                            onDeleteProfile = { id -> vm.deleteFaceProfile(id) },
                            onDeleteAngle = { id -> vm.deleteFaceAngle(id) },
                            onDetectFaces = { item -> vm.detectFacesForItem(item) },
                            onFindUniqueAnglesForPerson = { pid, onProg ->
                                vm.findUniqueAnglesForPerson(pid, onProgress = onProg)
                            },
                            onBatchSaveUniqueAngles = { pid, candidates ->
                                vm.batchSaveUniqueAngles(pid, candidates)
                            },
                            onSearchPhotosByPerson = { pid ->
                                vm.updateFilter {
                                    it.copy(
                                        selectedFaceProfileId = pid,
                                        typeTab = MediaTypeTab.ALL
                                    )
                                }
                                scope.launch { pagerState.animateScrollToPage(MainTab.PHOTOS.ordinal) }
                            },
                            onOpenCutoutStudio = { item, face, profileId, angle ->
                                cutoutState = CutoutLaunchState(item, face, profileId, angle)
                            },
                            onNotify = { vm.showToast(it) }
                        )

                        MainTab.VAULT -> VaultScreen(
                            vaultedItems = vaultedMedia,
                            hasPin = !store.pinHash.isNullOrBlank(),
                            unlocked = vaultUnlocked,
                            darkMode = store.darkMode,
                            onToggleDarkMode = { vm.toggleDarkMode() },
                            onSetPin = { pin -> vm.setVaultPin(pin) },
                            onVerifyPin = { pin -> vm.verifyVaultPin(pin) },
                            onLockVault = { vm.lockVault() },
                            onResetPin = { vm.resetVaultPin() },
                            onOpenViewer = { item ->
                                viewerItems = vaultedMedia
                                viewerInitialId = item.id
                            },
                            onUnvault = { ids -> vm.setVaulted(ids, false) },
                            onShareItems = { items -> MediaExportHelper.shareMediaItems(context, items) },
                            onDeleteItems = { items ->
                                vm.deleteMediaItems(items) { sender ->
                                    deleteSenderLauncher.launch(IntentSenderRequest.Builder(sender).build())
                                }
                            }
                        )
                    }
                }
            }

            // Full-Screen Viewer Overlay
            val activeViewerList = viewerItems
            val activeViewerStart = viewerInitialId
            if (activeViewerList != null && activeViewerStart != null) {
                // Keep items reactive with live edits / favorite updates
                val liveViewerItems = remember(activeViewerList, allMedia) {
                    val map = allMedia.associateBy { it.id }
                    activeViewerList.mapNotNull { map[it.id] }
                }
                MediaViewerScreen(
                    items = liveViewerItems,
                    initialItemId = activeViewerStart,
                    onClose = {
                        viewerItems = null
                        viewerInitialId = null
                    },
                    onOpenEditor = { item -> editorItem = item },
                    onMakeFaceMask = { item ->
                        viewerItems = null
                        viewerInitialId = null
                        pendingMaskPhoto = item
                        scope.launch { pagerState.animateScrollToPage(MainTab.FACES.ordinal) }
                    },
                    onToggleFavorite = { id -> vm.toggleFavorite(listOf(id)) },
                    onToggleVault = { id, vaulted -> vm.setVaulted(listOf(id), vaulted) },
                    onRenameItem = { id, title -> vm.renameItem(id, title) },
                    onSetAsWallpaper = { item -> MediaExportHelper.openSetAsWallpaper(context, item) },
                    onShareItem = { item -> MediaExportHelper.shareMediaItems(context, listOf(item)) },
                    onDeleteItem = { item ->
                        vm.deleteMediaItems(listOf(item)) { sender ->
                            deleteSenderLauncher.launch(IntentSenderRequest.Builder(sender).build())
                        }
                    }
                )
            }

            // Full-Screen Photo Editor
            editorItem?.let { item ->
                val liveItem = allMedia.find { it.id == item.id } ?: item
                PhotoEditorScreen(
                    item = liveItem,
                    onClose = { editorItem = null },
                    onSaveEdits = { id, edits -> vm.saveItemEdits(id, edits) },
                    onNotify = { vm.showToast(it) }
                )
            }

            // Full-Screen Slideshow Player
            slideshowItems?.let { list ->
                SlideshowScreen(
                    items = list,
                    audioTracks = audioTracks,
                    onClose = { slideshowItems = null },
                    onOpenInReelStudio = { items ->
                        slideshowItems = null
                        openReelStudio(items)
                    }
                )
            }

            // Full-Screen Best Shots Short Video Studio
            reelInitialClips?.let { list ->
                ReelStudioScreen(
                    initialClipsMedia = list,
                    allVisualMedia = allMedia,
                    audioTracks = audioTracks,
                    onPickBestShots = { count -> vm.pickBestShots(count = count) },
                    onClose = { reelInitialClips = null },
                    onExportSaved = { vm.refreshPermissionsAndMedia() },
                    onNotify = { vm.showToast(it) }
                )
            }

            // Full-Screen Selected-Face Cutout Studio
            cutoutState?.let { state ->
                FaceCutoutScreen(
                    mediaItem = state.item,
                    selectedFace = state.face,
                    profiles = store.faceProfiles,
                    existingAngles = store.faceAngles,
                    initialProfileId = state.targetProfileId,
                    initialAngleCategory = state.targetAngle,
                    cutoutEngineMode = store.cutoutEngineMode,
                    customCutoutModelPath = store.customCutoutModelPath,
                    onClose = { cutoutState = null },
                    onCreateProfileQuick = { name -> vm.createFaceProfile(name, "") },
                    onSaveCutoutToProfile = { profileId, mediaId, angle, bmp, hardness, yawDeg, pitchDeg, rollDeg, signature, replaceId ->
                        vm.saveFaceAngleCutout(
                            profileId = profileId,
                            sourceMediaId = mediaId,
                            angleCategory = angle,
                            cutoutBitmap = bmp,
                            hardnessPercent = hardness,
                            yawDeg = yawDeg,
                            pitchDeg = pitchDeg,
                            rollDeg = rollDeg,
                            faceSignature = signature,
                            replaceExistingId = replaceId
                        )
                    },
                    onNotify = { vm.showToast(it) }
                )
            }
        }
    }
}
