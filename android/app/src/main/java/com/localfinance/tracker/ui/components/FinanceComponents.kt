package com.localfinance.tracker.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import com.localfinance.shared.model.FinanceAlert
import com.localfinance.shared.model.Transaction
import com.localfinance.tracker.ui.*

@Composable
internal fun SettingSwitch(title: String, detail: String, checked: Boolean, onChecked: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) { Text(title, style = MaterialTheme.typography.titleMedium); Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        Switch(checked = checked, onCheckedChange = onChecked, modifier = Modifier.semantics { contentDescription = title })
    }
}

@Composable
internal fun TransactionRow(transaction: Transaction) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(transaction.description, style = MaterialTheme.typography.bodyLarge)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text(displayDate(transaction.date), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(listOfNotNull(transaction.accountName, transaction.scope.replaceFirstChar(Char::titlecase)).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(16.dp))
            Text(money(transaction.amountCents), style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"), color = if (transaction.amountCents > 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
        }
        HorizontalDivider()
    }
}

@Composable
internal fun AlertRow(alert: FinanceAlert, onOpenWeb: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(if (alert.severity == "warning") "Needs attention" else "Update", style = MaterialTheme.typography.labelMedium, color = if (alert.severity == "warning") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
        Text(alert.title, style = MaterialTheme.typography.titleMedium)
        Text(alert.detail, color = MaterialTheme.colorScheme.onSurfaceVariant)
        TextButton(onClick = { onOpenWeb(alert.href) }) { Text("Open record on the website") }
        HorizontalDivider()
    }
}

@Composable
internal fun MoneyLine(label: String, value: String) {
    Column(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"))
        Spacer(Modifier.height(8.dp)); HorizontalDivider()
    }
}

@Composable
internal fun ConnectionNotice(message: String, retry: () -> Unit, stale: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(message, color = MaterialTheme.colorScheme.error)
        if (stale) Text("Showing the last fetched data. Figures may have changed.", style = MaterialTheme.typography.bodySmall)
        TextButton(onClick = retry) { Text("Try again") }
    }
}

@Composable
internal fun LoadingRows(label: String) { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { LinearProgressIndicator(Modifier.fillMaxWidth()); Text(label) } }

@Composable
internal fun UpdatedAt(value: String) { Text("Last fetched ${displayInstant(value)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
