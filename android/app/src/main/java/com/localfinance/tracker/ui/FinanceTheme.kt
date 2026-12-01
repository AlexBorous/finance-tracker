package com.localfinance.tracker.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

@Composable
fun FinanceTheme(content: @Composable () -> Unit) {
    val colors = if (isSystemInDarkTheme()) darkColorScheme(
        primary = Color(0xFFA9C9EE), onPrimary = Color(0xFF26323F), primaryContainer = Color(0xFF2E425B),
        secondary = Color(0xFFB0BECE), secondaryContainer = Color(0xFF2E435D), onSecondaryContainer = Color(0xFFE6EDF7),
        background = Color(0xFF171E28), surface = Color(0xFF202B39), onBackground = Color(0xFFE9EFF7), onSurface = Color(0xFFE9EFF7),
        onSurfaceVariant = Color(0xFFB0BECE), outline = Color(0xFF657C98), outlineVariant = Color(0xFF3B4A5D),
        surfaceContainer = Color(0xFF202B39), surfaceContainerLow = Color(0xFF202B39), surfaceContainerHigh = Color(0xFF2E425B),
        error = Color(0xFFF5AAA2), errorContainer = Color(0xFF452C2A), onErrorContainer = Color(0xFFF5AAA2),
    ) else lightColorScheme(
        primary = Color(0xFF365C83), onPrimary = Color(0xFFFBFCFD), primaryContainer = Color(0xFFE3EBF4),
        secondary = Color(0xFF606D7C), secondaryContainer = Color(0xFFDCE5F1), onSecondaryContainer = Color(0xFF263E5B),
        background = Color(0xFFF1F3F6), surface = Color(0xFFFBFCFD), onBackground = Color(0xFF26323F), onSurface = Color(0xFF26323F),
        onSurfaceVariant = Color(0xFF606D7C), outline = Color(0xFF606D7C), outlineVariant = Color(0xFFD4DCE5),
        surfaceContainer = Color(0xFFF1F3F6), surfaceContainerLow = Color(0xFFFBFCFD), surfaceContainerHigh = Color(0xFFE3EBF4),
        error = Color(0xFFAC3836), errorContainer = Color(0xFFF9E4DE), onErrorContainer = Color(0xFFAC3836),
    )
    MaterialTheme(colorScheme = colors, content = content)
}
