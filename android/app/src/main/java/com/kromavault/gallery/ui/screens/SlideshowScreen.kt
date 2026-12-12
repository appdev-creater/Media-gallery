package com.kromavault.gallery.ui.screens

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem as ExoMediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.kromavault.gallery.data.ImageFilterEngine
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.MediaKind
import com.kromavault.gallery.data.SlideshowAnimation
import com.kromavault.gallery.data.StageOverlayStyle
import com.kromavault.gallery.ui.components.KromaImageLoader
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SlideshowScreen(
    items: List<MediaItem>,
    audioTracks: List<MediaItem>,
    onClose: () -> Unit,
    onOpenInReelStudio: (List<MediaItem>) -> Unit
) {
    val context = LocalContext.current
    BackHandler { onClose() }

    if (items.isEmpty()) {
        onClose()
        return
    }

    var index by remember { mutableIntStateOf(0) }
    var playing by remember { mutableStateOf(true) }
    var loop by remember { mutableStateOf(true) }
    var intervalSec by remember { mutableIntStateOf(4) }
    var animation by remember { mutableStateOf(SlideshowAnimation.KEN_BURNS) }
    var overlayStyle by remember { mutableStateOf(StageOverlayStyle.NONE) }
    var direction by remember { mutableIntStateOf(1) }
    var showControls by remember { mutableStateOf(true) }
    var selectedAudio by remember { mutableStateOf<MediaItem?>(null) }
    var showAudioSheet by remember { mutableStateOf(false) }

    val currentItem = items[index.coerceIn(0, items.lastIndex)]

    // Background Soundtrack Player
    val musicPlayer = remember(context) {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_ALL
        }
    }
    // Inline video slide player
    val videoPlayer = remember(context) {
        ExoPlayer.Builder(context).build().apply {
            volume = 0f
            repeatMode = Player.REPEAT_MODE_ALL
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            musicPlayer.release()
            videoPlayer.release()
        }
    }

    LaunchedEffect(selectedAudio?.id, playing) {
        val track = selectedAudio
        if (track != null) {
            if (musicPlayer.currentMediaItem?.localConfiguration?.uri.toString() != track.uriString) {
                musicPlayer.setMediaItem(ExoMediaItem.fromUri(Uri.parse(track.uriString)))
                musicPlayer.prepare()
            }
            musicPlayer.playWhenReady = playing
        } else {
            musicPlayer.stop()
            musicPlayer.clearMediaItems()
        }
    }

    LaunchedEffect(currentItem.id, playing) {
        if (currentItem.kind == MediaKind.VIDEO) {
            videoPlayer.setMediaItem(ExoMediaItem.fromUri(Uri.parse(currentItem.uriString)))
            videoPlayer.prepare()
            videoPlayer.playWhenReady = playing
        } else {
            videoPlayer.stop()
        }
    }

    LaunchedEffect(playing, intervalSec, items.size, loop) {
        if (!playing || items.size <= 1) return@LaunchedEffect
        while (true) {
            delay(intervalSec * 1000L)
            direction = 1
            if (index + 1 < items.size) {
                index += 1
            } else if (loop) {
                index = 0
            } else {
                playing = false
                break
            }
        }
    }

    fun goNext() {
        if (items.size <= 1) return
        direction = 1
        index = (index + 1) % items.size
    }

    fun goPrev() {
        if (items.size <= 1) return
        direction = -1
        index = (index - 1 + items.size) % items.size
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF040507))
            .pointerInput(Unit) {
                detectTapGestures(onTap = { showControls = !showControls })
            }
            .pointerInput(items.size) {
                var dx = 0f
                detectHorizontalDragGestures(
                    onHorizontalDrag = { _, dragAmount -> dx += dragAmount },
                    onDragEnd = {
                        if (dx < -90f) goNext()
                        else if (dx > 90f) goPrev()
                        dx = 0f
                    },
                    onDragCancel = { dx = 0f }
                )
            }
            .pointerInput(Unit) {
                var dy = 0f
                detectVerticalDragGestures(
                    onVerticalDrag = { _, dragAmount -> dy += dragAmount },
                    onDragEnd = {
                        if (dy > 160f) onClose()
                        dy = 0f
                    },
                    onDragCancel = { dy = 0f }
                )
            }
    ) {
        // Animated Stage
        AnimatedContent(
            targetState = index to animation,
            transitionSpec = {
                val anim = targetState.second
                when (anim) {
                    SlideshowAnimation.SLIDE -> {
                        (slideInHorizontally(tween(520)) { direction * it / 2 } + fadeIn(tween(420))) togetherWith
                            (slideOutHorizontally(tween(520)) { -direction * it / 2 } + fadeOut(tween(420)))
                    }
                    SlideshowAnimation.WHIP_PAN -> {
                        (slideInHorizontally(tween(340)) { direction * it } + fadeIn(tween(260))) togetherWith
                            (slideOutHorizontally(tween(340)) { -direction * it } + fadeOut(tween(260)))
                    }
                    SlideshowAnimation.IRIS_ZOOM -> {
                        (scaleIn(tween(550), initialScale = 0.78f) + fadeIn(tween(500))) togetherWith
                            (scaleOut(tween(550), targetScale = 1.15f) + fadeOut(tween(450)))
                    }
                    SlideshowAnimation.FLIP_3D -> {
                        (scaleIn(tween(600), initialScale = 0.88f) + fadeIn(tween(500))) togetherWith
                            (scaleOut(tween(600), targetScale = 0.88f) + fadeOut(tween(500)))
                    }
                    SlideshowAnimation.STACK_TOSS -> {
                        (slideInVertically(tween(480)) { it / 3 } + scaleIn(tween(480), initialScale = 0.9f) + fadeIn()) togetherWith
                            (slideOutHorizontally(tween(480)) { -direction * it / 2 } + fadeOut())
                    }
                    SlideshowAnimation.SPLIT_WIPE -> {
                        (scaleIn(tween(500), initialScale = 1.12f) + fadeIn(tween(480))) togetherWith
                            (scaleOut(tween(500), targetScale = 0.92f) + fadeOut(tween(400)))
                    }
                    SlideshowAnimation.BLUR_DISSOLVE,
                    SlideshowAnimation.KEN_BURNS,
                    SlideshowAnimation.CROSSFADE -> {
                        fadeIn(tween(650)) togetherWith fadeOut(tween(650))
                    }
                }
            },
            label = "SlideshowStage",
            modifier = Modifier.fillMaxSize()
        ) { (slideIdx, animMode) ->
            val slideItem = items[slideIdx.coerceIn(0, items.lastIndex)]
            val kbScale = remember(slideIdx, animMode, playing) { Animatable(1f) }
            LaunchedEffect(slideIdx, animMode, playing, intervalSec) {
                if ((animMode == SlideshowAnimation.KEN_BURNS || animMode == SlideshowAnimation.IRIS_ZOOM) && playing) {
                    kbScale.snapTo(1f)
                    kbScale.animateTo(
                        targetValue = 1.14f,
                        animationSpec = tween(durationMillis = intervalSec * 1000, easing = LinearEasing)
                    )
                } else {
                    kbScale.snapTo(1f)
                }
            }

            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                if (slideItem.kind == MediaKind.VIDEO) {
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                player = videoPlayer
                                useController = false
                            }
                        },
                        update = { it.player = videoPlayer },
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    val colorFilter = remember(slideItem.edits) {
                        if (slideItem.edits.isDefault) null
                        else ColorFilter.colorMatrix(ImageFilterEngine.buildComposeColorMatrix(slideItem.edits))
                    }
                    val req = remember(slideItem.uriString) {
                        ImageRequest.Builder(context).data(Uri.parse(slideItem.uriString)).build()
                    }
                    AsyncImage(
                        model = req,
                        imageLoader = KromaImageLoader.get(context),
                        contentDescription = slideItem.title,
                        contentScale = ContentScale.Fit,
                        colorFilter = colorFilter,
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer {
                                scaleX = kbScale.value * (if (slideItem.edits.flipHorizontal) -1f else 1f)
                                scaleY = kbScale.value
                                rotationZ = slideItem.edits.rotationDeg.toFloat()
                            }
                    )
                }
            }
        }

        // Stage Overlays
        when (overlayStyle) {
            StageOverlayStyle.CINEMA_BARS -> {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(68.dp)
                        .background(Color.Black)
                        .align(Alignment.TopCenter)
                )
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(68.dp)
                        .background(Color.Black)
                        .align(Alignment.BottomCenter)
                )
            }
            StageOverlayStyle.FILM_VIGNETTE -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.radialGradient(
                                colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.65f))
                            )
                        )
                )
            }
            StageOverlayStyle.WARM_LEAK -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.linearGradient(
                                colors = listOf(
                                    Color(0x3DF59E0B),
                                    Color.Transparent,
                                    Color(0x28EC4899)
                                )
                            )
                        )
                )
            }
            StageOverlayStyle.NONE -> Unit
        }

        // Top Bar (auto-hides)
        AnimatedVisibility(
            visible = showControls,
            enter = fadeIn() + slideInVertically { -it },
            exit = fadeOut() + slideOutVertically { -it },
            modifier = Modifier.align(Alignment.TopCenter)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color.Black.copy(alpha = 0.72f))
                    .statusBarsPadding()
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Close", tint = Color.White)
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
                        text = "${index + 1} / ${items.size} · ${animation.label}",
                        color = Color(0xFFD1D5DB),
                        fontSize = 11.sp
                    )
                }
                IconButton(onClick = { showAudioSheet = true }) {
                    Icon(
                        Icons.Rounded.MusicNote,
                        contentDescription = "Music",
                        tint = if (selectedAudio != null) SapphireLight else Color.White
                    )
                }
                IconButton(onClick = { onOpenInReelStudio(items) }) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = "Export as Short Video", tint = SapphireLight)
                }
                Button(
                    onClick = { playing = !playing },
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Icon(
                        if (playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                        contentDescription = null,
                        tint = Color.Black,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(if (playing) "Pause" else "Play", color = Color.Black, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // Bottom Controls Drawer (auto-hides)
        AnimatedVisibility(
            visible = showControls,
            enter = fadeIn() + slideInVertically { it },
            exit = fadeOut() + slideOutVertically { it },
            modifier = Modifier.align(Alignment.BottomCenter)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color.Black.copy(alpha = 0.85f))
                    .navigationBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // 9 Transitions
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(SlideshowAnimation.entries) { anim ->
                        val active = animation == anim
                        Surface(
                            shape = CircleShape,
                            color = if (active) SapphireBlue else Color(0xFF1F2430),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { animation = anim }
                        ) {
                            Text(
                                text = anim.label,
                                color = Color.White,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                            )
                        }
                    }
                }

                // Stage Overlay + Timing + Loop
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        items(StageOverlayStyle.entries) { st ->
                            val active = overlayStyle == st
                            Surface(
                                shape = CircleShape,
                                color = if (active) Color.White else Color(0xFF1F2430),
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .clickable { overlayStyle = st }
                            ) {
                                Text(
                                    text = st.label,
                                    color = if (active) Color.Black else Color(0xFFD1D5DB),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                )
                            }
                        }
                    }
                    Spacer(Modifier.width(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                        listOf(2, 4, 6).forEach { sec ->
                            Surface(
                                shape = CircleShape,
                                color = if (intervalSec == sec) Color.White else Color(0xFF1F2430),
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .clickable { intervalSec = sec }
                            ) {
                                Text(
                                    "${sec}s",
                                    color = if (intervalSec == sec) Color.Black else Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp)
                                )
                            }
                        }
                        Surface(
                            shape = CircleShape,
                            color = if (loop) SapphireBlue.copy(alpha = 0.25f) else Color(0xFF1F2430),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { loop = !loop }
                        ) {
                            Icon(
                                Icons.Rounded.Repeat,
                                contentDescription = "Loop",
                                tint = if (loop) SapphireLight else Color.Gray,
                                modifier = Modifier
                                    .padding(6.dp)
                                    .size(16.dp)
                            )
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
                Text("Background Soundtrack", fontSize = 16.sp, fontWeight = FontWeight.Bold)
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
                    Text(
                        "No Background Music",
                        fontSize = 14.sp,
                        modifier = Modifier.padding(14.dp)
                    )
                }
                audioTracks.take(15).forEach { track ->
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
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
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
