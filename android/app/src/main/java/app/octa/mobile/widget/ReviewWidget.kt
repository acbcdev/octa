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
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.octa.mobile.MainActivity
import app.octa.mobile.R

class ReviewWidget : GlanceAppWidget() {

    companion object {
        private val CELL_1x1 = DpSize(56.dp, 56.dp)
        private val CELL_2x1 = DpSize(130.dp, 56.dp)
        private val CELL_4x1 = DpSize(250.dp, 56.dp)
        private val CELL_2x2 = DpSize(130.dp, 130.dp)
        private val CELL_4x2 = DpSize(250.dp, 130.dp)
    }

    override val sizeMode = SizeMode.Responsive(
        setOf(CELL_1x1, CELL_2x1, CELL_4x1, CELL_2x2, CELL_4x2),
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val summaryJson = WidgetStore.summaryJson(context)
            val raw by summaryJson.collectAsState()
            val summary = remember(raw) { WidgetStore.parseReview(raw) }
            val isStale = summary != null && WidgetStore.isStale(summary.day)

        provideContent {
            val size = LocalSize.current
            val openApp = actionStartActivity<MainActivity>()
            val isTiny = size.width < 130.dp && size.height < 130.dp

            when {
                summary == null -> EmptyWidgetCard(
                    context = context,
                    text = if (isTiny) "Sin datos" else "Abrí Octa",
                    iconRes = R.drawable.ic_widget_book_open,
                    isTiny = isTiny,
                    widthDp = size.width.value,
                    heightDp = size.height.value,
                    onClick = openApp,
                )

                size.height < 130.dp && size.width < 130.dp -> TinyReview(context, summary, isStale, openApp)
                size.height < 130.dp -> CompactWideReview(context, summary, isStale, openApp)
                size.width < 250.dp -> SquareReview(context, summary, isStale, openApp)
                else -> WideReview(context, summary, isStale, openApp)
            }
        }
    }
}

@Composable
private fun StreakBadge(
    context: Context,
    isDark: Boolean,
    streak: Int,
    met: Boolean,
    compact: Boolean = false,
) {
    val flameColor = if (streak > 0) WidgetTheme.greenArgb(isDark) else WidgetTheme.mutedArgb(isDark)
    val iconSize = if (compact) 11f else 14f
    val flameBmp = WidgetTheme.tintedIconBitmap(
        context = context,
        resId = R.drawable.ic_widget_flame,
        colorArgb = flameColor,
        sizeDp = iconSize,
    )
    Row(verticalAlignment = Alignment.CenterVertically) {
        Image(
            provider = ImageProvider(flameBmp),
            contentDescription = null,
            modifier = GlanceModifier.size(iconSize.dp),
        )
        Spacer(modifier = GlanceModifier.width(if (compact) 2.dp else 3.dp))
        Text(
            text = "$streak",
            maxLines = 1,
            style = TextStyle(
                color = if (met) WidgetTheme.green else WidgetTheme.textPrimary,
                fontSize = if (compact) 10.sp else 13.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Medium,
            ),
        )
    }
}

@Composable
private fun TinyReview(
    context: Context,
    summary: ReviewSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val hasGoal = summary.goal != null
    val displayToday = if (isStale) 0 else summary.today
    val met = summary.met && !isStale
    val pct = if (hasGoal && !isStale) summary.pct.coerceIn(0, 100) else 0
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
    val bookBmp = WidgetTheme.tintedIconBitmap(
        context = context,
        resId = R.drawable.ic_widget_book_open,
        colorArgb = WidgetTheme.mutedArgb(isDark),
        sizeDp = 13f,
    )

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
                    provider = ImageProvider(bookBmp),
                    contentDescription = null,
                    modifier = GlanceModifier.size(13.dp),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                if (hasGoal) {
                    StreakBadge(context, isDark, summary.streak, met, compact = true)
                } else if (isStale) {
                    StaleDot(context, isDark, sizeDp = 5f)
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "$displayToday",
                    maxLines = 1,
                    style = TextStyle(
                        color = when {
                            isStale -> WidgetTheme.textMuted
                            met -> WidgetTheme.green
                            else -> WidgetTheme.textPrimary
                        },
                        fontSize = 28.sp,
                        fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                    ),
                )
                if (hasGoal) {
                    Text(
                        text = "/${summary.goal}",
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
}

@Composable
private fun CompactWideReview(
    context: Context,
    summary: ReviewSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val hasGoal = summary.goal != null
    val displayToday = if (isStale) 0 else summary.today
    val met = summary.met && !isStale
    val pct = if (hasGoal && !isStale) summary.pct.coerceIn(0, 100) else 0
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
                    text = "Repaso",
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
                } else if (hasGoal) {
                    StreakBadge(context, isDark, summary.streak, met, compact = true)
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.Bottom,
            ) {
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        text = "$displayToday",
                        maxLines = 1,
                        style = TextStyle(
                            color = when {
                                isStale -> WidgetTheme.textMuted
                                met -> WidgetTheme.green
                                else -> WidgetTheme.textPrimary
                            },
                            fontSize = 32.sp,
                            fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                        ),
                    )
                    if (hasGoal) {
                        Text(
                            text = "/${summary.goal}",
                            maxLines = 1,
                            modifier = GlanceModifier.padding(bottom = 4.dp, start = 1.dp),
                            style = TextStyle(
                                color = WidgetTheme.textMuted,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Normal,
                            ),
                        )
                    } else {
                        Text(
                            text = " hoy",
                            maxLines = 1,
                            modifier = GlanceModifier.padding(bottom = 4.dp),
                            style = TextStyle(
                                color = WidgetTheme.textMuted,
                                fontSize = 11.sp,
                            ),
                        )
                    }
                }
                if (isStale && hasGoal) {
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    StreakBadge(context, isDark, summary.streak, met = false, compact = true)
                }
            }
        }
    }
}

@Composable
private fun SquareReview(
    context: Context,
    summary: ReviewSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val hasGoal = summary.goal != null
    val displayToday = if (isStale) 0 else summary.today
    val met = summary.met && !isStale
    val pct = if (hasGoal && !isStale) summary.pct.coerceIn(0, 100) else 0
    val bg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = 170f,
        heightDp = 170f,
        cornerRadiusDp = 26f,
        pct = pct,
        verticalFill = true,
        fillCardBase = true,
        watermarkRes = R.drawable.ic_widget_book_open,
        watermarkSizeDp = 84f,
        watermarkOffsetDp = -16f,
    )
    val bigSize = if (hasGoal) {
        WidgetTheme.bigNumberSizeSp(displayToday, summary.goal!!)
    } else {
        if (displayToday.toString().length > 4) 38f else 52f
    }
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
                    text = "Repaso",
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                if (hasGoal) {
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    StreakBadge(context, isDark, summary.streak, met)
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "$displayToday",
                    style = TextStyle(
                        color = when {
                            isStale -> WidgetTheme.textMuted
                            met -> WidgetTheme.green
                            else -> WidgetTheme.textPrimary
                        },
                        fontSize = bigSize.sp,
                        fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                    ),
                )
                if (hasGoal) {
                    Text(
                        text = "/${summary.goal}",
                        modifier = GlanceModifier.padding(bottom = 8.dp, start = 2.dp),
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = denomSize.sp,
                            fontWeight = FontWeight.Normal,
                        ),
                    )
                }
            }
            if (isStale) {
                Text(
                    text = "Racha activa · abrí hoy",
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
private fun WideReview(
    context: Context,
    summary: ReviewSummary,
    isStale: Boolean,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val hasGoal = summary.goal != null
    val displayToday = if (isStale) 0 else summary.today
    val met = summary.met && !isStale
    val pct = if (hasGoal && !isStale) summary.pct.coerceIn(0, 100) else 0
    val bg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = 340f,
        heightDp = 170f,
        cornerRadiusDp = 26f,
        pct = pct,
        verticalFill = false,
        fillCardBase = true,
        watermarkRes = R.drawable.ic_widget_book_open,
        watermarkSizeDp = 118f,
        watermarkOffsetDp = -18f,
    )
    val charCount = if (hasGoal) {
        displayToday.toString().length + summary.goal.toString().length
    } else {
        displayToday.toString().length
    }
    val bigSize = if (charCount > 4) 48f else 64f
    val denomSize = bigSize * 0.44f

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
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Leídas hoy",
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                if (isStale) {
                    StaleChip(context, isDark, compact = false)
                    if (hasGoal) Spacer(modifier = GlanceModifier.width(8.dp))
                }
                if (hasGoal) {
                    StreakBadge(context, isDark, summary.streak, met)
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "$displayToday",
                    style = TextStyle(
                        color = when {
                            isStale -> WidgetTheme.textMuted
                            met -> WidgetTheme.green
                            else -> WidgetTheme.textPrimary
                        },
                        fontSize = bigSize.sp,
                        fontWeight = if (isDark) FontWeight.Normal else FontWeight.Medium,
                    ),
                )
                if (hasGoal) {
                    Text(
                        text = "/${summary.goal}",
                        modifier = GlanceModifier.padding(bottom = 10.dp, start = 2.dp),
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = denomSize.sp,
                            fontWeight = FontWeight.Normal,
                        ),
                    )
                } else {
                    Text(
                        text = " sin meta",
                        modifier = GlanceModifier.padding(bottom = 10.dp, start = 4.dp),
                        style = TextStyle(
                            color = WidgetTheme.textMuted,
                            fontSize = 14.sp,
                        ),
                    )
                }
            }
        }
    }
}
