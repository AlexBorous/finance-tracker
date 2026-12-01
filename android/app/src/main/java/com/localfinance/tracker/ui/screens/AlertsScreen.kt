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
internal fun AlertsScreen(state: FinanceUiState, onOpenWeb: (String) -> Unit, retry: () -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(24.dp), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        item { Text("What needs attention", style = MaterialTheme.typography.headlineMedium) }
        item { Text("Updates follow bank imports, not live card authorisations.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        if (state.error != null) item { ConnectionNotice(state.error, retry, state.dashboard != null) }
        if (state.loading && state.dashboard == null) item { LoadingRows("Checking your updates…") }
        state.dashboard?.let { data ->
            if (data.alerts.isEmpty()) item { Text("Nothing needs attention.", style = MaterialTheme.typography.titleMedium) }
            items(data.alerts, key = { it.key }) { AlertRow(it, onOpenWeb) }
            item { UpdatedAt(data.generatedAt) }
        }
    }
}
