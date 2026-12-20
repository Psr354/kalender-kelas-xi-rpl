package id.sekeluarga.kalender

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

class RundownWidget : AppWidgetProvider() {
    override fun onEnabled(context: Context) {
        RefreshWorker.schedule(context)
        RefreshWorker.refreshNow(context)
    }

    override fun onDisabled(context: Context) {
        RefreshWorker.cancel(context)
    }

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        RefreshWorker.schedule(context)
        ids.forEach { manager.updateAppWidget(it, render(context)) }
        RefreshWorker.refreshNow(context)
    }

    companion object {
        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, RundownWidget::class.java))
            ids.forEach { manager.updateAppWidget(it, render(context)) }
        }

        private fun render(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_rundown)
            val cal = Calendar.getInstance()
            val dateKey = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.time)
            val nowMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)

            val state = if (RundownStore.isSignedOut(context)) {
                WidgetState.SignedOut
            } else {
                RundownParser.nextState(RundownStore.plansJson(context), dateKey, nowMinutes)
            }

            val (label, title, detail) = when (state) {
                WidgetState.SignedOut -> Triple("RUNDOWN", "Belum masuk", "Ketuk untuk login")
                WidgetState.Empty -> Triple("RUNDOWN HARI INI", "Belum ada rundown", "Ketuk untuk menambah")
                WidgetState.AllDone -> Triple("RUNDOWN HARI INI", "Semua aktivitas selesai", "Kerja bagus!")
                is WidgetState.Next -> {
                    val a = state.activity
                    val until = state.minutesUntilStart
                    val timing = when {
                        until > 0 -> "Mulai ${a.start} • $until menit lagi"
                        else -> "Sedang berlangsung • sampai ${a.end}"
                    }
                    Triple("BERIKUTNYA", a.title.ifEmpty { "Aktivitas" }, timing)
                }
            }
            views.setTextViewText(R.id.widget_label, label)
            views.setTextViewText(R.id.widget_title, title)
            views.setTextViewText(R.id.widget_detail, detail)

            val open = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(MainActivity.EXTRA_PATH, "/#rundown")
            }
            views.setOnClickPendingIntent(
                R.id.widget_root,
                PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE),
            )
            return views
        }
    }
}
