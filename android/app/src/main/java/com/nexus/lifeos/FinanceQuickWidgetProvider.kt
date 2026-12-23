package com.nexus.lifeos

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews

class FinanceQuickWidgetProvider : AppWidgetProvider() {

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
                ComponentName(context, FinanceQuickWidgetProvider::class.java)
            )
            for (id in ids) {
                mgr.updateAppWidget(id, buildViews(context))
            }
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_finance_quick)
            val linked = HealthSyncRunner.getCredentials(context) != null
            val snapshot = WidgetStore.getCachedSnapshot(context)

            views.setOnClickPendingIntent(
                R.id.widget_finance_root,
                WidgetUpdater.openRoutePendingIntent(context, "/finanzas", 500)
            )
            views.setOnClickPendingIntent(
                R.id.widget_quick_hoy,
                WidgetUpdater.openRoutePendingIntent(context, "/", 501)
            )
            views.setOnClickPendingIntent(
                R.id.widget_quick_tasks,
                WidgetUpdater.openRoutePendingIntent(context, "/tasks", 502)
            )
            views.setOnClickPendingIntent(
                R.id.widget_quick_finance,
                WidgetUpdater.openRoutePendingIntent(context, "/finanzas", 503)
            )
            views.setOnClickPendingIntent(
                R.id.widget_quick_metas,
                WidgetUpdater.openRoutePendingIntent(context, "/metas", 504)
            )
            views.setOnClickPendingIntent(
                R.id.widget_finance_refresh,
                WidgetUpdater.broadcastPendingIntent(
                    context,
                    FinanceQuickWidgetProvider::class.java,
                    WidgetUpdater.ACTION_REFRESH,
                    505
                )
            )

            if (!linked) {
                views.setViewVisibility(R.id.widget_finance_kpi_row, View.GONE)
                views.setViewVisibility(R.id.widget_finance_unlinked, View.VISIBLE)
                views.setTextViewText(R.id.widget_finance_month, "")
                return views
            }

            views.setViewVisibility(R.id.widget_finance_kpi_row, View.VISIBLE)
            views.setViewVisibility(R.id.widget_finance_unlinked, View.GONE)

            val fin = snapshot?.optJSONObject("finance")
            if (fin == null) {
                views.setTextViewText(R.id.widget_finance_liquid, "—")
                views.setTextViewText(R.id.widget_finance_cards, "—")
                views.setTextViewText(R.id.widget_finance_expenses, "")
                views.setTextViewText(R.id.widget_finance_month, "")
                return views
            }

            val cur = fin.optString("currency", "ARS")
            val month = fin.optString("month", "")
            val liquid = fin.optDouble("liquidBalance", 0.0)
            val cards = fin.optDouble("cardsDueMonth", 0.0)
            val exp = fin.optDouble("monthExpense", 0.0)

            views.setTextViewText(R.id.widget_finance_month, month)
            views.setTextViewText(
                R.id.widget_finance_liquid,
                WidgetUpdater.formatMoney(liquid, cur)
            )
            views.setTextViewText(
                R.id.widget_finance_cards,
                "Tarj: ${WidgetUpdater.formatMoney(cards, cur)}"
            )
            views.setTextViewText(
                R.id.widget_finance_expenses,
                "Gastos: ${WidgetUpdater.formatMoney(exp, cur)}"
            )

            return views
        }
    }
}
