package com.kromavault.gallery.ui.screens

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.MovieCreation
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.media3.common.MediaItem as ExoMediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.kromavault.gallery.data.FilterPresetId
import com.kromavault.gallery.data.ImageFilterEngine
import com.kromavault.gallery.data.MediaExportHelper
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.data.ReelAspectRatio
import com.kromavault.gallery.data.ReelClip
import com.kromavault.gallery.data.ReelExportConfig
import com.kromavault.gallery.data.ReelTransitionStyle
import com.kromavault.gallery.data.ReelVideoExporter
import com.kromavault.gallery.ui.components.KromaImageLoader
import com.kromavault.gallery.ui.components.MediaThumbnailView
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale
import java.util.UUID

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReelStudioScreen(
    initialClipsMedia: List<MediaItem>,
    allVisualMedia: List<MediaItem>,
    audioTracks: List<MediaItem>,
    onPickBestShots: suspend (Int) -> List<MediaItem>,
    onClose: () -> Unit,
    onExportSaved: () -> Unit,
    onNotify: (String) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    BackHandler { onClose() }

    val clips = remember {
        mutableStateListOf<ReelClip>().apply {
            initialClipsMedia
                .filter { it.kind == MediaKind.PHOTO || it.kind == MediaKind.VIDEO }
                .take(15)
                .forEach { m -> add(ReelClip(id = UUID.randomUUID().toString(), media = m, durationSec = 2.5f)) }
        }
    }

    var selectedClipIdx by remember { mutableIntStateOf(0) }
    var aspectRatio by remember { mutableStateOf(ReelAspectRatio.PORTRAIT_9_16) }
    var filterPreset by remember { mutableStateOf(FilterPresetId.VIVID) }
    var filterIntensity by remember { mutableFloatStateOf(0.85f) }
    var transitionStyle by remember { mutableStateOf(ReelTransitionStyle.KEN_BURNS_FADE) }
    var cinemaBars by remember { mutableStateOf(false) }
    var warmGlow by remember { mutableStateOf(false) }
    var titleCaption by remember { mutableStateOf("Best Shots") }
    var selectedAudio by remember { mutableStateOf<MediaItem?>(null) }

    var previewPlaying by remember { mutableStateOf(true) }
    var previewIndex by remember { mutableIntStateOf(0) }

    var showAddClipsSheet by remember { mutableStateOf(false) }
    var showAudioSheet by remember { mutableStateOf(false) }

    var exporting by remember { mutableStateOf(false) }
    var exportProgress by remember { mutableFloatStateOf(0f) }
    var exportedFile by remember { mutableStateOf<File?>(null) }

    val previewMusic = remember(context) {
        ExoPlayer.Builder(context).build().apply { repeatMode = Player.REPEAT_MODE_ALL }
    }
    DisposableEffect(Unit) {
        onDispose { previewMusic.release() }
    }

    LaunchedEffect(selectedAudio?.id, previewPlaying, exporting) {
        val track = selectedAudio
        if (track != null && previewPlaying && !exporting) {
            if (previewMusic.currentMediaItem?.localConfiguration?.uri.toString() != track.uriString) {
                previewMusic.setMediaItem(ExoMediaItem.fromUri(Uri.parse(track.uriString)))
                previewMusic.prepare()
            }
            previewMusic.playWhenReady = true
        } else {
            previewMusic.pause()
        }
    }

    LaunchedEffect(previewPlaying, clips.size) {
        if (!previewPlaying || clips.isEmpty()) return@LaunchedEffect
        while (true) {
            val idx = previewIndex.coerceIn(0, clips.lastIndex)
            val durMs = (clips[idx].durationSec * 1000f).toLong().coerceAtLeast(800L)
            delay(durMs)
            previewIndex = (idx + 1) % clips.size.coerceAtLeast(1)
        }
    }

    val totalSec = clips.sumOf { it.durationSec.toDouble() }.toFloat()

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
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = Color.White)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text("Best Shots Reel Studio", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text(
                        "${clips.size} clips · ${String.format(Locale.US, "%.1f", totalSec)}s · ${aspectRatio.label}",
                        fontSize = 11.sp,
                        color = Color(0xFF9CA3AF)
                    )
                }
                Surface(
                    shape = CircleShape,
                    color = SapphireBlue.copy(alpha = 0.2f),
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable {
                            scope.launch {
                                val best = onPickBestShots(8)
                                if (best.isNotEmpty()) {
                                    clips.clear()
                                    best.forEach { m ->
                                        clips.add(ReelClip(id = UUID.randomUUID().toString(), media = m, durationSec = 2.5f))
                                    }
                                    previewIndex = 0
                                    selectedClipIdx = 0
                                    onNotify("Picked ${best.size} Best Shots!")
                                }
                            }
                        }
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Auto Pick", color = SapphireLight, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            // Live Aspect-Ratio Stage Preview
            BoxWithConstraints(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(0.95f)
                    .padding(horizontal = 20.dp, vertical = 4.dp),
                contentAlignment = Alignment.Center
            ) {
                val ratio = aspectRatio.width.toFloat() / aspectRatio.height.toFloat()
                val boxRatio = if (maxHeight > 0.dp) maxWidth / maxHeight else 1f
                val previewModifier = if (ratio < boxRatio) {
                    Modifier.height(maxHeight).aspectRatio(ratio)
                } else {
                    Modifier.width(maxWidth).aspectRatio(ratio)
                }
                Box(
                    modifier = previewModifier
                        .clip(RoundedCornerShape(18.dp))
                        .background(Color.Black)
                        .clickable { previewPlaying = !previewPlaying },
                    contentAlignment = Alignment.Center
                ) {
                    val activeClip = clips.getOrNull(previewIndex.coerceIn(0, (clips.size - 1).coerceAtLeast(0)))
                    if (activeClip != null) {
                        val presetEdits = remember(filterPreset, filterIntensity) {
                            ImageFilterEngine.presetDefaults(filterPreset)
                        }
                        val colorFilter = remember(presetEdits, filterIntensity) {
                            if (filterPreset == FilterPresetId.ORIGINAL || filterIntensity <= 0.01f) null
                            else ColorFilter.colorMatrix(ImageFilterEngine.buildComposeColorMatrix(presetEdits, filterIntensity))
                        }
                        val req = remember(activeClip.media.uriString) {
                            ImageRequest.Builder(context).data(Uri.parse(activeClip.media.uriString)).build()
                        }
                        AsyncImage(
                            model = req,
                            imageLoader = KromaImageLoader.get(context),
                            contentDescription = activeClip.media.title,
                            contentScale = ContentScale.Crop,
                            colorFilter = colorFilter,
                            modifier = Modifier.fillMaxSize()
                        )
                    } else {
                        Text("Add photos or videos below", color = Color.Gray, fontSize = 13.sp)
                    }

                    if (warmGlow) {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(
                                    Brush.linearGradient(
                                        listOf(Color(0x3DF59E0B), Color.Transparent, Color(0x28EC4899))
                                    )
                                )
                        )
                    }

                    if (cinemaBars) {
                        Box(modifier = Modifier.fillMaxWidth().height(22.dp).background(Color.Black).align(Alignment.TopCenter))
                        Box(modifier = Modifier.fillMaxWidth().height(22.dp).background(Color.Black).align(Alignment.BottomCenter))
                    }

                    if (titleCaption.isNotBlank() && previewIndex == 0) {
                        Text(
                            text = titleCaption,
                            color = Color.White,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .padding(bottom = if (cinemaBars) 30.dp else 18.dp)
                        )
                    }

                    Surface(
                        shape = CircleShape,
                        color = Color.Black.copy(alpha = 0.55f),
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp)
                    ) {
                        Icon(
                            if (previewPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.padding(6.dp).size(16.dp)
                        )
                    }
                }
            }

            // Scrollable Studio Editor Controls
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1.1f)
                    .background(Color(0xFF10131B), RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Timeline Strip
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Timeline Clips (${clips.size})", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        val activeIdx = selectedClipIdx.coerceIn(0, (clips.size - 1).coerceAtLeast(0))
                        if (clips.size > 1) {
                            IconButton(
                                onClick = {
                                    if (activeIdx > 0) {
                                        val item = clips.removeAt(activeIdx)
                                        clips.add(activeIdx - 1, item)
                                        selectedClipIdx = activeIdx - 1
                                    }
                                },
                                modifier = Modifier.size(30.dp)
                            ) {
                                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = "Move left", tint = Color.White)
                            }
                            IconButton(
                                onClick = {
                                    if (activeIdx < clips.lastIndex) {
                                        val item = clips.removeAt(activeIdx)
                                        clips.add(activeIdx + 1, item)
                                        selectedClipIdx = activeIdx + 1
                                    }
                                },
                                modifier = Modifier.size(30.dp)
                            ) {
                                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = "Move right", tint = Color.White)
                            }
                        }
                        Surface(
                            shape = CircleShape,
                            color = SapphireBlue,
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { showAddClipsSheet = true }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(3.dp))
                                Text("Add", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(vertical = 2.dp)
                ) {
                    itemsIndexed(clips, key = { _, c -> c.id }) { idx, clip ->
                        val isSel = idx == selectedClipIdx
                        Box(
                            modifier = Modifier
                                .width(66.dp)
                                .height(74.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .then(
                                    if (isSel) Modifier.border(2.dp, SapphireLight, RoundedCornerShape(10.dp))
                                    else Modifier
                                )
                                .clickable {
                                    selectedClipIdx = idx
                                    previewIndex = idx
                                }
                        ) {
                            MediaThumbnailView(item = clip.media, showBadges = false, modifier = Modifier.fillMaxSize())
                            Surface(
                                color = Color.Black.copy(alpha = 0.72f),
                                shape = CircleShape,
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(3.dp)
                                    .size(18.dp)
                                    .clickable {
                                        clips.removeAt(idx)
                                        if (selectedClipIdx >= clips.size) selectedClipIdx = (clips.size - 1).coerceAtLeast(0)
                                    }
                            ) {
                                Icon(Icons.Rounded.Close, contentDescription = "Remove", tint = Color.White, modifier = Modifier.padding(3.dp))
                            }
                            Surface(
                                color = Color.Black.copy(alpha = 0.72f),
                                shape = RoundedCornerShape(6.dp),
                                modifier = Modifier
                                    .align(Alignment.BottomStart)
                                    .padding(3.dp)
                                    .clickable {
                                        val nextDur = when (clip.durationSec) {
                                            1.5f -> 2.5f
                                            2.5f -> 3.5f
                                            else -> 1.5f
                                        }
                                        clips[idx] = clip.copy(durationSec = nextDur)
                                    }
                            ) {
                                Text(
                                    "${clip.durationSec}s",
                                    color = Color.White,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                                )
                            }
                        }
                    }
                }

                // Filters
                Text("Color Filter & Look", fontSize = 12.sp, color = Color(0xFFD1D5DB))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(FilterPresetId.entries) { preset ->
                        val active = filterPreset == preset
                        Surface(
                            shape = CircleShape,
                            color = if (active) SapphireBlue else Color(0xFF1D2230),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { filterPreset = preset }
                        ) {
                            Text(
                                preset.label,
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                            )
                        }
                    }
                }

                if (filterPreset != FilterPresetId.ORIGINAL) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Intensity", fontSize = 11.sp, color = Color(0xFF9CA3AF), modifier = Modifier.width(62.dp))
                        Slider(
                            value = filterIntensity,
                            onValueChange = { filterIntensity = it },
                            valueRange = 0.1f..1f,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }

                // Transitions & Effects
                Text("Transition & Effects", fontSize = 12.sp, color = Color(0xFFD1D5DB))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(ReelTransitionStyle.entries) { tr ->
                        val active = transitionStyle == tr
                        Surface(
                            shape = CircleShape,
                            color = if (active) Color.White else Color(0xFF1D2230),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { transitionStyle = tr }
                        ) {
                            Text(
                                tr.label,
                                color = if (active) Color.Black else Color(0xFFD1D5DB),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp)
                            )
                        }
                    }
                }

                // Aspect Ratio + Cinema + Warm Glow + Soundtrack
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(ReelAspectRatio.entries) { ar ->
                        val active = aspectRatio == ar
                        Surface(
                            shape = CircleShape,
                            color = if (active) SapphireBlue else Color(0xFF1D2230),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { aspectRatio = ar }
                        ) {
                            Text(ar.label, color = Color.White, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp))
                        }
                    }
                    item {
                        Surface(
                            shape = CircleShape,
                            color = if (cinemaBars) SapphireBlue else Color(0xFF1D2230),
                            modifier = Modifier.clip(CircleShape).clickable { cinemaBars = !cinemaBars }
                        ) {
                            Text("Cinema Bars", color = Color.White, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp))
                        }
                    }
                    item {
                        Surface(
                            shape = CircleShape,
                            color = if (warmGlow) SapphireBlue else Color(0xFF1D2230),
                            modifier = Modifier.clip(CircleShape).clickable { warmGlow = !warmGlow }
                        ) {
                            Text("Warm Glow", color = Color.White, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp))
                        }
                    }
                }

                // Title & Music
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = titleCaption,
                        onValueChange = { titleCaption = it },
                        label = { Text("Intro Title", fontSize = 11.sp) },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedButton(
                        onClick = { showAudioSheet = true },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.height(54.dp)
                    ) {
                        Icon(Icons.Rounded.MusicNote, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(
                            selectedAudio?.title?.take(10) ?: "Music",
                            fontSize = 12.sp,
                            maxLines = 1
                        )
                    }
                }

                // Export / Progress / Result
                if (exporting) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        LinearProgressIndicator(
                            progress = { exportProgress },
                            color = SapphireLight,
                            modifier = Modifier.fillMaxWidth().height(7.dp).clip(CircleShape)
                        )
                        Text(
                            "Rendering hardware H.264 MP4... ${(exportProgress * 100).toInt()}%",
                            fontSize = 12.sp,
                            color = SapphireLight
                        )
                    }
                } else if (exportedFile != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = {
                                MediaExportHelper.shareSingleFile(
                                    context,
                                    exportedFile!!,
                                    "video/mp4",
                                    "Share Short Video"
                                )
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Share MP4", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                        OutlinedButton(
                            onClick = { exportedFile = null },
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Text("Edit More", fontSize = 13.sp)
                        }
                    }
                } else {
                    Button(
                        enabled = clips.isNotEmpty(),
                        onClick = {
                            exporting = true
                            exportProgress = 0f
                            exportedFile = null
                            val cfg = ReelExportConfig(
                                clips = clips.toList(),
                                aspectRatio = aspectRatio,
                                filterPreset = filterPreset,
                                filterIntensity = filterIntensity,
                                transitionStyle = transitionStyle,
                                cinemaBars = cinemaBars,
                                warmGlow = warmGlow,
                                titleCaption = titleCaption,
                                audioTrack = selectedAudio
                            )
                            scope.launch {
                                val outFile = withContext(Dispatchers.Default) {
                                    ReelVideoExporter.exportReelMp4(context, cfg) { pct ->
                                        exportProgress = pct
                                    }
                                }
                                exporting = false
                                if (outFile != null && outFile.exists()) {
                                    withContext(Dispatchers.IO) {
                                        MediaExportHelper.saveVideoFileToGallery(
                                            context,
                                            outFile,
                                            outFile.nameWithoutExtension
                                        )
                                    }
                                    exportedFile = outFile
                                    onExportSaved()
                                    onNotify("Saved MP4 Reel to Movies/SmritiNilay & Gallery!")
                                } else {
                                    onNotify("Could not export MP4 on this device")
                                }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth().height(48.dp)
                    ) {
                        Icon(Icons.Rounded.MovieCreation, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Create & Save Short Video (.mp4)", fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }

    if (showAddClipsSheet) {
        val visualPool = remember(allVisualMedia) {
            allVisualMedia.filter { !it.isVaulted && (it.kind == MediaKind.PHOTO || it.kind == MediaKind.VIDEO) }
        }
        ModalBottomSheet(
            onDismissRequest = { showAddClipsSheet = false },
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 18.dp)
            ) {
                Text("Add Photos or Videos to Reel", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(10.dp))
                LazyVerticalGrid(
                    columns = GridCells.Fixed(3),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp)
                ) {
                    items(visualPool, key = { it.id }) { m ->
                        val added = clips.any { it.media.id == m.id }
                        Box(
                            modifier = Modifier
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .clickable {
                                    clips.add(ReelClip(id = UUID.randomUUID().toString(), media = m, durationSec = 2.5f))
                                    showAddClipsSheet = false
                                }
                        ) {
                            MediaThumbnailView(item = m, modifier = Modifier.fillMaxSize())
                            if (added) {
                                Icon(
                                    Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = SapphireLight,
                                    modifier = Modifier.align(Alignment.TopStart).padding(4.dp).size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAudioSheet) {
        ModalBottomSheet(
            onDismissRequest = { showAudioSheet = false },
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 18.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("Select Soundtrack (AAC/MP4 best for MP4 mix)", fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .clickable {
                            selectedAudio = null
                            showAudioSheet = false
                        }
                ) {
                    Text("No Soundtrack", fontSize = 14.sp, modifier = Modifier.padding(14.dp))
                }
                audioTracks.take(20).forEach { track ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (selectedAudio?.id == track.id) SapphireBlue.copy(alpha = 0.18f) else MaterialTheme.colorScheme.surfaceVariant,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable {
                                selectedAudio = track
                                showAudioSheet = false
                            }
                    ) {
                        Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.MusicNote, contentDescription = null, tint = SapphireLight)
                            Spacer(Modifier.width(10.dp))
                            Text(track.title, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
}
