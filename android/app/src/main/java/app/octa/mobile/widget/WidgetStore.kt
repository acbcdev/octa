package app.octa.mobile.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONObject
import java.time.LocalDate
import java.util.Base64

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

data class WidgetStatsDay(
    val met: Int,
    val total: Int,
    val progress: Float,
    val full: Boolean,
    val isGhost: Boolean = false,
)

data class StatsSummary(
    val day: String,
    val days: List<WidgetStatsDay>,
    val fullDays: Int,
    val totalDays: Int,
    val avgPct: Int,
    val todayPct: Int,
    val todayMet: Int,
    val todayTotal: Int,
)

data class ReviewSummary(
    val day: String,
    val today: Int,
    val goal: Int?,
    val streak: Int,
    val met: Boolean,
    val pct: Int,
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

    private val summary = MutableStateFlow<String?>(null)

    fun saveSummaryJson(context: Context, json: String) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val merged = keepIcons(json, prefs.getString(KEY_SUMMARY, null))
        prefs.edit().putString(KEY_SUMMARY, merged).apply()
        summary.value = merged
    }

    /** The web sends the numbers first and the icons later: without icons, keep the previous ones. */
    fun keepIcons(json: String, previous: String?): String {
        if (previous == null) return json
        return runCatching {
            val next = JSONObject(json)
            val icons = JSONObject(previous).optJSONObject("icons")
            if (next.has("icons") || icons == null) json else next.put("icons", icons).toString()
        }.getOrDefault(json)
    }

    /**
     * Collect this inside provideContent: while a Glance session is alive, updateAll() does not
     * run provideGlance again, so a value read outside the composition stays frozen.
     */
    fun summaryJson(context: Context): StateFlow<String?> {
        val saved = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_SUMMARY, null)
        summary.compareAndSet(null, saved)
        return summary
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

    /**
     * On day rollover, Stats keeps its historical days visible instead of blanking out:
     * shifts the window by 1 day and appends a ghost slot for today until the app syncs.
     */
    fun rolloverStatsDays(
        days: List<WidgetStatsDay>,
        isStale: Boolean,
    ): List<WidgetStatsDay> {
        if (!isStale || days.isEmpty()) return days
        return days.drop(1) + WidgetStatsDay(
            met = 0,
            total = 0,
            progress = 0f,
            full = false,
            isGhost = true,
        )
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

    fun parseStats(json: String?): StatsSummary? {
        if (json.isNullOrBlank()) return null
        return runCatching {
            val root = JSONObject(json)
            val day = root.optString("day", "")
            val statsObj = root.optJSONObject("stats") ?: return null
            val array = statsObj.optJSONArray("days")
            val days = mutableListOf<WidgetStatsDay>()
            if (array != null) {
                for (i in 0 until array.length()) {
                    val obj = array.optJSONObject(i) ?: continue
                    days.add(
                        WidgetStatsDay(
                            met = obj.optInt("met", 0),
                            total = obj.optInt("total", 0),
                            progress = obj.optDouble("progress", 0.0).toFloat().coerceIn(0f, 1f),
                            full = obj.optBoolean("full", false),
                        )
                    )
                }
            }
            StatsSummary(
                day = day,
                days = days,
                fullDays = statsObj.optInt("fullDays", 0),
                totalDays = statsObj.optInt("totalDays", days.size),
                avgPct = statsObj.optInt("avgPct", 0),
                todayPct = statsObj.optInt("todayPct", 0),
                todayMet = statsObj.optInt("todayMet", 0),
                todayTotal = statsObj.optInt("todayTotal", 0),
            )
        }.getOrNull()
    }

    fun parseReview(json: String?): ReviewSummary? {
        if (json.isNullOrBlank()) return null
        return runCatching {
            val root = JSONObject(json)
            val day = root.optString("day", "")
            val reviewObj = root.optJSONObject("review") ?: return null
            val today = reviewObj.optInt("today", 0)
            val goal = if (reviewObj.isNull("goal")) null else reviewObj.optInt("goal")
            val streak = reviewObj.optInt("streak", 0)
            val met = reviewObj.optBoolean("met", false)
            val pct = reviewObj.optInt("pct", 0).coerceIn(0, 100)
            ReviewSummary(
                day = day,
                today = today,
                goal = goal,
                streak = streak,
                met = met,
                pct = pct,
            )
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

    fun shouldTintIcon(key: String?): Boolean {
        if (key.isNullOrBlank()) return false
        return key.startsWith("lucide:") && !key.contains('|')
    }

    fun decodeIconBytes(raw: String?): ByteArray? {
        if (raw.isNullOrBlank()) return null
        val base64 = raw.substringAfter("base64,", raw).replace(Regex("\\s+"), "")
        if (base64.isEmpty()) return null
        return runCatching {
            Base64.getDecoder().decode(base64)
        }.getOrNull()
    }

    fun decodeIcon(icons: JSONObject?, key: String?): Bitmap? {
        if (icons == null || key.isNullOrBlank()) return null
        val bytes = decodeIconBytes(icons.optString(key, "")) ?: return null
        return runCatching {
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
    }
}
