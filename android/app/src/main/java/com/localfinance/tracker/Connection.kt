package com.localfinance.tracker

import android.annotation.SuppressLint
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.localfinance.shared.domain.DeviceSession
import com.localfinance.shared.domain.SessionStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Secrets are encrypted as one authenticated record; backup is disabled in the manifest. */
class SecureSessionStore(context: Context) : SessionStore {
    private val preferences = context.getSharedPreferences("finance-secure-v2", Context.MODE_PRIVATE)
    private val _signedIn = MutableStateFlow(false)
    val signedIn = _signedIn.asStateFlow()
    init { _signedIn.value = read() != null }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("finance-session-v2", null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("finance-session-v2", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    @Synchronized private fun write(name: String, value: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        val encrypted = Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        check(preferences.edit().putString(name, encrypted).commit()) { "Secure storage unavailable." }
    }
    @Synchronized private fun secret(name: String): String? = runCatching {
        val encoded = preferences.getString(name, null) ?: return null
        val bytes = Base64.decode(encoded, Base64.NO_WRAP)
        require(bytes.size > 28)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        }
        String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8)
    }.getOrNull()

    @Synchronized override fun read(): DeviceSession? {
        val session = runCatching {
            val value = JSONObject(secret("session") ?: return null)
            DeviceSession(value.getString("token"), value.getString("id"), value.getString("expiresAt"))
        }.getOrNull()
        return session
    }
    @Synchronized override fun save(session: DeviceSession) {
        write("session", JSONObject().put("token", session.accessToken).put("id", session.deviceId).put("expiresAt", session.expiresAt).toString())
        _signedIn.value = true
    }
    // Synchronous deletion prevents a killed process from restoring a signed-out credential.
    @SuppressLint("ApplySharedPref")
    @Synchronized override fun clearIfMatches(accessToken: String) {
        if (read()?.accessToken != accessToken) return
        preferences.edit().remove("session").commit()
        _signedIn.value = false
    }
    fun savePending(value: String) = write("pending", value)
    fun pending(): String? = secret("pending")
    @SuppressLint("ApplySharedPref")
    fun clearPending() { preferences.edit().remove("pending").commit() }
}

class NotificationSettings(context: Context) {
    private val preferences = context.getSharedPreferences("finance-preferences", Context.MODE_PRIVATE)
    var enabled: Boolean
        get() = preferences.getBoolean("notifications", false)
        set(value) { preferences.edit().putBoolean("notifications", value).apply() }
    var showAmounts: Boolean
        get() = preferences.getBoolean("notification-amounts", false)
        set(value) { preferences.edit().putBoolean("notification-amounts", value).apply() }
    fun seen(key: String) = preferences.contains("seen:$key")
    fun markSeen(keys: List<String>) {
        val edit = preferences.edit()
        // Bound deduplication storage. Alerts are regenerated from the current reporting window.
        if (preferences.all.keys.count { it.startsWith("seen:") } > 1000) {
            preferences.all.keys.filter { it.startsWith("seen:") }.forEach { edit.remove(it) }
        }
        keys.forEach { edit.putBoolean("seen:$it", true) }; edit.apply()
    }
    fun clearSeen() {
        val edit = preferences.edit()
        preferences.all.keys.filter { it.startsWith("seen:") }.forEach { edit.remove(it) }; edit.apply()
    }
}
