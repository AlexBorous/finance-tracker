package com.localfinance.shared.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Dashboard(
    val version: Int,
    val generatedAt: String,
    val year: Int,
    val tax: TaxSummary,
    val alerts: List<FinanceAlert>,
    val notifications: NotificationSchedule,
    val transactions: List<Transaction>,
    val cash: CashPlan? = null,
)

/** All amounts are integer euro cents. Null means unconfirmed, never zero. */
@Serializable
data class TaxSummary(
    val total: Long?,
    val incomeAdditional: Long?,
    val vatRemaining: Long?,
    val receiptCharge: Long?,
    val recordedVatDifference: Long,
    val recordedProfit: Long,
    val age: Int,
    val children: Int,
)

@Serializable
data class Transaction(
    val id: Long,
    val date: String,
    val description: String,
    @SerialName("amount_cents") val amountCents: Long,
    val currency: String,
    val scope: String,
    val category: String? = null,
    @SerialName("account_name") val accountName: String? = null,
    val note: String? = null,
    val revision: Long = 0,
    @SerialName("receipt_count") val receiptCount: Int = 0,
)

@Serializable
data class FinanceAlert(
    val key: String,
    val kind: String,
    val title: String,
    val detail: String,
    val href: String,
    val severity: String,
)

@Serializable
data class NotificationSchedule(val quietStart: Int, val quietEnd: Int, val timeZone: String) {
    fun isQuiet(hour: Int): Boolean = when {
        quietStart == quietEnd -> false
        quietStart < quietEnd -> hour >= quietStart && hour < quietEnd
        else -> hour >= quietStart || hour < quietEnd
    }
}

@Serializable
data class TransactionPage(val version: Int, val transactions: List<Transaction>, val nextCursor: String?)

@Serializable
internal class TokenResponse(val version: Int, val accessToken: String, val deviceId: String, val expiresAt: String, val tokenType: String) {
    override fun toString() = "TokenResponse(redacted)"
}

@Serializable
internal class TokenRequest(val code: String, val codeVerifier: String) {
    override fun toString() = "TokenRequest(redacted)"
}
