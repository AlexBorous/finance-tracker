package com.localfinance.tracker.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.activity.compose.BackHandler
import android.net.Uri
import com.localfinance.shared.model.Transaction
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.localfinance.tracker.FinanceUiState
import com.localfinance.tracker.FinanceViewModel
import com.localfinance.tracker.ui.*
import com.localfinance.tracker.ui.components.*

@Composable
internal fun TransactionsScreen(state: FinanceUiState, model: FinanceViewModel, modifier: Modifier, incomingReceipt: Uri? = null, onReceiptConsumed: () -> Unit = {}) {
    val context=androidx.compose.ui.platform.LocalContext.current
    if(state.draft!=null){TransactionEditor(state.draft.transaction,state,model,model::closeTransaction,modifier);return}
    LaunchedEffect(Unit){if(state.planning==null)model.loadPlanning()}
    Column(modifier) {
        if(incomingReceipt!=null){
            androidx.compose.foundation.lazy.LazyColumn(Modifier.weight(1f),contentPadding=PaddingValues(24.dp)){
                item{Text("Shared receipt",style=MaterialTheme.typography.titleLarge);ReceiptCapture(state,model,null,incomingReceipt,onReceiptConsumed);Text("To attach directly, choose a transaction below.")}
                items(state.transactions,key={it.id}){tx->OutlinedButton(enabled=!state.saving,onClick={model.uploadReceipt({readReceipt(context,incomingReceipt)},tx.id,onReceiptConsumed)}){Text("#${tx.id} · ${tx.description}")}}
                if(state.transactions.isEmpty())item{TextButton(onClick={model.loadTransactions(reset=true)}){Text("Load transactions to choose a payment")}}
            }
            return
        }
        OutlinedTextField(value = state.query, onValueChange = { model.filterTransactions(query = it) }, label = { Text("Search descriptions") }, singleLine = true, modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp))
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 24.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("" to "All", "personal" to "Personal", "business" to "Business", "transfer" to "Transfers", "unknown" to "Unknown scope").forEach { (value, label) -> FilterChip(selected = state.scope == value, onClick = { model.filterTransactions(scope = value) }, label = { Text(label) }) }
        }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            item { Text("Recorded EUR transactions", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            if (state.transactionError != null) item { ConnectionNotice(state.transactionError, { model.loadTransactions(reset = true) }, state.transactions.isNotEmpty()) }
            if (state.loadingTransactions && state.transactions.isEmpty()) item { LoadingRows("Loading transactions…") }
            if (state.transactionsLoaded && state.transactions.isEmpty()) item { Text("No transactions match these filters.") }
            item { var showCapture by rememberSaveable{mutableStateOf(false)};TextButton(onClick={showCapture=!showCapture}){Text(if(showCapture)"Close receipt capture" else "Add receipt to inbox")};if(showCapture)ReceiptCapture(state,model,null) }
            items(state.transactions, key = { it.id }) { tx -> Column { TransactionRow(tx);TextButton(onClick={model.openTransaction(tx)}) { Text("Edit / attach receipt${if(tx.receiptCount>0)" · ${tx.receiptCount} attached" else ""}") } } }
            if (state.nextCursor != null) item { OutlinedButton(onClick = { model.loadTransactions() }, enabled = !state.loadingTransactions, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(if (state.loadingTransactions) "Loading…" else "Load more transactions") } }
        }
    }
}
