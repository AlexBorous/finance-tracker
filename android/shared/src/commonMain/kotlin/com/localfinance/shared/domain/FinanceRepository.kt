package com.localfinance.shared.domain

import com.localfinance.shared.data.FinanceApi
import com.localfinance.shared.model.*
import com.localfinance.shared.model.TransactionPage
import kotlinx.coroutines.CancellationException

interface FinanceRepository {
    suspend fun dashboard(): Dashboard
    suspend fun transactions(cursor: String? = null, query: String = "", scope: String = ""): TransactionPage
    suspend fun planning():PlanningResponse
    suspend fun saveCash(update:CashUpdate)
    suspend fun saveRecurring(update:RecurringUpdate)
    suspend fun editTransaction(update:TransactionUpdate)
    suspend fun receipts(transactionId:Long?=null):ReceiptPage
    suspend fun uploadReceipt(bytes:ByteArray,filename:String,transactionId:Long?)
    suspend fun completeSignIn(code: String, verifier: String)
    /** Returns whether revocation was confirmed remotely. Local credentials are always cleared. */
    suspend fun signOut(): Boolean
}

class RemoteFinanceRepository(private val api: FinanceApi, private val sessions: SessionStore) : FinanceRepository {
    override suspend fun dashboard() = authenticated { api.dashboard(it) }
    override suspend fun transactions(cursor: String?, query: String, scope: String) = authenticated { api.transactions(it, cursor, query, scope) }
    override suspend fun planning() = authenticated { api.planning(it) }
    override suspend fun saveCash(update:CashUpdate) { authenticated { api.saveCash(it,update) } }
    override suspend fun saveRecurring(update:RecurringUpdate) { authenticated { api.saveRecurring(it,update) } }
    override suspend fun editTransaction(update:TransactionUpdate) { authenticated { api.editTransaction(it,update) } }
    override suspend fun receipts(transactionId:Long?) = authenticated { api.receipts(it,transactionId) }
    override suspend fun uploadReceipt(bytes:ByteArray,filename:String,transactionId:Long?) { authenticated { api.uploadReceipt(it,bytes,filename,transactionId) } }
    override suspend fun completeSignIn(code: String, verifier: String) { sessions.save(api.exchange(code, verifier)) }
    override suspend fun signOut(): Boolean {
        val token = sessions.read()?.accessToken ?: return true
        return try { api.revoke(token); true }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: FinanceFailure) { failure is FinanceFailure.Unauthorized }
        finally { sessions.clearIfMatches(token) }
    }
    private suspend fun <T> authenticated(request: suspend (String) -> T): T {
        val token = sessions.read()?.accessToken ?: throw FinanceFailure.Unauthorized
        return try { request(token) } catch (failure: FinanceFailure.Unauthorized) {
            sessions.clearIfMatches(token)
            throw failure
        }
    }
}
