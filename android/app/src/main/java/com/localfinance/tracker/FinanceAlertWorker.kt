package com.localfinance.tracker

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.work.*
import com.localfinance.shared.domain.FinanceFailure
import kotlinx.coroutines.CancellationException
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

class FinanceAlertWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as FinanceApplication).container
        val originalToken = container.sessions.read()?.accessToken ?: return Result.success()
        if (!container.settings.enabled || !hasPermission(applicationContext)) return Result.success()
        return try {
            val data = container.repository.dashboard()
            if (data.notifications.isQuiet(ZonedDateTime.now(ZoneId.of(data.notifications.timeZone)).hour)) return Result.success()
            val fresh = data.alerts.filterNot { container.settings.seen(it.key) }
            if (fresh.isEmpty() || isStopped || container.sessions.read()?.accessToken != originalToken || !container.settings.enabled) return Result.success()
            val manager = applicationContext.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "Finance updates", NotificationManager.IMPORTANCE_DEFAULT))
            if (!manager.areNotificationsEnabled()) return Result.success()
            val pending = PendingIntent.getActivity(applicationContext, 41,
                Intent(applicationContext, MainActivity::class.java).putExtra("screen", "Alerts"),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val showDetail = container.settings.showAmounts && fresh.size == 1
            val notification = Notification.Builder(applicationContext, CHANNEL)
                .setSmallIcon(R.drawable.ic_finance)
                .setContentTitle(if (showDetail) fresh.first().title else "${fresh.size} finance updates")
                .setContentText(if (showDetail) fresh.first().detail else "Open Finance to check your updates.")
                .setContentIntent(pending).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build()
            manager.notify(41, notification)
            container.settings.markSeen(fresh.map { it.key })
            Result.success()
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: FinanceFailure.Unauthorized) { schedule(applicationContext, false); Result.success() }
        catch (_: Exception) { if (runAttemptCount < 3) Result.retry() else Result.failure() }
    }
    companion object {
        private const val CHANNEL = "finance-alerts"
        fun hasPermission(context: Context) = Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        fun schedule(context: Context, enabled: Boolean) {
            // Retire the prototype's JobScheduler task on upgrade.
            context.getSystemService(android.app.job.JobScheduler::class.java).cancel(41)
            val work = WorkManager.getInstance(context)
            if (!enabled) {
                work.cancelUniqueWork("finance-alerts")
                context.getSystemService(NotificationManager::class.java).cancel(41)
                return
            }
            val request = PeriodicWorkRequestBuilder<FinanceAlertWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build()
            work.enqueueUniquePeriodicWork("finance-alerts", ExistingPeriodicWorkPolicy.UPDATE, request)
        }
    }
}
