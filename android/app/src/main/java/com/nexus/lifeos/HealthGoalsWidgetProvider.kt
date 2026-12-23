package com.nexus.lifeos

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews

class HealthGoalsWidgetProvider : AppWidgetProvider() {

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetStore.schedulePeriodicRefresh(context)
        WidgetStore.enqueueImmediateRefresh(context)
    }

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildViews(context))
        }
        if (HealthSyncRunner.getCredentials(context) != null && WidgetStore.isCacheStale(context)) {
            WidgetStore.enqueueImmediateRefresh(context)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == WidgetUpdater.ACTION_REFRESH) {
            WidgetStore.enqueueImmediateRefresh(context)
        }
    }

    companion object {
        private val GOAL_ROW_IDS = intArrayOf(R.id.goal_row_0, R.id.goal_row_1)
        private val GOAL_TITLE_IDS = intArrayOf(R.id.goal_title_0, R.id.goal_title_1)
        private val GOAL_PCT_IDS = intArrayOf(R.id.goal_pct_0, R.id.goal_pct_1)
        private val GOAL_BAR_IDS = intArrayOf(R.id.goal_progress_0, R.id.goal_progress_1)

        fun updateAllWidgets(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(
                ComponentName(context, HealthGoalsWidgetProvider::class.java)
            )
            for (id in ids) {
                mgr.updateAppWidget(id, buildViews(context))
            }
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_health_goals)
            val linked = HealthSyncRunner.getCredentials(context) != null
            val snapshot = WidgetStore.getCachedSnapshot(context)
            val accent = WidgetUpdater.parseAccentColor(snapshot)

            views.setOnClickPendingIntent(
                R.id.widget_health_root,
                WidgetUpdater.openRoutePendingIntent(context, "/health", 400)
            )
            views.setOnClickPendingIntent(
                R.id.widget_health_refresh,
                WidgetUpdater.broadcastPendingIntent(
                    context,
                    HealthGoalsWidgetProvider::class.java,
                    WidgetUpdater.ACTION_REFRESH,
                    401
                )
            )

            for (rowId in GOAL_ROW_IDS) {
                views.setViewVisibility(rowId, View.GONE)
            }

            if (!linked) {
                views.setViewVisibility(R.id.widget_health_bio_row, View.GONE)
                views.setViewVisibility(R.id.widget_health_empty, View.VISIBLE)
                return views
            }

            views.setViewVisibility(R.id.widget_health_bio_row, View.VISIBLE)
            views.setViewVisibility(R.id.widget_health_empty, View.GONE)

            if (snapshot == null) {
                views.setTextViewText(R.id.widget_health_steps, "—")
                views.setTextViewText(R.id.widget_health_sleep, "—")
                views.setTextViewText(R.id.widget_health_weight_val, "—")
                return views
            }

            val health = snapshot.optJSONObject("health")
            val steps = health?.optInt("steps", 0) ?: 0
            val latestSteps = health?.optInt("latestSteps", 0) ?: 0
            val shownSteps = if (steps > 0) steps else latestSteps
            val sleepMin = health?.optInt("sleepMinutes", 0) ?: 0
            val activeCal = health?.optInt("activeCalories", 0) ?: 0
            val hasWeight = health != null && !health.isNull("weightKg")
            val weightKg = if (hasWeight) health!!.optDouble("weightKg", 0.0) else 0.0

            views.setTextViewText(R.id.widget_health_steps, WidgetUpdater.formatSteps(shownSteps))
            views.setTextViewText(R.id.widget_health_sleep, WidgetUpdater.formatSleep(sleepMin))

            if (hasWeight && weightKg > 0.0) {
                views.setTextViewText(R.id.widget_health_weight_label, "PESO")
                views.setTextViewText(
                    R.id.widget_health_weight_val,
                    String.format(java.util.Locale.US, "%.1f kg", weightKg)
                )
            } else {
                views.setTextViewText(R.id.widget_health_weight_label, "CALORÍAS")
                views.setTextViewText(
                    R.id.widget_health_weight_val,
                    if (activeCal > 0) "$activeCal kcal" else "—"
                )
            }

            val goalItems = snapshot.optJSONObject("goals")?.optJSONArray("items")
            if (goalItems != null && goalItems.length() > 0) {
                val count = minOf(goalItems.length(), GOAL_ROW_IDS.size)
                for (i in 0 until count) {
                    val g = goalItems.getJSONObject(i)
                    val pct = g.optInt("progress", 0).coerceIn(0, 100)
                    views.setViewVisibility(GOAL_ROW_IDS[i], View.VISIBLE)
                    views.setTextViewText(GOAL_TITLE_IDS[i], g.optString("title"))
                    views.setTextViewText(GOAL_PCT_IDS[i], "$pct%")
                    views.setTextColor(GOAL_PCT_IDS[i], accent)
                    views.setProgressBar(GOAL_BAR_IDS[i], 100, pct, false)
                    views.setOnClickPendingIntent(
                        GOAL_ROW_IDS[i],
                        WidgetUpdater.openRoutePendingIntent(context, "/metas", 410 + i)
                    )
                }
            }

            return views
        }
    }
}
