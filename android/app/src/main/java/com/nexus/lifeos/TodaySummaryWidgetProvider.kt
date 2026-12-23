package com.nexus.lifeos

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews

class TodaySummaryWidgetProvider : AppWidgetProvider() {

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
        fun updateAllWidgets(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(
                ComponentName(context, TodaySummaryWidgetProvider::class.java)
            )
            for (id in ids) {
                mgr.updateAppWidget(id, buildViews(context))
            }
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_today_summary)
            val linked = HealthSyncRunner.getCredentials(context) != null
            val snapshot = WidgetStore.getCachedSnapshot(context)
            val accent = WidgetUpdater.parseAccentColor(snapshot)

            views.setOnClickPendingIntent(
                R.id.widget_today_root,
                WidgetUpdater.openRoutePendingIntent(context, "/", 100)
            )
            views.setOnClickPendingIntent(
                R.id.widget_today_tile_tasks,
                WidgetUpdater.openRoutePendingIntent(context, "/tasks", 101)
            )
            views.setOnClickPendingIntent(
                R.id.widget_today_tile_habits,
                WidgetUpdater.openRoutePendingIntent(context, "/habits", 102)
            )
            views.setOnClickPendingIntent(
                R.id.widget_today_tile_health,
                WidgetUpdater.openRoutePendingIntent(context, "/health", 103)
            )
            views.setOnClickPendingIntent(
                R.id.widget_today_finance,
                WidgetUpdater.openRoutePendingIntent(context, "/finanzas", 104)
            )
            views.setOnClickPendingIntent(
                R.id.widget_today_goal,
                WidgetUpdater.openRoutePendingIntent(context, "/metas", 105)
            )
            views.setOnClickPendingIntent(
                R.id.widget_today_refresh,
                WidgetUpdater.broadcastPendingIntent(
                    context,
                    TodaySummaryWidgetProvider::class.java,
                    WidgetUpdater.ACTION_REFRESH,
                    106
                )
            )

            if (!linked) {
                views.setViewVisibility(R.id.widget_today_grid, View.GONE)
                views.setViewVisibility(R.id.widget_today_footer, View.GONE)
                views.setViewVisibility(R.id.widget_today_unlinked, View.VISIBLE)
                views.setTextViewText(R.id.widget_today_score, "—")
                return views
            }

            views.setViewVisibility(R.id.widget_today_grid, View.VISIBLE)
            views.setViewVisibility(R.id.widget_today_footer, View.VISIBLE)
            views.setViewVisibility(R.id.widget_today_unlinked, View.GONE)

            if (snapshot == null) {
                views.setTextViewText(R.id.widget_today_score, "...")
                views.setTextViewText(R.id.widget_today_tasks_val, "—")
                views.setTextViewText(R.id.widget_today_habits_val, "—")
                views.setTextViewText(R.id.widget_today_health_val, "—")
                views.setTextViewText(R.id.widget_today_finance, "Sincronizando...")
                views.setTextViewText(R.id.widget_today_goal, "")
                return views
            }

            val score = snapshot.optInt("score", 0)
            views.setTextViewText(R.id.widget_today_score, "$score%")
            views.setTextColor(R.id.widget_today_score, accent)

            val tasksObj = snapshot.optJSONObject("tasks")
            val pending = tasksObj?.optInt("pendingCount", 0) ?: 0
            views.setTextViewText(R.id.widget_today_tasks_val, "$pending pend.")

            val habitsObj = snapshot.optJSONObject("habits")
            val hDone = habitsObj?.optInt("completedToday", 0) ?: 0
            val hTotal = habitsObj?.optInt("total", 0) ?: 0
            views.setTextViewText(R.id.widget_today_habits_val, "$hDone/$hTotal")

            val healthObj = snapshot.optJSONObject("health")
            val steps = healthObj?.optInt("steps", 0) ?: 0
            val latestSteps = healthObj?.optInt("latestSteps", 0) ?: 0
            val shownSteps = if (steps > 0) steps else latestSteps
            views.setTextViewText(
                R.id.widget_today_health_val,
                "${WidgetUpdater.formatSteps(shownSteps)} p."
            )

            val finObj = snapshot.optJSONObject("finance")
            if (finObj != null) {
                val cur = finObj.optString("currency", "ARS")
                val bal = finObj.optDouble("liquidBalance", 0.0)
                views.setTextViewText(
                    R.id.widget_today_finance,
                    "Disp: ${WidgetUpdater.formatMoney(bal, cur)}"
                )
            } else {
                views.setTextViewText(R.id.widget_today_finance, "Disponible: —")
            }

            val goalItems = snapshot.optJSONObject("goals")?.optJSONArray("items")
            if (goalItems != null && goalItems.length() > 0) {
                val g = goalItems.getJSONObject(0)
                views.setTextViewText(
                    R.id.widget_today_goal,
                    "${g.optString("title")} ${g.optInt("progress")}%"
                )
                views.setTextColor(R.id.widget_today_goal, accent)
            } else {
                views.setTextViewText(R.id.widget_today_goal, "")
            }

            return views
        }
    }
}
