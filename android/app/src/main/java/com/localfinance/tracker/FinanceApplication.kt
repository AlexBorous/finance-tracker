package com.localfinance.tracker

import android.app.Application
import com.localfinance.shared.data.FinanceApi
import com.localfinance.shared.data.financeHttpClient
import com.localfinance.shared.domain.RemoteFinanceRepository
import io.ktor.client.engine.okhttp.OkHttp

class FinanceApplication : Application() {
    val container: AppContainer by lazy { AppContainer(this) }
}
class AppContainer(private val application: Application) {
    val sessions = SecureSessionStore(application)
    val settings = NotificationSettings(application)
    val signIn = SignInManager(sessions)
    private val client = financeHttpClient(OkHttp.create {
        config { followRedirects(false); followSslRedirects(false) }
    })
    val repository = RemoteFinanceRepository(FinanceApi(client, FINANCE_ORIGIN), sessions)
    fun scheduleNotifications(enabled: Boolean) = FinanceAlertWorker.schedule(application, enabled)
}
