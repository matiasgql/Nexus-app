package com.nexus.lifeos

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class HealthSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        return@withContext try {
            val outcome = HealthSyncRunner.sync(applicationContext, daysBack = 7)
            if (outcome.ok) {
                runCatching {
                    WidgetStore.fetchAndCacheSnapshot(applicationContext)
                    WidgetUpdater.updateAll(applicationContext)
                }
                Result.success()
            } else {
                Result.retry()
            }
        } catch (_: Throwable) {
            Result.retry()
        }
    }

    companion object {
        const val UNIQUE_WORK_NAME = "nexus_health_periodic_sync"
    }
}
