package com.nexus.lifeos

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject

class TasksWidgetProvider : AppWidgetProvider() {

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
            WidgetUpdater.ACTION_COMPLETE_TASK -> {
                val taskId = intent.getStringExtra(WidgetUpdater.EXTRA_TASK_ID) ?: return
                optimisticallyCompleteTask(context, taskId)
                val payload = JSONObject().apply {
                    put("action", "complete_task")
                    put("taskId", taskId)
                }.toString()
                WidgetStore.enqueueImmediateRefresh(context, payload)
            }
        }
    }

    private fun optimisticallyCompleteTask(context: Context, taskId: String) {
        val snapshot = WidgetStore.getCachedSnapshot(context) ?: return
        val tasksObj = snapshot.optJSONObject("tasks") ?: return
        val top = tasksObj.optJSONArray("top") ?: return
        val nextTop = JSONArray()
        for (i in 0 until top.length()) {
            val item = top.getJSONObject(i)
            if (item.optString("id") != taskId) {
                nextTop.put(item)
            }
        }
        tasksObj.put("top", nextTop)
        tasksObj.put("pendingCount", maxOf(0, tasksObj.optInt("pendingCount", 1) - 1))
        WidgetStore.saveCachedSnapshot(context, snapshot.toString())
        WidgetUpdater.updateAll(context)
    }

    companion object {
        private val ROW_IDS = intArrayOf(
            R.id.task_row_0, R.id.task_row_1, R.id.task_row_2, R.id.task_row_3, R.id.task_row_4
        )
        private val CHECK_IDS = intArrayOf(
            R.id.task_check_0, R.id.task_check_1, R.id.task_check_2, R.id.task_check_3, R.id.task_check_4
        )
        private val TITLE_IDS = intArrayOf(
            R.id.task_title_0, R.id.task_title_1, R.id.task_title_2, R.id.task_title_3, R.id.task_title_4
        )
        private val META_IDS = intArrayOf(
            R.id.task_meta_0, R.id.task_meta_1, R.id.task_meta_2, R.id.task_meta_3, R.id.task_meta_4
        )

        fun updateAllWidgets(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(
                ComponentName(context, TasksWidgetProvider::class.java)
            )
            for (id in ids) {
                mgr.updateAppWidget(id, buildViews(context))
            }
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_tasks)
            val linked = HealthSyncRunner.getCredentials(context) != null
            val snapshot = WidgetStore.getCachedSnapshot(context)
            val today = snapshot?.optString("today") ?: ""

            views.setOnClickPendingIntent(
                R.id.widget_tasks_root,
                WidgetUpdater.openRoutePendingIntent(context, "/tasks", 200)
            )
            views.setOnClickPendingIntent(
                R.id.widget_tasks_add,
                WidgetUpdater.openRoutePendingIntent(context, "/tasks", 201)
            )
            views.setOnClickPendingIntent(
                R.id.widget_tasks_refresh,
                WidgetUpdater.broadcastPendingIntent(
                    context,
                    TasksWidgetProvider::class.java,
                    WidgetUpdater.ACTION_REFRESH,
                    202
                )
            )

            for (rowId in ROW_IDS) {
                views.setViewVisibility(rowId, View.GONE)
            }

            if (!linked) {
                views.setTextViewText(R.id.widget_tasks_count, "—")
                views.setTextViewText(
                    R.id.widget_tasks_empty,
                    "Vinculá la app en Ajustes para ver y completar tus tareas."
                )
                views.setViewVisibility(R.id.widget_tasks_empty, View.VISIBLE)
                return views
            }

            val tasksObj = snapshot?.optJSONObject("tasks")
            val pending = tasksObj?.optInt("pendingCount", 0) ?: 0
            val top = tasksObj?.optJSONArray("top")
            views.setTextViewText(R.id.widget_tasks_count, "$pending pend.")

            if (top == null || top.length() == 0) {
                views.setTextViewText(
                    R.id.widget_tasks_empty,
                    if (snapshot == null) "Sincronizando tareas..." else "Sin tareas pendientes. ¡Todo al día!"
                )
                views.setViewVisibility(R.id.widget_tasks_empty, View.VISIBLE)
                return views
            }

            views.setViewVisibility(R.id.widget_tasks_empty, View.GONE)
            val count = minOf(top.length(), ROW_IDS.size)

            for (i in 0 until count) {
                val t = top.getJSONObject(i)
                val taskId = t.optString("id")
                val title = t.optString("title")
                val prio = t.optString("priority", "media")
                val due = if (t.isNull("dueDate")) "" else t.optString("dueDate")
                val goalTarget = if (t.isNull("goalTarget")) 0 else t.optInt("goalTarget", 0)
                val goalCurrent = if (t.isNull("goalCurrent")) 0 else t.optInt("goalCurrent", 0)

                val metaParts = mutableListOf<String>()
                if (goalTarget > 0) {
                    metaParts.add("$goalCurrent/$goalTarget")
                } else {
                    when (prio) {
                        "alta" -> metaParts.add("Alta")
                        "baja" -> metaParts.add("Baja")
                    }
                }
                if (due.isNotBlank()) {
                    metaParts.add(if (due == today) "Hoy" else due.takeLast(5))
                }

                val metaColor = when {
                    prio == "alta" -> Color.parseColor("#F87171")
                    due.isNotBlank() && due <= today -> Color.parseColor("#F59E0B")
                    prio == "baja" -> Color.parseColor("#34D399")
                    else -> Color.parseColor("#A1A1AA")
                }

                views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
                views.setTextViewText(TITLE_IDS[i], title)
                views.setTextViewText(META_IDS[i], metaParts.joinToString(" · "))
                views.setTextColor(META_IDS[i], metaColor)
                views.setTextViewText(CHECK_IDS[i], "○")
                views.setTextColor(CHECK_IDS[i], metaColor)

                views.setOnClickPendingIntent(
                    CHECK_IDS[i],
                    WidgetUpdater.broadcastPendingIntent(
                        context,
                        TasksWidgetProvider::class.java,
                        WidgetUpdater.ACTION_COMPLETE_TASK,
                        210 + i
                    ) {
                        putExtra(WidgetUpdater.EXTRA_TASK_ID, taskId)
                    }
                )
                views.setOnClickPendingIntent(
                    TITLE_IDS[i],
                    WidgetUpdater.openRoutePendingIntent(context, "/tasks", 220 + i)
                )
            }

            return views
        }
    }
}
