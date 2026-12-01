package com.localfinance.tracker.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.localfinance.shared.model.*
import com.localfinance.tracker.*
import com.localfinance.tracker.ui.components.TransactionRow

@Composable internal fun TransactionEditor(tx:Transaction,state:FinanceUiState,model:FinanceViewModel,onClose:()->Unit,modifier:Modifier){
    val draft=state.draft ?: return
    val note=draft.note;val category=draft.category;val ask=draft.askAccountant
    var menu by remember{mutableStateOf(false)}
    var confirmDiscard by remember{mutableStateOf(false)}
    val changed=note!=(tx.note?:"")||category!=tx.category||ask
    val close={if(changed)confirmDiscard=true else onClose()}
    BackHandler{if(!state.saving)close()}
    LaunchedEffect(tx.id){model.clearSaveError();if(state.planning==null)model.loadPlanning();model.loadReceipts(tx.id)}
    LazyColumn(modifier,contentPadding=PaddingValues(24.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
        item{TextButton(enabled=!state.saving,onClick=close){Text("Back to transactions")};TransactionRow(tx)}
        item{Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text("Category",style=MaterialTheme.typography.titleMedium)
            Box{OutlinedButton(enabled=!state.saving&&state.planning!=null,onClick={menu=true}){Text(state.planning?.categories?.find{it.id==category}?.label?:category?:"Choose category")};DropdownMenu(expanded=menu,onDismissRequest={menu=false}){state.planning?.categories?.forEach{c->DropdownMenuItem(text={Text(c.label)},onClick={model.updateDraft(category=c.id);menu=false})}}}
            if(state.planningError!=null)TextButton(onClick=model::loadPlanning){Text("Retry loading categories")}
            OutlinedTextField(note,{model.updateDraft(note=it.take(2000))},label={Text("Your note")},enabled=!state.saving,modifier=Modifier.fillMaxWidth(),minLines=3)
            Row{Checkbox(checked=ask,onCheckedChange={model.updateDraft(ask=it)},enabled=!state.saving);Text("Flag for accountant",modifier=Modifier.padding(top=12.dp))}
            state.saveError?.let{Text(it,color=MaterialTheme.colorScheme.error)}
            Button(enabled=!state.saving&&changed,onClick={model.editTransaction(TransactionUpdate(tx.id,tx.revision,category.takeIf{it!=tx.category},note,ask),onClose)}){Text(if(state.saving)"Saving…" else "Save changes")}
        }}
        item{HorizontalDivider();ReceiptCapture(state,model,tx.id)}
        if(state.receiptError!=null)item{Text(state.receiptError,color=MaterialTheme.colorScheme.error);TextButton(onClick={model.loadReceipts(tx.id)}){Text("Retry receipts")}}
        state.receiptList.forEach{r->item(key=r.id){Text("Attached: ${r.filename}",style=MaterialTheme.typography.bodyMedium)}}
    }
    if(confirmDiscard)AlertDialog(onDismissRequest={confirmDiscard=false},title={Text("Discard unsaved changes?")},text={Text("Your edits have not been saved.")},confirmButton={TextButton(onClick={confirmDiscard=false;onClose()}){Text("Discard")}},dismissButton={TextButton(onClick={confirmDiscard=false}){Text("Keep editing")}})
}
