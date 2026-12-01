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
import com.localfinance.tracker.FinanceUiState
import com.localfinance.tracker.FinanceViewModel
import com.localfinance.tracker.ui.*
import com.localfinance.tracker.ui.components.*

@Composable
internal fun SummaryScreen(state: FinanceUiState, onOpenWeb: (String) -> Unit, onTransactions: () -> Unit, retry: () -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(24.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        item { Text("Tax preparation", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Medium) }
        if (state.error != null) item { ConnectionNotice(state.error, retry, state.dashboard != null) }
        if (state.dashboard == null) item { if (state.loading) LoadingRows("Loading your workspace…") else Text("Refresh to load your summary.") }
        state.dashboard?.let { data ->
            item { Text("${data.year} planning estimate", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            item {
                Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = MaterialTheme.shapes.medium) {
                    Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("What might I still owe?", style = MaterialTheme.typography.titleMedium)
                        Text(moneyOrUnknown(data.tax.total), style = MaterialTheme.typography.headlineLarge.copy(fontFeatureSettings = "tnum"), fontWeight = FontWeight.Medium)
                        Text(if (data.tax.total == null) "Complete VAT payment records and the receipts plan on the website to confirm this estimate." else "Planning estimate, not an AADE debt statement.")
                    }
                }
            }
            item { Column { MoneyLine("Income tax + advance", moneyOrUnknown(data.tax.incomeAdditional)); MoneyLine("VAT after payments", moneyOrUnknown(data.tax.vatRemaining?.coerceAtLeast(0))); MoneyLine("Receipts shortfall charge", moneyOrUnknown(data.tax.receiptCharge)) } }
            item { TextButton(onClick = { onOpenWeb("/aade") }) { Text("Open tax preparation on the website") } }
            if (data.alerts.isNotEmpty()) item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Needs attention", style = MaterialTheme.typography.titleLarge)
                    data.alerts.take(2).forEach { AlertRow(it, onOpenWeb) }
                }
            }
            item { Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) { Text("Recent transactions", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f)); TextButton(onClick = onTransactions) { Text("View all") } } }
            if (data.transactions.isEmpty()) item { Text("No recorded transactions yet.") }
            items(data.transactions.take(5), key = { it.id }) { TransactionRow(it) }
            item { UpdatedAt(data.generatedAt) }
        }
    }
}
