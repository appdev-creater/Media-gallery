package com.kromavault.gallery.ui.screens

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.RotateRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Flip
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.kromavault.gallery.data.FilterPresetId
import com.kromavault.gallery.data.ImageFilterEngine
import com.kromavault.gallery.data.MediaEdits
import com.kromavault.gallery.data.MediaExportHelper
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.ui.components.KromaImageLoader
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun PhotoEditorScreen(
    item: MediaItem,
    onClose: () -> Unit,
    onSaveEdits: (String, MediaEdits) -> Unit,
    onNotify: (String) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    BackHandler { onClose() }

    var draft by remember(item.id) { mutableStateOf(item.edits) }
    var exporting by remember { mutableStateOf(false) }

    Surface(
        color = Color(0xFF07080B),
        contentColor = Color.White,
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Top Toolbar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Cancel", tint = Color.White)
                }
                Text("Photo Editor", fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                IconButton(onClick = {
                    draft = draft.copy(rotationDeg = (draft.rotationDeg + 90) % 360)
                }) {
                    Icon(Icons.AutoMirrored.Rounded.RotateRight, contentDescription = "Rotate", tint = Color.White)
                }
                IconButton(onClick = {
                    draft = draft.copy(flipHorizontal = !draft.flipHorizontal)
                }) {
                    Icon(Icons.Rounded.Flip, contentDescription = "Flip", tint = Color.White)
                }
                IconButton(onClick = { draft = MediaEdits() }) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Reset", tint = Color.White)
                }
            }

            // Live Preview
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .padding(14.dp),
                contentAlignment = Alignment.Center
            ) {
                val colorFilter = remember(draft) {
                    ColorFilter.colorMatrix(ImageFilterEngine.buildComposeColorMatrix(draft))
                }
                val req = remember(item.uriString) {
                    ImageRequest.Builder(context).data(Uri.parse(item.uriString)).build()
                }
                AsyncImage(
                    model = req,
                    imageLoader = KromaImageLoader.get(context),
                    contentDescription = item.title,
                    contentScale = ContentScale.Fit,
                    colorFilter = colorFilter,
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            rotationZ = draft.rotationDeg.toFloat()
                            scaleX = if (draft.flipHorizontal) -1f else 1f
                        }
                )
            }

            // Controls Panel
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFF10131B), RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(vertical = 2.dp)
                ) {
                    items(FilterPresetId.entries) { preset ->
                        val active = draft.presetId == preset
                        Surface(
                            shape = CircleShape,
                            color = if (active) SapphireBlue else Color(0xFF1C202E),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable {
                                    val base = ImageFilterEngine.presetDefaults(preset)
                                    draft = base.copy(
                                        rotationDeg = draft.rotationDeg,
                                        flipHorizontal = draft.flipHorizontal
                                    )
                                }
                        ) {
                            Text(
                                text = preset.label,
                                color = Color.White,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                            )
                        }
                    }
                }

                EditorSlider("Brightness", draft.brightness, -80f..80f) {
                    draft = draft.copy(brightness = it)
                }
                EditorSlider("Contrast", draft.contrast, -60f..80f) {
                    draft = draft.copy(contrast = it)
                }
                EditorSlider("Saturation", draft.saturation, -100f..100f) {
                    draft = draft.copy(saturation = it)
                }
                EditorSlider("Warmth", draft.warmth, -60f..60f) {
                    draft = draft.copy(warmth = it)
                }
                EditorSlider("Vignette", draft.vignette, 0f..100f) {
                    draft = draft.copy(vignette = it)
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        enabled = !exporting,
                        onClick = {
                            exporting = true
                            scope.launch {
                                val ok = withContext(Dispatchers.IO) {
                                    val src = ImageFilterEngine.loadDecodedBitmap(context, item.uriString, 2400)
                                        ?: return@withContext false
                                    val rendered = ImageFilterEngine.renderEditedBitmap(src, draft)
                                    val saved = MediaExportHelper.saveBitmapToDownloads(
                                        context,
                                        rendered,
                                        "${item.title}_edited",
                                        isPng = false
                                    )
                                    rendered.recycle()
                                    src.recycle()
                                    saved
                                }
                                exporting = false
                                if (!ok) onNotify("Could not export edited image")
                            }
                        },
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Save JPEG", fontSize = 13.sp)
                    }

                    Button(
                        onClick = {
                            onSaveEdits(item.id, draft)
                            onClose()
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1.2f)
                    ) {
                        Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Apply Edits", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun EditorSlider(
    label: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    onChange: (Float) -> Unit
) {
    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(label, fontSize = 12.sp, color = Color(0xFFD1D5DB))
            Text("${value.toInt()}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SapphireLight)
        }
        Slider(value = value, onValueChange = onChange, valueRange = range)
    }
}
