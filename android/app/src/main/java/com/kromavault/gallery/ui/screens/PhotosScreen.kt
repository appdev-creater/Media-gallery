package com.kromavault.gallery.ui.screens

import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ViewList
import androidx.compose.material.icons.rounded.Archive
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckBox
import androidx.compose.material.icons.rounded.CheckBoxOutlineBlank
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.DriveFileMove
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Face
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.MovieCreation
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.RestartAlt
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SelectAll
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Slideshow
import androidx.compose.material.icons.rounded.Sort
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.Wallpaper
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.kromavault.gallery.data.AutoFaceBubble
import com.kromavault.gallery.data.CutoutEngineMode
import com.kromavault.gallery.data.CutoutModelSettings
import com.kromavault.gallery.data.RecognitionEngineMode
import com.kromavault.gallery.data.RecognitionModelSettings
import com.kromavault.gallery.data.FaceClusterMergeSuggestion
import com.kromavault.gallery.data.FaceIdentifyCandidate
import com.kromavault.gallery.data.GalleryFilterState
import com.kromavault.gallery.data.GalleryFolder
import com.kromavault.gallery.data.GridDensity
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.data.MediaPermissionStatus
import com.kromavault.gallery.data.MediaTypeTab
import com.kromavault.gallery.data.OrientationFilter
import com.kromavault.gallery.data.SortOrder
import com.kromavault.gallery.data.ViewLayoutMode
import com.kromavault.gallery.ui.components.FaceBubbleAvatar
import com.kromavault.gallery.ui.components.KromaImageLoader
import com.kromavault.gallery.ui.components.MediaThumbnailView
import com.kromavault.gallery.ui.components.PopoverActionRow
import com.kromavault.gallery.ui.components.PopoverQuickTile
import com.kromavault.gallery.ui.components.PopoverSegmentBar
import com.kromavault.gallery.ui.components.SectionGroupCard
import com.kromavault.gallery.ui.components.SelectedDetailsBottomSheet
import com.kromavault.gallery.ui.components.SheetMenuRow
import com.kromavault.gallery.ui.components.TopRightPopoverMenu
import com.kromavault.gallery.ui.components.formatBytes
import com.kromavault.gallery.ui.components.formatDateShort
import com.kromavault.gallery.ui.components.formatMonthBucket
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private enum class PhotosPopoverSection {
    NONE,
    SORT,
    ALBUM,
    CUTOUT_MODEL,
    RECOGNITION_MODEL
}

data class PhotosScreenActions(
    val onRequestPermissions: () -> Unit,
    val onOpenAppSettings: () -> Unit,
    val onUpdateFilter: ((GalleryFilterState) -> GalleryFilterState) -> Unit,
    val onExitFolder: (() -> Unit)? = null,
    val onCycleGridDensity: () -> GridDensity,
    val onSetGridDensity: (GridDensity) -> Unit,
    val onToggleDarkMode: () -> Unit,
    val onScanGalleryFaces: (scanAll: Boolean) -> Unit,
    val onPromoteClusterToProfile: (clusterId: String, name: String) -> String?,
    val onConfirmFaceMatch: (targetId: String, mediaId: String) -> Unit,
    val onRejectFaceMatch: (targetId: String, mediaId: String) -> Unit,
    val onMergeFaceClusters: (sourceId: String, targetId: String) -> Unit,
    val onRejectClusterMerge: (sourceId: String, targetId: String) -> Unit,
    val onOpenPersonEveryAngle: (profileId: String) -> Unit,
    val onOpenViewer: (MediaItem) -> Unit,
    val onEditItem: (MediaItem) -> Unit,
    val onMakeFaceMask: (MediaItem) -> Unit,
    val onLaunchSlideshow: (List<MediaItem>) -> Unit,
    val onOpenReelStudio: (List<MediaItem>?) -> Unit,
    val onToggleFavorite: (List<String>) -> Unit,
    val onMoveToFolder: (List<String>, String) -> Unit,
    val onVaultItems: (List<String>) -> Unit,
    val onShareItems: (List<MediaItem>) -> Unit,
    val onSetAsWallpaper: (MediaItem) -> Unit,
    val onSaveZip: (List<MediaItem>) -> Unit,
    val onDeleteItems: (List<MediaItem>) -> Unit,
    val onSetCutoutEngineMode: (CutoutEngineMode) -> Unit,
    val onUploadCutoutModel: () -> Unit,
    val onRemoveCutoutModel: () -> Unit,
    val onSetRecognitionEngineMode: (RecognitionEngineMode) -> Unit,
    val onUploadRecognitionModel: () -> Unit,
    val onRemoveRecognitionModel: () -> Unit,
    val onNotify: (String) -> Unit
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun PhotosScreen(
    items: List<MediaItem>,
    folders: List<GalleryFolder>,
    autoFaceBubbles: List<AutoFaceBubble>,
    bestShotHighlights: List<MediaItem>,
    filter: GalleryFilterState,
    gridDensity: GridDensity,
    darkMode: Boolean,
    permissionStatus: MediaPermissionStatus,
    isLoadingMedia: Boolean,
    isScanningFaces: Boolean,
    faceScanProgress: Pair<Int, Int>,
    unscannedFacePhotoCount: Int,
    faceIdentifyCandidates: List<FaceIdentifyCandidate>,
    clusterMergeSuggestions: List<FaceClusterMergeSuggestion>,
    cutoutModelSettings: CutoutModelSettings = CutoutModelSettings(),
    recognitionModelSettings: RecognitionModelSettings = RecognitionModelSettings(),
    isActivePage: Boolean = true,
    actions: PhotosScreenActions
) {
    var viewMode by remember { mutableStateOf(ViewLayoutMode.GRID) }
    var showSearch by remember { mutableStateOf(false) }
    var selectionMode by remember { mutableStateOf(false) }
    val selectedIds = remember { mutableStateListOf<String>() }

    var showOptionsPopover by remember { mutableStateOf(false) }
    var expandedSection by remember { mutableStateOf(PhotosPopoverSection.NONE) }
    var showSelectionMoreSheet by remember { mutableStateOf(false) }
    var showMoveSheet by remember { mutableStateOf(false) }
    var showSelectedDetailsSheet by remember { mutableStateOf(false) }
    var showIdentifyFacesSheet by remember { mutableStateOf(false) }
    var removeWrongMode by remember { mutableStateOf(false) }
    var dismissedInlineCompareForId by remember { mutableStateOf<String?>(null) }
    var peekMediaItem by remember { mutableStateOf<MediaItem?>(null) }
    var namingBubble by remember { mutableStateOf<AutoFaceBubble?>(null) }
    var bubbleNameDraft by remember { mutableStateOf("") }
    var showHighlightsStrip by rememberSaveable { mutableStateOf(true) }
    var densityBadgeText by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(showSearch) {
        if (showSearch && permissionStatus.hasAnyVisual && !isScanningFaces) {
            actions.onScanGalleryFaces(false)
        }
    }
    LaunchedEffect(densityBadgeText) {
        if (densityBadgeText != null) {
            delay(1100)
            densityBadgeText = null
        }
    }
    LaunchedEffect(filter.selectedFaceProfileId) {
        removeWrongMode = false
        dismissedInlineCompareForId = null
        if (filter.selectedFaceProfileId == null && showIdentifyFacesSheet) {
            showIdentifyFacesSheet = false
        }
    }

    val selectedItems by remember(items, selectedIds.size) {
        derivedStateOf {
            val idSet = selectedIds.toHashSet()
            items.filter { idSet.contains(it.id) }
        }
    }

    val activeFolderName = remember(filter.folderId, folders) {
        if (filter.folderId == "all") "All Media"
        else folders.find { it.id == filter.folderId }?.name ?: "Album"
    }

    val exitFolder: () -> Unit = {
        val cb = actions.onExitFolder
        if (cb != null) cb()
        else actions.onUpdateFilter { it.copy(folderId = "all") }
    }

    val toggleId: (String) -> Unit = { id ->
        if (selectedIds.contains(id)) selectedIds.remove(id) else selectedIds.add(id)
    }

    val activeFaceRemoveKey = remember(removeWrongMode, selectionMode, filter.selectedFaceProfileId, autoFaceBubbles) {
        if (removeWrongMode && !selectionMode) {
            filter.selectedFaceProfileId?.let { bid ->
                autoFaceBubbles.find { it.clusterId == bid || it.linkedProfileId == bid }
                    ?.let { it.linkedProfileId ?: it.clusterId }
                    ?: bid
            }
        } else null
    }

    BackHandler(
        enabled = isActivePage && (showSearch || selectionMode || removeWrongMode || filter.folderId != "all")
    ) {
        when {
            removeWrongMode -> removeWrongMode = false
            selectionMode -> {
                selectionMode = false
                selectedIds.clear()
            }
            showSearch -> {
                showSearch = false
                actions.onUpdateFilter { it.copy(query = "") }
            }
            filter.folderId != "all" -> exitFolder()
        }
    }

    val gridState = rememberLazyGridState()
    val listState = rememberLazyListState()

    val showHighlightsHeader = showHighlightsStrip &&
        bestShotHighlights.size >= 2 &&
        !selectionMode &&
        !showSearch &&
        filter.query.isEmpty() &&
        filter.folderId == "all" &&
        filter.selectedFaceProfileId == null &&
        !filter.onlySinglePerson &&
        filter.typeTab != MediaTypeTab.AUDIO

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            PhotosTopHeader(
                activeFolderName = activeFolderName,
                itemCount = items.size,
                folderFiltered = filter.folderId != "all",
                selectionMode = selectionMode,
                selectedCount = selectedIds.size,
                viewMode = viewMode,
                gridDensity = gridDensity,
                showSearch = showSearch,
                queryActive = filter.query.isNotEmpty(),
                optionsActive = showOptionsPopover || filter.hasNonDefaultOptions,
                onExitFolder = exitFolder,
                onToggleSelectAll = {
                    if (selectedIds.size == items.size) selectedIds.clear()
                    else {
                        selectedIds.clear()
                        selectedIds.addAll(items.map { it.id })
                    }
                },
                onDoneSelecting = {
                    selectionMode = false
                    selectedIds.clear()
                },
                onGridClick = {
                    if (viewMode != ViewLayoutMode.GRID) {
                        viewMode = ViewLayoutMode.GRID
                        densityBadgeText = "${gridDensity.label} Grid"
                    } else {
                        val next = actions.onCycleGridDensity()
                        densityBadgeText = "${next.label} Grid"
                    }
                },
                onListClick = { viewMode = ViewLayoutMode.LIST },
                onSlideshowClick = {
                    if (items.isNotEmpty()) actions.onLaunchSlideshow(items)
                    else actions.onNotify("No media to play")
                },
                onReelClick = { actions.onOpenReelStudio(null) },
                onSearchToggle = { showSearch = !showSearch },
                onOptionsToggle = {
                    if (showOptionsPopover) {
                        showOptionsPopover = false
                        expandedSection = PhotosPopoverSection.NONE
                    } else {
                        expandedSection = PhotosPopoverSection.NONE
                        showOptionsPopover = true
                    }
                }
            )

            PhotosSearchAndFilterStrip(
                filter = filter,
                showSearch = showSearch,
                onQueryChange = { q -> actions.onUpdateFilter { it.copy(query = q) } },
                onCloseSearch = {
                    actions.onUpdateFilter { it.copy(query = "") }
                    showSearch = false
                },
                onSelectTypeTab = { tab -> actions.onUpdateFilter { it.copy(typeTab = tab) } }
            )

            val showFaceSearchStrip = showSearch ||
                filter.query.isNotEmpty() ||
                filter.typeTab == MediaTypeTab.HAS_FACES ||
                filter.selectedFaceProfileId != null ||
                filter.onlySinglePerson

            AnimatedVisibility(visible = showFaceSearchStrip && permissionStatus.hasAnyVisual) {
                PhotosPeopleSearchStrip(
                    autoFaceBubbles = autoFaceBubbles,
                    filter = filter,
                    matchedItemCount = items.size,
                    isScanningFaces = isScanningFaces,
                    faceScanProgress = faceScanProgress,
                    faceIdentifyCandidates = faceIdentifyCandidates,
                    clusterMergeSuggestions = clusterMergeSuggestions,
                    removeWrongMode = removeWrongMode,
                    dismissedInlineCompareForId = dismissedInlineCompareForId,
                    onUpdateFilter = actions.onUpdateFilter,
                    onOpenCompare = {
                        dismissedInlineCompareForId = null
                        showIdentifyFacesSheet = true
                    },
                    onToggleRemoveWrong = {
                        if (selectionMode) {
                            selectionMode = false
                            selectedIds.clear()
                        }
                        removeWrongMode = !removeWrongMode
                    },
                    onDismissInlineCompare = { cid -> dismissedInlineCompareForId = cid },
                    onStartNameBubble = { bubble ->
                        bubbleNameDraft = ""
                        namingBubble = bubble
                    },
                    onPeekMedia = { m -> peekMediaItem = m },
                    onPromoteClusterToProfile = actions.onPromoteClusterToProfile,
                    onOpenPersonEveryAngle = actions.onOpenPersonEveryAngle,
                    onConfirmFaceMatch = actions.onConfirmFaceMatch,
                    onRejectFaceMatch = actions.onRejectFaceMatch,
                    onMergeFaceClusters = actions.onMergeFaceClusters,
                    onRejectClusterMerge = actions.onRejectClusterMerge
                )
            }

            Spacer(Modifier.height(4.dp))

            when {
                !permissionStatus.hasAnyVisual -> PhotosPermissionBanner(
                    onRequestPermissions = actions.onRequestPermissions,
                    onOpenAppSettings = actions.onOpenAppSettings
                )
                isLoadingMedia && items.isEmpty() -> Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator(color = SapphireBlue)
                }
                items.isEmpty() -> Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(32.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("No matching media", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "Adjust filters or tap Refresh in the menu.",
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                else -> Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                ) {
                    if (viewMode == ViewLayoutMode.LIST) {
                        PhotosListContent(
                            items = items,
                            listState = listState,
                            selectionMode = selectionMode,
                            selectedIds = selectedIds,
                            activeFaceRemoveKey = activeFaceRemoveKey,
                            showHighlightsHeader = showHighlightsHeader,
                            bestShotHighlights = bestShotHighlights,
                            onHideHighlights = { showHighlightsStrip = false },
                            onLaunchSlideshow = actions.onLaunchSlideshow,
                            onOpenReelStudio = actions.onOpenReelStudio,
                            onToggleId = toggleId,
                            onEnterSelection = { id ->
                                removeWrongMode = false
                                selectionMode = true
                                if (!selectedIds.contains(id)) selectedIds.add(id)
                            },
                            onRejectFaceMatch = actions.onRejectFaceMatch,
                            onOpenViewer = actions.onOpenViewer
                        )
                    } else {
                        PhotosGridContent(
                            items = items,
                            gridState = gridState,
                            gridDensity = gridDensity,
                            selectionMode = selectionMode,
                            selectedIds = selectedIds,
                            activeFaceRemoveKey = activeFaceRemoveKey,
                            removeWrongMode = removeWrongMode,
                            showHighlightsHeader = showHighlightsHeader,
                            bestShotHighlights = bestShotHighlights,
                            onHideHighlights = { showHighlightsStrip = false },
                            onLaunchSlideshow = actions.onLaunchSlideshow,
                            onOpenReelStudio = actions.onOpenReelStudio,
                            onSetGridDensity = actions.onSetGridDensity,
                            onDensityBadge = { densityBadgeText = it },
                            onEnterSelection = { selectionMode = true },
                            onToggleId = toggleId,
                            onRejectFaceMatch = actions.onRejectFaceMatch,
                            onOpenViewer = actions.onOpenViewer
                        )
                    }

                    androidx.compose.animation.AnimatedVisibility(
                        visible = densityBadgeText != null,
                        enter = fadeIn(),
                        exit = fadeOut(),
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .padding(top = 12.dp)
                    ) {
                        Surface(
                            color = Color.Black.copy(alpha = 0.82f),
                            shape = CircleShape
                        ) {
                            Text(
                                text = densityBadgeText ?: "",
                                color = Color.White,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 7.dp)
                            )
                        }
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = selectionMode,
            enter = slideInVertically { it } + fadeIn(),
            exit = slideOutVertically { it } + fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            PhotosSelectionActionBar(
                selectedItems = selectedItems,
                onEdit = { item ->
                    selectionMode = false
                    selectedIds.clear()
                    actions.onEditItem(item)
                },
                onMakeFaceMask = { item ->
                    selectionMode = false
                    selectedIds.clear()
                    actions.onMakeFaceMask(item)
                },
                onOpen = { item ->
                    selectionMode = false
                    selectedIds.clear()
                    actions.onOpenViewer(item)
                },
                onSlideshow = { actions.onLaunchSlideshow(selectedItems) },
                onShortVideo = { actions.onOpenReelStudio(selectedItems) },
                onDetails = { showSelectedDetailsSheet = true },
                onShare = { actions.onShareItems(selectedItems) },
                onMore = { showSelectionMoreSheet = true }
            )
        }

        PhotosOptionsPopover(
            expanded = showOptionsPopover,
            expandedSection = expandedSection,
            onChangeExpandedSection = { expandedSection = it },
            onDismiss = {
                showOptionsPopover = false
                expandedSection = PhotosPopoverSection.NONE
            },
            darkMode = darkMode,
            gridDensity = gridDensity,
            filter = filter,
            folders = folders,
            activeFolderName = activeFolderName,
            canShowHighlights = !showHighlightsStrip && bestShotHighlights.size >= 2,
            onSelectMode = {
                showOptionsPopover = false
                expandedSection = PhotosPopoverSection.NONE
                selectionMode = true
            },
            onToggleDarkMode = actions.onToggleDarkMode,
            onUpdateFilter = actions.onUpdateFilter,
            onSelectGridDensity = { opt ->
                viewMode = ViewLayoutMode.GRID
                actions.onSetGridDensity(opt)
            },
            onShowHighlights = {
                showHighlightsStrip = true
                showOptionsPopover = false
                expandedSection = PhotosPopoverSection.NONE
            },
            cutoutModelSettings = cutoutModelSettings,
            onSetCutoutEngineMode = actions.onSetCutoutEngineMode,
            onUploadCutoutModel = {
                showOptionsPopover = false
                expandedSection = PhotosPopoverSection.NONE
                actions.onUploadCutoutModel()
            },
            onRemoveCutoutModel = actions.onRemoveCutoutModel,
            recognitionModelSettings = recognitionModelSettings,
            onSetRecognitionEngineMode = actions.onSetRecognitionEngineMode,
            onUploadRecognitionModel = {
                showOptionsPopover = false
                expandedSection = PhotosPopoverSection.NONE
                actions.onUploadRecognitionModel()
            },
            onRemoveRecognitionModel = actions.onRemoveRecognitionModel
        )
    }

    if (showSelectionMoreSheet && selectedItems.isNotEmpty()) {
        PhotosSelectionMoreSheet(
            selectedItems = selectedItems,
            onDismiss = { showSelectionMoreSheet = false },
            onToggleFavorite = {
                actions.onToggleFavorite(selectedIds.toList())
                showSelectionMoreSheet = false
            },
            onOpenMove = {
                showSelectionMoreSheet = false
                showMoveSheet = true
            },
            onMoveToVault = {
                actions.onVaultItems(selectedIds.toList())
                showSelectionMoreSheet = false
                selectionMode = false
                selectedIds.clear()
            },
            onSetAsWallpaper = { item ->
                showSelectionMoreSheet = false
                actions.onSetAsWallpaper(item)
            },
            onSaveZip = {
                actions.onSaveZip(selectedItems)
                showSelectionMoreSheet = false
            },
            onDelete = {
                actions.onDeleteItems(selectedItems)
                showSelectionMoreSheet = false
                selectionMode = false
                selectedIds.clear()
            }
        )
    }

    if (showMoveSheet) {
        PhotosMoveToFolderSheet(
            selectedCount = selectedItems.size,
            folders = folders,
            onDismiss = { showMoveSheet = false },
            onMoveToFolder = { fid ->
                actions.onMoveToFolder(selectedIds.toList(), fid)
                showMoveSheet = false
                selectionMode = false
                selectedIds.clear()
            }
        )
    }

    if (showSelectedDetailsSheet && selectedItems.isNotEmpty()) {
        val singleForDetails = selectedItems.singleOrNull()
        SelectedDetailsBottomSheet(
            items = selectedItems,
            onDismiss = { showSelectedDetailsSheet = false },
            onLaunchSlideshow = { actions.onLaunchSlideshow(selectedItems) },
            onCreateShortVideo = { actions.onOpenReelStudio(selectedItems) },
            onEditSingle = if (singleForDetails?.kind == MediaKind.PHOTO) {
                {
                    selectionMode = false
                    selectedIds.clear()
                    actions.onEditItem(singleForDetails)
                }
            } else null,
            onMakeFaceMaskSingle = if (singleForDetails?.kind == MediaKind.PHOTO) {
                {
                    selectionMode = false
                    selectedIds.clear()
                    actions.onMakeFaceMask(singleForDetails)
                }
            } else null,
            onSaveZip = { actions.onSaveZip(selectedItems) },
            onShare = { actions.onShareItems(selectedItems) },
            onNotify = actions.onNotify
        )
    }

    if (showIdentifyFacesSheet) {
        val activeBubbleForIdentify = remember(autoFaceBubbles, filter.selectedFaceProfileId) {
            val bid = filter.selectedFaceProfileId ?: return@remember null
            autoFaceBubbles.find { it.clusterId == bid || it.linkedProfileId == bid }
        }
        if (activeBubbleForIdentify != null) {
            FaceCompareSheet(
                autoFaceBubbles = autoFaceBubbles,
                selectedBubble = activeBubbleForIdentify,
                currentMatchedItems = items.take(12),
                candidates = faceIdentifyCandidates,
                mergeSuggestions = clusterMergeSuggestions,
                unscannedCount = unscannedFacePhotoCount,
                isScanningFaces = isScanningFaces,
                scanProgress = faceScanProgress,
                onDismiss = { showIdentifyFacesSheet = false },
                onScanAllFaces = { actions.onScanGalleryFaces(true) },
                onConfirmFaceMatch = actions.onConfirmFaceMatch,
                onRejectFaceMatch = actions.onRejectFaceMatch,
                onMergeClusters = actions.onMergeFaceClusters,
                onRejectClusterMerge = actions.onRejectClusterMerge,
                onRenameBubble = { bubble ->
                    bubbleNameDraft = if (bubble.linkedProfileId != null) bubble.label else ""
                    namingBubble = bubble
                }
            )
        }
    }

    PhotosDialogs(
        peekMediaItem = peekMediaItem,
        onDismissPeek = { peekMediaItem = null },
        namingBubble = namingBubble,
        bubbleNameDraft = bubbleNameDraft,
        onNameDraftChange = { bubbleNameDraft = it },
        onSaveBubbleName = { target ->
            val finalName = bubbleNameDraft.trim().ifEmpty { target.label }
            actions.onPromoteClusterToProfile(target.clusterId, finalName)
            namingBubble = null
        },
        onDismissNaming = { namingBubble = null }
    )
}

@Composable
private fun PhotosTopHeader(
    activeFolderName: String,
    itemCount: Int,
    folderFiltered: Boolean,
    selectionMode: Boolean,
    selectedCount: Int,
    viewMode: ViewLayoutMode,
    gridDensity: GridDensity,
    showSearch: Boolean,
    queryActive: Boolean,
    optionsActive: Boolean,
    onExitFolder: () -> Unit,
    onToggleSelectAll: () -> Unit,
    onDoneSelecting: () -> Unit,
    onGridClick: () -> Unit,
    onListClick: () -> Unit,
    onSlideshowClick: () -> Unit,
    onReelClick: () -> Unit,
    onSearchToggle: () -> Unit,
    onOptionsToggle: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (!selectionMode && folderFiltered) {
            TopHeaderIconButton(
                icon = Icons.AutoMirrored.Rounded.ArrowBack,
                contentDescription = "Back",
                active = false,
                onClick = onExitFolder
            )
            Spacer(Modifier.width(4.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = if (selectionMode) "$selectedCount Selected" else activeFolderName,
                fontSize = 19.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = if (selectionMode) {
                    "Drag across tiles to select more"
                } else {
                    "$itemCount items${if (folderFiltered) " · Filtered" else ""}"
                },
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }

        if (selectionMode) {
            TextButton(onClick = onToggleSelectAll) {
                Text(if (selectedCount == itemCount && itemCount > 0) "None" else "All", fontSize = 13.sp)
            }
            Surface(
                color = SapphireBlue,
                shape = CircleShape,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable(onClick = onDoneSelecting)
            ) {
                Text(
                    text = "Done",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)
                )
            }
        } else {
            Row(
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TopHeaderIconButton(
                    icon = Icons.Rounded.GridView,
                    contentDescription = "Grid view",
                    active = viewMode == ViewLayoutMode.GRID,
                    onClick = onGridClick
                )
                TopHeaderIconButton(
                    icon = Icons.AutoMirrored.Rounded.ViewList,
                    contentDescription = "List view",
                    active = viewMode == ViewLayoutMode.LIST,
                    onClick = onListClick
                )
                TopHeaderIconButton(
                    icon = Icons.Rounded.Slideshow,
                    contentDescription = "Slideshow",
                    active = false,
                    onClick = onSlideshowClick
                )
                TopHeaderIconButton(
                    icon = Icons.Rounded.AutoAwesome,
                    contentDescription = "Best Shots Short Video",
                    active = false,
                    tint = SapphireLight,
                    onClick = onReelClick
                )
                TopHeaderIconButton(
                    icon = Icons.Rounded.Search,
                    contentDescription = "Search",
                    active = showSearch || queryActive,
                    onClick = onSearchToggle
                )
                TopHeaderIconButton(
                    icon = Icons.Rounded.MoreVert,
                    contentDescription = "Gallery options",
                    active = optionsActive,
                    onClick = onOptionsToggle
                )
            }
        }
    }
}

@Composable
private fun PhotosSearchAndFilterStrip(
    filter: GalleryFilterState,
    showSearch: Boolean,
    onQueryChange: (String) -> Unit,
    onCloseSearch: () -> Unit,
    onSelectTypeTab: (MediaTypeTab) -> Unit
) {
    AnimatedVisibility(visible = showSearch || filter.query.isNotEmpty()) {
        OutlinedTextField(
            value = filter.query,
            onValueChange = onQueryChange,
            placeholder = { Text("Search photos, videos, albums...", fontSize = 13.sp) },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
            trailingIcon = {
                IconButton(onClick = onCloseSearch) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close search", modifier = Modifier.size(18.dp))
                }
            },
            singleLine = true,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp)
                .padding(bottom = 8.dp)
        )
    }

    LazyRow(
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        items(MediaTypeTab.entries) { tab ->
            val selected = filter.typeTab == tab
            Surface(
                shape = CircleShape,
                color = if (selected) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable { onSelectTypeTab(tab) }
            ) {
                Text(
                    text = tab.label,
                    color = if (selected) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                )
            }
        }
    }
}

@Composable
private fun PhotosPeopleSearchStrip(
    autoFaceBubbles: List<AutoFaceBubble>,
    filter: GalleryFilterState,
    matchedItemCount: Int,
    isScanningFaces: Boolean,
    faceScanProgress: Pair<Int, Int>,
    faceIdentifyCandidates: List<FaceIdentifyCandidate>,
    clusterMergeSuggestions: List<FaceClusterMergeSuggestion>,
    removeWrongMode: Boolean,
    dismissedInlineCompareForId: String?,
    onUpdateFilter: ((GalleryFilterState) -> GalleryFilterState) -> Unit,
    onOpenCompare: () -> Unit,
    onToggleRemoveWrong: () -> Unit,
    onDismissInlineCompare: (String) -> Unit,
    onStartNameBubble: (AutoFaceBubble) -> Unit,
    onPeekMedia: (MediaItem) -> Unit,
    onPromoteClusterToProfile: (String, String) -> String?,
    onOpenPersonEveryAngle: (String) -> Unit,
    onConfirmFaceMatch: (String, String) -> Unit,
    onRejectFaceMatch: (String, String) -> Unit,
    onMergeFaceClusters: (String, String) -> Unit,
    onRejectClusterMerge: (String, String) -> Unit
) {
    val selectedBubble = remember(autoFaceBubbles, filter.selectedFaceProfileId) {
        val bid = filter.selectedFaceProfileId ?: return@remember null
        autoFaceBubbles.find { it.clusterId == bid || it.linkedProfileId == bid }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 2.dp, bottom = 4.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text(text = "People", fontSize = 13.sp, fontWeight = FontWeight.Bold)
            if (isScanningFaces) {
                CircularProgressIndicator(
                    color = SapphireLight,
                    strokeWidth = 2.dp,
                    modifier = Modifier.size(12.dp)
                )
                Text(
                    text = "Finding ${faceScanProgress.first}/${faceScanProgress.second}",
                    fontSize = 11.sp,
                    color = SapphireLight,
                    modifier = Modifier.weight(1f)
                )
            } else {
                Text(
                    text = if (autoFaceBubbles.isEmpty()) "No faces yet" else "${autoFaceBubbles.size} found",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        if (autoFaceBubbles.isEmpty()) {
            LazyRow(
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(4) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(
                            modifier = Modifier
                                .size(56.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Rounded.Face,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f),
                                modifier = Modifier.size(22.dp)
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = if (isScanningFaces) "Scanning" else "Person",
                            fontSize = 10.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                        )
                    }
                }
            }
        } else {
            LazyRow(
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                items(autoFaceBubbles, key = { it.clusterId }) { bubble ->
                    val active = filter.selectedFaceProfileId == bubble.clusterId ||
                        (bubble.linkedProfileId != null && filter.selectedFaceProfileId == bubble.linkedProfileId)
                    FaceBubbleAvatar(
                        bubble = bubble,
                        selected = active,
                        onClick = {
                            onUpdateFilter {
                                if (active) it.copy(selectedFaceProfileId = null, onlySinglePerson = false)
                                else it.copy(selectedFaceProfileId = bubble.clusterId)
                            }
                        }
                    )
                }
            }
        }

        if (selectedBubble != null) {
            PhotosSelectedBubbleBar(
                selectedBubble = selectedBubble,
                matchedItemCount = matchedItemCount,
                soloActive = filter.onlySinglePerson,
                compareCount = faceIdentifyCandidates.size + clusterMergeSuggestions.size,
                removeWrongMode = removeWrongMode,
                onNameClick = { onStartNameBubble(selectedBubble) },
                onToggleSolo = { onUpdateFilter { it.copy(onlySinglePerson = !it.onlySinglePerson) } },
                onOpenCompare = onOpenCompare,
                onToggleRemoveWrong = onToggleRemoveWrong,
                onOpenMasks = {
                    val pid = selectedBubble.linkedProfileId
                        ?: onPromoteClusterToProfile(selectedBubble.clusterId, selectedBubble.label)
                    if (pid != null) onOpenPersonEveryAngle(pid)
                }
            )

            val nextCand = faceIdentifyCandidates.firstOrNull()
            val nextMerge = if (nextCand == null) clusterMergeSuggestions.firstOrNull() else null
            if (dismissedInlineCompareForId != selectedBubble.clusterId && (nextCand != null || nextMerge != null)) {
                PhotosInlineCompareCard(
                    selectedBubble = selectedBubble,
                    nextCand = nextCand,
                    nextMerge = nextMerge,
                    onDismiss = { onDismissInlineCompare(selectedBubble.clusterId) },
                    onPeekMedia = onPeekMedia,
                    onConfirmFaceMatch = onConfirmFaceMatch,
                    onRejectFaceMatch = onRejectFaceMatch,
                    onMergeFaceClusters = onMergeFaceClusters,
                    onRejectClusterMerge = onRejectClusterMerge
                )
            }
        }
    }
}

@Composable
private fun PhotosSelectedBubbleBar(
    selectedBubble: AutoFaceBubble,
    matchedItemCount: Int,
    soloActive: Boolean,
    compareCount: Int,
    removeWrongMode: Boolean,
    onNameClick: () -> Unit,
    onToggleSolo: () -> Unit,
    onOpenCompare: () -> Unit,
    onToggleRemoveWrong: () -> Unit,
    onOpenMasks: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = SapphireBlue.copy(alpha = 0.12f),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 4.dp)
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = when {
                        removeWrongMode -> "Tap any wrong photo below to remove"
                        soloActive -> "${selectedBubble.label} · $matchedItemCount solo photo(s)"
                        else -> "${selectedBubble.label} · $matchedItemCount photo(s)"
                    },
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (removeWrongMode) Color(0xFFEF4444) else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                if (selectedBubble.linkedProfileId == null && !removeWrongMode) {
                    Surface(
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(onClick = onNameClick)
                    ) {
                        Text(
                            text = "Name",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                        )
                    }
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
            ) {
                FaceActionChip(
                    icon = Icons.Rounded.Person,
                    label = "Only Person",
                    active = soloActive,
                    activeColor = SapphireBlue,
                    inactiveIconTint = SapphireLight,
                    onClick = onToggleSolo
                )
                FaceActionChip(
                    icon = Icons.Rounded.Group,
                    label = if (compareCount > 0) "Compare ($compareCount)" else "Compare",
                    active = false,
                    activeColor = SapphireBlue,
                    inactiveIconTint = SapphireLight,
                    onClick = onOpenCompare
                )
                FaceActionChip(
                    icon = Icons.Rounded.Close,
                    label = if (removeWrongMode) "Done" else "Not them",
                    active = removeWrongMode,
                    activeColor = Color(0xFFEF4444),
                    inactiveIconTint = Color(0xFFEF4444),
                    onClick = onToggleRemoveWrong
                )
                FaceActionChip(
                    icon = Icons.Rounded.AutoAwesome,
                    label = "Masks",
                    active = true,
                    activeColor = SapphireBlue,
                    inactiveIconTint = SapphireLight,
                    onClick = onOpenMasks
                )
            }
        }
    }
}

@Composable
private fun FaceActionChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    active: Boolean,
    activeColor: Color,
    inactiveIconTint: Color,
    onClick: () -> Unit
) {
    Surface(
        shape = CircleShape,
        color = if (active) activeColor else MaterialTheme.colorScheme.surface,
        modifier = Modifier
            .clip(CircleShape)
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (active) Color.White else inactiveIconTint,
                modifier = Modifier.size(13.dp)
            )
            Text(
                text = label,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (active) Color.White else MaterialTheme.colorScheme.onSurface
            )
        }
    }
}

@Composable
private fun PhotosInlineCompareCard(
    selectedBubble: AutoFaceBubble,
    nextCand: FaceIdentifyCandidate?,
    nextMerge: FaceClusterMergeSuggestion?,
    onDismiss: () -> Unit,
    onPeekMedia: (MediaItem) -> Unit,
    onConfirmFaceMatch: (String, String) -> Unit,
    onRejectFaceMatch: (String, String) -> Unit,
    onMergeFaceClusters: (String, String) -> Unit,
    onRejectClusterMerge: (String, String) -> Unit
) {
    val similarityPct = ((nextCand?.similarity ?: nextMerge?.similarity ?: 0f) * 100f).roundToInt()
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.78f),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 3.dp)
            .border(
                width = 1.dp,
                color = SapphireLight.copy(alpha = 0.25f),
                shape = RoundedCornerShape(14.dp)
            )
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = "Is this the same person?",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f)
                )
                Surface(shape = CircleShape, color = SapphireBlue.copy(alpha = 0.16f)) {
                    Text(
                        text = "$similarityPct% match",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = SapphireLight,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                    )
                }
                Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = "Hide comparison",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .size(18.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onDismiss)
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    IdentifyFaceThumb(path = selectedBubble.thumbPath, label = selectedBubble.label, sizeDp = 50)
                    Spacer(Modifier.height(3.dp))
                    Text(
                        text = selectedBubble.label,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Text(
                    text = "vs",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (nextCand != null) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onPeekMedia(nextCand.mediaItem) }
                            .padding(horizontal = 4.dp, vertical = 2.dp)
                    ) {
                        IdentifyFaceThumb(path = nextCand.faceThumbPath, label = "Candidate", sizeDp = 50)
                        Spacer(Modifier.height(3.dp))
                        Text(text = "Tap face to peek", fontSize = 10.sp, color = SapphireLight)
                    }
                } else if (nextMerge != null) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        IdentifyFaceThumb(path = nextMerge.secondary.thumbPath, label = nextMerge.secondary.label, sizeDp = 50)
                        Spacer(Modifier.height(3.dp))
                        Text(
                            text = "${nextMerge.secondary.label} (${nextMerge.secondary.photoCount})",
                            fontSize = 10.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = {
                        if (nextCand != null) {
                            onRejectFaceMatch(nextCand.targetClusterId, nextCand.mediaItem.id)
                        } else if (nextMerge != null) {
                            onRejectClusterMerge(nextMerge.secondary.clusterId, nextMerge.primary.clusterId)
                        }
                    },
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Rounded.Close, contentDescription = null, tint = Color(0xFFEF4444), modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Different", fontSize = 12.sp)
                }
                Button(
                    onClick = {
                        if (nextCand != null) {
                            onConfirmFaceMatch(nextCand.targetClusterId, nextCand.mediaItem.id)
                        } else if (nextMerge != null) {
                            onMergeFaceClusters(nextMerge.secondary.clusterId, nextMerge.primary.clusterId)
                        }
                    },
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(text = if (nextCand != null) "Same" else "Same (Merge)", fontSize = 12.sp, color = Color.White)
                }
            }
        }
    }
}

@Composable
private fun PhotosPermissionBanner(
    onRequestPermissions: () -> Unit,
    onOpenAppSettings: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        SectionGroupCard(modifier = Modifier.padding(4.dp)) {
            Column(
                modifier = Modifier.padding(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    imageVector = Icons.Rounded.PhotoLibrary,
                    contentDescription = null,
                    tint = SapphireLight,
                    modifier = Modifier.size(44.dp)
                )
                Spacer(Modifier.height(12.dp))
                Text("Allow Photo & Video Access", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "Grant storage access so SmritiNilay can display your device photos, videos, albums, and create Best Shots reels offline.",
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(16.dp))
                Button(
                    onClick = onRequestPermissions,
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Allow Full Media Access")
                }
                TextButton(onClick = onOpenAppSettings) {
                    Text("Open Android App Settings", fontSize = 12.sp)
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PhotosListContent(
    items: List<MediaItem>,
    listState: androidx.compose.foundation.lazy.LazyListState,
    selectionMode: Boolean,
    selectedIds: List<String>,
    activeFaceRemoveKey: String?,
    showHighlightsHeader: Boolean,
    bestShotHighlights: List<MediaItem>,
    onHideHighlights: () -> Unit,
    onLaunchSlideshow: (List<MediaItem>) -> Unit,
    onOpenReelStudio: (List<MediaItem>?) -> Unit,
    onToggleId: (String) -> Unit,
    onEnterSelection: (String) -> Unit,
    onRejectFaceMatch: (String, String) -> Unit,
    onOpenViewer: (MediaItem) -> Unit
) {
    val haptic = LocalHapticFeedback.current
    LazyColumn(
        state = listState,
        contentPadding = PaddingValues(
            start = 12.dp,
            end = 12.dp,
            top = 4.dp,
            bottom = if (selectionMode) 100.dp else 16.dp
        ),
        verticalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        if (showHighlightsHeader) {
            item(key = "__highlights_strip__") {
                HighlightsMemoryStrip(
                    highlights = bestShotHighlights,
                    animatePreview = listState.firstVisibleItemIndex == 0 && !listState.isScrollInProgress,
                    onOpenBestShots = { onLaunchSlideshow(bestShotHighlights.reversed()) },
                    onOpenAutoShortVideo = { onOpenReelStudio(bestShotHighlights) },
                    onHide = onHideHighlights,
                    modifier = Modifier.padding(bottom = 6.dp)
                )
            }
        }
        items(items, key = { it.id }) { item ->
            val isSel = selectedIds.contains(item.id)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(
                        if (isSel) SapphireBlue.copy(alpha = 0.16f)
                        else MaterialTheme.colorScheme.surfaceVariant
                    )
                    .combinedClickable(
                        onClick = {
                            when {
                                selectionMode -> onToggleId(item.id)
                                activeFaceRemoveKey != null -> onRejectFaceMatch(activeFaceRemoveKey, item.id)
                                else -> onOpenViewer(item)
                            }
                        },
                        onLongClick = {
                            if (activeFaceRemoveKey == null) {
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                onEnterSelection(item.id)
                            }
                        }
                    )
                    .padding(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                MediaThumbnailView(
                    item = item,
                    modifier = Modifier
                        .size(56.dp)
                        .clip(RoundedCornerShape(10.dp))
                )
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = item.title,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${item.bucketName} · ${item.fileExtension.uppercase()} · ${formatBytes(item.sizeBytes)}",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = formatDateShort(item.createdAtMs),
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (selectionMode) {
                    Icon(
                        imageVector = if (isSel) Icons.Rounded.CheckBox else Icons.Rounded.CheckBoxOutlineBlank,
                        contentDescription = null,
                        tint = if (isSel) SapphireLight else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                } else if (activeFaceRemoveKey != null) {
                    Surface(
                        shape = CircleShape,
                        color = Color(0xFFEF4444),
                        modifier = Modifier.size(26.dp)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Not this person",
                                tint = Color.White,
                                modifier = Modifier.size(15.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PhotosGridContent(
    items: List<MediaItem>,
    gridState: androidx.compose.foundation.lazy.grid.LazyGridState,
    gridDensity: GridDensity,
    selectionMode: Boolean,
    selectedIds: androidx.compose.runtime.snapshots.SnapshotStateList<String>,
    activeFaceRemoveKey: String?,
    removeWrongMode: Boolean,
    showHighlightsHeader: Boolean,
    bestShotHighlights: List<MediaItem>,
    onHideHighlights: () -> Unit,
    onLaunchSlideshow: (List<MediaItem>) -> Unit,
    onOpenReelStudio: (List<MediaItem>?) -> Unit,
    onSetGridDensity: (GridDensity) -> Unit,
    onDensityBadge: (String) -> Unit,
    onEnterSelection: () -> Unit,
    onToggleId: (String) -> Unit,
    onRejectFaceMatch: (String, String) -> Unit,
    onOpenViewer: (MediaItem) -> Unit
) {
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current

    val latestItems by rememberUpdatedState(items)
    val latestSelectionMode by rememberUpdatedState(selectionMode)
    val latestRemoveWrongMode by rememberUpdatedState(removeWrongMode)
    val latestGridDensity by rememberUpdatedState(gridDensity)
    val latestOnSetGridDensity by rememberUpdatedState(onSetGridDensity)

    var pinchCooldownUntil by remember { mutableStateOf(0L) }
    var isDragSelecting by remember { mutableStateOf(false) }
    var dragAnchorIndex by remember { mutableIntStateOf(-1) }
    var dragLastIndex by remember { mutableIntStateOf(-1) }
    var dragSelectAddMode by remember { mutableStateOf(true) }
    var preDragSelectedSnapshot by remember { mutableStateOf<Set<String>>(emptySet()) }
    var dragPointerY by remember { mutableFloatStateOf(0f) }
    var gridViewportHeightPx by remember { mutableFloatStateOf(0f) }
    var suppressClickUntilMs by remember { mutableStateOf(0L) }

    val applyDragRange: (Int, Int) -> Unit = { anchorIdx, currentIdx ->
        val curItems = latestItems
        if (anchorIdx in curItems.indices && currentIdx in curItems.indices) {
            val lo = min(anchorIdx, currentIdx)
            val hi = max(anchorIdx, currentIdx)
            val nextSet = LinkedHashSet<String>(preDragSelectedSnapshot)
            if (dragSelectAddMode) {
                for (idx in lo..hi) nextSet.add(curItems[idx].id)
            } else {
                for (idx in lo..hi) nextSet.remove(curItems[idx].id)
            }
            selectedIds.clear()
            selectedIds.addAll(nextSet)
        }
    }

    val autoScrollZonePx = remember(density) { with(density) { 68.dp.toPx() } }
    val maxAutoScrollPx = remember(density) { with(density) { 18.dp.toPx() } }
    LaunchedEffect(isDragSelecting) {
        while (isDragSelecting) {
            val h = gridViewportHeightPx
            val y = dragPointerY
            val scrollDelta = when {
                h <= 0f -> 0f
                y < autoScrollZonePx -> {
                    val strength = ((autoScrollZonePx - y) / autoScrollZonePx).coerceIn(0f, 1f)
                    -maxAutoScrollPx * (0.25f + 0.75f * strength)
                }
                y > h - autoScrollZonePx -> {
                    val strength = ((y - (h - autoScrollZonePx)) / autoScrollZonePx).coerceIn(0f, 1f)
                    maxAutoScrollPx * (0.25f + 0.75f * strength)
                }
                else -> 0f
            }
            if (scrollDelta != 0f) {
                gridState.scrollBy(scrollDelta)
                val hitIdx = findGridItemIndexAt(
                    visibleItems = gridState.layoutInfo.visibleItemsInfo,
                    items = latestItems,
                    offset = Offset(
                        x = gridState.layoutInfo.viewportSize.width * 0.5f,
                        y = y.coerceIn(0f, h)
                    ),
                    beforeContentPaddingPx = gridState.layoutInfo.beforeContentPadding,
                    allowNearest = true
                )
                if (hitIdx >= 0 && hitIdx != dragLastIndex && dragAnchorIndex >= 0) {
                    dragLastIndex = hitIdx
                    applyDragRange(dragAnchorIndex, hitIdx)
                }
            }
            delay(16L)
        }
    }

    val cornerRadius = if (gridDensity == GridDensity.CARDS_2) 12.dp else 6.dp
    Box(modifier = Modifier.fillMaxSize()) {
        LazyVerticalGrid(
            state = gridState,
            columns = GridCells.Fixed(gridDensity.columns),
            contentPadding = PaddingValues(
                top = 4.dp,
                bottom = if (selectionMode) 104.dp else 16.dp
            ),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 6.dp)
                .onSizeChanged { gridViewportHeightPx = it.height.toFloat() }
                .pointerInput(Unit) {
                    awaitEachGesture {
                        awaitFirstDown(requireUnconsumed = false)
                        var zoomAccum = 1f
                        while (true) {
                            val event = awaitPointerEvent()
                            val pressed = event.changes.count { it.pressed }
                            if (pressed == 0) break
                            if (!isDragSelecting && pressed >= 2) {
                                zoomAccum *= event.calculateZoom()
                                val now = SystemClock.uptimeMillis()
                                if (now > pinchCooldownUntil) {
                                    val curDensity = latestGridDensity
                                    if (zoomAccum > 1.22f) {
                                        val target = when (curDensity) {
                                            GridDensity.COMPACT_4 -> GridDensity.STANDARD_3
                                            GridDensity.STANDARD_3 -> GridDensity.CARDS_2
                                            GridDensity.CARDS_2 -> GridDensity.CARDS_2
                                        }
                                        if (target != curDensity) {
                                            latestOnSetGridDensity(target)
                                            onDensityBadge("${target.label} Grid")
                                        }
                                        pinchCooldownUntil = now + 320L
                                        zoomAccum = 1f
                                    } else if (zoomAccum < 0.80f) {
                                        val target = when (curDensity) {
                                            GridDensity.CARDS_2 -> GridDensity.STANDARD_3
                                            GridDensity.STANDARD_3 -> GridDensity.COMPACT_4
                                            GridDensity.COMPACT_4 -> GridDensity.COMPACT_4
                                        }
                                        if (target != curDensity) {
                                            latestOnSetGridDensity(target)
                                            onDensityBadge("${target.label} Grid")
                                        }
                                        pinchCooldownUntil = now + 320L
                                        zoomAccum = 1f
                                    }
                                }
                                event.changes.forEach { it.consume() }
                            }
                        }
                    }
                }
                .pointerInput(Unit) {
                    detectDragGesturesAfterLongPress(
                        onDragStart = { startOffset ->
                            if (latestRemoveWrongMode) return@detectDragGesturesAfterLongPress
                            val curItems = latestItems
                            val hitIdx = findGridItemIndexAt(
                                visibleItems = gridState.layoutInfo.visibleItemsInfo,
                                items = curItems,
                                offset = startOffset,
                                beforeContentPaddingPx = gridState.layoutInfo.beforeContentPadding,
                                allowNearest = false
                            )
                            if (hitIdx >= 0) {
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                val hitItem = curItems[hitIdx]
                                val alreadySelected = selectedIds.contains(hitItem.id)
                                preDragSelectedSnapshot = selectedIds.toSet()
                                dragSelectAddMode = !(latestSelectionMode && alreadySelected)
                                dragAnchorIndex = hitIdx
                                dragLastIndex = hitIdx
                                dragPointerY = startOffset.y
                                isDragSelecting = true
                                suppressClickUntilMs = SystemClock.uptimeMillis() + 300L
                                if (!latestSelectionMode) onEnterSelection()
                                applyDragRange(hitIdx, hitIdx)
                            }
                        },
                        onDrag = { change, _ ->
                            if (!isDragSelecting || dragAnchorIndex < 0) return@detectDragGesturesAfterLongPress
                            change.consume()
                            dragPointerY = change.position.y
                            val hitIdx = findGridItemIndexAt(
                                visibleItems = gridState.layoutInfo.visibleItemsInfo,
                                items = latestItems,
                                offset = change.position,
                                beforeContentPaddingPx = gridState.layoutInfo.beforeContentPadding,
                                allowNearest = true
                            )
                            if (hitIdx >= 0 && hitIdx != dragLastIndex) {
                                dragLastIndex = hitIdx
                                applyDragRange(dragAnchorIndex, hitIdx)
                            }
                        },
                        onDragEnd = {
                            isDragSelecting = false
                            dragAnchorIndex = -1
                            dragLastIndex = -1
                            suppressClickUntilMs = SystemClock.uptimeMillis() + 180L
                        },
                        onDragCancel = {
                            isDragSelecting = false
                            dragAnchorIndex = -1
                            dragLastIndex = -1
                            suppressClickUntilMs = SystemClock.uptimeMillis() + 180L
                        }
                    )
                }
        ) {
            if (showHighlightsHeader) {
                item(
                    key = "__highlights_strip__",
                    span = { GridItemSpan(maxLineSpan) }
                ) {
                    HighlightsMemoryStrip(
                        highlights = bestShotHighlights,
                        animatePreview = gridState.firstVisibleItemIndex == 0 && !gridState.isScrollInProgress,
                        onOpenBestShots = { onLaunchSlideshow(bestShotHighlights.reversed()) },
                        onOpenAutoShortVideo = { onOpenReelStudio(bestShotHighlights) },
                        onHide = onHideHighlights,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp)
                    )
                }
            }
            items(items, key = { it.id }) { item ->
                val isSel = selectedIds.contains(item.id)
                Box(
                    modifier = Modifier
                        .aspectRatio(if (gridDensity == GridDensity.CARDS_2) 0.85f else 1f)
                        .clip(RoundedCornerShape(cornerRadius))
                        .then(
                            when {
                                isSel -> Modifier.border(2.5.dp, SapphireLight, RoundedCornerShape(cornerRadius))
                                activeFaceRemoveKey != null -> Modifier.border(1.5.dp, Color(0xFFEF4444).copy(alpha = 0.65f), RoundedCornerShape(cornerRadius))
                                else -> Modifier
                            }
                        )
                        .clickable {
                            if (isDragSelecting || SystemClock.uptimeMillis() < suppressClickUntilMs) return@clickable
                            when {
                                selectionMode -> onToggleId(item.id)
                                activeFaceRemoveKey != null -> onRejectFaceMatch(activeFaceRemoveKey, item.id)
                                else -> onOpenViewer(item)
                            }
                        }
                ) {
                    MediaThumbnailView(item = item, modifier = Modifier.fillMaxSize())
                    if (selectionMode) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .padding(5.dp)
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(if (isSel) SapphireBlue else Color.Black.copy(alpha = 0.5f)),
                            contentAlignment = Alignment.Center
                        ) {
                            if (isSel) {
                                Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                            }
                        }
                    } else if (activeFaceRemoveKey != null) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(5.dp)
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(Color(0xFFEF4444)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = "Not this person", tint = Color.White, modifier = Modifier.size(13.dp))
                        }
                    }
                }
            }
        }

        if (items.size >= 12 && !selectionMode && !isDragSelecting) {
            val headerOffset = if (showHighlightsHeader) 1 else 0
            FastDateScrubber(
                items = items,
                firstVisibleIndex = (gridState.firstVisibleItemIndex - headerOffset).coerceAtLeast(0),
                isScrolling = gridState.isScrollInProgress,
                onScrubToIndex = { targetIdx ->
                    scope.launch {
                        gridState.scrollToItem((targetIdx + headerOffset).coerceAtLeast(0))
                    }
                },
                modifier = Modifier.align(Alignment.CenterEnd)
            )
        }
    }
}

@Composable
private fun PhotosSelectionActionBar(
    selectedItems: List<MediaItem>,
    onEdit: (MediaItem) -> Unit,
    onMakeFaceMask: (MediaItem) -> Unit,
    onOpen: (MediaItem) -> Unit,
    onSlideshow: () -> Unit,
    onShortVideo: () -> Unit,
    onDetails: () -> Unit,
    onShare: () -> Unit,
    onMore: () -> Unit
) {
    val singleSelected = if (selectedItems.size == 1) selectedItems.first() else null
    Surface(
        shape = RoundedCornerShape(22.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 8.dp,
        shadowElevation = 12.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 6.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.SpaceEvenly
        ) {
            if (singleSelected != null) {
                if (singleSelected.kind == MediaKind.PHOTO) {
                    SelectionDockButton(
                        icon = Icons.Rounded.Edit,
                        label = "Edit",
                        enabled = true,
                        onClick = { onEdit(singleSelected) }
                    )
                    SelectionDockButton(
                        icon = Icons.Rounded.Face,
                        label = "Face Mask",
                        enabled = true,
                        tint = SapphireLight,
                        onClick = { onMakeFaceMask(singleSelected) }
                    )
                } else {
                    SelectionDockButton(
                        icon = Icons.Rounded.PlayArrow,
                        label = "Open",
                        enabled = true,
                        tint = SapphireLight,
                        onClick = { onOpen(singleSelected) }
                    )
                }
                SelectionDockButton(icon = Icons.Rounded.Info, label = "Details", enabled = true, onClick = onDetails)
                SelectionDockButton(icon = Icons.Rounded.Share, label = "Share", enabled = true, onClick = onShare)
                SelectionDockButton(icon = Icons.Rounded.MoreVert, label = "More", enabled = true, onClick = onMore)
            } else {
                SelectionDockButton(icon = Icons.Rounded.Slideshow, label = "Slideshow", enabled = selectedItems.size > 1, onClick = onSlideshow)
                SelectionDockButton(icon = Icons.Rounded.AutoAwesome, label = "Short Video", enabled = selectedItems.size > 1, tint = SapphireLight, onClick = onShortVideo)
                SelectionDockButton(icon = Icons.Rounded.Info, label = "Details", enabled = selectedItems.isNotEmpty(), onClick = onDetails)
                SelectionDockButton(icon = Icons.Rounded.Share, label = "Share", enabled = selectedItems.isNotEmpty(), onClick = onShare)
                SelectionDockButton(icon = Icons.Rounded.MoreVert, label = "More", enabled = selectedItems.isNotEmpty(), onClick = onMore)
            }
        }
    }
}

@Composable
private fun PhotosOptionsPopover(
    expanded: Boolean,
    expandedSection: PhotosPopoverSection,
    onChangeExpandedSection: (PhotosPopoverSection) -> Unit,
    onDismiss: () -> Unit,
    darkMode: Boolean,
    gridDensity: GridDensity,
    filter: GalleryFilterState,
    folders: List<GalleryFolder>,
    activeFolderName: String,
    canShowHighlights: Boolean,
    onSelectMode: () -> Unit,
    onToggleDarkMode: () -> Unit,
    onUpdateFilter: ((GalleryFilterState) -> GalleryFilterState) -> Unit,
    onSelectGridDensity: (GridDensity) -> Unit,
    onShowHighlights: () -> Unit,
    cutoutModelSettings: CutoutModelSettings,
    onSetCutoutEngineMode: (CutoutEngineMode) -> Unit,
    onUploadCutoutModel: () -> Unit,
    onRemoveCutoutModel: () -> Unit,
    recognitionModelSettings: RecognitionModelSettings,
    onSetRecognitionEngineMode: (RecognitionEngineMode) -> Unit,
    onUploadRecognitionModel: () -> Unit,
    onRemoveRecognitionModel: () -> Unit
) {
    TopRightPopoverMenu(
        expanded = expanded,
        onDismiss = onDismiss,
        width = 272.dp,
        topOffset = 50.dp
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            PopoverQuickTile(
                icon = Icons.Rounded.SelectAll,
                label = "Select",
                modifier = Modifier.weight(1f),
                onClick = onSelectMode
            )
            PopoverQuickTile(
                icon = if (darkMode) Icons.Rounded.DarkMode else Icons.Rounded.LightMode,
                label = if (darkMode) "Dark" else "Light",
                active = darkMode,
                tint = if (darkMode) SapphireLight else Color(0xFFF59E0B),
                modifier = Modifier.weight(1f),
                onClick = onToggleDarkMode
            )
            if (filter.hasNonDefaultOptions) {
                PopoverQuickTile(
                    icon = Icons.Rounded.RestartAlt,
                    label = "Reset",
                    tint = Color(0xFFF43F5E),
                    modifier = Modifier.weight(1f),
                    onClick = {
                        onUpdateFilter {
                            it.copy(
                                sortOrder = SortOrder.NEWEST,
                                orientation = OrientationFilter.ALL,
                                folderId = "all",
                                onlySinglePerson = false,
                                selectedFaceProfileId = null
                            )
                        }
                        onChangeExpandedSection(PhotosPopoverSection.NONE)
                    }
                )
            }
        }

        PopoverSegmentBar(
            options = GridDensity.entries,
            selected = gridDensity,
            labelFor = { it.label },
            onSelect = onSelectGridDensity
        )

        PopoverSegmentBar(
            options = OrientationFilter.entries,
            selected = filter.orientation,
            labelFor = { it.label },
            onSelect = { opt -> onUpdateFilter { it.copy(orientation = opt) } }
        )

        if (canShowHighlights) {
            PopoverActionRow(
                icon = Icons.Rounded.AutoAwesome,
                label = "Show Highlights",
                valueText = "Best Shots",
                iconTint = SapphireLight,
                onClick = onShowHighlights
            )
        }

        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))

        PopoverActionRow(
            icon = Icons.Rounded.Sort,
            label = "Sort",
            valueText = when (filter.sortOrder) {
                SortOrder.NEWEST -> "Newest"
                SortOrder.OLDEST -> "Oldest"
                SortOrder.LARGEST -> "Largest"
                SortOrder.NAME_AZ -> "A–Z"
            },
            trailingIcon = if (expandedSection == PhotosPopoverSection.SORT) {
                Icons.Rounded.KeyboardArrowUp
            } else {
                Icons.Rounded.KeyboardArrowDown
            },
            onClick = {
                onChangeExpandedSection(
                    if (expandedSection == PhotosPopoverSection.SORT) PhotosPopoverSection.NONE
                    else PhotosPopoverSection.SORT
                )
            }
        )

        if (expandedSection == PhotosPopoverSection.SORT) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                SortOrder.entries.chunked(2).forEach { rowOpts ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        rowOpts.forEach { opt ->
                            val isSel = filter.sortOrder == opt
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (isSel) SapphireBlue else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f),
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable {
                                        onUpdateFilter { it.copy(sortOrder = opt) }
                                        onChangeExpandedSection(PhotosPopoverSection.NONE)
                                    }
                            ) {
                                Text(
                                    text = when (opt) {
                                        SortOrder.NEWEST -> "Newest"
                                        SortOrder.OLDEST -> "Oldest"
                                        SortOrder.LARGEST -> "Largest"
                                        SortOrder.NAME_AZ -> "Name A–Z"
                                    },
                                    fontSize = 11.sp,
                                    fontWeight = if (isSel) FontWeight.Bold else FontWeight.Medium,
                                    color = if (isSel) Color.White else MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        PopoverActionRow(
            icon = Icons.Rounded.Folder,
            label = "Album",
            valueText = activeFolderName,
            trailingIcon = if (expandedSection == PhotosPopoverSection.ALBUM) {
                Icons.Rounded.KeyboardArrowUp
            } else {
                Icons.Rounded.KeyboardArrowDown
            },
            onClick = {
                onChangeExpandedSection(
                    if (expandedSection == PhotosPopoverSection.ALBUM) PhotosPopoverSection.NONE
                    else PhotosPopoverSection.ALBUM
                )
            }
        )

        if (expandedSection == PhotosPopoverSection.ALBUM) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 172.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
            ) {
                item {
                    PopoverActionRow(
                        icon = Icons.Rounded.PhotoLibrary,
                        label = "All Media",
                        valueText = if (filter.folderId == "all") "Active" else null,
                        iconTint = if (filter.folderId == "all") SapphireLight else MaterialTheme.colorScheme.onSurfaceVariant,
                        onClick = {
                            onUpdateFilter { it.copy(folderId = "all") }
                            onDismiss()
                        }
                    )
                }
                items(folders, key = { it.id }) { folder ->
                    val active = filter.folderId == folder.id
                    PopoverActionRow(
                        icon = Icons.Rounded.Folder,
                        label = folder.name,
                        valueText = if (active) "Active" else null,
                        iconTint = if (active) SapphireLight else MaterialTheme.colorScheme.onSurfaceVariant,
                        onClick = {
                            onUpdateFilter { it.copy(folderId = folder.id) }
                            onDismiss()
                        }
                    )
                }
            }
        }

        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))

        val activeCutoutLabel = if (
            cutoutModelSettings.mode == CutoutEngineMode.SELFIE_MULTICLASS && cutoutModelSettings.hasCustomModel
        ) {
            "AI Hair+Face"
        } else {
            "Contour"
        }

        PopoverActionRow(
            icon = Icons.Rounded.AutoFixHigh,
            label = "Face Cutout",
            valueText = activeCutoutLabel,
            iconTint = if (activeCutoutLabel == "AI Hair+Face") SapphireLight else MaterialTheme.colorScheme.onSurfaceVariant,
            trailingIcon = if (expandedSection == PhotosPopoverSection.CUTOUT_MODEL) {
                Icons.Rounded.KeyboardArrowUp
            } else {
                Icons.Rounded.KeyboardArrowDown
            },
            onClick = {
                onChangeExpandedSection(
                    if (expandedSection == PhotosPopoverSection.CUTOUT_MODEL) PhotosPopoverSection.NONE
                    else PhotosPopoverSection.CUTOUT_MODEL
                )
            }
        )

        if (expandedSection == PhotosPopoverSection.CUTOUT_MODEL) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.58f))
                    .padding(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                PopoverSegmentBar(
                    options = CutoutEngineMode.entries,
                    selected = cutoutModelSettings.mode,
                    labelFor = { it.label },
                    onSelect = onSetCutoutEngineMode
                )

                Text(
                    text = if (cutoutModelSettings.hasCustomModel) {
                        "Loaded: ${cutoutModelSettings.customModelName ?: "selfie_cutout_model.tflite"}"
                    } else {
                        "Upload selfie_multiclass_256x256.tflite for automatic hair & face AI cutout."
                    },
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = SapphireBlue,
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(onClick = onUploadCutoutModel)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Rounded.UploadFile,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(15.dp)
                            )
                            Spacer(Modifier.width(5.dp))
                            Text(
                                text = if (cutoutModelSettings.hasCustomModel) "Replace Model" else "Upload .tflite",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                                maxLines = 1
                            )
                        }
                    }

                    if (cutoutModelSettings.hasCustomModel) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = Color(0x2AF43F5E),
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable(onClick = onRemoveCutoutModel)
                        ) {
                            Box(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Rounded.Delete,
                                    contentDescription = "Remove AI model",
                                    tint = Color(0xFFF43F5E),
                                    modifier = Modifier.size(15.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        val activeRecLabel = if (
            recognitionModelSettings.mode == RecognitionEngineMode.CUSTOM_ARCFACE &&
            recognitionModelSettings.hasCustomModel
        ) {
            "Custom AI"
        } else {
            "FaceNet-512"
        }

        PopoverActionRow(
            icon = Icons.Rounded.Face,
            label = "Face Search AI",
            valueText = activeRecLabel,
            iconTint = if (activeRecLabel == "Custom AI") SapphireLight else MaterialTheme.colorScheme.onSurfaceVariant,
            trailingIcon = if (expandedSection == PhotosPopoverSection.RECOGNITION_MODEL) {
                Icons.Rounded.KeyboardArrowUp
            } else {
                Icons.Rounded.KeyboardArrowDown
            },
            onClick = {
                onChangeExpandedSection(
                    if (expandedSection == PhotosPopoverSection.RECOGNITION_MODEL) PhotosPopoverSection.NONE
                    else PhotosPopoverSection.RECOGNITION_MODEL
                )
            }
        )

        if (expandedSection == PhotosPopoverSection.RECOGNITION_MODEL) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.58f))
                    .padding(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                PopoverSegmentBar(
                    options = RecognitionEngineMode.entries,
                    selected = recognitionModelSettings.mode,
                    labelFor = { it.label },
                    onSelect = onSetRecognitionEngineMode
                )

                Text(
                    text = if (recognitionModelSettings.hasCustomModel) {
                        "Loaded: ${recognitionModelSettings.customModelName ?: "custom_model"} (${recognitionModelSettings.customModelDim}-D). Switching re-scans faces."
                    } else {
                        "Upload ArcFace / MobileFaceNet (.tflite or .onnx) for faster face matching."
                    },
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = SapphireBlue,
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(onClick = onUploadRecognitionModel)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Rounded.UploadFile,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(15.dp)
                            )
                            Spacer(Modifier.width(5.dp))
                            Text(
                                text = if (recognitionModelSettings.hasCustomModel) "Replace Model" else "Upload Model",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                                maxLines = 1
                            )
                        }
                    }

                    if (recognitionModelSettings.hasCustomModel) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = Color(0x2AF43F5E),
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable(onClick = onRemoveRecognitionModel)
                        ) {
                            Box(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Rounded.Delete,
                                    contentDescription = "Remove recognition model",
                                    tint = Color(0xFFF43F5E),
                                    modifier = Modifier.size(15.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PhotosSelectionMoreSheet(
    selectedItems: List<MediaItem>,
    onDismiss: () -> Unit,
    onToggleFavorite: () -> Unit,
    onOpenMove: () -> Unit,
    onMoveToVault: () -> Unit,
    onSetAsWallpaper: (MediaItem) -> Unit,
    onSaveZip: () -> Unit,
    onDelete: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val singleItem = if (selectedItems.size == 1) selectedItems.first() else null
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            SectionGroupCard {
                SheetMenuRow(
                    icon = Icons.Rounded.Favorite,
                    label = if (singleItem != null) {
                        if (singleItem.isFavorite) "Remove from Favorites" else "Add to Favorites"
                    } else {
                        "Toggle Favorite (${selectedItems.size})"
                    },
                    iconTint = Color(0xFFF43F5E),
                    onClick = onToggleFavorite
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                SheetMenuRow(icon = Icons.Rounded.DriveFileMove, label = "Move to Folder", onClick = onOpenMove)
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                SheetMenuRow(icon = Icons.Rounded.Lock, label = "Move to Private Vault", iconTint = SapphireLight, onClick = onMoveToVault)
                if (singleItem != null && singleItem.kind == MediaKind.PHOTO) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                    SheetMenuRow(icon = Icons.Rounded.Wallpaper, label = "Set as Wallpaper", onClick = { onSetAsWallpaper(singleItem) })
                } else if (singleItem == null) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                    SheetMenuRow(icon = Icons.Rounded.Archive, label = "Export ${selectedItems.size} Files as ZIP", onClick = onSaveZip)
                }
            }
            SectionGroupCard {
                SheetMenuRow(
                    icon = Icons.Rounded.Delete,
                    label = if (singleItem != null) "Delete Photo" else "Delete Selected (${selectedItems.size})",
                    iconTint = MaterialTheme.colorScheme.error,
                    labelColor = MaterialTheme.colorScheme.error,
                    onClick = onDelete
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PhotosMoveToFolderSheet(
    selectedCount: Int,
    folders: List<GalleryFolder>,
    onDismiss: () -> Unit,
    onMoveToFolder: (String) -> Unit
) {
    val customFolders = folders.filter { !it.isDeviceBucket }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 18.dp)
        ) {
            Text("Move $selectedCount item(s) to Folder", fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(10.dp))
            SectionGroupCard {
                SheetMenuRow(
                    icon = Icons.Rounded.PhotoLibrary,
                    label = "Main Library (Unassign Custom Folder)",
                    showChevron = false,
                    onClick = { onMoveToFolder("all") }
                )
                customFolders.forEach { folder ->
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                    SheetMenuRow(
                        icon = Icons.Rounded.Folder,
                        label = folder.name,
                        showChevron = false,
                        onClick = { onMoveToFolder(folder.id) }
                    )
                }
            }
        }
    }
}

@Composable
private fun PhotosDialogs(
    peekMediaItem: MediaItem?,
    onDismissPeek: () -> Unit,
    namingBubble: AutoFaceBubble?,
    bubbleNameDraft: String,
    onNameDraftChange: (String) -> Unit,
    onSaveBubbleName: (AutoFaceBubble) -> Unit,
    onDismissNaming: () -> Unit
) {
    peekMediaItem?.let { peek ->
        AlertDialog(
            onDismissRequest = onDismissPeek,
            title = {
                Text(text = peek.title, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 15.sp)
            },
            text = {
                MediaThumbnailView(
                    item = peek,
                    contentScale = ContentScale.Fit,
                    showBadges = false,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp)
                        .clip(RoundedCornerShape(12.dp))
                )
            },
            confirmButton = {
                TextButton(onClick = onDismissPeek) { Text("Close") }
            }
        )
    }

    namingBubble?.let { target ->
        AlertDialog(
            onDismissRequest = onDismissNaming,
            title = { Text("Name This Person") },
            text = {
                OutlinedTextField(
                    value = bubbleNameDraft,
                    onValueChange = onNameDraftChange,
                    label = { Text("Person Name") },
                    placeholder = { Text(target.label) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(
                    onClick = { onSaveBubbleName(target) },
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue)
                ) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = onDismissNaming) { Text("Cancel") }
            }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FaceCompareSheet(
    autoFaceBubbles: List<AutoFaceBubble>,
    selectedBubble: AutoFaceBubble,
    currentMatchedItems: List<MediaItem>,
    candidates: List<FaceIdentifyCandidate>,
    mergeSuggestions: List<FaceClusterMergeSuggestion>,
    unscannedCount: Int,
    isScanningFaces: Boolean,
    scanProgress: Pair<Int, Int>,
    onDismiss: () -> Unit,
    onScanAllFaces: () -> Unit,
    onConfirmFaceMatch: (targetId: String, mediaId: String) -> Unit,
    onRejectFaceMatch: (targetId: String, mediaId: String) -> Unit,
    onMergeClusters: (sourceId: String, targetId: String) -> Unit,
    onRejectClusterMerge: (sourceId: String, targetId: String) -> Unit,
    onRenameBubble: (AutoFaceBubble) -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scrollState = rememberScrollState()
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .heightIn(max = 580.dp)
                .verticalScroll(scrollState)
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Rounded.Group,
                    contentDescription = null,
                    tint = SapphireLight,
                    modifier = Modifier.size(22.dp)
                )
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Compare · ${selectedBubble.label}",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "Confirm uncertain faces the AI couldn't verify",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                TextButton(onClick = { onRenameBubble(selectedBubble) }) {
                    Text("Name")
                }
            }

            // 1. Google Photos style side-by-side comparison for faces AI couldn't confirm
            if (candidates.isNotEmpty()) {
                Text(
                    text = "Are these the same person?",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold
                )
                candidates.forEach { cand ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceEvenly
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    IdentifyFaceThumb(path = cand.targetThumbPath, label = cand.targetLabel, sizeDp = 62)
                                    Spacer(Modifier.height(4.dp))
                                    Text(
                                        text = cand.targetLabel,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Surface(
                                        shape = CircleShape,
                                        color = SapphireBlue.copy(alpha = 0.16f)
                                    ) {
                                        Text(
                                            text = "${(cand.similarity * 100f).roundToInt()}%",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = SapphireLight,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                        )
                                    }
                                    Spacer(Modifier.height(2.dp))
                                    Text(
                                        text = "Uncertain",
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    IdentifyFaceThumb(path = cand.faceThumbPath, label = "Candidate", sizeDp = 62)
                                    Spacer(Modifier.height(4.dp))
                                    Text(
                                        text = cand.face.angleCategory.substringBefore(" ("),
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    onClick = { onRejectFaceMatch(cand.targetClusterId, cand.mediaItem.id) },
                                    shape = CircleShape,
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        Icons.Rounded.Close,
                                        contentDescription = null,
                                        tint = Color(0xFFEF4444),
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(Modifier.width(5.dp))
                                    Text("Different", fontSize = 12.sp)
                                }
                                Button(
                                    onClick = { onConfirmFaceMatch(cand.targetClusterId, cand.mediaItem.id) },
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        Icons.Rounded.Check,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(Modifier.width(5.dp))
                                    Text("Same Person", fontSize = 12.sp, color = Color.White)
                                }
                            }
                        }
                    }
                }
            } else {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "No uncertain faces to compare for ${selectedBubble.label} right now.",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(14.dp)
                    )
                }
            }

            // 2. Remove any wrong photo inside selected person's results
            if (currentMatchedItems.isNotEmpty()) {
                val targetKey = selectedBubble.linkedProfileId ?: selectedBubble.clusterId
                Text(
                    text = "Tap any wrong photo to remove from ${selectedBubble.label}",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(68.dp)
                ) {
                    items(currentMatchedItems, key = { it.id }) { m ->
                        Box(
                            modifier = Modifier
                                .size(64.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { onRejectFaceMatch(targetKey, m.id) }
                        ) {
                            MediaThumbnailView(
                                item = m,
                                showBadges = false,
                                modifier = Modifier.fillMaxSize()
                            )
                            Surface(
                                shape = CircleShape,
                                color = Color.Black.copy(alpha = 0.65f),
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(3.dp)
                                    .size(18.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        Icons.Rounded.Close,
                                        contentDescription = "Not this person",
                                        tint = Color.White,
                                        modifier = Modifier.size(11.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // 3. Merge similar face bubbles into selected person
            if (mergeSuggestions.isNotEmpty()) {
                Text(
                    text = "Possible Same Person Bubbles",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold
                )
                mergeSuggestions.forEach { pair ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                IdentifyFaceThumb(path = pair.primary.thumbPath, label = pair.primary.label)
                                IdentifyFaceThumb(path = pair.secondary.thumbPath, label = pair.secondary.label)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "${pair.primary.label} + ${pair.secondary.label}",
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${(pair.similarity * 100f).roundToInt()}% similar · ${pair.secondary.photoCount} photo(s)",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    onClick = {
                                        onRejectClusterMerge(pair.secondary.clusterId, pair.primary.clusterId)
                                    },
                                    shape = CircleShape,
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        Icons.Rounded.Close,
                                        contentDescription = null,
                                        tint = Color(0xFFEF4444),
                                        modifier = Modifier.size(15.dp)
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text("Different", fontSize = 12.sp)
                                }
                                Button(
                                    onClick = {
                                        onMergeClusters(pair.secondary.clusterId, pair.primary.clusterId)
                                    },
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        Icons.Rounded.Check,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(15.dp)
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text("Merge", fontSize = 12.sp, color = Color.White)
                                }
                            }
                        }
                    }
                }
            } else if (autoFaceBubbles.size > 1) {
                val otherBubbles = autoFaceBubbles.filter { it.clusterId != selectedBubble.clusterId }.take(8)
                Text(
                    text = "Merge another face into ${selectedBubble.label}",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold
                )
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(58.dp)
                ) {
                    items(otherBubbles, key = { it.clusterId }) { other ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .clickable {
                                    onMergeClusters(other.clusterId, selectedBubble.clusterId)
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                IdentifyFaceThumb(path = other.thumbPath, label = other.label)
                                Text(
                                    text = other.label,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium
                                )
                            }
                        }
                    }
                }
            }

            // 4. Optional full-gallery scan trigger for remaining unscanned photos
            if (isScanningFaces || unscannedCount > 0) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = if (isScanningFaces) {
                                    "Scanning gallery (${scanProgress.first}/${scanProgress.second})"
                                } else {
                                    "$unscannedCount unscanned photo(s) remaining"
                                },
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.weight(1f)
                            )
                            if (!isScanningFaces && unscannedCount > 0) {
                                TextButton(onClick = onScanAllFaces) {
                                    Text("Scan All", fontSize = 12.sp)
                                }
                            }
                        }
                        if (isScanningFaces && scanProgress.second > 0) {
                            LinearProgressIndicator(
                                progress = {
                                    (scanProgress.first.toFloat() / scanProgress.second.toFloat()).coerceIn(0f, 1f)
                                },
                                color = SapphireBlue,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(4.dp)
                                    .clip(CircleShape)
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))
        }
    }
}

@Composable
private fun IdentifyFaceThumb(path: String?, label: String, sizeDp: Int = 44) {
    Box(
        modifier = Modifier
            .size(sizeDp.dp)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .border(1.dp, SapphireLight.copy(alpha = 0.4f), CircleShape),
        contentAlignment = Alignment.Center
    ) {
        if (path != null && File(path).exists()) {
            val context = LocalContext.current
            val imageLoader = remember(context) { KromaImageLoader.get(context) }
            AsyncImage(
                model = File(path),
                imageLoader = imageLoader,
                contentDescription = label,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Icon(
                Icons.Rounded.Face,
                contentDescription = label,
                tint = SapphireLight,
                modifier = Modifier.size((sizeDp * 0.45f).dp)
            )
        }
    }
}

@Composable
private fun TopHeaderIconButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    active: Boolean,
    tint: Color? = null,
    onClick: () -> Unit
) {
    Surface(
        shape = CircleShape,
        color = if (active) SapphireBlue.copy(alpha = 0.18f) else Color.Transparent,
        modifier = Modifier
            .size(36.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = tint ?: if (active) SapphireLight else MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.size(19.dp)
            )
        }
    }
}

@Composable
private fun SelectionDockButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    enabled: Boolean,
    tint: Color? = null,
    onClick: () -> Unit
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(14.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 6.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = (tint ?: MaterialTheme.colorScheme.onSurface).copy(alpha = if (enabled) 1f else 0.35f),
            modifier = Modifier.size(20.dp)
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = label,
            fontSize = 10.sp,
            fontWeight = FontWeight.Medium,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (enabled) 0.9f else 0.35f)
        )
    }
}

@Composable
private fun FastDateScrubber(
    items: List<MediaItem>,
    firstVisibleIndex: Int,
    isScrolling: Boolean,
    onScrubToIndex: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    var trackHeightPx by remember { mutableFloatStateOf(1f) }
    var scrubbing by remember { mutableStateOf(false) }
    var scrubPercent by remember { mutableFloatStateOf(0f) }

    val activePercent = if (scrubbing) {
        scrubPercent
    } else {
        (firstVisibleIndex.toFloat() / (items.size - 1).coerceAtLeast(1)).coerceIn(0f, 1f)
    }

    val bubbleIndex = ((activePercent * (items.size - 1)).roundToInt()).coerceIn(0, items.lastIndex)
    val bubbleLabel = remember(bubbleIndex, items) {
        items.getOrNull(bubbleIndex)?.let { formatMonthBucket(it.createdAtMs) } ?: ""
    }

    val visible = scrubbing || isScrolling

    if (!visible) return

    Box(
        modifier = modifier
            .fillMaxHeight()
            .width(34.dp)
            .padding(vertical = 24.dp)
            .onSizeChanged { trackHeightPx = it.height.toFloat().coerceAtLeast(1f) }
            .pointerInput(items.size) {
                detectVerticalDragGestures(
                    onDragStart = { offset ->
                        scrubbing = true
                        val pct = (offset.y / trackHeightPx).coerceIn(0f, 1f)
                        scrubPercent = pct
                        onScrubToIndex((pct * (items.size - 1)).roundToInt().coerceIn(0, items.lastIndex))
                    },
                    onVerticalDrag = { change, _ ->
                        change.consume()
                        val pct = (change.position.y / trackHeightPx).coerceIn(0f, 1f)
                        scrubPercent = pct
                        onScrubToIndex((pct * (items.size - 1)).roundToInt().coerceIn(0, items.lastIndex))
                    },
                    onDragEnd = { scrubbing = false },
                    onDragCancel = { scrubbing = false }
                )
            }
    ) {
        if (visible) {
            val thumbY = (activePercent * (trackHeightPx - 84f)).roundToInt().coerceAtLeast(0)
            Surface(
                color = SapphireBlue,
                shape = RoundedCornerShape(14.dp),
                shadowElevation = 6.dp,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset { IntOffset(-4, thumbY) }
                    .width(8.dp)
                    .height(42.dp)
            ) {}

            if (scrubbing && bubbleLabel.isNotEmpty()) {
                Surface(
                    color = Color.Black.copy(alpha = 0.88f),
                    shape = RoundedCornerShape(14.dp),
                    shadowElevation = 8.dp,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .offset { IntOffset(-44, thumbY) }
                ) {
                    Text(
                        text = bubbleLabel,
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun HighlightsMemoryStrip(
    highlights: List<MediaItem>,
    animatePreview: Boolean,
    onOpenBestShots: () -> Unit,
    onOpenAutoShortVideo: () -> Unit,
    onHide: () -> Unit,
    modifier: Modifier = Modifier
) {
    val leadShot = remember(highlights) {
        highlights.lastOrNull { it.isFavorite } ?: highlights.last()
    }
    val reelPhotos = remember(highlights) {
        highlights.filter { it.kind == MediaKind.PHOTO }.ifEmpty { highlights }
    }
    var previewIdx by remember(reelPhotos) { mutableIntStateOf(0) }
    val zoomAnim = remember { Animatable(1f) }

    LaunchedEffect(animatePreview, reelPhotos.size) {
        if (!animatePreview || reelPhotos.isEmpty()) return@LaunchedEffect
        while (true) {
            zoomAnim.snapTo(1f)
            zoomAnim.animateTo(
                targetValue = 1.09f,
                animationSpec = tween(durationMillis = 2600, easing = LinearEasing)
            )
            previewIdx = (previewIdx + 1) % reelPhotos.size
        }
    }

    val estDurationSec = (highlights.size.coerceAtMost(8) * 2.5f).roundToInt().coerceAtLeast(4)

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Rounded.AutoAwesome,
                contentDescription = null,
                tint = SapphireLight,
                modifier = Modifier.size(14.dp)
            )
            Spacer(Modifier.width(5.dp))
            Text(
                text = "Highlights",
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )
            Surface(
                shape = CircleShape,
                color = Color.Transparent,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable(onClick = onHide)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                ) {
                    Icon(
                        Icons.Rounded.VisibilityOff,
                        contentDescription = "Hide highlights",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(13.dp)
                    )
                    Spacer(Modifier.width(3.dp))
                    Text(
                        text = "Hide",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        Spacer(Modifier.height(4.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // Card 1: Best Shots (shown first)
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(126.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .clickable(onClick = onOpenBestShots)
            ) {
                MediaThumbnailView(
                    item = leadShot,
                    showBadges = false,
                    modifier = Modifier.fillMaxSize()
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                listOf(
                                    Color.Black.copy(alpha = 0.25f),
                                    Color.Transparent,
                                    Color.Black.copy(alpha = 0.82f)
                                )
                            )
                        )
                )
                Surface(
                    shape = CircleShape,
                    color = Color.Black.copy(alpha = 0.56f),
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(8.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                    ) {
                        Icon(
                            Icons.Rounded.AutoAwesome,
                            contentDescription = null,
                            tint = Color(0xFF93C5FD),
                            modifier = Modifier.size(11.dp)
                        )
                        Spacer(Modifier.width(3.dp))
                        Text(
                            text = "BEST SHOTS",
                            color = Color.White,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .padding(horizontal = 10.dp, vertical = 8.dp)
                ) {
                    Text(
                        text = "Top ${highlights.size} Picks",
                        color = Color.White,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "Tap to view",
                        color = Color.White.copy(alpha = 0.78f),
                        fontSize = 10.sp
                    )
                }
            }

            // Card 2: Auto-Prepared Short Video (live Ken Burns preview, 0 MediaCodec load)
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(126.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .clickable(onClick = onOpenAutoShortVideo)
            ) {
                val activeClip = reelPhotos.getOrElse(previewIdx % reelPhotos.size.coerceAtLeast(1)) { leadShot }
                AnimatedContent(
                    targetState = activeClip.id,
                    transitionSpec = { fadeIn(tween(450)) togetherWith fadeOut(tween(450)) },
                    label = "AutoShortVideoCardPreview"
                ) { targetId ->
                    val clipItem = reelPhotos.find { it.id == targetId } ?: activeClip
                    MediaThumbnailView(
                        item = clipItem,
                        showBadges = false,
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer {
                                val s = zoomAnim.value
                                scaleX = s
                                scaleY = s
                            }
                    )
                }
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                listOf(
                                    Color.Black.copy(alpha = 0.25f),
                                    Color.Transparent,
                                    Color.Black.copy(alpha = 0.84f)
                                )
                            )
                        )
                )
                Surface(
                    shape = CircleShape,
                    color = SapphireBlue.copy(alpha = 0.90f),
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(8.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                    ) {
                        Icon(
                            Icons.Rounded.MovieCreation,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(11.dp)
                        )
                        Spacer(Modifier.width(3.dp))
                        Text(
                            text = "SHORT VIDEO",
                            color = Color.White,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
                Surface(
                    shape = CircleShape,
                    color = Color.Black.copy(alpha = 0.56f),
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(8.dp)
                        .size(22.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(14.dp)
                        )
                    }
                }
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .padding(horizontal = 10.dp, vertical = 8.dp)
                ) {
                    Text(
                        text = "Auto Memory Reel",
                        color = Color.White,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "~${estDurationSec}s · Ready to save",
                        color = Color.White.copy(alpha = 0.78f),
                        fontSize = 10.sp
                    )
                }
            }
        }
    }
}

private fun findGridItemIndexAt(
    visibleItems: List<androidx.compose.foundation.lazy.grid.LazyGridItemInfo>,
    items: List<MediaItem>,
    offset: Offset,
    beforeContentPaddingPx: Int,
    allowNearest: Boolean
): Int {
    val adjustedY = offset.y - beforeContentPaddingPx.toFloat()
    val directHit = visibleItems.firstOrNull { info ->
        val hitKey = info.key as? String ?: return@firstOrNull false
        if (hitKey == "__highlights_strip__") return@firstOrNull false
        val left = info.offset.x.toFloat()
        val top = info.offset.y.toFloat()
        val right = left + info.size.width
        val bottom = top + info.size.height
        offset.x in left..right && adjustedY in top..bottom
    }
    if (directHit != null) {
        val hitKey = directHit.key as? String ?: return -1
        return items.indexOfFirst { it.id == hitKey }
    }
    if (!allowNearest) return -1
    var bestInfo: androidx.compose.foundation.lazy.grid.LazyGridItemInfo? = null
    var bestDistSq = Float.MAX_VALUE
    for (info in visibleItems) {
        val hitKey = info.key as? String ?: continue
        if (hitKey == "__highlights_strip__") continue
        val left = info.offset.x.toFloat()
        val top = info.offset.y.toFloat()
        val right = left + info.size.width
        val bottom = top + info.size.height
        val clampedX = offset.x.coerceIn(left, right)
        val clampedY = adjustedY.coerceIn(top, bottom)
        val dx = offset.x - clampedX
        val dy = adjustedY - clampedY
        val distSq = dx * dx + dy * dy
        if (distSq < bestDistSq) {
            bestDistSq = distSq
            bestInfo = info
        }
    }
    val bestKey = bestInfo?.key as? String ?: return -1
    return items.indexOfFirst { it.id == bestKey }
}
