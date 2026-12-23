package com.nexus.lifeos

import android.content.Context
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.TimeZone
import java.util.concurrent.TimeUnit

object WidgetStore {
    private const val PREFS_NAME = "nexus_widget_cache"
    private const val KEY_SNAPSHOT_JSON = "snapshot_json"
    private const val KEY_LAST_UPDATED_MS = "last_updated_ms"
    const val PERIODIC_WORK_NAME = "nexus_widget_periodic_refresh"
    const val KEY_ACTION_PAYLOAD = "action_payload"
    private const val STALE_THRESHOLD_MS = 5 * 60 * 1000L

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getCachedSnapshot(context: Context): JSONObject? {
        val raw = prefs(context).getString(KEY_SNAPSHOT_JSON, null) ?: return null
        return runCatching { JSONObject(raw) }.getOrNull()
    }

    fun saveCachedSnapshot(context: Context, jsonStr: String) {
        prefs(context).edit()
            .putString(KEY_SNAPSHOT_JSON, jsonStr)
            .putLong(KEY_LAST_UPDATED_MS, System.currentTimeMillis())
            .apply()
    }

    fun isCacheStale(context: Context): Boolean {
        val last = prefs(context).getLong(KEY_LAST_UPDATED_MS, 0L)
        return last == 0L || (System.currentTimeMillis() - last) > STALE_THRESHOLD_MS
    }

    private fun httpClient(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    fun fetchAndCacheSnapshot(context: Context): JSONObject? {
        val creds = HealthSyncRunner.getCredentials(context) ?: return null
        val (serverUrl, apiKey) = creds
        val tzOffset = -(TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60000)

        val req = Request.Builder()
            .url("$serverUrl/api/widgets/snapshot?tzOffset=$tzOffset")
            .addHeader("Authorization", "Bearer $apiKey")
            .get()
            .build()

        return runCatching {
            httpClient().newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use null
                val bodyStr = resp.body?.string() ?: return@use null
                val json = JSONObject(bodyStr)
                saveCachedSnapshot(context, bodyStr)
                json
            }
        }.getOrNull()
    }

    fun performAction(context: Context, actionJson: String): Boolean {
        val creds = HealthSyncRunner.getCredentials(context) ?: return false
        val (serverUrl, apiKey) = creds

        val req = Request.Builder()
            .url("$serverUrl/api/widgets/action")
            .addHeader("Authorization", "Bearer $apiKey")
            .addHeader("Content-Type", "application/json")
            .post(actionJson.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        return runCatching {
            httpClient().newCall(req).execute().use { resp -> resp.isSuccessful }
        }.getOrDefault(false)
    }

    fun schedulePeriodicRefresh(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val request = PeriodicWorkRequestBuilder<WidgetRefreshWorker>(
            30,
            TimeUnit.MINUTES
        )
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            PERIODIC_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun enqueueImmediateRefresh(context: Context, actionPayload: String? = null) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val builder = OneTimeWorkRequestBuilder<WidgetRefreshWorker>()
            .setConstraints(constraints)

        if (!actionPayload.isNullOrBlank()) {
            builder.setInputData(
                Data.Builder()
                    .putString(KEY_ACTION_PAYLOAD, actionPayload)
                    .build()
            )
        }

        WorkManager.getInstance(context).enqueue(builder.build())
    }
}
