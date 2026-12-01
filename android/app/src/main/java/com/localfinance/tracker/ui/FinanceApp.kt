package com.localfinance.tracker.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.localfinance.tracker.FinanceUiState
import com.localfinance.tracker.FinanceViewModel
import com.localfinance.tracker.R
import com.localfinance.tracker.ui.screens.*

private enum class Destination(val label: String, val icon: Int) {
    Summary("Summary", R.drawable.ic_summary), Plan("Plan", R.drawable.ic_summary), Transactions("Transactions", R.drawable.ic_transactions),
    Alerts("Alerts", R.drawable.ic_alerts), Settings("Settings", R.drawable.ic_settings)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun FinanceApp(state: FinanceUiState, model: FinanceViewModel, requestedScreen: String?, onSignIn: () -> Unit, onOpenWeb: (String) -> Unit, onNotifications: (Boolean) -> Unit, incomingReceipt: android.net.Uri? = null, onReceiptConsumed: () -> Unit = {}) {
    var selected by rememberSaveable { mutableStateOf(Destination.Summary.name) }
    val destination = Destination.valueOf(selected)
    LaunchedEffect(incomingReceipt) { if(incomingReceipt!=null)selected=Destination.Transactions.name }
    LaunchedEffect(requestedScreen) { Destination.entries.firstOrNull { it.name == requestedScreen }?.let { selected = it.name } }
    LaunchedEffect(destination, state.signedIn) { if (destination == Destination.Transactions && state.signedIn && !state.transactionsLoaded) model.loadTransactions(reset = true) }
    BackHandler(enabled = destination != Destination.Summary && state.signedIn) { selected = Destination.Summary.name }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 600.dp
        Row(Modifier.fillMaxSize()) {
            if (wide && state.signedIn) NavigationRail {
                Spacer(Modifier.height(24.dp))
                Destination.entries.forEach { item -> NavigationRailItem(selected = item == destination, onClick = { selected = item.name }, icon = { Icon(painterResource(item.icon), null) }, label = { Text(item.label) }) }
            }
            Scaffold(
                modifier = Modifier.weight(1f),
                containerColor = MaterialTheme.colorScheme.background,
                topBar = { TopAppBar(title = { Text(if (state.signedIn) destination.label else "Finance", fontWeight = FontWeight.Medium) }, actions = {
                    if (state.signedIn && destination != Destination.Settings) IconButton(enabled = !state.loading && !state.loadingTransactions, onClick = { if (destination == Destination.Transactions) model.loadTransactions(reset = true) else if(destination==Destination.Plan)model.loadPlanning() else model.refresh() }) { Icon(painterResource(R.drawable.ic_refresh), "Refresh ${destination.label.lowercase()}") }
                }) },
                bottomBar = { if (!wide && state.signedIn) NavigationBar { Destination.entries.forEach { item -> NavigationBarItem(selected = item == destination, onClick = { selected = item.name }, icon = { Icon(painterResource(item.icon), null) }, label = { Text(item.label, maxLines = 1) }) } } },
            ) { padding ->
                Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.TopCenter) {
                    val contentModifier = Modifier.widthIn(max = 760.dp).fillMaxSize()
                    if (!state.signedIn) SignInScreen(state, onSignIn, { onOpenWeb("/") }, contentModifier)
                    else when (destination) {
                        Destination.Summary -> PullToRefreshBox(isRefreshing = state.loading, onRefresh = model::refresh, modifier = contentModifier) { SummaryScreen(state, onOpenWeb, { selected = Destination.Transactions.name }, model::refresh) }
                        Destination.Plan -> PlanningScreen(state,model,onOpenWeb,contentModifier)
                        Destination.Transactions -> TransactionsScreen(state, model, contentModifier,incomingReceipt,onReceiptConsumed)
                        Destination.Alerts -> PullToRefreshBox(isRefreshing = state.loading, onRefresh = model::refresh, modifier = contentModifier) { AlertsScreen(state, onOpenWeb, model::refresh) }
                        Destination.Settings -> SettingsScreen(state, model, onOpenWeb, onNotifications, contentModifier)
                    }
                }
            }
        }
    }
}
