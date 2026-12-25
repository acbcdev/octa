package app.octa.mobile.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.RectF
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.unit.Dp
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
import androidx.glance.layout.width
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
        private val CELL_1x1 = DpSize(56.dp, 56.dp)
        private val CELL_2x1 = DpSize(130.dp, 56.dp)
        private val CELL_4x1 = DpSize(250.dp, 56.dp)
        private val CELL_2x2 = DpSize(130.dp, 130.dp)
        private val CELL_4x2 = DpSize(250.dp, 130.dp)
        private val CELL_4x4 = DpSize(250.dp, 240.dp)

        private const val MIN_BAR_FRACTION = 0.12f
        private const val BAR_GROUP_SIZE = 7

        private const val TODAY_INCOMPLETE_DARK = 0xFFC9CACC.toInt()
        private const val TODAY_INCOMPLETE_LIGHT = 0xFF2B2C2F.toInt()

        private const val MUTED_BAR_DARK = 0x8C8A8C90.toInt()
        private const val MUTED_BAR_LIGHT = 0x8C5C5E63.toInt()
    }

    override val sizeMode = SizeMode.Responsive(
        setOf(CELL_1x1, CELL_2x1, CELL_4x1, CELL_2x2, CELL_4x2, CELL_4x4),
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val summaryJson = WidgetStore.summaryJson(context)
            val raw by summaryJson.collectAsState()
            val summary = remember(raw) { WidgetStore.parseStats(raw) }
            val isStale = summary != null && WidgetStore.isStale(summary.day)

        provideContent {
            val size = LocalSize.current
            val openApp = actionStartActivity<MainActivity>()
            val isTiny = size.width < 130.dp && size.height < 130.dp
            val noHabits = summary != null &&
                summary.todayTotal == 0 &&
                summary.days.all { it.total == 0 }

            when {
                summary == null -> EmptyWidgetCard(
                    context = context,
                    text = if (isTiny) "Sin datos" else "Sin historial",
                    iconRes = R.drawable.ic_widget_target,
                    isTiny = isTiny,
                    widthDp = size.width.value,
                    heightDp = size.height.value,
                    onClick = openApp,
                )

                noHabits -> EmptyWidgetCard(
                    context = context,
                    text = "Sin hábitos",
                    iconRes = R.drawable.ic_widget_target,
                    isTiny = isTiny,
                    widthDp = size.width.value,
                    heightDp = size.height.value,
                    onClick = openApp,
                )

                size.height < 130.dp && size.width < 130.dp -> TinyStats(context, summary, isStale, openApp)
                size.height < 130.dp && size.width < 250.dp -> CompactWideStats(context, summary, isStale, openApp)
                size.height < 130.dp -> StripStats(context, summary, isStale, openApp)
                size.width < 250.dp -> SquareStats(context, summary, isStale, openApp)
                size.height >= 240.dp -> StatsCard(context, summary, isStale, isLarge = true, onClick = openApp)
                else -> StatsCard(context, summary, isStale, isLarge = false, onClick = openApp)
            }
        }
    }

    private fun renderBarBitmap(
        context: Context,
        isDark: Boolean,
        heightDp: Float,
        day: WidgetStatsDay,
        isToday: Boolean,
        cornerRadiusDp: Float = 5f,
        minFraction: Float = MIN_BAR_FRACTION,
    ): Bitmap {
        val density = context.resources.displayMetrics.density
        val w = max(4, (18f * density).roundToInt())
        val h = max(4, (heightDp * density).roundToInt())
        val radius = cornerRadiusDp * density
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        if (day.isGhost) {
            val strokePx = 1.5f * density
            val barTop = h * 0.72f
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = if (isDark) MUTED_BAR_DARK else MUTED_BAR_LIGHT
                style = Paint.Style.STROKE
                strokeWidth = strokePx
                pathEffect = DashPathEffect(floatArrayOf(3f * density, 2.5f * density), 0f)
            }
            val inset = strokePx / 2f
            canvas.drawRoundRect(
                RectF(inset, barTop, w - inset, h - inset),
                radius,
                radius,
                paint,
            )
            return bitmap
        }

        val clamped = max(day.progress.coerceIn(0f, 1f), minFraction)
        val barTop = h * (1f - clamped)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = barColor(isDark, day, isToday)
            style = Paint.Style.FILL
        }
        canvas.drawRoundRect(RectF(0f, barTop, w.toFloat(), h.toFloat()), radius, radius, paint)
        return bitmap
    }

    private fun barColor(isDark: Boolean, day: WidgetStatsDay, isToday: Boolean): Int {
        return when {
            day.full -> WidgetTheme.greenArgb(isDark)
            isToday -> if (isDark) TODAY_INCOMPLETE_DARK else TODAY_INCOMPLETE_LIGHT
            else -> if (isDark) MUTED_BAR_DARK else MUTED_BAR_LIGHT
        }
    }

    @Composable
    private fun TinyStats(
        context: Context,
        summary: StatsSummary,
        isStale: Boolean,
        onClick: Action,
    ) {
        val isDark = WidgetTheme.isDark(context)
        val rolled = WidgetStore.rolloverStatsDays(summary.days, isStale)
        val last7 = rolled.takeLast(BAR_GROUP_SIZE)

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(22.dp)
                .background(WidgetTheme.cardBg)
                .padding(10.dp)
                .clickable(onClick),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "${summary.avgPct}%",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textPrimary,
                        fontSize = 12.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                    ),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                if (isStale) {
                    StaleDot(context, isDark, sizeDp = 5f)
                } else {
                    Text(
                        text = "7d",
                        maxLines = 1,
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = 9.sp,
                            fontFamily = FontFamily.Monospace,
                        ),
                    )
                }
            }
            Spacer(modifier = GlanceModifier.height(6.dp))
            BarGroup(
                context = context,
                isDark = isDark,
                days = last7,
                startIndex = 0,
                totalCount = last7.size,
                barHeightDp = 42f,
                horizontalPad = 1.dp,
                cornerRadiusDp = 2.5f,
                minFraction = 0.16f,
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
            )
        }
    }

    @Composable
    private fun CompactWideStats(
        context: Context,
        summary: StatsSummary,
        isStale: Boolean,
        onClick: Action,
    ) {
        val isDark = WidgetTheme.isDark(context)
        val days = WidgetStore.rolloverStatsDays(summary.days, isStale)
        val todayFull = !isStale && summary.todayTotal > 0 && summary.todayMet == summary.todayTotal

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(24.dp)
                .background(WidgetTheme.cardBg)
                .padding(horizontal = 12.dp, vertical = 10.dp)
                .clickable(onClick),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "${summary.totalDays} días",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                if (isStale) {
                    StaleChip(context, isDark, compact = true)
                } else {
                    Text(
                        text = "${summary.avgPct}%",
                        maxLines = 1,
                        style = TextStyle(
                            color = if (todayFull) WidgetTheme.green else WidgetTheme.textPrimary,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Medium,
                        ),
                    )
                }
            }
            Spacer(modifier = GlanceModifier.height(8.dp))
            FourteenBars(
                context = context,
                isDark = isDark,
                days = days,
                barHeightDp = 40f,
                horizontalPad = 1.dp,
                cornerRadiusDp = 2.5f,
                minFraction = 0.14f,
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
            )
        }
    }

    @Composable
    private fun StripStats(
        context: Context,
        summary: StatsSummary,
        isStale: Boolean,
        onClick: Action,
    ) {
        val isDark = WidgetTheme.isDark(context)
        val days = WidgetStore.rolloverStatsDays(summary.days, isStale)

        Row(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(24.dp)
                .background(WidgetTheme.cardBg)
                .padding(horizontal = 14.dp, vertical = 10.dp)
                .clickable(onClick),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = GlanceModifier.width(74.dp).fillMaxHeight(),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = "${summary.totalDays} días",
                        maxLines = 1,
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                        ),
                    )
                    if (isStale) {
                        Spacer(modifier = GlanceModifier.width(4.dp))
                        StaleDot(context, isDark, sizeDp = 5f)
                    }
                }
                Spacer(modifier = GlanceModifier.defaultWeight())
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        text = "${summary.avgPct}",
                        maxLines = 1,
                        style = TextStyle(
                            color = WidgetTheme.textPrimary,
                            fontSize = 24.sp,
                            fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                        ),
                    )
                    Text(
                        text = "%",
                        modifier = GlanceModifier.padding(bottom = 3.dp),
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = 11.sp,
                        ),
                    )
                }
                Text(
                    text = "${summary.fullDays}/${summary.totalDays} full",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                    ),
                )
            }
            Spacer(modifier = GlanceModifier.width(12.dp))
            FourteenBars(
                context = context,
                isDark = isDark,
                days = days,
                barHeightDp = 58f,
                horizontalPad = 1.5.dp,
                cornerRadiusDp = 4f,
                minFraction = 0.12f,
                modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
            )
        }
    }

    @Composable
    private fun SquareStats(
        context: Context,
        summary: StatsSummary,
        isStale: Boolean,
        onClick: Action,
    ) {
        val isDark = WidgetTheme.isDark(context)
        val days = WidgetStore.rolloverStatsDays(summary.days, isStale)

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(26.dp)
                .background(WidgetTheme.cardBg)
                .padding(14.dp)
                .clickable(onClick),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "${summary.totalDays} días",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                if (isStale) {
                    StaleChip(context, isDark, compact = true)
                } else {
                    Text(
                        text = "${summary.avgPct}%",
                        maxLines = 1,
                        style = TextStyle(
                            color = WidgetTheme.textPrimary,
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Medium,
                        ),
                    )
                }
            }
            Spacer(modifier = GlanceModifier.height(10.dp))
            FourteenBars(
                context = context,
                isDark = isDark,
                days = days,
                barHeightDp = 80f,
                horizontalPad = 1.dp,
                cornerRadiusDp = 3f,
                minFraction = 0.14f,
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
            )
            Spacer(modifier = GlanceModifier.height(8.dp))
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "${summary.fullDays}/${summary.totalDays} full",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                    ),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                Text(
                    text = if (isStale) "ayer" else "${summary.todayMet}/${summary.todayTotal} hoy",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                    ),
                )
            }
        }
    }

    @Composable
    private fun StatsCard(
        context: Context,
        summary: StatsSummary,
        isStale: Boolean,
        isLarge: Boolean,
        onClick: Action,
    ) {
        val isDark = WidgetTheme.isDark(context)
        val days = WidgetStore.rolloverStatsDays(summary.days, isStale)
        val todayFull = !isStale && summary.todayTotal > 0 && summary.todayMet == summary.todayTotal
        val barHeightDp = if (isLarge) 170f else 90f

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(26.dp)
                .background(WidgetTheme.cardBg)
                .padding(vertical = 14.dp)
                .clickable(onClick),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth().padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "${summary.totalDays} días · ${summary.fullDays} completos",
                    maxLines = 1,
                    modifier = GlanceModifier.defaultWeight(),
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                if (isStale) {
                    StaleChip(context, isDark, compact = false)
                } else {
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
            }

            Spacer(modifier = GlanceModifier.height(12.dp))

            FourteenBars(
                context = context,
                isDark = isDark,
                days = days,
                barHeightDp = barHeightDp,
                horizontalPad = 2.dp,
                cornerRadiusDp = 5f,
                minFraction = MIN_BAR_FRACTION,
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .defaultWeight()
                    .padding(horizontal = 14.dp),
            )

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
                        value = if (isStale) "—" else "${summary.todayPct}",
                        suffix = if (isStale) "" else "%",
                        label = "hoy",
                        isDark = isDark,
                        modifier = GlanceModifier.defaultWeight(),
                    )
                }
            }
        }
    }

    @Composable
    private fun FourteenBars(
        context: Context,
        isDark: Boolean,
        days: List<WidgetStatsDay>,
        barHeightDp: Float,
        horizontalPad: Dp,
        cornerRadiusDp: Float,
        minFraction: Float,
        modifier: GlanceModifier,
    ) {
        val firstHalf = days.take(BAR_GROUP_SIZE)
        val secondHalf = days.drop(BAR_GROUP_SIZE).take(BAR_GROUP_SIZE)
        Row(
            modifier = modifier,
            verticalAlignment = Alignment.Bottom,
        ) {
            BarGroup(
                context = context,
                isDark = isDark,
                days = firstHalf,
                startIndex = 0,
                totalCount = days.size,
                barHeightDp = barHeightDp,
                horizontalPad = horizontalPad,
                cornerRadiusDp = cornerRadiusDp,
                minFraction = minFraction,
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
                    horizontalPad = horizontalPad,
                    cornerRadiusDp = cornerRadiusDp,
                    minFraction = minFraction,
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                )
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
        horizontalPad: Dp,
        cornerRadiusDp: Float,
        minFraction: Float,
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
                    isDark = isDark,
                    heightDp = barHeightDp,
                    day = day,
                    isToday = isToday,
                    cornerRadiusDp = cornerRadiusDp,
                    minFraction = minFraction,
                )
                Box(
                    modifier = GlanceModifier
                        .defaultWeight()
                        .fillMaxHeight()
                        .padding(horizontal = horizontalPad),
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
                        fontSize = 34.sp,
                        fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                    ),
                )
                if (suffix.isNotEmpty()) {
                    Text(
                        text = suffix,
                        modifier = GlanceModifier.padding(bottom = 5.dp, start = 1.dp),
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Normal,
                        ),
                    )
                }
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
