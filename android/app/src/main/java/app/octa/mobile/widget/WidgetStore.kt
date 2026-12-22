package app.octa.mobile.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONObject
import java.time.LocalDate

data class WidgetHabitItem(
    val id: String,
    val name: String,
    val icon: String?,
    val kind: String,
    val period: String,
    val metric: String,
    val total: Int,
    val target: Int,
    val pct: Int,
    val status: String,
    val valueText: String,
    val compactValueText: String,
)

data class HabitsSummary(
    val day: String,
    val met: Int,
    val total: Int,
    val items: List<WidgetHabitItem>,
    val icons: JSONObject?,
)

data class WidgetNotebookItem(
    val id: String,
    val name: String,
    val icon: String?,
    val rounds: Int,
)

data class NotebooksSummary(
    val items: List<WidgetNotebookItem>,
    val icons: JSONObject?,
)

object WidgetStore {
    const val PREFS_NAME = "octa_widgets"
    const val KEY_SUMMARY = "summary"
    const val KEY_PENDING_ROUTE = "pending_route"

    fun saveSummaryJson(context: Context, json: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SUMMARY, json)
            .apply()
    }

    fun readSummaryJson(context: Context): String? {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_SUMMARY, null)
    }

    fun savePendingRoute(context: Context, route: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_PENDING_ROUTE, route)
            .apply()
    }

    fun consumePendingRoute(context: Context): String? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val route = prefs.getString(KEY_PENDING_ROUTE, null)
        if (route != null) {
            prefs.edit().remove(KEY_PENDING_ROUTE).apply()
        }
        return route
    }

    fun isStale(summaryDay: String?, today: String = LocalDate.now().toString()): Boolean {
        return summaryDay.isNullOrBlank() || summaryDay != today
    }

    fun parseHabits(json: String?): HabitsSummary? {
        if (json.isNullOrBlank()) return null
        return runCatching {
            val root = JSONObject(json)
            val day = root.optString("day", "")
            val habitsObj = root.optJSONObject("habits") ?: return null
            val met = habitsObj.optInt("met", 0)
            val total = habitsObj.optInt("total", 0)
            val icons = root.optJSONObject("icons")
            val array = habitsObj.optJSONArray("items")
            val items = mutableListOf<WidgetHabitItem>()
            if (array != null) {
                for (i in 0 until array.length()) {
                    val obj = array.optJSONObject(i) ?: continue
                    items.add(
                        WidgetHabitItem(
                            id = obj.optString("id"),
                            name = obj.optString("name"),
                            icon = if (obj.isNull("icon")) null else obj.optString("icon"),
                            kind = obj.optString("kind", "good"),
                            period = obj.optString("period", "day"),
                            metric = obj.optString("metric", "count"),
                            total = obj.optInt("total", 0),
                            target = obj.optInt("target", 0),
                            pct = obj.optInt("pct", 0).coerceIn(0, 100),
                            status = obj.optString("status", "pending"),
                            valueText = obj.optString("valueText", ""),
                            compactValueText = obj.optString("compactValueText", ""),
                        )
                    )
                }
            }
            HabitsSummary(day = day, met = met, total = total, items = items, icons = icons)
        }.getOrNull()
    }

    fun parseNotebooks(json: String?): NotebooksSummary? {
        if (json.isNullOrBlank()) return null
        return runCatching {
            val root = JSONObject(json)
            val icons = root.optJSONObject("icons")
            val array = root.optJSONArray("notebooks") ?: return NotebooksSummary(emptyList(), icons)
            val items = mutableListOf<WidgetNotebookItem>()
            for (i in 0 until array.length()) {
                val obj = array.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").ifBlank { continue }
                items.add(
                    WidgetNotebookItem(
                        id = id,
                        name = obj.optString("name"),
                        icon = if (obj.isNull("icon")) null else obj.optString("icon"),
                        rounds = obj.optInt("rounds", 0).coerceAtLeast(0),
                    )
                )
            }
            NotebooksSummary(items = items, icons = icons)
        }.getOrNull()
    }

    fun decodeIcon(icons: JSONObject?, key: String?): Bitmap? {
        if (icons == null || key.isNullOrBlank()) return null
        val raw = icons.optString(key, "").ifBlank { return null }
        val base64 = raw.substringAfter("base64,", raw)
        return runCatching {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
    }
}
