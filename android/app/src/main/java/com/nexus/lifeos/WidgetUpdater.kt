package com.nexus.lifeos

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.abs

object WidgetUpdater {
    const val ACTION_REFRESH = "com.nexus.lifeos.WIDGET_REFRESH"
    const val ACTION_COMPLETE_TASK = "com.nexus.lifeos.WIDGET_COMPLETE_TASK"
    const val ACTION_TOGGLE_HABIT = "com.nexus.lifeos.WIDGET_TOGGLE_HABIT"
    const val EXTRA_TASK_ID = "task_id"
    const val EXTRA_HABIT_ID = "habit_id"
    const val EXTRA_DATE = "date"

    fun openRoutePendingIntent(
        context: Context,
        route: String,
        requestCode: Int
    ): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(MainActivity.EXTRA_NEXUS_ROUTE, route)
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun broadcastPendingIntent(
        context: Context,
        receiverClass: Class<*>,
        action: String,
        requestCode: Int,
        extras: (Intent.() -> Unit)? = null
    ): PendingIntent {
        val intent = Intent(context, receiverClass).apply {
            this.action = action
            extras?.invoke(this)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun parseAccentColor(snapshot: JSONObject?): Int {
        val raw = snapshot?.optString("accentColor")
        if (!raw.isNullOrBlank() && raw.matches(Regex("^#[0-9a-fA-F]{6}$"))) {
            return runCatching { Color.parseColor(raw) }.getOrDefault(Color.parseColor("#0A84FF"))
        }
        return Color.parseColor("#0A84FF")
    }

    fun formatSteps(steps: Int): String {
        return when {
            steps >= 1000 -> String.format(Locale.US, "%.1fk", steps / 1000.0)
            steps > 0 -> steps.toString()
            else -> "0"
        }
    }

    fun formatSleep(minutes: Int): String {
        if (minutes <= 0) return "—"
        val h = minutes / 60
        val m = minutes % 60
        return "${h}h ${m}m"
    }

    fun formatMoney(amount: Double, currency: String): String {
        val sign = if (amount < 0) "-" else ""
        val absVal = abs(amount)
        val nf = NumberFormat.getIntegerInstance(Locale("es", "AR"))
        return "$sign$currency ${nf.format(Math.round(absVal))}"
    }

    fun updateAll(context: Context) {
        TodaySummaryWidgetProvider.updateAllWidgets(context)
        TasksWidgetProvider.updateAllWidgets(context)
        HabitsWidgetProvider.updateAllWidgets(context)
        HealthGoalsWidgetProvider.updateAllWidgets(context)
        FinanceQuickWidgetProvider.updateAllWidgets(context)
    }
}
