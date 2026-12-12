package com.kromavault.gallery.ui.screens

import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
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
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Face
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import com.kromavault.gallery.data.FaceProfile
import com.kromavault.gallery.data.MediaExportHelper
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.data.ViewLayoutMode
import com.kromavault.gallery.ui.components.MediaThumbnailView
import com.kromavault.gallery.ui.components.SectionGroupCard
import com.kromavault.gallery.ui.components.SheetMenuRow
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.launch
import java.io.File

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FacesScreen(
    profiles: List<FaceProfile>,
    angles: List<FaceAngleRecord>,
    media: List<MediaItem>,
    darkMode: Boolean,
    initialPickedPhotoForMask: MediaItem? = null,
    onConsumeInitialPickedPhoto: () -> Unit = {},
    onToggleDarkMode: () -> Unit,
    onCreateProfile: (String, String) -> Unit,
    onRenameProfile: (String, String) -> Unit,
    onDeleteProfile: (String) -> Unit,
    onDeleteAngle: (String) -> Unit,
    onDetectFaces: suspend (MediaItem) -> List<DetectedFaceData>,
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
    var showMenuSheet by remember { mutableStateOf(false) }

    var newName by remember { mutableStateOf("") }
    var newNotes by remember { mutableStateOf("") }
    var renameDraft by remember { mutableStateOf("") }

    // Selected-Face Picker Modal state
    var showFacePickerSheet by remember { mutableStateOf(false) }
    var pickerTargetProfileId by remember { mutableStateOf<String?>(null) }
    var pickerPhoto by remember { mutableStateOf<MediaItem?>(null) }
    var pickerFaces by remember { mutableStateOf<List<DetectedFaceData>>(emptyList()) }
    var detectingFaces by remember { mutableStateOf(false) }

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

    val selectedProfile = remember(profiles, selectedProfileId) {
        profiles.find { it.id == selectedProfileId }
    }

    BackHandler(enabled = selectedProfile != null) {
        selectedProfileId = null
    }

    Column(modifier = Modifier.fillMaxSize()) {
        if (selectedProfile != null) {
            val profileAngles = remember(angles, selectedProfile.id) {
                angles.filter { it.profileId == selectedProfile.id }
            }

            // Profile Detail Top Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = { selectedProfileId = null }) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(selectedProfile.name, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        "${profileAngles.size} face mask cutout(s)",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Button(
                    onClick = {
                        pickerTargetProfileId = selectedProfile.id
                        pickerPhoto = null
                        pickerFaces = emptyList()
                        showFacePickerSheet = true
                    },
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                ) {
                    Icon(Icons.Rounded.Face, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Add Mask", fontSize = 12.sp)
                }
                IconButton(onClick = {
                    renameDraft = selectedProfile.name
                    showRenameDialog = true
                }) {
                    Icon(Icons.Rounded.Edit, contentDescription = "Rename")
                }
                IconButton(onClick = {
                    MediaExportHelper.exportFaceAnglesZip(
                        context,
                        listOf(selectedProfile),
                        profileAngles,
                        "${MediaExportHelper.sanitizeFileName(selectedProfile.name)}_masks.zip"
                    )
                }) {
                    Icon(Icons.Rounded.Archive, contentDescription = "Export ZIP")
                }
            }

            if (profileAngles.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.Rounded.Face, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(44.dp))
                        Spacer(Modifier.height(10.dp))
                        Text("No face masks saved yet", fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Tap \"Add Mask\" to pick a photo and select a face.",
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
                                        Text(rec.angleCategory, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                        Text("Edge ${rec.hardnessPercent}%", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                        "${profiles.size} people · ${angles.size} cutouts",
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
                IconButton(onClick = { showMenuSheet = true }) {
                    Icon(Icons.Rounded.MoreVert, contentDescription = "Menu")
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
                                "Pick any photo from your gallery, choose the exact face detected on-device by ML Kit, and save transparent face mask PNG cutouts.",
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
                                    Text("${profAngles.size} cutouts", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                                        Text("${profAngles.size} masks", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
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

    // Selected-Face Picker Sheet
    if (showFacePickerSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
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
                        "Tap any photo to scan faces on-device with ML Kit.",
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
                            // Draw bounding boxes overlay + clickable list below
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
                                        Text(
                                            "Face #${idx + 1} · ${face.angleCategory}",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Text("Open Cutout →", fontSize = 12.sp, color = SapphireLight, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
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

    if (showMenuSheet) {
        ModalBottomSheet(
            onDismissRequest = { showMenuSheet = false },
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
                        icon = Icons.Rounded.Face,
                        label = "Make Face Mask",
                        iconTint = SapphireLight,
                        enabled = availablePhotos.isNotEmpty(),
                        onClick = {
                            showMenuSheet = false
                            pickerTargetProfileId = null
                            pickerPhoto = null
                            pickerFaces = emptyList()
                            showFacePickerSheet = true
                        }
                    )
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                    SheetMenuRow(
                        icon = Icons.Rounded.PersonAdd,
                        label = "New Person Profile",
                        onClick = {
                            showMenuSheet = false
                            showNewProfileDialog = true
                        }
                    )
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                    SheetMenuRow(
                        icon = Icons.Rounded.Archive,
                        label = "Backup All Cutouts (.zip)",
                        enabled = angles.isNotEmpty(),
                        onClick = {
                            showMenuSheet = false
                            MediaExportHelper.exportFaceAnglesZip(
                                context,
                                profiles,
                                angles,
                                "KromaVault_Faces_${System.currentTimeMillis()}.zip"
                            )
                        }
                    )
                }
                SectionGroupCard {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onToggleDarkMode() }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = if (darkMode) Icons.Rounded.DarkMode else Icons.Rounded.LightMode,
                            contentDescription = null,
                            tint = if (darkMode) SapphireLight else Color(0xFFF59E0B),
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(Modifier.width(14.dp))
                        Text("Dark Theme", fontSize = 15.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                        Switch(checked = darkMode, onCheckedChange = { onToggleDarkMode() })
                    }
                }
            }
        }
    }
}
