package app.octa.mobile.widget

import android.content.Context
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
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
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
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import app.octa.mobile.MainActivity
import app.octa.mobile.R

class HabitsWidget : GlanceAppWidget() {

    companion object {
        private val SMALL = DpSize(110.dp, 110.dp)
        private val MEDIUM = DpSize(250.dp, 110.dp)
        private val LARGE = DpSize(250.dp, 250.dp)
    }

    override val sizeMode = SizeMode.Responsive(setOf(SMALL, MEDIUM, LARGE))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val raw = WidgetStore.readSummaryJson(context)
        val summary = WidgetStore.parseHabits(raw)
        val isStale = summary != null && WidgetStore.isStale(summary.day)

        provideContent {
            val size = LocalSize.current
            val openApp = actionStartActivity<MainActivity>()

            when {
                summary == null || isStale -> StaleOrEmptyCard(
                    context = context,
                    text = "Abrí la app",
                    watermarkRes = R.drawable.ic_widget_target,
                    widthDp = size.width.value.coerceAtLeast(150f),
                    heightDp = size.height.value.coerceAtLeast(150f),
                    onClick = openApp,
                )

                summary.items.isEmpty() -> StaleOrEmptyCard(
                    context = context,
                    text = "Sin hábitos",
                    watermarkRes = R.drawable.ic_widget_target,
                    widthDp = size.width.value.coerceAtLeast(150f),
                    heightDp = size.height.value.coerceAtLeast(150f),
                    onClick = openApp,
                )

                size.height >= 200.dp -> LargeHabits(context, summary, openApp)
                size.width >= 200.dp -> MediumHabits(context, summary, openApp)
                else -> SmallHabits(context, summary, openApp)
            }
        }
    }
}

@Composable
private fun SmallHabits(context: Context, summary: HabitsSummary, onClick: Action) {
    val isDark = WidgetTheme.isDark(context)
    val pct = if (summary.total > 0) ((summary.met * 100f) / summary.total).toInt() else 0
    val allDone = summary.total > 0 && summary.met >= summary.total
    val bg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = 170f,
        heightDp = 170f,
        cornerRadiusDp = 26f,
        pct = pct,
        verticalFill = true,
        fillCardBase = true,
        watermarkRes = R.drawable.ic_widget_target,
        watermarkSizeDp = 88f,
        watermarkOffsetDp = -18f,
    )
    val bigSize = WidgetTheme.bigNumberSizeSp(summary.met, summary.total)
    val denomSize = (bigSize * 0.45f)

    Box(
        modifier = GlanceModifier.fillMaxSize().clickable(onClick),
        contentAlignment = Alignment.TopStart,
    ) {
        Image(
            provider = ImageProvider(bg),
            contentDescription = null,
            contentScale = ContentScale.FillBounds,
            modifier = GlanceModifier.fillMaxSize(),
        )
        Column(
            modifier = GlanceModifier.fillMaxSize().padding(16.dp),
            verticalAlignment = Alignment.Vertical.Top,
        ) {
            Text(
                text = "Hábitos",
                style = TextStyle(
                    color = WidgetTheme.textMuted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "${summary.met}",
                    style = TextStyle(
                        color = if (allDone) WidgetTheme.green else WidgetTheme.textPrimary,
                        fontSize = bigSize.sp,
                        fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                    ),
                )
                Text(
                    text = "/${summary.total}",
                    modifier = GlanceModifier.padding(bottom = 8.dp, start = 2.dp),
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = denomSize.sp,
                        fontWeight = FontWeight.Normal,
                    ),
                )
            }
        }
    }
}

@Composable
private fun MediumHabits(context: Context, summary: HabitsSummary, onClick: Action) {
    val isDark = WidgetTheme.isDark(context)
    val visible = summary.items.take(5)
    val emptySlots = (5 - visible.size).coerceAtLeast(0)
    val iconColor = if (isDark) 0xFFF2F2F2.toInt() else 0xFF111113.toInt()
    val greenColor = if (isDark) 0xFF35C26B.toInt() else 0xFF15803D.toInt()

    Box(
        modifier = GlanceModifier
            .fillMaxSize()
            .cornerRadius(26.dp)
            .background(WidgetTheme.cardBg)
            .padding(8.dp)
            .clickable(onClick),
    ) {
        Row(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            visible.forEachIndexed { index, item ->
                if (index > 0) Spacer(modifier = GlanceModifier.width(8.dp))
                val tileBg = WidgetTheme.renderProgressBitmap(
                    context = context,
                    isDark = isDark,
                    widthDp = 64f,
                    heightDp = 140f,
                    cornerRadiusDp = 18f,
                    pct = item.pct,
                    verticalFill = true,
                    fillCardBase = false,
                )
                val iconBitmap = WidgetTheme.resolveIconBitmap(
                    context = context,
                    icons = summary.icons,
                    key = item.icon,
                    fallbackRes = R.drawable.ic_widget_target,
                    iconColor = iconColor,
                    sizeDp = 22f,
                )

                Box(
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(
                        provider = ImageProvider(tileBg),
                        contentDescription = null,
                        contentScale = ContentScale.FillBounds,
                        modifier = GlanceModifier.fillMaxSize(),
                    )
                    Column(
                        modifier = GlanceModifier.fillMaxSize().padding(horizontal = 4.dp, vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Image(
                            provider = ImageProvider(iconBitmap),
                            contentDescription = null,
                            modifier = GlanceModifier.size(22.dp),
                        )
                        Spacer(modifier = GlanceModifier.defaultWeight())
                        if (item.status == "done") {
                            val checkBmp = WidgetTheme.tintedIconBitmap(
                                context,
                                R.drawable.ic_widget_check,
                                greenColor,
                                16f,
                            )
                            Image(
                                provider = ImageProvider(checkBmp),
                                contentDescription = null,
                                modifier = GlanceModifier.size(16.dp),
                            )
                        } else {
                            Text(
                                text = item.compactValueText,
                                maxLines = 1,
                                style = TextStyle(
                                    color = when (item.status) {
                                        "clean" -> WidgetTheme.green
                                        "over" -> WidgetTheme.red
                                        else -> WidgetTheme.textMuted
                                    },
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Medium,
                                    textAlign = TextAlign.Center,
                                ),
                            )
                        }
                        Spacer(modifier = GlanceModifier.height(2.dp))
                        Text(
                            text = item.name,
                            maxLines = 2,
                            style = TextStyle(
                                color = WidgetTheme.textPrimary,
                                fontSize = 11.sp,
                                textAlign = TextAlign.Center,
                            ),
                        )
                    }
                }
            }
            repeat(emptySlots) {
                Spacer(modifier = GlanceModifier.width(8.dp))
                Spacer(modifier = GlanceModifier.defaultWeight())
            }
        }
    }
}

@Composable
private fun LargeHabits(context: Context, summary: HabitsSummary, onClick: Action) {
    val isDark = WidgetTheme.isDark(context)
    val iconColor = if (isDark) 0xFFF2F2F2.toInt() else 0xFF111113.toInt()
    val greenColor = if (isDark) 0xFF35C26B.toInt() else 0xFF15803D.toInt()
    val size = LocalSize.current
    val count = summary.items.size
    val availableHeightDp = size.height.value - 16f - (count - 1) * 6f
    val rowHeightDp = if (count > 0) availableHeightDp / count else 0f
    val expandRows = count in 1..5 && rowHeightDp >= 46f

    Box(
        modifier = GlanceModifier
            .fillMaxSize()
            .cornerRadius(26.dp)
            .background(WidgetTheme.cardBg)
            .padding(8.dp)
            .clickable(onClick),
    ) {
        if (expandRows) {
            Column(modifier = GlanceModifier.fillMaxSize()) {
                summary.items.forEachIndexed { index, item ->
                    if (index > 0) Spacer(modifier = GlanceModifier.height(6.dp))
                    HabitRow(
                        context = context,
                        isDark = isDark,
                        summary = summary,
                        item = item,
                        iconColor = iconColor,
                        greenColor = greenColor,
                        rowHeightDp = rowHeightDp,
                        modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
                    )
                }
            }
        } else {
            LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
                items(summary.items, itemId = { it.id.hashCode().toLong() }) { item ->
                    Column(modifier = GlanceModifier.fillMaxWidth().padding(bottom = 6.dp)) {
                        HabitRow(
                            context = context,
                            isDark = isDark,
                            summary = summary,
                            item = item,
                            iconColor = iconColor,
                            greenColor = greenColor,
                            rowHeightDp = 46f,
                            modifier = GlanceModifier.fillMaxWidth().height(46.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HabitRow(
    context: Context,
    isDark: Boolean,
    summary: HabitsSummary,
    item: WidgetHabitItem,
    iconColor: Int,
    greenColor: Int,
    rowHeightDp: Float,
    modifier: GlanceModifier,
) {
    val rowBg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = 320f,
        heightDp = rowHeightDp,
        cornerRadiusDp = 18f,
        pct = item.pct,
        verticalFill = false,
        fillCardBase = false,
    )
    val iconBitmap = WidgetTheme.resolveIconBitmap(
        context = context,
        icons = summary.icons,
        key = item.icon,
        fallbackRes = R.drawable.ic_widget_target,
        iconColor = iconColor,
        sizeDp = 20f,
    )

    Box(
        modifier = modifier,
        contentAlignment = Alignment.CenterStart,
    ) {
        Image(
            provider = ImageProvider(rowBg),
            contentDescription = null,
            contentScale = ContentScale.FillBounds,
            modifier = GlanceModifier.fillMaxSize(),
        )
        Row(
            modifier = GlanceModifier.fillMaxSize().padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Image(
                provider = ImageProvider(iconBitmap),
                contentDescription = null,
                modifier = GlanceModifier.size(20.dp),
            )
            Spacer(modifier = GlanceModifier.width(10.dp))
            Text(
                text = item.name,
                maxLines = 1,
                modifier = GlanceModifier.defaultWeight(),
                style = TextStyle(
                    color = WidgetTheme.textPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
            Spacer(modifier = GlanceModifier.width(8.dp))
            if (item.status == "done") {
                val checkBmp = WidgetTheme.tintedIconBitmap(
                    context,
                    R.drawable.ic_widget_check,
                    greenColor,
                    18f,
                )
                Image(
                    provider = ImageProvider(checkBmp),
                    contentDescription = null,
                    modifier = GlanceModifier.size(18.dp),
                )
            } else {
                Text(
                    text = item.valueText,
                    maxLines = 1,
                    style = TextStyle(
                        color = when (item.status) {
                            "clean" -> WidgetTheme.green
                            "over" -> WidgetTheme.red
                            else -> WidgetTheme.textMuted
                        },
                        fontSize = 13.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Medium,
                    ),
                )
            }
        }
    }
}
