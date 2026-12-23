package com.nexus.lifeos

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

class HabitsWidgetProvider : AppWidgetProvider() {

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
        when (intent.action) {
            WidgetUpdater.ACTION_REFRESH -> WidgetStore.enqueueImmediateRefresh(context)
            WidgetUpdater.ACTION_TOGGLE_HABIT -> {
                val habitId = intent.getStringExtra(WidgetUpdater.EXTRA_HABIT_ID) ?: return
                val date = intent.getStringExtra(WidgetUpdater.EXTRA_DATE) ?: return
                optimisticallyToggleHabit(context, habitId)
                val payload = JSONObject().apply {
                    put("action", "toggle_habit")
                    put("habitId", habitId)
                    put("date", date)
                }.toString()
                WidgetStore.enqueueImmediateRefresh(context, payload)
            }
        }
    }

    private fun optimisticallyToggleHabit(context: Context, habitId: String) {
        val snapshot = WidgetStore.getCachedSnapshot(context) ?: return
        val habitsObj = snapshot.optJSONObject("habits") ?: return
        val items = habitsObj.optJSONArray("items") ?: return
        var completed = habitsObj.optInt("completedToday", 0)
        for (i in 0 until items.length()) {
            val h = items.getJSONObject(i)
            if (h.optString("id") == habitId) {
                val wasDone = h.optBoolean("doneToday", false)
                val nowDone = !wasDone
                h.put("doneToday", nowDone)
                completed = if (nowDone) completed + 1 else maxOf(0, completed - 1)
                val streak = h.optInt("currentStreak", 0)
                h.put("currentStreak", if (nowDone) streak + 1 else maxOf(0, streak - 1))
                break
            }
        }
        habitsObj.put("completedToday", completed)
        WidgetStore.saveCachedSnapshot(context, snapshot.toString())
        WidgetUpdater.updateAll(context)
    }

    companion object {
        private val ROW_IDS = intArrayOf(
            R.id.habit_row_0, R.id.habit_row_1, R.id.habit_row_2, R.id.habit_row_3, R.id.habit_row_4
        )
        private val CHECK_IDS = intArrayOf(
            R.id.habit_check_0, R.id.habit_check_1, R.id.habit_check_2, R.id.habit_check_3, R.id.habit_check_4
        )
        private val NAME_IDS = intArrayOf(
            R.id.habit_name_0, R.id.habit_name_1, R.id.habit_name_2, R.id.habit_name_3, R.id.habit_name_4
        )
        private val STREAK_IDS = intArrayOf(
            R.id.habit_streak_0, R.id.habit_streak_1, R.id.habit_streak_2, R.id.habit_streak_3, R.id.habit_streak_4
        )

        fun updateAllWidgets(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(
                ComponentName(context, HabitsWidgetProvider::class.java)
            )
            for (id in ids) {
                mgr.updateAppWidget(id, buildViews(context))
            }
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_habits)
            val linked = HealthSyncRunner.getCredentials(context) != null
            val snapshot = WidgetStore.getCachedSnapshot(context)
            val accent = WidgetUpdater.parseAccentColor(snapshot)
            val today = snapshot?.optString("today") ?: ""

            views.setOnClickPendingIntent(
                R.id.widget_habits_root,
                WidgetUpdater.openRoutePendingIntent(context, "/habits", 300)
            )
            views.setOnClickPendingIntent(
                R.id.widget_habits_refresh,
                WidgetUpdater.broadcastPendingIntent(
                    context,
                    HabitsWidgetProvider::class.java,
                    WidgetUpdater.ACTION_REFRESH,
                    301
                )
            )

            for (rowId in ROW_IDS) {
                views.setViewVisibility(rowId, View.GONE)
            }

            if (!linked) {
                views.setTextViewText(R.id.widget_habits_count, "—")
                views.setProgressBar(R.id.widget_habits_progress, 100, 0, false)
                views.setTextViewText(
                    R.id.widget_habits_empty,
                    "Vinculá la app en Ajustes para marcar tus hábitos desde acá."
                )
                views.setViewVisibility(R.id.widget_habits_empty, View.VISIBLE)
                return views
            }

            val habitsObj = snapshot?.optJSONObject("habits")
            val total = habitsObj?.optInt("total", 0) ?: 0
            val done = habitsObj?.optInt("completedToday", 0) ?: 0
            val pct = if (total > 0) ((done * 100) / total).coerceIn(0, 100) else 0

            views.setTextViewText(R.id.widget_habits_count, "$done/$total")
            views.setTextColor(R.id.widget_habits_count, accent)
            views.setProgressBar(R.id.widget_habits_progress, 100, pct, false)

            val items = habitsObj?.optJSONArray("items")
            if (items == null || items.length() == 0) {
                views.setTextViewText(
                    R.id.widget_habits_empty,
                    if (snapshot == null) "Sincronizando hábitos..." else "Creá tus hábitos en Nexus para seguir tus rachas."
                )
                views.setViewVisibility(R.id.widget_habits_empty, View.VISIBLE)
                return views
            }

            views.setViewVisibility(R.id.widget_habits_empty, View.GONE)
            val count = minOf(items.length(), ROW_IDS.size)

            for (i in 0 until count) {
                val h = items.getJSONObject(i)
                val habitId = h.optString("id")
                val name = h.optString("name")
                val doneToday = h.optBoolean("doneToday", false)
                val streak = h.optInt("currentStreak", 0)
                val rawColor = h.optString("color")
                val habitColor = if (rawColor.matches(Regex("^#[0-9a-fA-F]{6}$"))) {
                    runCatching { Color.parseColor(rawColor) }.getOrDefault(accent)
                } else {
                    accent
                }

                views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
                views.setTextViewText(CHECK_IDS[i], if (doneToday) "✓" else "○")
                views.setTextColor(
                    CHECK_IDS[i],
                    if (doneToday) habitColor else Color.parseColor("#A1A1AA")
                )
                views.setTextViewText(NAME_IDS[i], name)
                views.setTextColor(
                    NAME_IDS[i],
                    if (doneToday) Color.parseColor("#71717A") else Color.parseColor("#F4F4F5")
                )
                views.setTextViewText(
                    STREAK_IDS[i],
                    if (streak > 0) "🔥 ${streak}d" else ""
                )

                if (today.isNotBlank()) {
                    views.setOnClickPendingIntent(
                        ROW_IDS[i],
                        WidgetUpdater.broadcastPendingIntent(
                            context,
                            HabitsWidgetProvider::class.java,
                            WidgetUpdater.ACTION_TOGGLE_HABIT,
                            310 + i
                        ) {
                            putExtra(WidgetUpdater.EXTRA_HABIT_ID, habitId)
                            putExtra(WidgetUpdater.EXTRA_DATE, today)
                        }
                    )
                }
            }

            return views
        }
    }
}
