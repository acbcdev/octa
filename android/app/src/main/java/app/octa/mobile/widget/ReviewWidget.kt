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
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.octa.mobile.MainActivity
import app.octa.mobile.R

class ReviewWidget : GlanceAppWidget() {

    companion object {
        private val SMALL = DpSize(110.dp, 110.dp)
        private val MEDIUM = DpSize(250.dp, 110.dp)
    }

    override val sizeMode = SizeMode.Responsive(setOf(SMALL, MEDIUM))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val raw = WidgetStore.readSummaryJson(context)
        val summary = WidgetStore.parseReview(raw)
        val isStale = summary != null && WidgetStore.isStale(summary.day)

        provideContent {
            val size = LocalSize.current
            val openApp = actionStartActivity<MainActivity>()

            when {
                summary == null || isStale -> StaleOrEmptyCard(
                    context = context,
                    text = "Abrí la app",
                    watermarkRes = R.drawable.ic_widget_book_open,
                    widthDp = size.width.value.coerceAtLeast(150f),
                    heightDp = size.height.value.coerceAtLeast(150f),
                    onClick = openApp,
                )

                size.width >= 200.dp -> MediumReview(context, summary, openApp)
                else -> SmallReview(context, summary, openApp)
            }
        }
    }
}

@Composable
private fun StreakBadge(context: Context, isDark: Boolean, streak: Int, met: Boolean) {
    val greenColor = if (isDark) 0xFF35C26B.toInt() else 0xFF15803D.toInt()
    val mutedColor = if (isDark) 0xFF8A8C90.toInt() else 0xFF5C5E63.toInt()
    val flameColor = if (streak > 0) greenColor else mutedColor
    val flameBmp = WidgetTheme.tintedIconBitmap(
        context = context,
        resId = R.drawable.ic_widget_flame,
        colorArgb = flameColor,
        sizeDp = 14f,
    )
    Row(verticalAlignment = Alignment.CenterVertically) {
        Image(
            provider = ImageProvider(flameBmp),
            contentDescription = null,
            modifier = GlanceModifier.size(14.dp),
        )
        Spacer(modifier = GlanceModifier.width(3.dp))
        Text(
            text = "$streak",
            style = TextStyle(
                color = if (met) WidgetTheme.green else WidgetTheme.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
            ),
        )
    }
}

@Composable
private fun SmallReview(context: Context, summary: ReviewSummary, onClick: Action) {
    val isDark = WidgetTheme.isDark(context)
    val hasGoal = summary.goal != null
    val pct = if (hasGoal) summary.pct.coerceIn(0, 100) else 0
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
        watermarkSizeDp = 88f,
        watermarkOffsetDp = -18f,
    )
    val bigSize = if (hasGoal) {
        WidgetTheme.bigNumberSizeSp(summary.today, summary.goal!!)
    } else {
        if (summary.today.toString().length > 4) 38f else 56f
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
            modifier = GlanceModifier.fillMaxSize().padding(16.dp),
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
                    StreakBadge(context, isDark, summary.streak, summary.met)
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "${summary.today}",
                    style = TextStyle(
                        color = if (summary.met) WidgetTheme.green else WidgetTheme.textPrimary,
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
        }
    }
}

@Composable
private fun MediumReview(context: Context, summary: ReviewSummary, onClick: Action) {
    val isDark = WidgetTheme.isDark(context)
    val hasGoal = summary.goal != null
    val pct = if (hasGoal) summary.pct.coerceIn(0, 100) else 0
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
        watermarkSizeDp = 128f,
        watermarkOffsetDp = -22f,
    )
    val charCount = if (hasGoal) {
        summary.today.toString().length + summary.goal.toString().length
    } else {
        summary.today.toString().length
    }
    val bigSize = if (charCount > 4) 48f else 72f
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
                if (hasGoal) {
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    StreakBadge(context, isDark, summary.streak, summary.met)
                }
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = "${summary.today}",
                    style = TextStyle(
                        color = if (summary.met) WidgetTheme.green else WidgetTheme.textPrimary,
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
                }
            }
        }
    }
}
