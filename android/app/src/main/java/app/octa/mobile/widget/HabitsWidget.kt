package app.octa.mobile.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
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
        private val CELL_1x1 = DpSize(56.dp, 56.dp)
        private val CELL_2x1 = DpSize(130.dp, 56.dp)
        private val CELL_4x1 = DpSize(250.dp, 56.dp)
        private val CELL_2x2 = DpSize(130.dp, 130.dp)
        private val CELL_4x2 = DpSize(250.dp, 130.dp)
        private val CELL_4x4 = DpSize(250.dp, 240.dp)
    }

    override val sizeMode = SizeMode.Responsive(
        setOf(CELL_1x1, CELL_2x1, CELL_4x1, CELL_2x2, CELL_4x2, CELL_4x4),
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val summaryJson = WidgetStore.summaryJson(context)
            val raw by summaryJson.collectAsState()
            val summary = remember(raw) { WidgetStore.parseHabits(raw) }
            val isStale = summary != null && WidgetStore.isStale(summary.day)

        provideContent {
            val size = LocalSize.current
            val openApp = actionStartActivity<MainActivity>()
            val isTiny = size.width < 130.dp && size.height < 130.dp

            when {
                summary == null -> EmptyWidgetCard(
                    context = context,
                    text = if (isTiny) "Sin datos" else "Abrí Octa",
                    iconRes = R.drawable.ic_widget_target,
                    isTiny = isTiny,
                    widthDp = size.width.value,
                    heightDp = size.height.value,
                    onClick = openApp,
                )

                summary.items.isEmpty() -> EmptyWidgetCard(
                    context = context,
                    text = "Sin hábitos",
                    iconRes = R.drawable.ic_widget_target,
                    isTiny = isTiny,
                    widthDp = size.width.value,
                    heightDp = size.height.value,
                    onClick = openApp,
                )

                size.height < 130.dp && size.width < 130.dp -> TinyHabits(context, summary, isStale, openApp)
                size.height < 130.dp && size.width < 250.dp -> CompactWideHabits(context, summary, isStale, openApp)
                size.height < 130.dp -> StripHabits(context, summary, isStale, openApp)
                size.width < 250.dp -> SquareHabits(context, summary, isStale, openApp)
                size.height < 240.dp -> MediumHabits(context, summary, isStale, openApp)
                else -> LargeHabits(context, summary, isStale, openApp)
            }
        }
    }
}

@Composable
private fun TinyHabits(
    context: Context,
    summary: HabitsSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val displayMet = if (isStale) 0 else summary.met
    val pct = if (!isStale && summary.total > 0) ((summary.met * 100f) / summary.total).toInt() else 0
    val allDone = !isStale && summary.total > 0 && summary.met >= summary.total
    val bg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = 84f,
        heightDp = 84f,
        cornerRadiusDp = 22f,
        pct = pct,
        verticalFill = true,
        fillCardBase = true,
    )
    val targetBmp = WidgetTheme.tintedIconBitmap(
        context = context,
        resId = R.drawable.ic_widget_target,
        colorArgb = WidgetTheme.mutedArgb(isDark),
        sizeDp = 14f,
    )
    val digits = displayMet.toString().length + summary.total.toString().length
    val numSize = if (digits > 3) 22f else 28f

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
            modifier = GlanceModifier.fillMaxSize().padding(10.dp),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Image(
                    provider = ImageProvider(targetBmp),
                    contentDescription = null,
                    modifier = GlanceModifier.size(14.dp),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                if (isStale) {
                    StaleDot(context, isDark, sizeDp = 5f)
                } else if (allDone) {
                    val checkBmp = WidgetTheme.tintedIconBitmap(
                        context,
                        R.drawable.ic_widget_check,
                        WidgetTheme.greenArgb(isDark),
                        13f,
                    )
                    Image(
                        provider = ImageProvider(checkBmp),
                        contentDescription = null,
                        modifier = GlanceModifier.size(13.dp),
                    )
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "$displayMet",
                    maxLines = 1,
                    style = TextStyle(
                        color = when {
                            isStale -> WidgetTheme.textMuted
                            allDone -> WidgetTheme.green
                            else -> WidgetTheme.textPrimary
                        },
                        fontSize = numSize.sp,
                        fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                    ),
                )
                Text(
                    text = "/${summary.total}",
                    maxLines = 1,
                    modifier = GlanceModifier.padding(bottom = 3.dp, start = 1.dp),
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Normal,
                    ),
                )
            }
        }
    }
}

@Composable
private fun CompactWideHabits(
    context: Context,
    summary: HabitsSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val displayMet = if (isStale) 0 else summary.met
    val pct = if (!isStale && summary.total > 0) ((summary.met * 100f) / summary.total).toInt() else 0
    val allDone = !isStale && summary.total > 0 && summary.met >= summary.total
    val bg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = 176f,
        heightDp = 82f,
        cornerRadiusDp = 24f,
        pct = pct,
        verticalFill = false,
        fillCardBase = true,
    )
    val digits = displayMet.toString().length + summary.total.toString().length
    val numSize = if (digits > 3) 26f else 32f
    val nextLabel = when {
        isStale -> "Tocar para hoy"
        allDone -> "Todo hecho"
        else -> summary.items.firstOrNull { it.status == "pending" || it.status == "over" }?.name ?: "Todo hecho"
    }
    val dots = summary.items.take(4)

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
            modifier = GlanceModifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Hábitos",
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
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        dots.forEachIndexed { idx, item ->
                            if (idx > 0) Spacer(modifier = GlanceModifier.width(4.dp))
                            val colorArgb = when (item.status) {
                                "done", "clean" -> WidgetTheme.greenArgb(isDark)
                                "over" -> WidgetTheme.redArgb(isDark)
                                else -> WidgetTheme.mutedArgb(isDark)
                            }
                            val dotBmp = WidgetTheme.dotBitmap(context, colorArgb, 6f)
                            Image(
                                provider = ImageProvider(dotBmp),
                                contentDescription = null,
                                modifier = GlanceModifier.size(6.dp),
                            )
                        }
                    }
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.Bottom,
            ) {
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        text = "$displayMet",
                        maxLines = 1,
                        style = TextStyle(
                            color = when {
                                isStale -> WidgetTheme.textMuted
                                allDone -> WidgetTheme.green
                                else -> WidgetTheme.textPrimary
                            },
                            fontSize = numSize.sp,
                            fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                        ),
                    )
                    Text(
                        text = "/${summary.total}",
                        maxLines = 1,
                        modifier = GlanceModifier.padding(bottom = 4.dp, start = 1.dp),
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Normal,
                        ),
                    )
                }
                Spacer(modifier = GlanceModifier.width(8.dp))
                Text(
                    text = nextLabel,
                    maxLines = 1,
                    modifier = GlanceModifier.defaultWeight().padding(bottom = 4.dp),
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 11.sp,
                        textAlign = TextAlign.End,
                    ),
                )
            }
        }
    }
}

@Composable
private fun StripHabits(
    context: Context,
    summary: HabitsSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val visible = summary.items.take(5)
    val emptySlots = (5 - visible.size).coerceAtLeast(0)
    val iconColor = if (isStale) WidgetTheme.mutedArgb(isDark) else WidgetTheme.inkArgb(isDark)
    val greenColor = WidgetTheme.greenArgb(isDark)

    Box(
        modifier = GlanceModifier
            .fillMaxSize()
            .cornerRadius(24.dp)
            .background(WidgetTheme.cardBg)
            .padding(6.dp)
            .clickable(onClick),
    ) {
        Row(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            visible.forEachIndexed { index, item ->
                if (index > 0) Spacer(modifier = GlanceModifier.width(6.dp))
                val tileBg = WidgetTheme.renderProgressBitmap(
                    context = context,
                    isDark = isDark,
                    widthDp = 64f,
                    heightDp = 70f,
                    cornerRadiusDp = 16.dp.value,
                    pct = if (isStale) 0 else item.pct,
                    verticalFill = true,
                    fillCardBase = false,
                )
                val iconBitmap = WidgetTheme.resolveIconBitmap(
                    context = context,
                    icons = summary.icons,
                    key = item.icon,
                    fallbackRes = R.drawable.ic_widget_target,
                    iconColor = iconColor,
                    sizeDp = 16f,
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
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .padding(horizontal = 4.dp, vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Image(
                            provider = ImageProvider(iconBitmap),
                            contentDescription = null,
                            modifier = GlanceModifier.size(16.dp),
                        )
                        Spacer(modifier = GlanceModifier.defaultWeight())
                        if (!isStale && item.status == "done") {
                            val checkBmp = WidgetTheme.tintedIconBitmap(
                                context,
                                R.drawable.ic_widget_check,
                                greenColor,
                                13f,
                            )
                            Image(
                                provider = ImageProvider(checkBmp),
                                contentDescription = null,
                                modifier = GlanceModifier.size(13.dp),
                            )
                        } else {
                            Text(
                                text = if (isStale) "—" else item.compactValueText,
                                maxLines = 1,
                                style = TextStyle(
                                    color = when {
                                        isStale -> WidgetTheme.textMuted
                                        item.status == "clean" -> WidgetTheme.green
                                        item.status == "over" -> WidgetTheme.red
                                        else -> WidgetTheme.textMuted
                                    },
                                    fontSize = 10.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Medium,
                                    textAlign = TextAlign.Center,
                                ),
                            )
                        }
                        Text(
                            text = item.name,
                            maxLines = 1,
                            style = TextStyle(
                                color = if (isStale) WidgetTheme.textMuted else WidgetTheme.textPrimary,
                                fontSize = 10.sp,
                                textAlign = TextAlign.Center,
                            ),
                        )
                    }
                }
            }
            repeat(emptySlots) {
                Spacer(modifier = GlanceModifier.width(6.dp))
                Spacer(modifier = GlanceModifier.defaultWeight())
            }
        }
    }
}

@Composable
private fun SquareHabits(
    context: Context,
    summary: HabitsSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val displayMet = if (isStale) 0 else summary.met
    val pct = if (!isStale && summary.total > 0) ((summary.met * 100f) / summary.total).toInt() else 0
    val allDone = !isStale && summary.total > 0 && summary.met >= summary.total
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
        watermarkSizeDp = 84f,
        watermarkOffsetDp = -16f,
    )
    val bigSize = WidgetTheme.bigNumberSizeSp(displayMet, summary.total)
    val denomSize = bigSize * 0.45f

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
            modifier = GlanceModifier.fillMaxSize().padding(14.dp),
            verticalAlignment = Alignment.Vertical.Top,
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Hábitos",
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                if (isStale) {
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    StaleChip(context, isDark, compact = true)
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "$displayMet",
                    style = TextStyle(
                        color = when {
                            isStale -> WidgetTheme.textMuted
                            allDone -> WidgetTheme.green
                            else -> WidgetTheme.textPrimary
                        },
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
            if (isStale) {
                Text(
                    text = "Ayer: ${summary.met}/${summary.total}",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 11.sp,
                    ),
                )
            }
        }
    }
}

@Composable
private fun MediumHabits(
    context: Context,
    summary: HabitsSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val iconColor = if (isStale) WidgetTheme.mutedArgb(isDark) else WidgetTheme.inkArgb(isDark)
    val greenColor = WidgetTheme.greenArgb(isDark)
    val visible = summary.items.take(4)

    Box(
        modifier = GlanceModifier
            .fillMaxSize()
            .cornerRadius(26.dp)
            .background(WidgetTheme.cardBg)
            .padding(8.dp)
            .clickable(onClick),
    ) {
        Column(modifier = GlanceModifier.fillMaxSize()) {
            visible.forEachIndexed { index, item ->
                if (index > 0) Spacer(modifier = GlanceModifier.height(6.dp))
                HabitRow(
                    context = context,
                    isDark = isDark,
                    summary = summary,
                    item = item,
                    isStale = isStale,
                    iconColor = iconColor,
                    greenColor = greenColor,
                    rowHeightDp = 36f,
                    modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
                )
            }
        }
    }
}

@Composable
private fun LargeHabits(
    context: Context,
    summary: HabitsSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val iconColor = if (isStale) WidgetTheme.mutedArgb(isDark) else WidgetTheme.inkArgb(isDark)
    val greenColor = WidgetTheme.greenArgb(isDark)
    val size = LocalSize.current
    val count = summary.items.size
    val availableHeightDp = size.height.value - 16f - (count - 1) * 6f
    val rowHeightDp = if (count > 0) availableHeightDp / count else 0f
    val expandRows = count in 1..5 && rowHeightDp >= 44f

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
                        isStale = isStale,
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
                            isStale = isStale,
                            iconColor = iconColor,
                            greenColor = greenColor,
                            rowHeightDp = 44f,
                            modifier = GlanceModifier.fillMaxWidth().height(44.dp),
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
    isStale: Boolean,
    iconColor: Int,
    greenColor: Int,
    rowHeightDp: Float,
    modifier: GlanceModifier,
) {
    val rowBg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = 320f,
        heightDp = rowHeightDp.coerceAtLeast(34f),
        cornerRadiusDp = 16f,
        pct = if (isStale) 0 else item.pct,
        verticalFill = false,
        fillCardBase = false,
    )
    val iconBitmap = WidgetTheme.resolveIconBitmap(
        context = context,
        icons = summary.icons,
        key = item.icon,
        fallbackRes = R.drawable.ic_widget_target,
        iconColor = iconColor,
        sizeDp = 18f,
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
            modifier = GlanceModifier.fillMaxSize().padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Image(
                provider = ImageProvider(iconBitmap),
                contentDescription = null,
                modifier = GlanceModifier.size(18.dp),
            )
            Spacer(modifier = GlanceModifier.width(10.dp))
            Text(
                text = item.name,
                maxLines = 1,
                modifier = GlanceModifier.defaultWeight(),
                style = TextStyle(
                    color = if (isStale) WidgetTheme.textMuted else WidgetTheme.textPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
            Spacer(modifier = GlanceModifier.width(8.dp))
            if (!isStale && item.status == "done") {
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
                    text = if (isStale) "—" else item.valueText,
                    maxLines = 1,
                    style = TextStyle(
                        color = when {
                            isStale -> WidgetTheme.textMuted
                            item.status == "clean" -> WidgetTheme.green
                            item.status == "over" -> WidgetTheme.red
                            else -> WidgetTheme.textMuted
                        },
                        fontSize = 12.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Medium,
                    ),
                )
            }
        }
    }
}
