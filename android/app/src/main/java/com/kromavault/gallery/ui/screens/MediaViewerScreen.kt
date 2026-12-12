package com.kromavault.gallery.ui.screens

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Face
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Wallpaper
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem as ExoMediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.kromavault.gallery.data.ImageFilterEngine
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.ui.components.KromaImageLoader
import com.kromavault.gallery.ui.components.MediaThumbnailView
import com.kromavault.gallery.ui.components.formatBytes
import com.kromavault.gallery.ui.components.formatDateShort
import com.kromavault.gallery.ui.components.formatDuration
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun MediaViewerScreen(
    items: List<MediaItem>,
    initialItemId: String,
    onClose: () -> Unit,
    onOpenEditor: (MediaItem) -> Unit,
    onMakeFaceMask: (MediaItem) -> Unit,
    onToggleFavorite: (String) -> Unit,
    onToggleVault: (String, Boolean) -> Unit,
    onRenameItem: (String, String) -> Unit,
    onSetAsWallpaper: (MediaItem) -> Unit,
    onShareItem: (MediaItem) -> Unit,
    onDeleteItem: (MediaItem) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val startIdx = remember(initialItemId, items.size) {
        items.indexOfFirst { it.id == initialItemId }.coerceAtLeast(0)
    }
    val pagerState = rememberPagerState(initialPage = startIdx) { items.size.coerceAtLeast(1) }
    val currentItem = items.getOrNull(pagerState.currentPage)

    var showChrome by remember { mutableStateOf(true) }
    var showInfoSheet by remember { mutableStateOf(false) }
    var zoomScale by remember { mutableFloatStateOf(1f) }
    var panX by remember { mutableFloatStateOf(0f) }
    var panY by remember { mutableFloatStateOf(0f) }
    var dismissDragY by remember { mutableFloatStateOf(0f) }

    // Reset zoom/pan when changing pages
    LaunchedEffect(pagerState.currentPage) {
        zoomScale = 1f
        panX = 0f
        panY = 0f
    }

    // Filmstrip auto-scroll
    val filmstripState = rememberLazyListState()
    LaunchedEffect(pagerState.currentPage) {
        if (items.isNotEmpty()) {
            filmstripState.animateScrollToItem(pagerState.currentPage.coerceIn(0, items.lastIndex))
        }
    }

    // Native ExoPlayer for video & audio playback
    val exoPlayer = remember(context) {
        ExoPlayer.Builder(context).build()
    }
    DisposableEffect(Unit) {
        onDispose { exoPlayer.release() }
    }

    LaunchedEffect(currentItem?.id) {
        val item = currentItem
        if (item != null && (item.kind == MediaKind.VIDEO || item.kind == MediaKind.AUDIO)) {
            exoPlayer.setMediaItem(ExoMediaItem.fromUri(Uri.parse(item.uriString)))
            exoPlayer.prepare()
            exoPlayer.playWhenReady = true
        } else {
            exoPlayer.stop()
            exoPlayer.clearMediaItems()
        }
    }

    BackHandler {
        when {
            showInfoSheet -> showInfoSheet = false
            zoomScale > 1.05f -> {
                zoomScale = 1f
                panX = 0f
                panY = 0f
            }
            else -> onClose()
        }
    }

    if (currentItem == null) {
        onClose()
        return
    }

    val backdropAlpha = (1f - (abs(dismissDragY) / 480f)).coerceIn(0.2f, 1f)
    val dismissScale = (1f - (abs(dismissDragY) / 1400f)).coerceIn(0.84f, 1f)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = backdropAlpha))
    ) {
        // Horizontal Carousel Stage
        HorizontalPager(
            state = pagerState,
            userScrollEnabled = zoomScale <= 1.05f && abs(dismissDragY) < 8f,
            modifier = Modifier
                .fillMaxSize()
                .offset { IntOffset(0, dismissDragY.roundToInt()) }
                .graphicsLayer {
                    scaleX = dismissScale
                    scaleY = dismissScale
                }
        ) { pageIdx ->
            val pageItem = items.getOrNull(pageIdx) ?: return@HorizontalPager
            var stageSize by remember { mutableStateOf(IntSize(1, 1)) }
            val isCurrentPage = pageIdx == pagerState.currentPage

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .onSizeChanged { stageSize = it }
                    .then(
                        if (pageItem.kind == MediaKind.PHOTO) {
                            Modifier
                                .pointerInput(pageItem.id) {
                                    detectTapGestures(
                                        onTap = { showChrome = !showChrome },
                                        onDoubleTap = { tapOffset ->
                                            if (zoomScale > 1.1f) {
                                                zoomScale = 1f
                                                panX = 0f
                                                panY = 0f
                                            } else {
                                                val targetScale = 2.5f
                                                val cx = stageSize.width / 2f
                                                val cy = stageSize.height / 2f
                                                val maxPx = stageSize.width * (targetScale - 1f) * 0.5f
                                                val maxPy = stageSize.height * (targetScale - 1f) * 0.5f
                                                panX = ((cx - tapOffset.x) * (targetScale - 1f)).coerceIn(-maxPx, maxPx)
                                                panY = ((cy - tapOffset.y) * (targetScale - 1f)).coerceIn(-maxPy, maxPy)
                                                zoomScale = targetScale
                                            }
                                        }
                                    )
                                }
                                .pointerInput(pageItem.id, zoomScale) {
                                    if (zoomScale <= 1.05f) {
                                        detectVerticalDragGestures(
                                            onVerticalDrag = { change, dragAmount ->
                                                change.consume()
                                                dismissDragY += dragAmount
                                            },
                                            onDragEnd = {
                                                when {
                                                    dismissDragY > 180f -> onClose()
                                                    dismissDragY < -140f -> {
                                                        dismissDragY = 0f
                                                        showInfoSheet = true
                                                    }
                                                    else -> dismissDragY = 0f
                                                }
                                            },
                                            onDragCancel = { dismissDragY = 0f }
                                        )
                                    }
                                }
                                .pointerInput(pageItem.id) {
                                    // Non-consuming 2-finger pinch + zoomed pan
                                    awaitEachGesture {
                                        awaitFirstDown(requireUnconsumed = false)
                                        while (true) {
                                            val event = awaitPointerEvent()
                                            val pressed = event.changes.count { it.pressed }
                                            if (pressed == 0) break
                                            if (pressed >= 2 || zoomScale > 1.05f) {
                                                val z = event.calculateZoom()
                                                val p = event.calculatePan()
                                                val newScale = (zoomScale * z).coerceIn(1f, 5f)
                                                zoomScale = newScale
                                                if (newScale > 1.02f) {
                                                    val maxPx = stageSize.width * (newScale - 1f) * 0.5f
                                                    val maxPy = stageSize.height * (newScale - 1f) * 0.5f
                                                    panX = (panX + p.x).coerceIn(-maxPx, maxPx)
                                                    panY = (panY + p.y).coerceIn(-maxPy, maxPy)
                                                    event.changes.forEach { it.consume() }
                                                } else {
                                                    panX = 0f
                                                    panY = 0f
                                                }
                                            }
                                        }
                                    }
                                }
                        } else {
                            Modifier
                        }
                    ),
                contentAlignment = Alignment.Center
            ) {
                when (pageItem.kind) {
                    MediaKind.VIDEO -> {
                        if (isCurrentPage) {
                            AndroidView(
                                factory = { ctx ->
                                    PlayerView(ctx).apply {
                                        player = exoPlayer
                                        useController = true
                                    }
                                },
                                update = { view ->
                                    view.player = exoPlayer
                                },
                                modifier = Modifier.fillMaxSize()
                            )
                        } else {
                            MediaThumbnailView(
                                item = pageItem,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.fillMaxSize()
                            )
                        }
                    }

                    MediaKind.AUDIO -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(28.dp)
                                .clip(RoundedCornerShape(24.dp))
                                .background(Color(0xFF121622))
                                .padding(24.dp)
                        ) {
                            Icon(Icons.Rounded.MusicNote, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(56.dp))
                            Spacer(Modifier.height(12.dp))
                            Text(pageItem.title, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                            Text(
                                "${pageItem.fileExtension.uppercase()} · ${formatDuration(pageItem.durationSec)}",
                                color = Color(0xFF9CA3AF),
                                fontSize = 12.sp
                            )
                            Spacer(Modifier.height(16.dp))
                            if (isCurrentPage) {
                                AndroidView(
                                    factory = { ctx ->
                                        PlayerView(ctx).apply {
                                            player = exoPlayer
                                            useController = true
                                        }
                                    },
                                    update = { it.player = exoPlayer },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(84.dp)
                                )
                            }
                        }
                    }

                    MediaKind.PHOTO -> {
                        val colorFilter = remember(pageItem.edits) {
                            if (pageItem.edits.isDefault) null
                            else ColorFilter.colorMatrix(ImageFilterEngine.buildComposeColorMatrix(pageItem.edits))
                        }
                        val req = remember(pageItem.uriString) {
                            ImageRequest.Builder(context)
                                .data(Uri.parse(pageItem.uriString))
                                .build()
                        }
                        AsyncImage(
                            model = req,
                            imageLoader = KromaImageLoader.get(context),
                            contentDescription = pageItem.title,
                            contentScale = ContentScale.Fit,
                            colorFilter = colorFilter,
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer {
                                    if (isCurrentPage) {
                                        scaleX = zoomScale * (if (pageItem.edits.flipHorizontal) -1f else 1f)
                                        scaleY = zoomScale
                                        translationX = panX
                                        translationY = panY
                                    } else {
                                        scaleX = if (pageItem.edits.flipHorizontal) -1f else 1f
                                    }
                                    rotationZ = pageItem.edits.rotationDeg.toFloat()
                                }
                        )
                    }
                }
            }
        }

        // Top Bar Overlay
        AnimatedVisibility(
            visible = showChrome,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.TopCenter)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color.Black.copy(alpha = 0.65f))
                    .statusBarsPadding()
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = Color.White)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = currentItem.title,
                        color = Color.White,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${pagerState.currentPage + 1} / ${items.size} · ${currentItem.bucketName}",
                        color = Color(0xFFD1D5DB),
                        fontSize = 11.sp
                    )
                }
                IconButton(onClick = { onToggleFavorite(currentItem.id) }) {
                    Icon(
                        imageVector = if (currentItem.isFavorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                        contentDescription = "Favorite",
                        tint = if (currentItem.isFavorite) Color(0xFFF43F5E) else Color.White
                    )
                }
                IconButton(onClick = { showInfoSheet = true }) {
                    Icon(Icons.Rounded.Info, contentDescription = "Details", tint = Color.White)
                }
            }
        }

        // Bottom Filmstrip + Action Dock
        AnimatedVisibility(
            visible = showChrome,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.align(Alignment.BottomCenter)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color.Black.copy(alpha = 0.78f))
                    .navigationBarsPadding()
                    .padding(top = 8.dp, bottom = 10.dp)
            ) {
                if (items.size > 1) {
                    LazyRow(
                        state = filmstripState,
                        contentPadding = PaddingValues(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        itemsIndexed(items, key = { _, it -> it.id }) { idx, thumbItem ->
                            val isActive = idx == pagerState.currentPage
                            Box(
                                modifier = Modifier
                                    .size(if (isActive) 48.dp else 40.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .then(
                                        if (isActive) Modifier.border(2.dp, SapphireLight, RoundedCornerShape(8.dp))
                                        else Modifier
                                    )
                                    .clickable {
                                        scope.launch { pagerState.animateScrollToPage(idx) }
                                    }
                            ) {
                                MediaThumbnailView(item = thumbItem, showBadges = false, modifier = Modifier.fillMaxSize())
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    if (currentItem.kind == MediaKind.PHOTO) {
                        ViewerDockAction(Icons.Rounded.Tune, "Edit") { onOpenEditor(currentItem) }
                        ViewerDockAction(Icons.Rounded.Face, "Mask") { onMakeFaceMask(currentItem) }
                    }
                    ViewerDockAction(Icons.Rounded.Share, "Share") { onShareItem(currentItem) }
                    ViewerDockAction(
                        if (currentItem.isVaulted) Icons.Rounded.LockOpen else Icons.Rounded.Lock,
                        if (currentItem.isVaulted) "Restore" else "Vault"
                    ) {
                        onToggleVault(currentItem.id, !currentItem.isVaulted)
                    }
                    if (currentItem.kind == MediaKind.PHOTO) {
                        ViewerDockAction(Icons.Rounded.Wallpaper, "Wallpaper") { onSetAsWallpaper(currentItem) }
                    }
                    ViewerDockAction(Icons.Rounded.Delete, "Delete", tint = Color(0xFFF43F5E)) {
                        onDeleteItem(currentItem)
                    }
                }
            }
        }
    }

    // Swipe-Down Info & Rename Sheet
    if (showInfoSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        var editingTitle by remember { mutableStateOf(false) }
        var draftTitle by remember(currentItem.id) { mutableStateOf(currentItem.title) }

        ModalBottomSheet(
            onDismissRequest = { showInfoSheet = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 18.dp)
                    .padding(bottom = 20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (editingTitle) {
                    OutlinedTextField(
                        value = draftTitle,
                        onValueChange = { draftTitle = it },
                        label = { Text("Title") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                        TextButton(onClick = { editingTitle = false }) { Text("Cancel") }
                        Button(
                            onClick = {
                                onRenameItem(currentItem.id, draftTitle)
                                editingTitle = false
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue)
                        ) { Text("Save") }
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(currentItem.title, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        IconButton(onClick = { editingTitle = true }) {
                            Icon(Icons.Rounded.Edit, contentDescription = "Rename")
                        }
                    }
                }

                InfoLine("Album", currentItem.bucketName)
                InfoLine("Format", "${currentItem.fileExtension.uppercase()} (${currentItem.mimeType})")
                InfoLine("Size", formatBytes(currentItem.sizeBytes))
                if (currentItem.width > 0 && currentItem.height > 0) {
                    InfoLine("Dimensions", "${currentItem.width} × ${currentItem.height}")
                }
                if (currentItem.durationSec > 0) {
                    InfoLine("Duration", formatDuration(currentItem.durationSec))
                }
                InfoLine("Date", formatDateShort(currentItem.createdAtMs))
            }
        }
    }
}

@Composable
private fun ViewerDockAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    tint: Color = Color.White,
    onClick: () -> Unit
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(20.dp))
        Spacer(Modifier.height(2.dp))
        Text(label, color = tint, fontSize = 10.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun InfoLine(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}
