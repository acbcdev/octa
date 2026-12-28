package app.octa.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationCompat.Metric
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Instant

private const val CHANNEL_ID = "timer_running"
// Shares the ID space with local-notifications: 9001 is the timer alarm.
private const val NOTIFICATION_ID = 9002

@CapacitorPlugin(name = "TimerNotification")
class TimerNotificationPlugin : Plugin() {
    @PluginMethod
    fun show(call: PluginCall) {
        val title = call.getString("title")
        val since = call.data.optLong("since")
        if (title == null || since <= 0) {
            call.reject("Missing title or since")
            return
        }
        val deadline = call.data.optLong("deadline")

        val manager = NotificationManagerCompat.from(context)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Timer en curso", NotificationManager.IMPORTANCE_LOW)
        )
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_octa)
            .setContentTitle(title)
            .setWhen(since)
            // On Android 17+ the metric below shows the time; the header would repeat it.
            .setUsesChronometer(Build.VERSION.SDK_INT < 37)
            .setOngoing(true)
            // Android 16+: status bar chip, always expanded.
            .setRequestPromotedOngoing(true)
            // Android 17+: the time is the headline. Older versions keep the standard layout.
            .setStyle(
                NotificationCompat.MetricStyle().addMetric(
                    Metric(
                        Metric.TimeDifference.forStopwatch(
                            Instant.ofEpochMilli(since),
                            Metric.TimeDifference.FORMAT_CHRONOMETER
                        ),
                        // The platform rejects an empty label.
                        "Cronómetro"
                    )
                )
            )
            .setContentIntent(
                PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE)
            )
        // The system removes it at the goal, even with the app closed.
        if (deadline > 0) {
            builder.setTimeoutAfter((deadline - System.currentTimeMillis()).coerceAtLeast(1))
        }
        try {
            manager.notify(NOTIFICATION_ID, builder.build())
            call.resolve()
        } catch (e: SecurityException) {
            call.reject("Notification permission denied", e)
        }
    }

    @PluginMethod
    fun hide(call: PluginCall) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
        call.resolve()
    }
}
