package app.octa.mobile

import androidx.glance.appwidget.updateAll
import app.octa.mobile.widget.HabitsWidget
import app.octa.mobile.widget.StatsWidget
import app.octa.mobile.widget.ReviewWidget
import app.octa.mobile.widget.WidgetStore
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

@CapacitorPlugin(name = "WidgetBridge")
class WidgetBridgePlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @PluginMethod
    fun setSummary(call: PluginCall) {
        val json = call.getString("json")
        if (json.isNullOrBlank()) {
            call.reject("Missing json payload")
            return
        }

        val ctx = context.applicationContext
        WidgetStore.saveSummaryJson(ctx, json)

        scope.launch {
            runCatching { HabitsWidget().updateAll(ctx) }
            runCatching { StatsWidget().updateAll(ctx) }
            runCatching { ReviewWidget().updateAll(ctx) }
            call.resolve()
        }
    }
}
