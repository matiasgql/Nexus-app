package com.nexus.lifeos

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class WidgetRefreshWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val actionPayload = inputData.getString(WidgetStore.KEY_ACTION_PAYLOAD)
        if (!actionPayload.isNullOrBlank()) {
            runCatching { WidgetStore.performAction(applicationContext, actionPayload) }
        }
        runCatching { WidgetStore.fetchAndCacheSnapshot(applicationContext) }
        runCatching { WidgetUpdater.updateAll(applicationContext) }
        Result.success()
    }
}
