package com.kromavault.gallery.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.material.icons.automirrored.rounded.ViewList
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kromavault.gallery.data.GalleryFolder
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.ViewLayoutMode
import com.kromavault.gallery.ui.components.MediaThumbnailView
import com.kromavault.gallery.ui.components.PopoverQuickTile
import com.kromavault.gallery.ui.components.PopoverSegmentBar
import com.kromavault.gallery.ui.components.TopRightPopoverMenu
import com.kromavault.gallery.ui.components.formatBytes
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight

@Composable
fun FoldersScreen(
    folders: List<GalleryFolder>,
    media: List<MediaItem>,
    darkMode: Boolean,
    onToggleDarkMode: () -> Unit,
    onCreateFolder: (String, String) -> Unit,
    onDeleteFolder: (String) -> Unit,
    onOpenFolder: (String) -> Unit,
    onStartSlideshow: (List<MediaItem>) -> Unit,
    onCreateReel: (List<MediaItem>) -> Unit
) {
    var viewMode by remember { mutableStateOf(ViewLayoutMode.GRID) }
    var showCreateDialog by remember { mutableStateOf(false) }
    var showMenuPopover by remember { mutableStateOf(false) }
    var folderName by remember { mutableStateOf("") }
    var folderDesc by remember { mutableStateOf("") }

    val nonVaulted = remember(media) { media.filter { !it.isVaulted } }

    fun itemsForFolder(folder: GalleryFolder): List<MediaItem> {
        return if (folder.isDeviceBucket) {
            val bucket = folder.id.removePrefix("bucket:")
            nonVaulted.filter { it.bucketName == bucket }
        } else {
            nonVaulted.filter { it.customFolderId == folder.id }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("Folders", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text(
                    text = "${folders.size} albums & folders",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            IconButton(onClick = { viewMode = ViewLayoutMode.GRID }) {
                Icon(
                    Icons.Rounded.GridView,
                    contentDescription = "Grid view",
                    tint = if (viewMode == ViewLayoutMode.GRID) SapphireLight else MaterialTheme.colorScheme.onBackground
                )
            }
            IconButton(onClick = { viewMode = ViewLayoutMode.LIST }) {
                Icon(
                    Icons.AutoMirrored.Rounded.ViewList,
                    contentDescription = "List view",
                    tint = if (viewMode == ViewLayoutMode.LIST) SapphireLight else MaterialTheme.colorScheme.onBackground
                )
            }
            IconButton(onClick = { showCreateDialog = true }) {
                Icon(Icons.Rounded.CreateNewFolder, contentDescription = "New folder", tint = SapphireLight)
            }
            IconButton(onClick = { showMenuPopover = !showMenuPopover }) {
                Icon(
                    Icons.Rounded.MoreVert,
                    contentDescription = "Menu",
                    tint = if (showMenuPopover) SapphireLight else MaterialTheme.colorScheme.onBackground
                )
            }
        }

        if (folders.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(
                    "No folders yet. Tap + to create an album.",
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        } else if (viewMode == ViewLayoutMode.LIST) {
            LazyColumn(
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(folders, key = { it.id }) { folder ->
                    val folderItems = remember(folder.id, nonVaulted) { itemsForFolder(folder) }
                    val totalSize = remember(folderItems) { folderItems.sumOf { it.sizeBytes } }
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .clickable { onOpenFolder(folder.id) }
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(56.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color(0xFF141824)),
                                contentAlignment = Alignment.Center
                            ) {
                                if (folderItems.isNotEmpty()) {
                                    MediaThumbnailView(
                                        item = folderItems.first(),
                                        showBadges = false,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                } else {
                                    Icon(Icons.Rounded.Folder, contentDescription = null, tint = SapphireLight)
                                }
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(folder.name, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    text = "${folderItems.size} items · ${formatBytes(totalSize)}",
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            if (folderItems.isNotEmpty()) {
                                IconButton(onClick = { onCreateReel(folderItems) }) {
                                    Icon(Icons.Rounded.AutoAwesome, contentDescription = "Reel", tint = SapphireLight, modifier = Modifier.size(19.dp))
                                }
                                IconButton(onClick = { onStartSlideshow(folderItems) }) {
                                    Icon(Icons.Rounded.PlayArrow, contentDescription = "Play slideshow")
                                }
                            }
                            if (!folder.isDeviceBucket) {
                                IconButton(onClick = { onDeleteFolder(folder.id) }) {
                                    Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(19.dp))
                                }
                            }
                        }
                    }
                }
            }
        } else {
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(folders, key = { it.id }) { folder ->
                    val folderItems = remember(folder.id, nonVaulted) { itemsForFolder(folder) }
                    val totalSize = remember(folderItems) { folderItems.sumOf { it.sizeBytes } }
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(18.dp))
                            .clickable { onOpenFolder(folder.id) }
                    ) {
                        Column {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(1.25f)
                                    .background(Color(0xFF10131C)),
                                contentAlignment = Alignment.Center
                            ) {
                                if (folderItems.isNotEmpty()) {
                                    MediaThumbnailView(
                                        item = folderItems.first(),
                                        showBadges = false,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                } else {
                                    Icon(
                                        Icons.Rounded.Folder,
                                        contentDescription = null,
                                        tint = SapphireLight,
                                        modifier = Modifier.size(38.dp)
                                    )
                                }

                                if (folderItems.isNotEmpty()) {
                                    Row(
                                        modifier = Modifier
                                            .align(Alignment.BottomEnd)
                                            .padding(6.dp),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Surface(
                                            shape = CircleShape,
                                            color = Color.Black.copy(alpha = 0.72f),
                                            modifier = Modifier
                                                .clip(CircleShape)
                                                .clickable { onCreateReel(folderItems) }
                                        ) {
                                            Icon(
                                                Icons.Rounded.AutoAwesome,
                                                contentDescription = "Best shots reel",
                                                tint = SapphireLight,
                                                modifier = Modifier
                                                    .padding(6.dp)
                                                    .size(16.dp)
                                            )
                                        }
                                        Surface(
                                            shape = CircleShape,
                                            color = Color.Black.copy(alpha = 0.72f),
                                            modifier = Modifier
                                                .clip(CircleShape)
                                                .clickable { onStartSlideshow(folderItems) }
                                        ) {
                                            Icon(
                                                Icons.Rounded.PlayArrow,
                                                contentDescription = "Slideshow",
                                                tint = Color.White,
                                                modifier = Modifier
                                                    .padding(6.dp)
                                                    .size(16.dp)
                                            )
                                        }
                                    }
                                }
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = folder.name,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 14.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${folderItems.size} items · ${formatBytes(totalSize)}",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                if (!folder.isDeviceBucket) {
                                    IconButton(
                                        onClick = { onDeleteFolder(folder.id) },
                                        modifier = Modifier.size(30.dp)
                                    ) {
                                        Icon(
                                            Icons.Rounded.Delete,
                                            contentDescription = "Delete folder",
                                            tint = MaterialTheme.colorScheme.error,
                                            modifier = Modifier.size(17.dp)
                                        )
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
            width = 236.dp,
            topOffset = 52.dp
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                PopoverQuickTile(
                    icon = Icons.Rounded.CreateNewFolder,
                    label = "New Folder",
                    tint = SapphireLight,
                    modifier = Modifier.weight(1f),
                    onClick = {
                        showMenuPopover = false
                        showCreateDialog = true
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
        }
    }

    if (showCreateDialog) {
        AlertDialog(
            onDismissRequest = { showCreateDialog = false },
            title = { Text("New Gallery Folder") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = folderName,
                        onValueChange = { folderName = it },
                        label = { Text("Folder Name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = folderDesc,
                        onValueChange = { folderDesc = it },
                        label = { Text("Description (Optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (folderName.isNotBlank()) {
                            onCreateFolder(folderName, folderDesc)
                            folderName = ""
                            folderDesc = ""
                            showCreateDialog = false
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue)
                ) {
                    Text("Create")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreateDialog = false }) { Text("Cancel") }
            }
        )
    }
}
