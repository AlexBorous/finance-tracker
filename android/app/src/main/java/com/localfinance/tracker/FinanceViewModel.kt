package com.localfinance.tracker

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.localfinance.shared.domain.FinanceFailure
import com.localfinance.shared.model.*
import com.localfinance.shared.model.Transaction
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** UI consumes immutable state. No network or credentials live inside composables. */
data class TransactionDraft(val transaction:Transaction,val category:String?=transaction.category,val note:String=transaction.note?:"",val askAccountant:Boolean=false)

data class FinanceUiState(
    val signedIn: Boolean = false,
    val signingIn: Boolean = false,
    val loading: Boolean = false,
    val dashboard: Dashboard? = null,
    val error: String? = null,
    val transactions: List<Transaction> = emptyList(),
    val nextCursor: String? = null,
    val query: String = "",
    val scope: String = "",
    val loadingTransactions: Boolean = false,
    val transactionsLoaded: Boolean = false,
    val transactionError: String? = null,
    val notifications: Boolean = false,
    val showAmounts: Boolean = false,
    val notice: String? = null,
    val planning: PlanningResponse? = null,
    val planningLoading: Boolean = false,
    val planningError: String? = null,
    val saving: Boolean = false,
    val draft: TransactionDraft? = null,
    val saveError: String? = null,
    val receiptList: List<Receipt> = emptyList(),
    val receiptError: String? = null,

)

class FinanceViewModel(private val container: AppContainer) : ViewModel() {
    private val _state = MutableStateFlow(FinanceUiState(notifications = container.settings.enabled, showAmounts = container.settings.showAmounts))
    val state = _state.asStateFlow()
    private var planningJob: Job? = null
    private var receiptJob: Job? = null
    private var mutationJob: Job? = null
    private var dashboardJob: Job? = null
    private var transactionsJob: Job? = null
    init {
        viewModelScope.launch {
            container.sessions.signedIn.collect { signedIn ->
                if (signedIn) {
                    _state.update { it.copy(signedIn = true, signingIn = false, error = null) }
                    container.scheduleNotifications(container.settings.enabled)
                    refresh()
                } else {
                    dashboardJob?.cancel(); transactionsJob?.cancel(); planningJob?.cancel(); receiptJob?.cancel(); mutationJob?.cancel()
                    container.scheduleNotifications(false)
                    _state.update { FinanceUiState(notifications = container.settings.enabled, showAmounts = container.settings.showAmounts, notice = it.notice) }
                }
            }
        }
    }
    fun beginSignIn(onReady: (Uri) -> Unit) {
        if (_state.value.signingIn) return
        _state.update { it.copy(signingIn = true, error = null, notice = null) }
        viewModelScope.launch {
            try {
                val uri = withContext(Dispatchers.IO) { container.signIn.start() }
                _state.update { it.copy(signingIn = false) }
                onReady(uri)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { _state.update { it.copy(signingIn = false, error = "Secure storage is unavailable. Unlock your phone and try again.") } }
        }
    }

    fun completeSignIn(uri: Uri) {
        if (_state.value.signingIn) return
        _state.update { it.copy(signingIn = true, error = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    val request = container.signIn.consumeCallback(uri)
                    container.repository.completeSignIn(request.code, request.verifier)
                }
            }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { _state.update { it.copy(signingIn = false, error = "Sign-in could not finish. Check your connection and start again.") } }
        }
    }
    fun refresh() {
        if (!_state.value.signedIn) return
        dashboardJob?.cancel()
        dashboardJob = viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try { val data = withContext(Dispatchers.IO) { container.repository.dashboard() }; _state.update { it.copy(dashboard = data, loading = false) } }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: Exception) { _state.update { it.copy(loading = false, error = failure.userMessage()) } }
        }
    }
    fun loadTransactions(reset: Boolean = false) {
        val current = _state.value
        if (!current.signedIn || (!reset && (current.loadingTransactions || current.transactionsLoaded && current.nextCursor == null))) return
        transactionsJob?.cancel()
        val cursor = if (reset) null else current.nextCursor
        transactionsJob = viewModelScope.launch {
            _state.update { it.copy(loadingTransactions = true, transactionError = null) }
            try {
                val page = withContext(Dispatchers.IO) { container.repository.transactions(cursor, current.query, current.scope) }
                _state.update { it.copy(transactions = if (cursor == null) page.transactions else (it.transactions + page.transactions).distinctBy(Transaction::id), nextCursor = page.nextCursor, loadingTransactions = false, transactionsLoaded = true) }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: Exception) { _state.update { it.copy(loadingTransactions = false, transactionError = failure.userMessage()) } }
        }
    }
    fun filterTransactions(query: String = _state.value.query, scope: String = _state.value.scope) {
        transactionsJob?.cancel()
        _state.update { it.copy(query = query.take(120), scope = scope, transactions = emptyList(), nextCursor = null, transactionsLoaded = false, loadingTransactions = true, transactionError = null) }
        transactionsJob = viewModelScope.launch { delay(300); loadTransactions(reset = true) }
    }
    fun loadPlanning() {
        if (!_state.value.signedIn) return
        planningJob?.cancel()
        planningJob=viewModelScope.launch {
            _state.update { it.copy(planningLoading=true,planningError=null) }
            try { val p=withContext(Dispatchers.IO){container.repository.planning()};_state.update { it.copy(planning=p,planningLoading=false) } }
            catch(c:CancellationException){throw c}
            catch(e:Exception){_state.update { it.copy(planningLoading=false,planningError=e.userMessage()) } }
        }
    }
    fun openTransaction(tx:Transaction){_state.update { it.copy(draft=TransactionDraft(tx),saveError=null) } }
    fun closeTransaction(){_state.update { it.copy(draft=null,saveError=null) } }
    fun updateDraft(note:String?=null,category:String?=null,ask:Boolean?=null){_state.update { s->s.copy(draft=s.draft?.let { it.copy(note=note?:it.note,category=category?:it.category,askAccountant=ask?:it.askAccountant) }) } }
    fun clearSaveError(){_state.update { it.copy(saveError=null) } }
    private fun mutate(work:suspend()->Unit,onSuccess:()->Unit) {
        if(_state.value.saving || !_state.value.signedIn)return
        _state.update { it.copy(saving=true,saveError=null) }
        mutationJob=viewModelScope.launch {
            try { withContext(Dispatchers.IO){work()};_state.update { it.copy(saving=false,notice="Saved to your workspace.") };onSuccess();refresh();loadPlanning() }
            catch(c:CancellationException){throw c}
            catch(e:Exception){_state.update { it.copy(saving=false,saveError=e.userMessage()) } }
        }
    }
    fun saveCash(update:CashUpdate,onSuccess:()->Unit) = mutate({container.repository.saveCash(update)},onSuccess)
    fun saveRecurring(update:RecurringUpdate,onSuccess:()->Unit) = mutate({container.repository.saveRecurring(update)},onSuccess)
    fun editTransaction(update:TransactionUpdate,onSuccess:()->Unit) = mutate({container.repository.editTransaction(update)}) { loadTransactions(reset=true);onSuccess() }
    fun loadReceipts(transactionId:Long?=null){
        receiptJob?.cancel();_state.update { it.copy(receiptList=emptyList(),receiptError=null) }
        receiptJob=viewModelScope.launch {
            try{val page=withContext(Dispatchers.IO){container.repository.receipts(transactionId)};_state.update{it.copy(receiptList=page.receipts)}}
            catch(c:CancellationException){throw c}
            catch(e:Exception){_state.update{it.copy(receiptError=e.userMessage())}}
        }
    }
    fun uploadReceipt(read:suspend()->Pair<ByteArray,String>,transactionId:Long?,onSuccess:()->Unit) = mutate({
        val (bytes,name)=read();container.repository.uploadReceipt(bytes,name,transactionId)
    }){loadReceipts(transactionId);loadTransactions(reset=true);onSuccess()}
    fun setNotifications(enabled: Boolean) {
        container.settings.enabled = enabled
        container.scheduleNotifications(enabled && _state.value.signedIn)
        _state.update { it.copy(notifications = enabled) }
    }
    fun setShowAmounts(enabled: Boolean) {
        container.settings.showAmounts = enabled
        _state.update { it.copy(showAmounts = enabled) }
    }
    fun signOut() {
        dashboardJob?.cancel(); transactionsJob?.cancel(); planningJob?.cancel(); receiptJob?.cancel(); mutationJob?.cancel()
        container.scheduleNotifications(false)
        _state.update { FinanceUiState(signingIn = true, notice = "Signing out…") }
        viewModelScope.launch {
            val revoked = withContext(Dispatchers.IO) { container.repository.signOut().also { container.sessions.clearPending() } }
            container.settings.enabled = false; container.settings.showAmounts = false; container.settings.clearSeen()
            _state.update { FinanceUiState(notice = if (revoked) "This phone has been disconnected." else "Signed out on this phone. You were offline, so revoke its access from Android app settings on the website.") }
        }
    }
}
private fun Exception.userMessage(): String = when (this) {
    FinanceFailure.Unauthorized -> "Your phone access expired or was revoked. Sign in again."
    FinanceFailure.Network -> "Could not connect. Check your internet connection and try again."
    FinanceFailure.RateLimited -> "Too many requests. Wait a moment and try again."
    FinanceFailure.Conflict -> "This transaction changed elsewhere. Close this editor, refresh and try again. Your changes have not been saved."
    FinanceFailure.TooLarge -> "Choose a receipt up to 8 MB."
    FinanceFailure.UnsupportedFile -> "Choose a JPEG, PNG or PDF receipt."
    FinanceFailure.InvalidRequest -> "Check the entered values and try again."
    FinanceFailure.Incompatible -> "The app and server could not communicate. Check for an app update."
    else -> "Finance is temporarily unavailable. Please try again."
}
