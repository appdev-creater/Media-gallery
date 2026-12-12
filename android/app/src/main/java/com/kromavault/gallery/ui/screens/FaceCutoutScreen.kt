package com.kromavault.gallery.ui.screens

import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Brush
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Clear
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Face
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kromavault.gallery.data.BrushStroke
import com.kromavault.gallery.data.DetectedFaceData
import com.kromavault.gallery.data.FaceAngleRecord
import com.kromavault.gallery.data.FaceDetectorNative
import com.kromavault.gallery.data.FaceProfile
import com.kromavault.gallery.data.ImageFilterEngine
import com.kromavault.gallery.data.MediaExportHelper
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.NormalizedRect
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val ANGLE_PRESET_TAGS = listOf(
    "Front",
    "3/4 Left",
    "3/4 Right",
    "Profile Left",
    "Profile Right",
    "High",
    "Low",
    "Tilt"
)

@Composable
fun FaceCutoutScreen(
    mediaItem: MediaItem,
    selectedFace: DetectedFaceData,
    profiles: List<FaceProfile>,
    existingAngles: List<FaceAngleRecord> = emptyList(),
    initialProfileId: String?,
    initialAngleCategory: String?,
    onClose: () -> Unit,
    onCreateProfileQuick: (String) -> Unit,
    onSaveCutoutToProfile: (
        profileId: String,
        sourceMediaId: String,
        angleCategory: String,
        cutoutBitmap: Bitmap,
        hardnessPercent: Int,
        yawDeg: Int,
        pitchDeg: Int,
        rollDeg: Int,
        faceSignature: List<Float>,
        replaceExistingId: String?
    ) -> Unit,
    onNotify: (String) -> Unit
) {
    val context = LocalContext.current
    BackHandler { onClose() }

    var includeHeadAndHair by remember { mutableStateOf(true) }
    var hardnessPercent by remember { mutableFloatStateOf(86f) }
    var angleCategory by remember { mutableStateOf(initialAngleCategory ?: selectedFace.angleCategory) }
    var targetProfileId by remember { mutableStateOf(initialProfileId ?: profiles.firstOrNull()?.id) }

    var isEraseMode by remember { mutableStateOf(false) }
    var brushSizeFrac by remember { mutableFloatStateOf(0.08f) }
    val strokes = remember { mutableStateListOf<BrushStroke>() }
    var strokeVersion by remember { mutableStateOf(0) }

    var croppedBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var cropRect by remember { mutableStateOf<NormalizedRect?>(null) }
    var previewCutout by remember { mutableStateOf<Bitmap?>(null) }
    var loadingCrop by remember { mutableStateOf(true) }

    LaunchedEffect(profiles.size) {
        if (targetProfileId == null && profiles.isNotEmpty()) {
            targetProfileId = profiles.first().id
        }
    }

    val duplicateAngle = remember(
        existingAngles,
        targetProfileId,
        selectedFace.yawDeg,
        selectedFace.pitchDeg,
        selectedFace.rollDeg
    ) {
        val pid = targetProfileId ?: return@remember null
        FaceDetectorNative.findDuplicateAngle(
            existing = existingAngles.filter { it.profileId == pid },
            yawDeg = selectedFace.yawDeg,
            pitchDeg = selectedFace.pitchDeg,
            rollDeg = selectedFace.rollDeg
        )
    }

    LaunchedEffect(mediaItem.id, selectedFace.id, includeHeadAndHair) {
        loadingCrop = true
        val pair = withContext(Dispatchers.IO) {
            val full = ImageFilterEngine.loadDecodedBitmap(context, mediaItem.uriString, 1600)
                ?: return@withContext null
            val res = FaceDetectorNative.cropAroundFace(full, selectedFace, includeHeadAndHair)
            full.recycle()
            res
        }
        croppedBitmap?.recycle()
        croppedBitmap = pair?.first
        cropRect = pair?.second
        strokes.clear()
        strokeVersion++
        loadingCrop = false
    }

    LaunchedEffect(croppedBitmap, cropRect, hardnessPercent, strokeVersion, includeHeadAndHair) {
        val src = croppedBitmap ?: return@LaunchedEffect
        val rect = cropRect ?: return@LaunchedEffect
        val rendered = withContext(Dispatchers.Default) {
            FaceDetectorNative.generateFaceCutoutBitmap(
                croppedSource = src,
                cropNormRect = rect,
                face = selectedFace,
                includeHeadAndHair = includeHeadAndHair,
                featherPercent = hardnessPercent.toInt(),
                strokes = strokes.toList()
            )
        }
        previewCutout = rendered
    }

    DisposableEffect(Unit) {
        onDispose {
            croppedBitmap?.recycle()
        }
    }

    Surface(
        color = Color(0xFF07080B),
        contentColor = Color.White,
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Top Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = Color.White)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text("Face Mask Studio", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text(
                        "Yaw ${selectedFace.yawDeg}° · Pitch ${selectedFace.pitchDeg}° · Roll ${selectedFace.rollDeg}°",
                        fontSize = 11.sp,
                        color = Color(0xFF9CA3AF)
                    )
                }
                IconButton(
                    onClick = {
                        if (strokes.isNotEmpty()) {
                            strokes.removeAt(strokes.lastIndex)
                            strokeVersion++
                        }
                    },
                    enabled = strokes.isNotEmpty()
                ) {
                    Icon(
                        Icons.Rounded.Refresh,
                        contentDescription = "Undo brush",
                        tint = if (strokes.isNotEmpty()) Color.White else Color(0xFF4B5563)
                    )
                }
            }

            // Checkerboard Transparent Preview + Live Brush Canvas
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center
            ) {
                if (loadingCrop || previewCutout == null) {
                    CircularProgressIndicator(color = SapphireBlue)
                } else {
                    val bmp = previewCutout!!
                    var boxSize by remember { mutableStateOf(IntSize(1, 1)) }
                    var activePoints by remember { mutableStateOf<List<Pair<Float, Float>>>(emptyList()) }

                    Box(
                        modifier = Modifier
                            .aspectRatio(bmp.width.toFloat().coerceAtLeast(1f) / bmp.height.toFloat().coerceAtLeast(1f))
                            .clip(RoundedCornerShape(20.dp))
                            .onSizeChanged { boxSize = it }
                            .pointerInput(isEraseMode, brushSizeFrac, boxSize) {
                                detectDragGestures(
                                    onDragStart = { offset ->
                                        val nx = (offset.x / boxSize.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                                        val ny = (offset.y / boxSize.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                                        activePoints = listOf(nx to ny)
                                    },
                                    onDrag = { change, _ ->
                                        change.consume()
                                        val nx = (change.position.x / boxSize.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                                        val ny = (change.position.y / boxSize.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                                        activePoints = activePoints + (nx to ny)
                                    },
                                    onDragEnd = {
                                        if (activePoints.isNotEmpty()) {
                                            strokes.add(
                                                BrushStroke(
                                                    points = activePoints,
                                                    isErase = isEraseMode,
                                                    radiusFraction = brushSizeFrac
                                                )
                                            )
                                            strokeVersion++
                                        }
                                        activePoints = emptyList()
                                    },
                                    onDragCancel = { activePoints = emptyList() }
                                )
                            }
                    ) {
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            val cell = 24f
                            val cols = (size.width / cell).toInt() + 1
                            val rows = (size.height / cell).toInt() + 1
                            for (r in 0 until rows) {
                                for (c in 0 until cols) {
                                    val light = (r + c) % 2 == 0
                                    drawRect(
                                        color = if (light) Color(0xFF1F2430) else Color(0xFF151821),
                                        topLeft = Offset(c * cell, r * cell),
                                        size = androidx.compose.ui.geometry.Size(cell, cell)
                                    )
                                }
                            }
                        }

                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = "Face mask preview",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxSize()
                        )

                        if (activePoints.isNotEmpty()) {
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                val color = if (isEraseMode) Color(0x88F43F5E) else Color(0x8860A5FA)
                                val radius = brushSizeFrac * minOf(size.width, size.height) * 0.5f
                                activePoints.forEach { (fx, fy) ->
                                    drawCircle(
                                        color = color,
                                        radius = radius,
                                        center = Offset(fx * size.width, fy * size.height)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Bottom Controls Scrollable Panel
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFF10131B), RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(11.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TogglePill(
                        label = "Full Head + Hair",
                        selected = includeHeadAndHair,
                        onClick = { includeHeadAndHair = true },
                        modifier = Modifier.weight(1f)
                    )
                    TogglePill(
                        label = "Face Only",
                        selected = !includeHeadAndHair,
                        onClick = { includeHeadAndHair = false },
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (!isEraseMode) SapphireBlue else Color(0xFF1D2230),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { isEraseMode = false }
                    ) {
                        Row(
                            modifier = Modifier.padding(vertical = 9.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Rounded.Brush, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Keep Brush", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (isEraseMode) Color(0xFFE11D48) else Color(0xFF1D2230),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { isEraseMode = true }
                    ) {
                        Row(
                            modifier = Modifier.padding(vertical = 9.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Rounded.Clear, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Eraser", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }

                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("Edge Hardness", fontSize = 12.sp, color = Color(0xFFD1D5DB))
                        Text("${hardnessPercent.toInt()}%", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Slider(
                        value = hardnessPercent,
                        onValueChange = { hardnessPercent = it },
                        valueRange = 20f..100f
                    )
                }

                // Unlimited Angle Label + Quick Tags
                OutlinedTextField(
                    value = angleCategory,
                    onValueChange = { angleCategory = it },
                    label = { Text("Angle Label (unlimited unique angles)", fontSize = 11.sp) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(vertical = 2.dp)
                ) {
                    item {
                        val isExact = angleCategory == selectedFace.angleCategory
                        Surface(
                            shape = CircleShape,
                            color = if (isExact) Color.White else Color(0xFF1D2230),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { angleCategory = selectedFace.angleCategory }
                        ) {
                            Text(
                                text = "Auto (${selectedFace.angleCategory})",
                                color = if (isExact) Color.Black else Color(0xFFD1D5DB),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                            )
                        }
                    }
                    items(ANGLE_PRESET_TAGS) { tag ->
                        val tagged = "$tag (${selectedFace.yawDeg}°/${selectedFace.pitchDeg}°)"
                        val active = angleCategory == tagged
                        Surface(
                            shape = CircleShape,
                            color = if (active) Color.White else Color(0xFF1D2230),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { angleCategory = tagged }
                        ) {
                            Text(
                                text = tag,
                                color = if (active) Color.Black else Color(0xFFD1D5DB),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                            )
                        }
                    }
                }

                // Target Profile Chips
                if (profiles.isEmpty()) {
                    OutlinedButton(
                        onClick = { onCreateProfileQuick("Person 1") },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Rounded.Face, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Create \"Person 1\" Profile", fontSize = 12.sp)
                    }
                } else {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(profiles, key = { it.id }) { prof ->
                            val sel = targetProfileId == prof.id
                            Surface(
                                shape = CircleShape,
                                color = if (sel) SapphireBlue else Color(0xFF1D2230),
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .clickable { targetProfileId = prof.id }
                            ) {
                                Text(
                                    text = prof.name,
                                    color = Color.White,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = 13.dp, vertical = 7.dp)
                                )
                            }
                        }
                    }
                }

                // Non-duplicate angle protection notice
                if (targetProfileId != null) {
                    val isDup = duplicateAngle != null
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (isDup) Color(0x2AF59E0B) else Color(0x2410B981),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = if (isDup) Icons.Rounded.Info else Icons.Rounded.Check,
                                contentDescription = null,
                                tint = if (isDup) Color(0xFFFBBF24) else Color(0xFF34D399),
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = if (duplicateAngle != null) {
                                    "Matches saved angle (${duplicateAngle.angleCategory}) — saving will replace it (no duplicate)"
                                } else {
                                    "New unique angle (${selectedFace.yawDeg}° / ${selectedFace.pitchDeg}°) ready to add"
                                },
                                fontSize = 11.sp,
                                color = if (isDup) Color(0xFFFDE68A) else Color(0xFFA7F3D0)
                            )
                        }
                    }
                }

                // Save / Export PNG Actions
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            val bmp = previewCutout ?: return@OutlinedButton
                            MediaExportHelper.saveBitmapToDownloads(
                                context,
                                bmp,
                                "face_mask_${System.currentTimeMillis()}",
                                isPng = true
                            )
                        },
                        enabled = previewCutout != null,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Export PNG", fontSize = 13.sp)
                    }

                    Button(
                        onClick = {
                            val bmp = previewCutout ?: return@Button
                            val pid = targetProfileId
                            if (pid == null) {
                                onNotify("Create or select a person profile first")
                                return@Button
                            }
                            onSaveCutoutToProfile(
                                pid,
                                mediaItem.id,
                                angleCategory.ifBlank { selectedFace.angleCategory },
                                bmp,
                                hardnessPercent.toInt(),
                                selectedFace.yawDeg,
                                selectedFace.pitchDeg,
                                selectedFace.rollDeg,
                                selectedFace.signature,
                                duplicateAngle?.id
                            )
                            onClose()
                        },
                        enabled = previewCutout != null && targetProfileId != null,
                        colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1.35f)
                    ) {
                        Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            if (duplicateAngle != null) "Replace Angle Mask" else "Save Unique Mask",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TogglePill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (selected) SapphireBlue else Color(0xFF1D2230),
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.padding(vertical = 9.dp)
        ) {
            Text(
                text = label,
                color = Color.White,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}
