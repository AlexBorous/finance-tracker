package com.localfinance.tracker

import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.localfinance.shared.domain.DeviceSession
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.security.MessageDigest
import android.util.Base64

@RunWith(AndroidJUnit4::class)
class MobileSecurityTest {
    private val context = ApplicationProvider.getApplicationContext<FinanceApplication>()
    @Test fun keystoreRoundTripAndConditionalDeletion() {
        val store = SecureSessionStore(context)
        val token = "synthetic-test-token-do-not-use"
        store.save(DeviceSession(token,"instrumented-phone","2027-01-01T00:00:00Z"))
        try {
            assertEquals(token,store.read()?.accessToken)
            val ciphertext = context.getSharedPreferences("finance-secure-v2",0).getString("session",null)!!
            assertFalse(ciphertext.contains(token))
            store.clearIfMatches("old-token")
            assertNotNull(store.read())
            store.clearIfMatches(token)
            assertNull(store.read())
        } finally { store.clearIfMatches(token) }
    }
    @Test fun browserChallengeIsS256AndCallbackIsBoundToPendingState() {
        val store = SecureSessionStore(context)
        val signIn = SignInManager(store)
        val authorization = signIn.start()
        val pending = JSONObject(store.pending()!!)
        val expectedChallenge = Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(pending.getString("verifier").toByteArray()),Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        assertEquals(expectedChallenge,authorization.getQueryParameter("challenge"))
        val code = "c".repeat(43)
        val wrong = Uri.parse("com.localfinance.tracker://auth/callback?code=$code&state=wrong")
        assertThrows(IllegalArgumentException::class.java) { signIn.consumeCallback(wrong) }
        assertNotNull(store.pending())
        val correct = Uri.parse("com.localfinance.tracker://auth/callback?code=$code&state=${pending.getString("state")}")
        val consumed = signIn.consumeCallback(correct)
        assertEquals(pending.getString("verifier"),consumed.verifier)
        assertNull(store.pending())
        assertThrows(IllegalStateException::class.java) { signIn.consumeCallback(correct) }
    }
}
