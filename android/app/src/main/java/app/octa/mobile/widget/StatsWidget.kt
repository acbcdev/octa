package app.octa.mobile.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.octa.mobile.MainActivity
import app.octa.mobile.R
import kotlin.math.max
import kotlin.math.roundToInt

class StatsWidget : GlanceAppWidget() {

    companion object {
        private val MEDIUM = DpSize(250.dp, 110.dp)
        private val LARGE = DpSize(250.dp, 250.dp)

        private const val MIN_BAR_FRACTION = 0.12f
        private const val BAR_CORNER_RADIUS_DP = 6f
        private const val BAR_GROUP_SIZE = 7

        // Hoy incomplete bar color (matches review-stats.tsx / Ticket 05 spec)
        private const val TODAY_INCOMPLETE_DARK = 0xFFC9CACC.toInt()
        private const val TODAY_INCOMPLETE_LIGHT = 0xFF2B2C2F.toInt()

        // Other incomplete days: secondary/muted color at 55% opacity (0x8C = 140/255 ≈ 55%)
        private const val MUTED_BAR_DARK = 0x8C8A8C90.toInt()
        private const val MUTED_BAR_LIGHT = 0x8C5C5E63.toInt()

        private const val GREEN_DARK = 0xFF35C26B.toInt()
        private const val GREEN_LIGHT = 0xFF15803D.toInt()
    }

    override val sizeMode = SizeMode.Responsive(setOf(MEDIUM, LARGE))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val raw = WidgetStore.readSummaryJson(context)
        val summary = WidgetStore.parseStats(raw)
        val isStale = summary != null && WidgetStore.isStale(summary.day)

        provideContent {
            val size = LocalSize.current
            val openApp = actionStartActivity<MainActivity>()
            val noHabits = summary != null &&
                summary.todayTotal == 0 &&
                summary.days.all { it.total == 0 }

            when {
                summary == null || isStale -> StaleOrEmptyCard(
                    context = context,
                    text = "Abrí la app",
                    watermarkRes = R.drawable.ic_widget_target,
                    widthDp = size.width.value.coerceAtLeast(250f),
                    heightDp = size.height.value.coerceAtLeast(150f),
                    onClick = openApp,
                )

                noHabits -> StaleOrEmptyCard(
                    context = context,
                    text = "Sin hábitos",
                    watermarkRes = R.drawable.ic_widget_target,
                    widthDp = size.width.value.coerceAtLeast(250f),
                    heightDp = size.height.value.coerceAtLeast(150f),
                    onClick = openApp,
                )

                size.height >= 200.dp -> StatsCard(context, summary, isLarge = true, onClick = openApp)
                else -> StatsCard(context, summary, isLarge = false, onClick = openApp)
            }
        }
    }

    private fun renderBarBitmap(
        context: Context,
        heightDp: Float,
        progress: Float,
        colorArgb: Int,
    ): Bitmap {
        val density = context.resources.displayMetrics.density
        val w = max(1, (20f * density).roundToInt())
        val h = max(1, (heightDp * density).roundToInt())
        val radius = BAR_CORNER_RADIUS_DP * density
        val clamped = max(progress.coerceIn(0f, 1f), MIN_BAR_FRACTION)
        val barTop = h * (1f - clamped)

        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = colorArgb
            style = Paint.Style.FILL
        }
        canvas.drawRoundRect(RectF(0f, barTop, w.toFloat(), h.toFloat()), radius, radius, paint)
        return bitmap
    }

    private fun barColor(isDark: Boolean, day: WidgetStatsDay, isToday: Boolean): Int {
        return when {
            day.full -> if (isDark) GREEN_DARK else GREEN_LIGHT
            isToday -> if (isDark) TODAY_INCOMPLETE_DARK else TODAY_INCOMPLETE_LIGHT
            else -> if (isDark) MUTED_BAR_DARK else MUTED_BAR_LIGHT
        }
    }

    @Composable
    private fun StatsCard(
        context: Context,
        summary: StatsSummary,
        isLarge: Boolean,
        onClick: Action,
    ) {
        val isDark = WidgetTheme.isDark(context)
        val todayFull = summary.todayTotal > 0 && summary.todayMet == summary.todayTotal
        val barHeightDp = if (isLarge) 180f else 84f
        val days = summary.days
        val firstHalf = days.take(BAR_GROUP_SIZE)
        val secondHalf = days.drop(BAR_GROUP_SIZE).take(BAR_GROUP_SIZE)

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(26.dp)
                .background(WidgetTheme.cardBg)
                .padding(vertical = 14.dp)
                .clickable(onClick),
        ) {
            // Header: "14 días" on left, "met/total hoy" on right
            Row(
                modifier = GlanceModifier.fillMaxWidth().padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "${summary.totalDays} días",
                    modifier = GlanceModifier.defaultWeight(),
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = "${summary.todayMet}/${summary.todayTotal}",
                        style = TextStyle(
                            color = if (todayFull) WidgetTheme.green else WidgetTheme.textPrimary,
                            fontSize = 13.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Medium,
                        ),
                    )
                    Text(
                        text = " hoy",
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Normal,
                        ),
                    )
                }
            }

            Spacer(modifier = GlanceModifier.height(12.dp))

            // 14 vertical bars in 2 groups of 7 to stay under Glance's 10-child limit per container.
            // Each bar uses 2dp horizontal padding -> 4dp gap between adjacent bars.
            Row(
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .defaultWeight()
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                BarGroup(
                    context = context,
                    isDark = isDark,
                    days = firstHalf,
                    startIndex = 0,
                    totalCount = days.size,
                    barHeightDp = barHeightDp,
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                )
                if (secondHalf.isNotEmpty()) {
                    BarGroup(
                        context = context,
                        isDark = isDark,
                        days = secondHalf,
                        startIndex = BAR_GROUP_SIZE,
                        totalCount = days.size,
                        barHeightDp = barHeightDp,
                        modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                    )
                }
            }

            // Large: bottom summary row with 3 big 36sp numbers directly from JSON
            if (isLarge) {
                Spacer(modifier = GlanceModifier.height(14.dp))
                Row(
                    modifier = GlanceModifier.fillMaxWidth().padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    StatCell(
                        value = "${summary.fullDays}",
                        suffix = "/${summary.totalDays}",
                        label = "días completos",
                        isDark = isDark,
                        modifier = GlanceModifier.defaultWeight(),
                    )
                    StatCell(
                        value = "${summary.avgPct}",
                        suffix = "%",
                        label = "promedio",
                        isDark = isDark,
                        modifier = GlanceModifier.defaultWeight(),
                    )
                    StatCell(
                        value = "${summary.todayPct}",
                        suffix = "%",
                        label = "hoy",
                        isDark = isDark,
                        modifier = GlanceModifier.defaultWeight(),
                    )
                }
            }
        }
    }

    @Composable
    private fun BarGroup(
        context: Context,
        isDark: Boolean,
        days: List<WidgetStatsDay>,
        startIndex: Int,
        totalCount: Int,
        barHeightDp: Float,
        modifier: GlanceModifier,
    ) {
        Row(
            modifier = modifier,
            verticalAlignment = Alignment.Bottom,
        ) {
            days.forEachIndexed { localIndex, day ->
                val isToday = (startIndex + localIndex) == totalCount - 1
                val barBmp = renderBarBitmap(
                    context = context,
                    heightDp = barHeightDp,
                    progress = day.progress,
                    colorArgb = barColor(isDark, day, isToday),
                )
                Box(
                    modifier = GlanceModifier
                        .defaultWeight()
                        .fillMaxHeight()
                        .padding(horizontal = 2.dp),
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Image(
                        provider = ImageProvider(barBmp),
                        contentDescription = null,
                        contentScale = ContentScale.FillBounds,
                        modifier = GlanceModifier.fillMaxSize(),
                    )
                }
            }
        }
    }

    @Composable
    private fun StatCell(
        value: String,
        suffix: String,
        label: String,
        isDark: Boolean,
        modifier: GlanceModifier,
    ) {
        Column(modifier = modifier) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = value,
                    style = TextStyle(
                        color = WidgetTheme.textPrimary,
                        fontSize = 36.sp,
                        fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                    ),
                )
                Text(
                    text = suffix,
                    modifier = GlanceModifier.padding(bottom = 5.dp, start = 1.dp),
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Normal,
                    ),
                )
            }
            Text(
                text = label,
                maxLines = 1,
                style = TextStyle(
                    color = WidgetTheme.textMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Normal,
                ),
            )
        }
    }
}
