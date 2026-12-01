package com.localfinance.tracker

import android.net.Uri
import android.util.Base64
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom

const val FINANCE_ORIGIN = BuildConfig.FINANCE_ORIGIN

/** Browser authentication is platform-specific. Code exchange and API access are shared. */
class SignInManager(private val store: SecureSessionStore) {
    private val random = SecureRandom()
    private fun nonce() = ByteArray(32).also(random::nextBytes).let(::base64url)
    fun start(): Uri {
        val verifier = nonce()
        val state = nonce()
        val challenge = base64url(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))
        store.savePending(JSONObject().put("verifier", verifier).put("state", state).put("createdAt", System.currentTimeMillis()).toString())
        return Uri.parse("$FINANCE_ORIGIN/mobile/authorize").buildUpon().appendQueryParameter("challenge", challenge).appendQueryParameter("state", state).build()
    }
    fun consumeCallback(uri: Uri): SignInCode {
        require(uri.scheme == "com.localfinance.tracker" && uri.host == "auth" && uri.path == "/callback" && uri.fragment == null)
        require(uri.getQueryParameters("state").size == 1 && uri.getQueryParameters("code").size == 1)
        val pending = JSONObject(store.pending() ?: error("No pending sign-in."))
        val age = System.currentTimeMillis() - pending.getLong("createdAt")
        require(age in 0..600_000)
        val state = uri.getQueryParameter("state") ?: error("Missing sign-in state.")
        require(MessageDigest.isEqual(state.toByteArray(), pending.getString("state").toByteArray()))
        val code = uri.getQueryParameter("code") ?: error("Missing authorization code.")
        require(Regex("[A-Za-z0-9_-]{43}").matches(code))
        store.clearPending()
        return SignInCode(code, pending.getString("verifier"))
    }
    private fun base64url(value: ByteArray) = Base64.encodeToString(value, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
}
class SignInCode(val code: String, val verifier: String) { override fun toString() = "SignInCode(redacted)" }
