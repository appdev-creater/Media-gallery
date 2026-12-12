package com.kromavault.gallery.ui.screens

import androidx.activity.compose.BackHandler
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
import androidx.compose.material.icons.automirrored.rounded.Backspace
import androidx.compose.material.icons.automirrored.rounded.ViewList
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.SelectAll
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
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
import com.kromavault.gallery.data.MediaItem
import com.kromavault.gallery.data.ViewLayoutMode
import com.kromavault.gallery.ui.components.MediaThumbnailView
import com.kromavault.gallery.ui.components.SectionGroupCard
import com.kromavault.gallery.ui.components.SheetMenuRow
import com.kromavault.gallery.ui.components.formatBytes
import com.kromavault.gallery.ui.theme.SapphireBlue
import com.kromavault.gallery.ui.theme.SapphireLight

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VaultScreen(
    vaultedItems: List<MediaItem>,
    hasPin: Boolean,
    unlocked: Boolean,
    darkMode: Boolean,
    onToggleDarkMode: () -> Unit,
    onSetPin: (String) -> Unit,
    onVerifyPin: (String) -> Boolean,
    onLockVault: () -> Unit,
    onResetPin: () -> Unit,
    onOpenViewer: (MediaItem) -> Unit,
    onUnvault: (List<String>) -> Unit,
    onShareItems: (List<MediaItem>) -> Unit,
    onDeleteItems: (List<MediaItem>) -> Unit
) {
    var viewMode by remember { mutableStateOf(ViewLayoutMode.GRID) }
    var selectionMode by remember { mutableStateOf(false) }
    val selectedIds = remember { mutableStateListOf<String>() }
    var showMenuSheet by remember { mutableStateOf(false) }

    BackHandler(enabled = selectionMode) {
        selectionMode = false
        selectedIds.clear()
    }

    if (!unlocked) {
        VaultPinLockPad(
            hasPin = hasPin,
            onSetPin = onSetPin,
            onVerifyPin = onVerifyPin
        )
        return
    }

    val selectedItems = remember(vaultedItems, selectedIds.size) {
        val set = selectedIds.toHashSet()
        vaultedItems.filter { set.contains(it.id) }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    if (selectionMode) "${selectedIds.size} Selected" else "Private Vault",
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    "${vaultedItems.size} hidden item(s)",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            if (selectionMode) {
                TextButton(onClick = {
                    if (selectedIds.size == vaultedItems.size) selectedIds.clear()
                    else {
                        selectedIds.clear()
                        selectedIds.addAll(vaultedItems.map { it.id })
                    }
                }) {
                    Text(if (selectedIds.size == vaultedItems.size) "None" else "All", fontSize = 12.sp)
                }
                Button(
                    onClick = {
                        selectionMode = false
                        selectedIds.clear()
                    },
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                ) {
                    Text("Done", fontSize = 12.sp)
                }
            } else {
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
                IconButton(onClick = onLockVault) {
                    Icon(Icons.Rounded.Lock, contentDescription = "Lock Vault", tint = SapphireLight)
                }
                IconButton(onClick = { showMenuSheet = true }) {
                    Icon(Icons.Rounded.MoreVert, contentDescription = "Menu")
                }
            }
        }

        if (selectionMode && selectedItems.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = {
                        onUnvault(selectedIds.toList())
                        selectionMode = false
                        selectedIds.clear()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = SapphireBlue),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Rounded.LockOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Restore", fontSize = 12.sp)
                }
                Button(
                    onClick = { onShareItems(selectedItems) },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Rounded.Share, contentDescription = "Share", tint = MaterialTheme.colorScheme.onSurface, modifier = Modifier.size(16.dp))
                }
                Button(
                    onClick = {
                        onDeleteItems(selectedItems)
                        selectionMode = false
                        selectedIds.clear()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = Color.White, modifier = Modifier.size(16.dp))
                }
            }
        }

        if (vaultedItems.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Rounded.Lock, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(44.dp))
                    Spacer(Modifier.height(10.dp))
                    Text("Vault is empty", fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "Hide private photos or videos here from the gallery or viewer.",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else if (viewMode == ViewLayoutMode.LIST) {
            LazyColumn(
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(vaultedItems, key = { it.id }) { item ->
                    val isSel = selectedIds.contains(item.id)
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = if (isSel) SapphireBlue.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .clickable {
                                if (selectionMode) {
                                    if (isSel) selectedIds.remove(item.id) else selectedIds.add(item.id)
                                } else {
                                    onOpenViewer(item)
                                }
                            }
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            MediaThumbnailView(
                                item = item,
                                modifier = Modifier
                                    .size(54.dp)
                                    .clip(RoundedCornerShape(10.dp))
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${item.fileExtension.uppercase()} · ${formatBytes(item.sizeBytes)}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            TextButton(onClick = { onUnvault(listOf(item.id)) }) {
                                Text("Restore", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        } else {
            LazyVerticalGrid(
                columns = GridCells.Fixed(3),
                contentPadding = PaddingValues(6.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(vaultedItems, key = { it.id }) { item ->
                    val isSel = selectedIds.contains(item.id)
                    Box(
                        modifier = Modifier
                            .aspectRatio(1f)
                            .clip(RoundedCornerShape(6.dp))
                            .then(
                                if (isSel) Modifier.border(2.5.dp, SapphireLight, RoundedCornerShape(6.dp))
                                else Modifier
                            )
                            .clickable {
                                if (selectionMode) {
                                    if (isSel) selectedIds.remove(item.id) else selectedIds.add(item.id)
                                } else {
                                    onOpenViewer(item)
                                }
                            }
                    ) {
                        MediaThumbnailView(item = item, modifier = Modifier.fillMaxSize())
                        if (selectionMode && isSel) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .padding(5.dp)
                                    .size(22.dp)
                                    .clip(CircleShape)
                                    .background(SapphireBlue),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                            }
                        }
                    }
                }
            }
        }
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
                        icon = Icons.Rounded.SelectAll,
                        label = "Select Items",
                        onClick = {
                            showMenuSheet = false
                            selectionMode = true
                        }
                    )
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                    SheetMenuRow(
                        icon = Icons.Rounded.Key,
                        label = "Change Vault PIN",
                        onClick = {
                            showMenuSheet = false
                            onResetPin()
                        }
                    )
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.08f))
                    SheetMenuRow(
                        icon = Icons.Rounded.Lock,
                        label = "Lock Vault Now",
                        iconTint = SapphireLight,
                        onClick = {
                            showMenuSheet = false
                            onLockVault()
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

@Composable
private fun VaultPinLockPad(
    hasPin: Boolean,
    onSetPin: (String) -> Unit,
    onVerifyPin: (String) -> Boolean
) {
    var firstEntry by remember { mutableStateOf("") }
    var confirmMode by remember { mutableStateOf(false) }
    var pin by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    fun submitDigit(d: String) {
        errorMsg = null
        if (pin.length < 6) pin += d
    }

    fun submitComplete() {
        if (pin.length < 4) {
            errorMsg = "Enter at least 4 digits"
            return
        }
        if (!hasPin) {
            if (!confirmMode) {
                firstEntry = pin
                pin = ""
                confirmMode = true
            } else {
                if (pin == firstEntry) {
                    onSetPin(pin)
                } else {
                    errorMsg = "PINs did not match. Try again."
                    pin = ""
                    firstEntry = ""
                    confirmMode = false
                }
            }
        } else {
            if (!onVerifyPin(pin)) {
                errorMsg = "Incorrect PIN"
                pin = ""
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
            modifier = Modifier.width(290.dp)
        ) {
            Surface(
                shape = CircleShape,
                color = SapphireBlue.copy(alpha = 0.16f),
                modifier = Modifier.size(64.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Lock, contentDescription = null, tint = SapphireLight, modifier = Modifier.size(28.dp))
                }
            }

            Text(
                text = when {
                    !hasPin && !confirmMode -> "Set Private Vault PIN"
                    !hasPin && confirmMode -> "Confirm Vault PIN"
                    else -> "Unlock Private Vault"
                },
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold
            )

            Text(
                text = errorMsg ?: "Enter 4–6 digits",
                fontSize = 13.sp,
                color = if (errorMsg != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant
            )

            // PIN dots
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                for (i in 0 until 6) {
                    val filled = i < pin.length
                    Box(
                        modifier = Modifier
                            .size(14.dp)
                            .clip(CircleShape)
                            .background(if (filled) SapphireLight else MaterialTheme.colorScheme.surfaceVariant)
                    )
                }
            }

            Spacer(Modifier.height(6.dp))

            val rows = listOf(
                listOf("1", "2", "3"),
                listOf("4", "5", "6"),
                listOf("7", "8", "9"),
                listOf("DEL", "0", "OK")
            )
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                rows.forEach { row ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceEvenly
                    ) {
                        row.forEach { key ->
                            Surface(
                                shape = CircleShape,
                                color = if (key == "OK") SapphireBlue else MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier
                                    .size(68.dp)
                                    .clip(CircleShape)
                                    .clickable {
                                        when (key) {
                                            "DEL" -> if (pin.isNotEmpty()) pin = pin.dropLast(1)
                                            "OK" -> submitComplete()
                                            else -> submitDigit(key)
                                        }
                                    }
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    when (key) {
                                        "DEL" -> Icon(Icons.AutoMirrored.Rounded.Backspace, contentDescription = "Delete", modifier = Modifier.size(20.dp))
                                        "OK" -> Icon(Icons.Rounded.Check, contentDescription = "Confirm", tint = Color.White, modifier = Modifier.size(22.dp))
                                        else -> Text(key, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
