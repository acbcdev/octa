package app.octa.mobile

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "TimerNotification")
class TimerNotificationPlugin : Plugin() {
    override fun load() {
        active = this
    }

    override fun handleOnDestroy() {
        if (active === this) active = null
    }

    @PluginMethod
    fun show(call: PluginCall) {
        val title = call.getString("title")
        val since = call.data.optLong("since")
        if (title == null || since <= 0) {
            call.reject("Missing title or since")
            return
        }
        try {
            TimerNotification.showRunning(
                context,
                // A web build that can't handle the actions sends no habitId: no button then.
                habitId = call.getString("habitId"),
                title = title,
                since = since,
                deadline = call.data.optLong("deadline")
            )
            call.resolve()
        } catch (e: SecurityException) {
            call.reject("Notification permission denied", e)
        }
    }

    @PluginMethod
    fun hide(call: PluginCall) {
        TimerNotification.hide(context)
        call.resolve()
    }

    // Taps made since the last call, oldest first, including those made with the app closed.
    @PluginMethod
    fun takeActions(call: PluginCall) {
        call.resolve(JSObject().put("actions", JSArray(TimerActions.take(context))))
    }

    companion object {
        @Volatile
        private var active: TimerNotificationPlugin? = null

        fun notifyAction() {
            active?.notifyListeners("timerAction", JSObject())
        }
    }
}
