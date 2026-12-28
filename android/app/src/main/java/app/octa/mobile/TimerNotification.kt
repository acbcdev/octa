package app.octa.mobile

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.text.format.DateUtils
import androidx.core.app.AlarmManagerCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationCompat.Metric
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.IntentCompat
import com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONArray
import org.json.JSONObject

private const val CHANNEL_ID = "timer_running"
// Shares the ID space with local-notifications: 9001 is the timer alarm.
private const val ALARM_ID = 9001
private const val NOTIFICATION_ID = 9002

private const val ACTION_PAUSE = "app.octa.mobile.TIMER_PAUSE"
private const val ACTION_RESUME = "app.octa.mobile.TIMER_RESUME"

object TimerNotification {
    /** `deadline` 0 = no goal to reach. */
    fun showRunning(context: Context, habitId: String?, title: String, since: Long, deadline: Long) {
        val builder = base(context, title)
            .setWhen(since)
            // On Android 17+ the metric below shows the time; the header would repeat it.
            .setUsesChronometer(Build.VERSION.SDK_INT < 37)
            .setStyle(
                metric(
                    Metric.TimeDifference.forStopwatch(
                        Instant.ofEpochMilli(since),
                        Metric.TimeDifference.FORMAT_CHRONOMETER
                    ),
                    // The platform rejects an empty label.
                    "Cronómetro"
                )
            )
        if (habitId != null) {
            val pause = action(context, ACTION_PAUSE, habitId, title)
                .putExtra("since", since)
                .putExtra("deadline", deadline)
            builder.addAction(0, "Pausar", broadcast(context, pause))
        }
        // The system removes it at the goal, even with the app closed.
        if (deadline > 0) {
            builder.setTimeoutAfter((deadline - System.currentTimeMillis()).coerceAtLeast(1))
        }
        post(context, builder)
    }

    fun hide(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }

    internal fun pause(context: Context, intent: Intent, now: Long) {
        val habitId = intent.getStringExtra("habitId") ?: return
        val title = intent.getStringExtra("title") ?: return
        val elapsed = now - intent.getLongExtra("since", now)
        val deadline = intent.getLongExtra("deadline", 0)

        val alarm = scheduledAlarm(context)
        if (alarm != null) context.getSystemService(AlarmManager::class.java).cancel(alarm)

        val resume = action(context, ACTION_RESUME, habitId, title)
            .putExtra("elapsed", elapsed)
            .putExtra("remaining", if (deadline > 0) deadline - now else 0)
            // Kept so resuming can schedule the same alarm again with the app closed.
            .putExtra("alarm", alarm)
        val builder = base(context, title)
            .setShowWhen(false)
            .setStyle(
                metric(
                    Metric.TimeDifference.forPausedStopwatch(
                        Duration.ofMillis(elapsed),
                        Metric.TimeDifference.FORMAT_CHRONOMETER
                    ),
                    "Pausado"
                )
            )
            .addAction(0, "Reanudar", broadcast(context, resume))
            // Tomorrow the accumulated time no longer applies.
            .setTimeoutAfter((nextMidnight() - now).coerceAtLeast(1))
        if (Build.VERSION.SDK_INT < 37) {
            builder.setContentText("Pausado · ${DateUtils.formatElapsedTime(elapsed / 1000)}")
        }
        post(context, builder)
    }

    internal fun resume(context: Context, intent: Intent, now: Long) {
        val habitId = intent.getStringExtra("habitId") ?: return
        val title = intent.getStringExtra("title") ?: return
        val remaining = intent.getLongExtra("remaining", 0)
        val deadline = if (remaining > 0) now + remaining else 0

        val alarm = IntentCompat.getParcelableExtra(intent, "alarm", PendingIntent::class.java)
        if (alarm != null && deadline > 0) {
            val manager = context.getSystemService(AlarmManager::class.java)
            if (AlarmManagerCompat.canScheduleExactAlarms(manager)) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, deadline, alarm)
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, deadline, alarm)
            }
        }
        showRunning(context, habitId, title, now - intent.getLongExtra("elapsed", 0), deadline)
    }

    private fun base(context: Context, title: String): NotificationCompat.Builder {
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_octa)
            .setContentTitle(title)
            // Without a color, One UI tints the card blue.
            .setColor(0xFF131315.toInt())
            .setOngoing(true)
            // Android 16+: status bar chip, always expanded.
            .setRequestPromotedOngoing(true)
            // Samsung also needs Developer options > "Live notifications for all apps". The undocumented
            // "ongoingActivityNoti.automation" extra avoids that, but One UI then labels it "Gemini Intelligence".
            .setContentIntent(
                PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE)
            )
    }

    // Android 17+: the time is the headline. Older versions keep the standard layout.
    private fun metric(value: Metric.TimeDifference, label: String) =
        NotificationCompat.MetricStyle().addMetric(Metric(value, label))

    private fun post(context: Context, builder: NotificationCompat.Builder) {
        val manager = NotificationManagerCompat.from(context)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Timer en curso", NotificationManager.IMPORTANCE_LOW)
        )
        manager.notify(NOTIFICATION_ID, builder.build())
    }

    private fun action(context: Context, name: String, habitId: String, title: String) =
        Intent(context, TimerActionReceiver::class.java)
            .setAction(name)
            .putExtra("habitId", habitId)
            .putExtra("title", title)

    private fun broadcast(context: Context, intent: Intent) = PendingIntent.getBroadcast(
        context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    // The alarm local-notifications scheduled, looked up the way that plugin does to cancel it.
    private fun scheduledAlarm(context: Context): PendingIntent? {
        val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        return PendingIntent.getBroadcast(
            context,
            ALARM_ID,
            Intent(context, TimedNotificationPublisher::class.java),
            PendingIntent.FLAG_NO_CREATE or mutable
        )
    }

    private fun nextMidnight() =
        LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
}

/** Runs even with the app closed: updates the notification now, and leaves the tap for the web app. */
class TimerActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val now = System.currentTimeMillis()
        val habitId = intent.getStringExtra("habitId") ?: return
        when (intent.action) {
            ACTION_PAUSE -> {
                TimerActions.add(context, "pause", habitId, now)
                TimerNotification.pause(context, intent, now)
            }
            ACTION_RESUME -> {
                TimerActions.add(context, "resume", habitId, now)
                TimerNotification.resume(context, intent, now)
            }
            else -> return
        }
        TimerNotificationPlugin.notifyAction()
    }
}

/** Taps the web app has not applied yet. */
object TimerActions {
    private const val KEY = "actions"

    @Synchronized
    fun add(context: Context, action: String, habitId: String, at: Long) {
        val list = read(context)
            .put(JSONObject().put("action", action).put("habitId", habitId).put("at", at))
        prefs(context).edit().putString(KEY, list.toString()).commit()
    }

    @Synchronized
    fun take(context: Context): String {
        val list = read(context)
        prefs(context).edit().remove(KEY).commit()
        return list.toString()
    }

    private fun read(context: Context) = JSONArray(prefs(context).getString(KEY, null) ?: "[]")

    private fun prefs(context: Context) =
        context.getSharedPreferences("timer_actions", Context.MODE_PRIVATE)
}
