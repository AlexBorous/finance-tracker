package com.localfinance.tracker.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.localfinance.tracker.*
import com.localfinance.tracker.ui.*
import com.localfinance.tracker.ui.components.*
import com.localfinance.shared.model.*
import java.math.BigDecimal
import java.util.UUID

internal fun enteredCents(raw:String):Long? = try { if(!Regex("[0-9]+([.,][0-9]{1,2})?").matches(raw.trim()))null else BigDecimal(raw.trim().replace(',','.')).movePointRight(2).longValueExact().takeIf{it>=0 && it<=10_000_000_000L} } catch(_:Exception){null}

@Composable internal fun PlanningScreen(state:FinanceUiState,model:FinanceViewModel,onOpenWeb:(String)->Unit,modifier:Modifier){
    LaunchedEffect(Unit){if(state.planning==null)model.loadPlanning()}
    LazyColumn(modifier,contentPadding=PaddingValues(24.dp),verticalArrangement=Arrangement.spacedBy(20.dp)){
        item{Text("Cash plan",style=MaterialTheme.typography.headlineMedium)}
        if(state.planningError!=null)item{ConnectionNotice(state.planningError,model::loadPlanning,state.planning!=null)}
        if(state.planningLoading && state.planning==null)item{LoadingRows("Loading your plan…")}
        state.planning?.let{data->
            val p=data.plan
            item{Column{
                MoneyLine("Recorded EUR balances",moneyOrUnknown(p.balancesCents))
                MoneyLine("Your tax reserve",moneyOrUnknown(p.taxReserveCents))
                MoneyLine("Bills through ${p.until}",moneyOrUnknown(p.upcomingCents))
                MoneyLine("Extra buffer",moneyOrUnknown(p.bufferCents))
                HorizontalDivider();MoneyLine("Remaining in this plan",moneyOrUnknown(p.availableCents))
            }}
            item{Text("Planning estimate, not a spending guarantee. No future income is assumed. Overdue bills stay reserved until you move their due date.")}
            if(!p.complete || p.stale)item{Text("Bank data needs checking. Missing or duplicate EUR balances keep the total unconfirmed; outdated balances can make the estimate unreliable.",color=MaterialTheme.colorScheme.error)}
            item{CashEditor(p,state,model)}
            item{Text("Bank freshness",style=MaterialTheme.typography.titleLarge)}
            p.accounts.forEachIndexed{index,a->item(key="bank:$index:${a.id}"){Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text("${a.name} · ${a.currency}",style=MaterialTheme.typography.titleMedium)
                Text("Balance date: ${a.balanceDate ?: "Unknown"}")
                Text("Successful sync: ${a.lastSyncAt ?: "Never"} ${if(a.lastSyncAt!=null)"UTC" else ""}")
                Text(if(a.syncFailed!=0)"Sync failed" else if(a.stale)"Check freshness" else "Current")
            }}}
            item{Text("Recurring payments",style=MaterialTheme.typography.titleLarge)}
            if(data.recurring.isEmpty())item{Text("No recurring payments confirmed yet.")}
            data.recurring.forEach{r->item(key=r.id){RecurringEditor(r,state,model)}}
            item{Text("Suggested from history",style=MaterialTheme.typography.titleLarge);Text("Suggestions do not affect your plan until you confirm them.")}
            if(data.suggestions.isEmpty())item{Text("No new recurring patterns found.")}
            data.suggestions.forEach{s->item(key="suggest:${s.accountId}:${s.merchant}"){val id=rememberSaveable{UUID.randomUUID().toString()};RecurringEditor(RecurringPayment(id,s.accountId,s.merchant,s.name,s.amountCents,s.nextDue,s.intervalMonths),state,model,true)}}
            p.issues.forEach{i->item(key=i.key){Text(i.title,style=MaterialTheme.typography.titleMedium);Text(i.detail)}}
            item{TextButton(onClick={onOpenWeb("/planning")}){Text("Open full cash plan on website")}}
        }
    }
}
@Composable private fun CashEditor(p:CashPlan,state:FinanceUiState,model:FinanceViewModel){
    var reserve by rememberSaveable(p.taxReserveCents){mutableStateOf(p.taxReserveCents?.let{BigDecimal(it).movePointLeft(2).toPlainString()} ?: "")}
    var buffer by rememberSaveable(p.bufferCents){mutableStateOf(BigDecimal(p.bufferCents).movePointLeft(2).toPlainString())}
    var note by rememberSaveable(p.note){mutableStateOf(p.note)}
    var error by remember{mutableStateOf<String?>(null)}
    Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
        OutlinedTextField(reserve,{reserve=it},label={Text("Tax reserve (€), blank if unknown")},modifier=Modifier.fillMaxWidth(),enabled=!state.saving)
        OutlinedTextField(buffer,{buffer=it},label={Text("Extra buffer (€)")},modifier=Modifier.fillMaxWidth(),enabled=!state.saving)
        OutlinedTextField(note,{note=it.take(500)},label={Text("Source or assumptions")},modifier=Modifier.fillMaxWidth(),enabled=!state.saving)
        if(error!=null)Text(error!!,color=MaterialTheme.colorScheme.error)
        if(state.saveError!=null)Text(state.saveError,color=MaterialTheme.colorScheme.error)
        Button(enabled=!state.saving,onClick={val r=if(reserve.isBlank())null else enteredCents(reserve);val b=enteredCents(buffer);if((reserve.isNotBlank()&&r==null)||b==null)error="Enter non-negative euro amounts with up to two decimals." else{error=null;model.saveCash(CashUpdate(r,b,note)){} }}){Text(if(state.saving)"Saving…" else "Save reserves")}
    }
}
@Composable private fun RecurringEditor(r:RecurringPayment,state:FinanceUiState,model:FinanceViewModel,suggestion:Boolean=false){
    var expanded by rememberSaveable{mutableStateOf(false)}
    var amount by rememberSaveable(r.amountCents){mutableStateOf(BigDecimal(r.amountCents).movePointLeft(2).toPlainString())}
    var due by rememberSaveable(r.nextDue){mutableStateOf(r.nextDue)}
    var error by remember{mutableStateOf<String?>(null)}
    Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text("${r.name}${if(r.active==0)" · Paused" else ""}",style=MaterialTheme.typography.titleMedium)
        Text("${moneyOrUnknown(r.amountCents)} · ${r.nextDue} · Every ${r.intervalMonths} month(s)")
        TextButton(onClick={expanded=!expanded}){Text(if(expanded)"Close" else if(suggestion)"Review suggestion" else "Edit payment")}
        if(expanded){
            OutlinedTextField(amount,{amount=it},label={Text("Amount (€)")},enabled=!state.saving,modifier=Modifier.fillMaxWidth())
            OutlinedTextField(due,{due=it},label={Text("Next due (YYYY-MM-DD)")},enabled=!state.saving,modifier=Modifier.fillMaxWidth())
            if(error!=null)Text(error!!,color=MaterialTheme.colorScheme.error)
            if(state.saveError!=null)Text(state.saveError,color=MaterialTheme.colorScheme.error)
            val update:(String,Int)->Unit={date,active->val c=enteredCents(amount);val valid=try{java.time.LocalDate.parse(date);true}catch(_:Exception){false};if(c==null||c==0L||!valid)error="Check amount and date." else model.saveRecurring(RecurringUpdate(r.id,r.accountId,r.merchant,r.name,c,date,r.intervalMonths,active)){expanded=false}}
            Button(enabled=!state.saving,onClick={update(due,1)}){Text(if(suggestion)"Confirm payment" else "Save payment")}
            if(!suggestion){OutlinedButton(enabled=!state.saving,onClick={try{val d=java.time.LocalDate.parse(due).plusMonths(r.intervalMonths.toLong()).toString();update(d,1)}catch(_:Exception){error="Check the due date."}}){Text("Move to next period")};TextButton(enabled=!state.saving,onClick={update(due,if(r.active==1)0 else 1)}){Text(if(r.active==1)"Pause payment" else "Resume payment")}}
        }
        HorizontalDivider()
    }
}
