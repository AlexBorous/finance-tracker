package com.localfinance.tracker.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.localfinance.tracker.BuildConfig
import com.localfinance.tracker.FinanceUiState
import com.localfinance.tracker.FinanceViewModel
import com.localfinance.tracker.ui.*
import com.localfinance.tracker.ui.components.*

@Composable
internal fun SettingsScreen(state: FinanceUiState, model: FinanceViewModel, onOpenWeb: (String) -> Unit, onNotifications: (Boolean) -> Unit, modifier: Modifier) {
    LazyColumn(modifier, contentPadding = PaddingValues(24.dp), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        item { Text("Your workspace", style = MaterialTheme.typography.headlineMedium) }
        item { Text("Connected as ${BuildConfig.OWNER_EMAIL}. You can edit transaction categories and notes, flag accountant questions, upload receipts and manage your cash plan.") }
        item { OutlinedButton(onClick = { onOpenWeb("/mobile") }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Manage connected phones") } }
        item { OutlinedButton(onClick={onOpenWeb("/mobile")},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text("Check for app updates")} }
        item { HorizontalDivider(); Spacer(Modifier.height(24.dp)); Text("Notifications", style = MaterialTheme.typography.titleLarge) }
        item { SettingSwitch("Finance updates", "Checks about every 15 minutes. Android may delay delivery.", state.notifications, onNotifications) }
        item { SettingSwitch("Show details in notifications", "May include amounts and names. Off by default for privacy.", state.showAmounts, model::setShowAmounts) }
        item { Text("Quiet hours and alert thresholds follow your website settings. Notifications are private on the lock screen.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        item { TextButton(onClick = { onOpenWeb("/alerts") }) { Text("Manage alert rules on the website") } }
        item { HorizontalDivider(); Spacer(Modifier.height(16.dp)); Text("Your financial records are held in your cloud workspace. This app keeps the current view in memory, with a last-updated time. Closing the app removes that view.", style = MaterialTheme.typography.bodyMedium) }
        item { OutlinedButton(onClick = model::signOut, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text("Sign out and disconnect this phone") } }
        item { Text("Finance 0.3", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}
