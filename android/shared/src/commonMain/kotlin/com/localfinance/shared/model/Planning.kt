package com.localfinance.shared.model

import kotlinx.serialization.Serializable

@Serializable data class BankFreshness(val id:String,val name:String,val currency:String,val balanceCents:Long?,val balanceDate:String?,val lastSyncAt:String?,val syncFailed:Int=0,val stale:Boolean)
@Serializable data class UpcomingBill(val id:String,val name:String,val date:String,val amountCents:Long,val overdue:Boolean)
@Serializable data class RecurringIssue(val key:String,val title:String,val detail:String)
@Serializable data class CashPlan(val today:String,val until:String,val taxReserveCents:Long?,val bufferCents:Long,val note:String,val balancesCents:Long?,val upcomingCents:Long,val availableCents:Long?,val stale:Boolean,val complete:Boolean,val accounts:List<BankFreshness>,val upcoming:List<UpcomingBill>,val issues:List<RecurringIssue>)
@Serializable data class RecurringPayment(val id:String,val accountId:String,val merchant:String,val name:String,val amountCents:Long,val nextDue:String,val intervalMonths:Int,val active:Int=1)
@Serializable data class RecurringSuggestion(val accountId:String,val merchant:String,val name:String,val amountCents:Long,val nextDue:String,val intervalMonths:Int,val occurrences:Int)
@Serializable data class FinanceCategory(val id:String,val label:String,val scope:String)
@Serializable data class PlanningResponse(val version:Int,val plan:CashPlan,val recurring:List<RecurringPayment>,val suggestions:List<RecurringSuggestion>,val categories:List<FinanceCategory>)
@Serializable data class CashUpdate(val taxReserveCents:Long?,val bufferCents:Long,val note:String,val kind:String="cash")
@Serializable data class RecurringUpdate(val id:String,val accountId:String,val merchant:String,val name:String,val amountCents:Long,val nextDue:String,val intervalMonths:Int,val active:Int=1,val kind:String="recurring")
@Serializable data class TransactionUpdate(val id:Long,val revision:Long,val category:String?=null,val note:String,val askAccountant:Boolean=false)
@Serializable data class ActionResult(val version:Int,val ok:Boolean=true,val revision:Long?=null)
@Serializable data class Receipt(val id:String,val transactionId:Long?,val filename:String,val contentType:String,val size:Long,val createdAt:String)
@Serializable data class ReceiptResult(val version:Int,val receipt:Receipt)
@Serializable data class ReceiptPage(val version:Int,val receipts:List<Receipt>)
