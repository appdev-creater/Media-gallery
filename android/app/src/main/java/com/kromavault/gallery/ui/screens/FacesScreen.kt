package com.kromavault.gallery.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ViewList
import androidx.compose.material.icons.rounded.Archive
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Face
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.kromavault.gallery.data.DetectedFaceData
import com.kromavault.gallery.data.FaceAngleRecord
import com.kromavault.gallery.data.FaceDetectorNative
import com.kromavault.gallery.data.FaceProfile
import com.kromavault.gallery.data.MediaExportHelper
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.data.ViewLayoutMode
import com.kromavault.gallery.ui.PersonAngleCandidate
import com.kromavault.gallery.ui.components.MediaThumbnailView
import com.kromavault.gallery.ui.components.PopoverActionRow
import com.kromavault.gallery.ui.components.PopoverQuickTile
import com.kromavault.gallery.ui.components.PopoverSegmentBar
import com.kromavault.gallery.ui.components.SectionGroupCard
import com.kromavault.gallery.ui.components.TopRightPopoverMenu
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FacesScreen(
    profiles: List<FaceProfile>,
    angles: List<FaceAngleRecord>,
    media: List<MediaItem>,
    darkMode: Boolean,
    initialPickedPhotoForMask: MediaItem? = null,
    onConsumeInitialPickedPhoto: () -> Unit = {},
    initialTargetProfileId: String? = null,
    onConsumeInitialTargetProfileId: () -> Unit = {},
    onToggleDarkMode: () -> Unit,
    onCreateProfile: (String, String) -> Unit,
    onRenameProfile: (String, String) -> Unit,
    onDeleteProfile: (String) -> Unit,
    onDeleteAngle: (String) -> Unit,
    onDetectFaces: suspend (MediaItem) -> List<DetectedFaceData>,
    onFindUniqueAnglesForPerson: suspend (String, (Int, Int) -> Unit) -> List<PersonAngleCandidate>,
    onBatchSaveUniqueAngles: suspend (String, List<PersonAngleCandidate>) -> Int,
    onSearchPhotosByPerson: (String) -> Unit,
    onOpenCutoutStudio: (
        item: MediaItem,
        face: DetectedFaceData,
        targetProfileId: String?,
        targetAngle: String?
    ) -> Unit,
    onNotify: (String) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var viewMode by remember { mutableStateOf(ViewLayoutMode.GRID) }
    var selectedProfileId by remember { mutableStateOf<String?>(null) }
    var showNewProfileDialog by remember { mutableStateOf(false) }
    var showRenameDialog by remember { mutableStateOf(false) }
    var showMenuPopover by remember { mutableStateOf(false) }
    var showExportMenu by remember { mutableStateOf(false) }
    var isExportingMasks by remember { mutableStateOf(false) }

    var newName by remember { mutableStateOf("") }
    var newNotes by remember { mutableStateOf("") }
    var renameDraft by remember { mutableStateOf("") }

    // Selected-Face Picker Modal state
    var showFacePickerSheet by remember { mutableStateOf(false) }
    var pickerTargetProfileId by remember { mutableStateOf<String?>(null) }
    var pickerPhoto by remember { mutableStateOf<MediaItem?>(null) }
    var pickerFaces by remember { mutableStateOf<List<DetectedFaceData>>(emptyList()) }
    var detectingFaces by remember { mutableStateOf(false) }

    // 1-Person Every-Angle Auto Collector State
    var isAutoCollecting by remember { mutableStateOf(false) }
    var autoCollectProgress by remember { mutableStateOf(0 to 0) }
    var showAutoCollectorSheet by remember { mutableStateOf(false) }
    var collectorCandidates by remember { mutableStateOf<List<PersonAngleCandidate>>(emptyList()) }
    val selectedCandidateKeys = remember { mutableStateListOf<String>() }
    var isBatchSaving by remember { mutableStateOf(false) }

    val availablePhotos = remember(media) {
        media.filter { it.kind == MediaKind.PHOTO && !it.isVaulted }
    }

    fun startPickFaceOnPhoto(photo: MediaItem, profileId: String?) {
        pickerTargetProfileId = profileId
        pickerPhoto = photo
        pickerFaces = photo.detectedFaces
        showFacePickerSheet = true
        if (photo.detectedFaces.isEmpty()) {
            detectingFaces = true
            scope.launch {
                val found = onDetectFaces(photo)
                pickerFaces = found
                detectingFaces = false
                if (found.isEmpty()) {
                    onNotify("No face detected in this photo")
                }
            }
        }
    }

    LaunchedEffect(initialPickedPhotoForMask?.id) {
        val target = initialPickedPhotoForMask ?: return@LaunchedEffect
        onConsumeInitialPickedPhoto()
        startPickFaceOnPhoto(target, selectedProfileId)
    }

    LaunchedEffect(initialTargetProfileId) {
        val targetId = initialTargetProfileId ?: return@LaunchedEffect
        selectedProfileId = targetId
        onConsumeInitialTargetProfileId()
    }

    val selectedProfile = remember(profiles, selectedProfileId) {
        profiles.find { it.id == selectedProfileId }
    }

    BackHandler(enabled = selectedProfile != null) {
        selectedProfileId = null
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            if (selectedProfile != null) {
                val profileAngles = remember(angles, selectedProfile.id) {
                    angles.filter { it.profileId == selectedProfile.id }
                }

                // Profile Detail Top Bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = { selectedProfileId = null }) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            selectedProfile.name,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            "${profileAngles.size} unique angle mask(s)",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(onClick = { onSearchPhotosByPerson(selectedProfile.id) }) {
                        Icon(Icons.Rounded.Search, contentDescription = "Search photos with this person")
                    }
                    IconButton(onClick = {
                        renameDraft = selectedProfile.name
                        showRenameDialog = true
                    }) {
                        Icon(Icons.Rounded.Edit, contentDescription = "Rename")
                    }
                    Box {
                        IconButton(
                            onClick = { showExportMenu = true },
                            enabled = profileAngles.isNotEmpty() && !isExportingMasks
                        ) {
                            if (isExportingMasks) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    strokeWidth = 2.dp
                                )
                            } else {
                                Icon(Icons.Rounded.Archive, contentDescription = "Export masks")
                            }
                        }
                        DropdownMenu(
                            expanded = showExportMenu,
                            onDismissRequest = { showExportMenu = false }
                        ) {
                            DropdownMenuItem(
                                text = { Text("Export as ZIP") },
                                leadingIcon = {
                                    Icon(Icons.Rounded.Archive, contentDescription = null)
                                },
                                onClick = {
                                    showExportMenu = false
                                    if (isExportingMasks) return@DropdownMenuItem
                                    val zipName = "${MediaExportHelper.sanitizeFileName(selectedProfile.name)}_masks.zip"
                                    val targetProfile = selectedProfile
                                    val targetAngles = profileAngles.toList()
                                    isExportingMasks = true
                                    scope.launch {
                                        try {
                                            val ok = withContext(Dispatchers.IO) {
                                                MediaExportHelper.exportFaceAnglesZip(
                                                    context = context,
                                                    profiles = listOf(targetProfile),
                                                    angles = targetAngles,
                                                    zipName = zipName,
                                                    showToast = false
                                                )
                                            }
                                            onNotify(
                                                if (ok) "Saved to Downloads/SmritiNilay/$zipName"
                                                else "Could not export — allow storage permission and retry"
                                            )
                                        } finally {
                                            isExportingMasks = false
                                        }
                                    }
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Save to Folder") },
                                leadingIcon = {
                                    Icon(Icons.Rounded.Folder, contentDescription = null)
                                },
                                onClick = {
                                    showExportMenu = false
                                    if (isExportingMasks) return@DropdownMenuItem
                                    val folderName = "${MediaExportHelper.sanitizeFileName(selectedProfile.name)}_masks"
                                    val targetProfile = selectedProfile
                                    val targetAngles = profileAngles.toList()
                                    isExportingMasks = true
                                    scope.launch {
                                        try {
                                            val savedCount = withContext(Dispatchers.IO) {
                                                MediaExportHelper.exportFaceAnglesToFolder(
                                                    context = context,
                                                    profile = targetProfile,
                                                    angles = targetAngles,
                                                    folderName = folderName
                                                )
                                            }
                                            onNotify(
                                                if (savedCount > 0) "Saved $savedCount PNG(s) to Downloads/SmritiNilay/$folderName/"
                                                else "Could not export — allow storage permission and retry"
                                            )
                                        } finally {
                                            isExportingMasks = false
                                        }
                                    }
                                }
                            )
                        }
                    }
                }

                // 1-Person Every-Angle Studio Action Bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = {
                            if (isAutoCollecting) return@Button
                            if (profileAngles.isEmpty() && selectedProfile.signature.isEmpty()) {
                                onNotify("Pick 1 photo of ${selectedProfile.name} first so we know who to match")
                                pickerTargetProfileId = selectedProfile.id
                                pickerPhoto = null
                                pickerFaces = emptyList()
                                showFacePickerSheet = true
                                return@Button
                            }
                            isAutoCollecting = true
                            autoCollectProgress = 0 to 0
                            scope.launch {
                                val found = onFindUniqueAnglesForPerson(selectedProfile.id) { done, total ->
                                    autoCollectProgress = done to total
                                }
                                isAutoCollecting = false
                                if (found.isEmpty()) {
                                    onNotify("No new unique angles found — all detected angles are already saved")
                                } else {
                                    collectorCandidates = found
                                    selectedCandidateKeys.clear()
                                    selectedCandidateKeys.addAll(found.map { "${it.item.id}_${it.face.id}" })
                                    showAutoCollectorSheet = true
                                }
                            }
                        },
                        enabled = !isAutoCollecting && availablePhotos.isNotEmpty(),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        modifier = Modifier.weight(1.35f)
                    ) {
                        if (isAutoCollecting) {
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(15.dp)
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                if (autoCollectProgress.second > 0) {
                                    "Scanning ${autoCollectProgress.first}/${autoCollectProgress.second}"
                                } else {
                                    "Scanning..."
                                },
                                fontSize = 12.sp,
                                maxLines = 1
                            )
                        } else {
                            Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Auto-Find Every Angle", fontSize = 12.sp, maxLines = 1)
                        }
                    }

                    OutlinedButton(
                        onClick = {
                            pickerTargetProfileId = selectedProfile.id
                            pickerPhoto = null
                            pickerFaces = emptyList()
                            showFacePickerSheet = true
                        },
                        shape = RoundedCornerShape(14.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        modifier = Modifier.weight(0.95f)
                    ) {
                        Icon(Icons.Rounded.Face, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Add Mask", fontSize = 12.sp, maxLines = 1)
                    }
                }

                if (isAutoCollecting && autoCollectProgress.second > 0) {
                    LinearProgressIndicator(
                        progress = {
                            (autoCollectProgress.first.toFloat() / autoCollectProgress.second.coerceAtLeast(1)).coerceIn(0f, 1f)
                        },
                        color = SapphireBlue,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 4.dp)
                    )
                }

                // Saved Unique Angles Strip (Unlimited Angles Coverage)
                if (profileAngles.isNotEmpty()) {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        items(profileAngles, key = { "pill_${it.id}" }) { rec ->
                            Surface(
                                shape = CircleShape,
                                color = SapphireBlue.copy(alpha = 0.14f)
                            ) {
                                Text(
                                    text = "${rec.yawDeg}°/${rec.pitchDeg}°",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = SapphireLight,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                )
                            }
                        }
                    }
                }

                if (profileAngles.isEmpty()) {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.padding(24.dp)
                        ) {
                            Icon(Icons.Rounded.Face, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(44.dp))
                            Spacer(Modifier.height(10.dp))
                            Text("No face masks saved yet", fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(4.dp))
                            Text(
                                "Save 1 reference face mask via \"Add Mask\", then tap \"Auto-Find Every Angle\" to collect all unique non-duplicate angles.",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                } else {
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        contentPadding = PaddingValues(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(profileAngles, key = { it.id }) { rec ->
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant
                            ) {
                                Column {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .aspectRatio(1f)
                                            .background(Color(0xFF151822)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        AsyncImage(
                                            model = File(rec.cutoutFilePath),
                                            contentDescription = rec.angleCategory,
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .padding(6.dp)
                                        )
                                    }
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(rec.angleCategory, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${rec.yawDeg}°/${rec.pitchDeg}° · Edge ${rec.hardnessPercent}%", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                                        }
                                        IconButton(
                                            onClick = {
                                                val f = File(rec.cutoutFilePath)
                                                if (f.exists()) {
                                                    MediaExportHelper.saveFileToDownloads(
                                                        context,
                                                        f,
                                                        "${selectedProfile.name}_${rec.angleCategory}.png",
                                                        "image/png"
                                                    )
                                                }
                                            },
                                            modifier = Modifier.size(30.dp)
                                        ) {
                                            Icon(Icons.Rounded.Download, contentDescription = "Save PNG", modifier = Modifier.size(16.dp))
                                        }
                                        IconButton(
                                            onClick = { onDeleteAngle(rec.id) },
                                            modifier = Modifier.size(30.dp)
                                        ) {
                                            Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                // Directory Top Bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Faces", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Text(
                            "${profiles.size} people · ${angles.size} unique angle masks",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    IconButton(onClick = { viewMode = ViewLayoutMode.GRID }) {
                        Icon(
                            Icons.Rounded.GridView,
                            contentDescription = "Grid",
                            tint = if (viewMode == ViewLayoutMode.GRID) SapphireLight else MaterialTheme.colorScheme.onBackground
                        )
                    }
                    IconButton(onClick = { viewMode = ViewLayoutMode.LIST }) {
                        Icon(
                            Icons.AutoMirrored.Rounded.ViewList,
                            contentDescription = "List",
                            tint = if (viewMode == ViewLayoutMode.LIST) SapphireLight else MaterialTheme.colorScheme.onBackground
                        )
                    }
                    IconButton(
                        onClick = {
                            pickerTargetProfileId = null
                            pickerPhoto = null
                            pickerFaces = emptyList()
                            showFacePickerSheet = true
                        }
                    ) {
                        Icon(Icons.Rounded.Face, contentDescription = "Make Face Mask", tint = SapphireLight)
                    }
                    IconButton(onClick = { showNewProfileDialog = true }) {
                        Icon(Icons.Rounded.PersonAdd, contentDescription = "New profile")
                    }
                    IconButton(onClick = { showMenuPopover = !showMenuPopover }) {
                        Icon(
                            Icons.Rounded.MoreVert,
                            contentDescription = "Menu",
                            tint = if (showMenuPopover) SapphireLight else MaterialTheme.colorScheme.onBackground
                        )
                    }
                }

                if (profiles.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        SectionGroupCard {
                            Column(
                                modifier = Modifier.padding(22.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Icon(Icons.Rounded.Face, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(44.dp))
                                Spacer(Modifier.height(10.dp))
                                Text("Selected-Face Mask Studio", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                                Spacer(Modifier.height(6.dp))
                                Text(
                                    "Pick any photo from your gallery, choose a face, and build an unlimited non-duplicate set of transparent face masks across every angle.",
                                    fontSize = 13.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Spacer(Modifier.height(14.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = { showNewProfileDialog = true },
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Text("New Profile", fontSize = 12.sp)
                                    }
                                    Button(
                                        onClick = {
                                            pickerTargetProfileId = null
                                            pickerPhoto = null
                                            pickerFaces = emptyList()
                                            showFacePickerSheet = true
                                        },
                                        enabled = availablePhotos.isNotEmpty(),
                                        colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Text("Make Mask", fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                } else if (viewMode == ViewLayoutMode.LIST) {
                    LazyColumn(
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(profiles, key = { it.id }) { prof ->
                            val profAngles = angles.filter { it.profileId == prof.id }
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .clickable { selectedProfileId = prof.id }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(52.dp)
                                            .clip(CircleShape)
                                            .background(Color(0xFF141824)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        val thumb = profAngles.firstOrNull()
                                        if (thumb != null) {
                                            AsyncImage(
                                                model = File(thumb.cutoutFilePath),
                                                contentDescription = prof.name,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize()
                                            )
                                        } else {
                                            Icon(Icons.Rounded.Face, contentDescription = null, tint = SapphireLight)
                                        }
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(prof.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                        Text("${profAngles.size} unique angle(s)", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    IconButton(onClick = { onSearchPhotosByPerson(prof.id) }) {
                                        Icon(Icons.Rounded.Search, contentDescription = "Search photos", tint = SapphireLight, modifier = Modifier.size(19.dp))
                                    }
                                    IconButton(onClick = { onDeleteProfile(prof.id) }) {
                                        Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                } else {
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        contentPadding = PaddingValues(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(profiles, key = { it.id }) { prof ->
                            val profAngles = angles.filter { it.profileId == prof.id }
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .clickable { selectedProfileId = prof.id }
                            ) {
                                Column {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .aspectRatio(1.15f)
                                            .background(Color(0xFF121622)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        val thumb = profAngles.firstOrNull()
                                        if (thumb != null) {
                                            AsyncImage(
                                                model = File(thumb.cutoutFilePath),
                                                contentDescription = prof.name,
                                                contentScale = ContentScale.Fit,
                                                modifier = Modifier
                                                    .fillMaxSize()
                                                    .padding(8.dp)
                                            )
                                        } else {
                                            Icon(Icons.Rounded.Face, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(40.dp))
                                        }
                                    }
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(prof.name, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${profAngles.size} unique masks", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        IconButton(onClick = { onSearchPhotosByPerson(prof.id) }, modifier = Modifier.size(30.dp)) {
                                            Icon(Icons.Rounded.Search, contentDescription = "Filter photos", tint = SapphireLight, modifier = Modifier.size(16.dp))
                                        }
                                        IconButton(onClick = { onDeleteProfile(prof.id) }, modifier = Modifier.size(30.dp)) {
                                            Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        TopRightPopoverMenu(
            expanded = showMenuPopover,
            onDismiss = { showMenuPopover = false },
            width = 248.dp,
            topOffset = 52.dp
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                PopoverQuickTile(
                    icon = Icons.Rounded.Face,
                    label = "Face Mask",
                    tint = SapphireLight,
                    enabled = availablePhotos.isNotEmpty(),
                    modifier = Modifier.weight(1f),
                    onClick = {
                        showMenuPopover = false
                        pickerTargetProfileId = null
                        pickerPhoto = null
                        pickerFaces = emptyList()
                        showFacePickerSheet = true
                    }
                )
                PopoverQuickTile(
                    icon = if (darkMode) Icons.Rounded.DarkMode else Icons.Rounded.LightMode,
                    label = if (darkMode) "Dark" else "Light",
                    active = darkMode,
                    tint = if (darkMode) SapphireLight else Color(0xFFF59E0B),
                    modifier = Modifier.weight(1f),
                    onClick = onToggleDarkMode
                )
            }

            PopoverSegmentBar(
                options = ViewLayoutMode.entries,
                selected = viewMode,
                labelFor = { it.label },
                onSelect = { viewMode = it }
            )

            HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))

            PopoverActionRow(
                icon = Icons.Rounded.PersonAdd,
                label = "New Person Profile",
                onClick = {
                    showMenuPopover = false
                    showNewProfileDialog = true
                }
            )
            PopoverActionRow(
                icon = Icons.Rounded.Archive,
                label = "Backup Cutouts (.zip)",
                enabled = angles.isNotEmpty() && !isExportingMasks,
                onClick = {
                    showMenuPopover = false
                    if (isExportingMasks) return@PopoverActionRow
                    val zipName = "SmritiNilay_Faces_${System.currentTimeMillis()}.zip"
                    val allProfiles = profiles.toList()
                    val allAngles = angles.toList()
                    isExportingMasks = true
                    scope.launch {
                        try {
                            val ok = withContext(Dispatchers.IO) {
                                MediaExportHelper.exportFaceAnglesZip(
                                    context = context,
                                    profiles = allProfiles,
                                    angles = allAngles,
                                    zipName = zipName,
                                    showToast = false
                                )
                            }
                            onNotify(
                                if (ok) "Saved to Downloads/SmritiNilay/$zipName"
                                else "Could not export — allow storage permission and retry"
                            )
                        } finally {
                            isExportingMasks = false
                        }
                    }
                }
            )
        }
    }

    // Selected-Face Picker Sheet
    if (showFacePickerSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        val existingForTarget = remember(angles, pickerTargetProfileId) {
            pickerTargetProfileId?.let { pid -> angles.filter { it.profileId == pid } } ?: emptyList()
        }
        ModalBottomSheet(
            onDismissRequest = { showFacePickerSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 18.dp)
            ) {
                val activePhoto = pickerPhoto
                if (activePhoto == null) {
                    Text("Pick Photo for Face Mask", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text(
                        "Tap any photo to detect faces offline and check unique angles.",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(10.dp))
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(3),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 380.dp)
                    ) {
                        items(availablePhotos, key = { it.id }) { photo ->
                            MediaThumbnailView(
                                item = photo,
                                showBadges = false,
                                modifier = Modifier
                                    .aspectRatio(1f)
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable { startPickFaceOnPhoto(photo, pickerTargetProfileId) }
                            )
                        }
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { pickerPhoto = null }) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Pick another photo")
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Tap a Face to Cut Out", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                            Text(
                                activePhoto.title,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1
                            )
                        }
                    }
                    Spacer(Modifier.height(8.dp))

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(
                                (activePhoto.width.toFloat().coerceAtLeast(1f) / activePhoto.height.toFloat().coerceAtLeast(1f))
                                    .coerceIn(0.6f, 1.5f)
                            )
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color.Black),
                        contentAlignment = Alignment.Center
                    ) {
                        MediaThumbnailView(
                            item = activePhoto,
                            contentScale = ContentScale.Fit,
                            showBadges = false,
                            modifier = Modifier.fillMaxSize()
                        )

                        if (detectingFaces) {
                            Surface(color = Color.Black.copy(alpha = 0.72f), shape = RoundedCornerShape(16.dp)) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    CircularProgressIndicator(color = SapphireLight, modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                    Spacer(Modifier.width(10.dp))
                                    Text("Detecting faces...", color = Color.White, fontSize = 12.sp)
                                }
                            }
                        } else if (pickerFaces.isNotEmpty()) {
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                pickerFaces.forEach { face ->
                                    val left = (face.boundingBox.x / 1000f) * size.width
                                    val top = (face.boundingBox.y / 1000f) * size.height
                                    val w = (face.boundingBox.width / 1000f) * size.width
                                    val h = (face.boundingBox.height / 1000f) * size.height
                                    drawRect(
                                        color = SapphireLight,
                                        topLeft = Offset(left, top),
                                        size = Size(w, h),
                                        style = Stroke(width = 5f)
                                    )
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(10.dp))

                    if (!detectingFaces && pickerFaces.isEmpty()) {
                        Text(
                            "No faces detected on this photo. Try a clearer portrait.",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else if (pickerFaces.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            pickerFaces.forEachIndexed { idx, face ->
                                val dup = if (pickerTargetProfileId != null) {
                                    FaceDetectorNative.findDuplicateAngle(
                                        existing = existingForTarget,
                                        yawDeg = face.yawDeg,
                                        pitchDeg = face.pitchDeg,
                                        rollDeg = face.rollDeg
                                    )
                                } else {
                                    null
                                }
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = SapphireBlue.copy(alpha = 0.16f),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .clickable {
                                            showFacePickerSheet = false
                                            onOpenCutoutStudio(
                                                activePhoto,
                                                face,
                                                pickerTargetProfileId,
                                                face.angleCategory
                                            )
                                        }
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Rounded.Face, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(18.dp))
                                        Spacer(Modifier.width(10.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                "Face #${idx + 1} · ${face.angleCategory}",
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            if (pickerTargetProfileId != null) {
                                                Text(
                                                    text = if (dup != null) "Saved (Will Replace)" else "New Unique Angle",
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = if (dup != null) Color(0xFFF59E0B) else Color(0xFF10B981)
                                                )
                                            }
                                        }
                                        Text("Open Cutout", fontSize = 12.sp, color = SapphireLight, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 1-Person Unique Angle Collector Bottom Sheet
    if (showAutoCollectorSheet && selectedProfile != null) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { if (!isBatchSaving) showAutoCollectorSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    "Found ${collectorCandidates.size} Unique Angle(s)",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    "Matched to ${selectedProfile.name} with zero duplicate angles (each >= 13° apart). Solo photos are prioritized.",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 380.dp)
                ) {
                    items(collectorCandidates, key = { "${it.item.id}_${it.face.id}" }) { cand ->
                        val key = "${cand.item.id}_${cand.face.id}"
                        val isChosen = selectedCandidateKeys.contains(key)
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .then(
                                    if (isChosen) {
                                        Modifier.border(2.dp, SapphireBlue, RoundedCornerShape(14.dp))
                                    } else {
                                        Modifier
                                    }
                                )
                                .clickable {
                                    if (isChosen) selectedCandidateKeys.remove(key)
                                    else selectedCandidateKeys.add(key)
                                }
                        ) {
                            Column {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .aspectRatio(1.1f)
                                ) {
                                    MediaThumbnailView(
                                        item = cand.item,
                                        showBadges = false,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopStart)
                                            .padding(6.dp)
                                            .size(22.dp)
                                            .clip(CircleShape)
                                            .background(if (isChosen) SapphireBlue else Color.Black.copy(alpha = 0.55f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        if (isChosen) {
                                            Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                        }
                                    }
                                    if (cand.isSoloPhoto) {
                                        Surface(
                                            shape = CircleShape,
                                            color = Color(0xFF065F46).copy(alpha = 0.9f),
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .padding(6.dp)
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Icon(Icons.Rounded.Person, contentDescription = null, tint = Color.White, modifier = Modifier.size(11.dp))
                                                Spacer(Modifier.width(3.dp))
                                                Text("Solo", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                    }
                                }
                                Column(modifier = Modifier.padding(8.dp)) {
                                    Text(
                                        cand.face.angleCategory,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(
                                            "${(cand.similarity * 100).roundToInt()}% match",
                                            fontSize = 10.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Text(
                                            "Edit",
                                            fontSize = 11.sp,
                                            color = SapphireLight,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .clickable {
                                                    showAutoCollectorSheet = false
                                                    onOpenCutoutStudio(
                                                        cand.item,
                                                        cand.face,
                                                        selectedProfile.id,
                                                        cand.face.angleCategory
                                                    )
                                                }
                                                .padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                Button(
                    onClick = {
                        val chosen = collectorCandidates.filter {
                            selectedCandidateKeys.contains("${it.item.id}_${it.face.id}")
                        }
                        if (chosen.isEmpty() || isBatchSaving) return@Button
                        isBatchSaving = true
                        scope.launch {
                            onBatchSaveUniqueAngles(selectedProfile.id, chosen)
                            isBatchSaving = false
                            showAutoCollectorSheet = false
                        }
                    },
                    enabled = selectedCandidateKeys.isNotEmpty() && !isBatchSaving,
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    if (isBatchSaving) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Saving Masks...", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    } else {
                        Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(17.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            "Save ${selectedCandidateKeys.size} Unique Angle Mask(s)",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }
    }

    if (showNewProfileDialog) {
        AlertDialog(
            onDismissRequest = { showNewProfileDialog = false },
            title = { Text("New Person Profile") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = newName,
                        onValueChange = { newName = it },
                        label = { Text("Person Name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = newNotes,
                        onValueChange = { newNotes = it },
                        label = { Text("Notes (Optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (newName.isNotBlank()) {
                            onCreateProfile(newName, newNotes)
                            newName = ""
                            newNotes = ""
                            showNewProfileDialog = false
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue)
                ) { Text("Create") }
            },
            dismissButton = {
                TextButton(onClick = { showNewProfileDialog = false }) { Text("Cancel") }
            }
        )
    }

    if (showRenameDialog && selectedProfile != null) {
        AlertDialog(
            onDismissRequest = { showRenameDialog = false },
            title = { Text("Rename Profile") },
            text = {
                OutlinedTextField(
                    value = renameDraft,
                    onValueChange = { renameDraft = it },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (renameDraft.isNotBlank()) {
                            onRenameProfile(selectedProfile.id, renameDraft)
                            showRenameDialog = false
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue)
                ) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { showRenameDialog = false }) { Text("Cancel") }
            }
        )
    }
}
