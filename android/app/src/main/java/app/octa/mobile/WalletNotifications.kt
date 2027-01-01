package app.octa.mobile

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationManagerCompat
import androidx.core.util.AtomicFile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

private const val WALLET_PACKAGE = "com.google.android.apps.walletnfcrel"

/**
 * Keeps the text of Google Wallet notifications until the web app reads them. Android starts it, even with
 * the app closed. Every other app's notifications are ignored, and nothing is interpreted here: the web
 * does that (src/expenses/wallet.ts), so a fix does not need a new APK.
 */
class WalletListenerService : NotificationListenerService() {
    // Payments posted while the service was not running and still on screen.
    override fun onListenerConnected() {
        runCatching { activeNotifications }.getOrNull()?.forEach(::keep)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) = keep(sbn)

    private fun keep(sbn: StatusBarNotification) {
        if (sbn.packageName != WALLET_PACKAGE) return
        val notification = sbn.notification ?: return
        if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        val extras = notification.extras
        fun read(key: String) = extras.getCharSequence(key)?.toString()?.trim().orEmpty()
        val title = read(Notification.EXTRA_TITLE)
        // The expanded text is the complete one.
        val text = read(Notification.EXTRA_BIG_TEXT).ifEmpty { read(Notification.EXTRA_TEXT) }
        if (title.isEmpty() && text.isEmpty()) return
        // The time the notification was built, unless Wallet sets another. An updated one can carry a new
        // time, so the web also compares the payments (isRepost in src/expenses/wallet.ts).
        val at = if (notification.`when` > 0) notification.`when` else sbn.postTime
        if (WalletNotices.add(this, WalletNotices.notice(sbn.key, title, text, at))) {
            WalletNotificationsPlugin.notifyNotice()
        }
    }
}

/** Notices the web app has not saved yet, oldest first. Outside backups: they say what the user bought. */
object WalletNotices {
    private const val MAX = 300

    fun notice(key: String, title: String, text: String, at: Long): JSONObject =
        JSONObject().put("key", "$key|$at").put("title", title).put("text", text).put("at", at)

    /** The same notification again replaces the one waiting. */
    fun merge(list: JSONArray, notice: JSONObject): JSONArray {
        val others = objects(list).filter { it.getString("key") != notice.getString("key") }
        return JSONArray((others + notice).takeLast(MAX))
    }

    fun without(list: JSONArray, keys: Set<String>): JSONArray =
        JSONArray(objects(list).filter { it.getString("key") !in keys })

    @Synchronized
    fun add(context: Context, notice: JSONObject): Boolean =
        runCatching { write(context, merge(read(context), notice)) }.isSuccess

    @Synchronized
    fun list(context: Context): JSONArray = read(context)

    @Synchronized
    fun remove(context: Context, keys: Set<String>) = write(context, without(read(context), keys))

    private fun objects(list: JSONArray) = (0 until list.length()).map { list.getJSONObject(it) }

    private fun file(context: Context) =
        AtomicFile(File(context.noBackupFilesDir, "wallet_notices.json"))

    private fun read(context: Context): JSONArray =
        runCatching { JSONArray(String(file(context).readFully())) }.getOrDefault(JSONArray())

    private fun write(context: Context, list: JSONArray) {
        val file = file(context)
        val stream = file.startWrite()
        try {
            stream.write(list.toString().toByteArray())
            file.finishWrite(stream)
        } catch (e: Exception) {
            file.failWrite(stream)
            throw e
        }
    }
}

@CapacitorPlugin(name = "WalletNotifications")
class WalletNotificationsPlugin : Plugin() {
    override fun load() {
        active = this
    }

    override fun handleOnDestroy() {
        if (active === this) active = null
    }

    @PluginMethod
    fun status(call: PluginCall) {
        val enabled = NotificationManagerCompat.getEnabledListenerPackages(context)
            .contains(context.packageName)
        call.resolve(JSObject().put("enabled", enabled))
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        if (Build.VERSION.SDK_INT >= 30) {
            val own = Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(
                Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                ComponentName(context, WalletListenerService::class.java).flattenToString()
            )
            // Some phones do not have octa's own screen: then the list of every app.
            if (open(own)) return call.resolve()
        }
        if (open(list)) call.resolve() else call.reject("No notification access settings")
    }

    @PluginMethod
    fun openAppInfo(call: PluginCall) {
        val info = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", context.packageName, null)
        )
        if (open(info)) call.resolve() else call.reject("No app settings")
    }

    @PluginMethod
    fun list(call: PluginCall) {
        call.resolve(JSObject().put("notices", WalletNotices.list(context)))
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        val keys = call.getArray("keys", JSArray())!!.toList<String>().toSet()
        try {
            WalletNotices.remove(context, keys)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Could not update the notices", e)
        }
    }

    private fun open(intent: Intent) = runCatching {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.isSuccess

    companion object {
        @Volatile
        private var active: WalletNotificationsPlugin? = null

        fun notifyNotice() {
            active?.notifyListeners("walletNotice", JSObject())
        }
    }
}
