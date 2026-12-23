package com.nexus.lifeos

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

@CapacitorPlugin(name = "HealthSync")
class HealthSyncPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var permissionLauncher: ActivityResultLauncher<Set<String>>
    private var pendingPermCall: PluginCall? = null

    override fun load() {
        permissionLauncher = bridge.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract()
        ) { granted ->
            val call = pendingPermCall
            pendingPermCall = null
            if (call != null) {
                val res = JSObject().apply {
                    put("granted", granted.isNotEmpty())
                    put("grantedCount", granted.size)
                    put(
                        "hasBackgroundPermission",
                        granted.contains(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND)
                    )
                }
                call.resolve(res)
            }
        }
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            val res = JSObject().apply {
                put("available", false)
                put("sdkStatus", status.toString())
                put("hasPermissions", false)
                put("hasBackgroundPermission", false)
            }
            call.resolve(res)
            return
        }

        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            try {
                val granted = client.permissionController.getGrantedPermissions()
                val res = JSObject().apply {
                    put("available", true)
                    put("sdkStatus", "AVAILABLE")
                    put("hasPermissions", granted.isNotEmpty())
                    put(
                        "hasBackgroundPermission",
                        granted.contains(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND)
                    )
                }
                call.resolve(res)
            } catch (t: Throwable) {
                call.reject("Error checking Health Connect: ${t.message}")
            }
        }
    }

    @PluginMethod
    fun requestHealthPermissions(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect is not available on this device")
            return
        }

        val client = HealthConnectClient.getOrCreate(context)
        val perms = HealthSyncRunner.allPermissions(client)
        pendingPermCall = call
        bridge.activity.runOnUiThread {
            permissionLauncher.launch(perms)
        }
    }

    @PluginMethod
    fun configureSync(call: PluginCall) {
        val serverUrl = call.getString("serverUrl")
        val apiKey = call.getString("apiKey")
        val intervalHours = (call.getInt("intervalHours") ?: 2).coerceIn(1, 24)

        if (serverUrl.isNullOrBlank() || apiKey.isNullOrBlank()) {
            call.reject("serverUrl and apiKey are required")
            return
        }

        HealthSyncRunner.saveCredentials(context, serverUrl, apiKey)

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val request = PeriodicWorkRequestBuilder<HealthSyncWorker>(
            intervalHours.toLong(),
            TimeUnit.HOURS
        )
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            HealthSyncWorker.UNIQUE_WORK_NAME,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )

        WidgetStore.schedulePeriodicRefresh(context)
        WidgetStore.enqueueImmediateRefresh(context)

        val res = JSObject().apply {
            put("scheduled", true)
            put("intervalHours", intervalHours)
        }
        call.resolve(res)
    }

    @PluginMethod
    fun syncNow(call: PluginCall) {
        val daysBack = (call.getInt("daysBack") ?: 7).coerceIn(1, 90)
        scope.launch {
            try {
                val outcome = HealthSyncRunner.sync(context, daysBack)
                if (outcome.ok) {
                    WidgetStore.enqueueImmediateRefresh(context)
                }
                val res = JSObject().apply {
                    put("ok", outcome.ok)
                    put("summariesSent", outcome.summariesSent)
                    put("workoutsSent", outcome.workoutsSent)
                    if (outcome.syncedAt != null) put("syncedAt", outcome.syncedAt)
                    if (outcome.error != null) put("error", outcome.error)
                }
                call.resolve(res)
            } catch (t: Throwable) {
                val res = JSObject().apply {
                    put("ok", false)
                    put("error", t.message ?: "Sync failed")
                }
                call.resolve(res)
            }
        }
    }

    @PluginMethod
    fun refreshWidgets(call: PluginCall) {
        scope.launch {
            try {
                val snap = WidgetStore.fetchAndCacheSnapshot(context)
                WidgetUpdater.updateAll(context)
                call.resolve(JSObject().apply { put("ok", snap != null) })
            } catch (_: Throwable) {
                call.resolve(JSObject().apply { put("ok", false) })
            }
        }
    }

    @PluginMethod
    fun pinWidget(call: PluginCall) {
        val type = call.getString("type") ?: "today"
        val providerClass = when (type) {
            "today" -> TodaySummaryWidgetProvider::class.java
            "tasks" -> TasksWidgetProvider::class.java
            "habits" -> HabitsWidgetProvider::class.java
            "health" -> HealthGoalsWidgetProvider::class.java
            "finance" -> FinanceQuickWidgetProvider::class.java
            else -> {
                call.reject("Unknown widget type: $type")
                return
            }
        }

        val mgr = AppWidgetManager.getInstance(context)
        if (!mgr.isRequestPinAppWidgetSupported) {
            call.resolve(JSObject().apply {
                put("supported", false)
                put("requested", false)
            })
            return
        }

        WidgetStore.schedulePeriodicRefresh(context)
        WidgetStore.enqueueImmediateRefresh(context)

        bridge.activity.runOnUiThread {
            try {
                val ok = mgr.requestPinAppWidget(ComponentName(context, providerClass), null, null)
                call.resolve(JSObject().apply {
                    put("supported", true)
                    put("requested", ok)
                })
            } catch (_: Throwable) {
                call.resolve(JSObject().apply {
                    put("supported", false)
                    put("requested", false)
                })
            }
        }
    }

    @PluginMethod
    fun getWidgetDiagnostics(call: PluginCall) {
        try {
            val mgr = AppWidgetManager.getInstance(context)
            val providers = mgr.getInstalledProvidersForPackage(context.packageName, null)
            val classes = listOf(
                TodaySummaryWidgetProvider::class.java,
                TasksWidgetProvider::class.java,
                HabitsWidgetProvider::class.java,
                HealthGoalsWidgetProvider::class.java,
                FinanceQuickWidgetProvider::class.java
            )
            var activeCount = 0
            for (cls in classes) {
                activeCount += mgr.getAppWidgetIds(ComponentName(context, cls)).size
            }
            val names = JSArray()
            for (p in providers) {
                names.put(p.provider.shortClassName)
            }
            val res = JSObject().apply {
                put("registeredCount", providers.size)
                put("activeCount", activeCount)
                put("pinSupported", mgr.isRequestPinAppWidgetSupported)
                put("providerNames", names)
            }
            call.resolve(res)
        } catch (t: Throwable) {
            call.resolve(JSObject().apply {
                put("registeredCount", 0)
                put("activeCount", 0)
                put("pinSupported", false)
                put("providerNames", JSArray())
                put("error", t.message ?: "Diagnostics failed")
            })
        }
    }

    @PluginMethod
    fun openBatteryOptimizationSettings(call: PluginCall) {
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().apply { put("opened", true) })
        } catch (_: Throwable) {
            val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(fallback)
            call.resolve(JSObject().apply { put("opened", true) })
        }
    }
}
