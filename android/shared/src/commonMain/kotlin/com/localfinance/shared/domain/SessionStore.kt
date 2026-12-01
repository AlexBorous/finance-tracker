package com.localfinance.shared.domain

/** Implement with platform secure storage, never a plain preferences token. */
interface SessionStore {
    fun read(): DeviceSession?
    fun save(session: DeviceSession)
    /** An old request must not clear a newer sign-in. */
    fun clearIfMatches(accessToken: String)
}

class DeviceSession(val accessToken: String, val deviceId: String, val expiresAt: String) {
    override fun toString() = "DeviceSession(redacted)"
}

sealed class FinanceFailure : Exception() {
    data object Unauthorized : FinanceFailure()
    data object Network : FinanceFailure()
    data object Server : FinanceFailure()
    data object RateLimited : FinanceFailure()
    data object Incompatible : FinanceFailure()
    data object Conflict : FinanceFailure()
    data object TooLarge : FinanceFailure()
    data object UnsupportedFile : FinanceFailure()
    data object InvalidRequest : FinanceFailure()
}
