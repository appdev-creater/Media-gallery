package com.kromavault.gallery.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val SapphireBlue = Color(0xFF2563EB)
val SapphireLight = Color(0xFF60A5FA)
val ObsidianBg = Color(0xFF090A0E)
val ObsidianSurface = Color(0xFF12141B)
val ObsidianCard = Color(0xFF1B1E28)
val LightBg = Color(0xFFF3F4F6)
val LightSurface = Color(0xFFFFFFFF)
val LightCard = Color(0xFFEBEDF2)

private val DarkPalette = darkColorScheme(
    primary = SapphireBlue,
    onPrimary = Color.White,
    secondary = SapphireLight,
    onSecondary = Color(0xFF0A1020),
    background = ObsidianBg,
    onBackground = Color(0xFFF3F4F6),
    surface = ObsidianSurface,
    onSurface = Color(0xFFF3F4F6),
    surfaceVariant = ObsidianCard,
    onSurfaceVariant = Color(0xFFA1A7B5),
    outline = Color(0x24FFFFFF),
    error = Color(0xFFF43F5E)
)

private val LightPalette = lightColorScheme(
    primary = SapphireBlue,
    onPrimary = Color.White,
    secondary = SapphireBlue,
    onSecondary = Color.White,
    background = LightBg,
    onBackground = Color(0xFF111827),
    surface = LightSurface,
    onSurface = Color(0xFF111827),
    surfaceVariant = LightCard,
    onSurfaceVariant = Color(0xFF525866),
    outline = Color(0x1E000000),
    error = Color(0xFFE11D48)
)

@Composable
fun KromaVaultTheme(
    darkTheme: Boolean,
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkPalette else LightPalette,
        content = content
    )
}
