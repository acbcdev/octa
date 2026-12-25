package app.octa.mobile.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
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
import androidx.glance.text.TextStyle
import app.octa.mobile.MainActivity
import app.octa.mobile.R

class NotebooksWidget : GlanceAppWidget() {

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
            val summary = remember(raw) { WidgetStore.parseNotebooks(raw) }
        // Notebooks nunca caduca por medianoche: no chequeamos WidgetStore.isStale.
        provideContent {
            val size = LocalSize.current
            val openApp = actionStartActivity(Intent(context, MainActivity::class.java))
            val isTiny = size.width < 130.dp && size.height < 130.dp

            when {
                summary == null || summary.items.isEmpty() -> EmptyWidgetCard(
                    context = context,
                    text = if (isTiny) "Sin libros" else "Sin notebooks activos",
                    iconRes = R.drawable.ic_widget_book_open,
                    isTiny = isTiny,
                    widthDp = size.width.value,
                    heightDp = size.height.value,
                    onClick = openApp,
                )

                size.height < 130.dp && size.width < 130.dp -> TinyNotebook(context, summary)
                size.height < 130.dp && size.width < 250.dp -> CompactRowNotebooks(context, summary, slots = 2)
                size.height < 130.dp -> CompactRowNotebooks(context, summary, slots = 4)
                size.width < 250.dp -> SquareNotebooks(context, summary)
                size.height >= 240.dp -> LargeNotebooks(context, summary)
                else -> MediumNotebooks(context, summary)
            }
        }
    }

    @Composable
    private fun TinyNotebook(context: Context, summary: NotebooksSummary) {
        val item = summary.items.first()
        val isDark = WidgetTheme.isDark(context)
        val iconBitmap = WidgetTheme.resolveIconBitmap(
            context = context,
            icons = summary.icons,
            key = item.icon,
            fallbackRes = R.drawable.ic_widget_book_open,
            iconColor = WidgetTheme.inkArgb(isDark),
            sizeDp = 16f,
        )

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(22.dp)
                .background(WidgetTheme.cardBg)
                .padding(10.dp)
                .clickable(actionStartActivity(notebookIntent(context, item.id))),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Image(
                    provider = ImageProvider(iconBitmap),
                    contentDescription = null,
                    modifier = GlanceModifier.size(16.dp),
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                Text(
                    text = "${item.rounds}r",
                    maxLines = 1,
                    style = TextStyle(
                        color = WidgetTheme.textMuted,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                    ),
                )
            }
            Spacer(modifier = GlanceModifier.defaultWeight())
            Text(
                text = item.name,
                maxLines = 2,
                style = TextStyle(
                    color = WidgetTheme.textPrimary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
        }
    }

    @Composable
    private fun CompactRowNotebooks(context: Context, summary: NotebooksSummary, slots: Int) {
        val items = summary.items.take(slots)
        val isDark = WidgetTheme.isDark(context)
        val iconColor = WidgetTheme.inkArgb(isDark)

        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(24.dp)
                .background(WidgetTheme.cardBg)
                .padding(6.dp),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                for (index in 0 until slots) {
                    if (index > 0) Spacer(modifier = GlanceModifier.width(6.dp))
                    val item = items.getOrNull(index)
                    if (item != null) {
                        val iconBitmap = WidgetTheme.resolveIconBitmap(
                            context = context,
                            icons = summary.icons,
                            key = item.icon,
                            fallbackRes = R.drawable.ic_widget_book_open,
                            iconColor = iconColor,
                            sizeDp = 15f,
                        )
                        Column(
                            modifier = GlanceModifier
                                .defaultWeight()
                                .fillMaxHeight()
                                .cornerRadius(18.dp)
                                .background(WidgetTheme.blockSoftBg)
                                .padding(8.dp)
                                .clickable(actionStartActivity(notebookIntent(context, item.id))),
                        ) {
                            Row(
                                modifier = GlanceModifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Image(
                                    provider = ImageProvider(iconBitmap),
                                    contentDescription = null,
                                    modifier = GlanceModifier.size(15.dp),
                                )
                                Spacer(modifier = GlanceModifier.defaultWeight())
                                Text(
                                    text = "${item.rounds}r",
                                    maxLines = 1,
                                    style = TextStyle(
                                        color = WidgetTheme.textMuted,
                                        fontSize = 9.sp,
                                        fontFamily = FontFamily.Monospace,
                                    ),
                                )
                            }
                            Spacer(modifier = GlanceModifier.defaultWeight())
                            Text(
                                text = item.name,
                                maxLines = 2,
                                style = TextStyle(
                                    color = WidgetTheme.textPrimary,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Medium,
                                ),
                            )
                        }
                    } else {
                        Spacer(modifier = GlanceModifier.defaultWeight().fillMaxHeight())
                    }
                }
            }
        }
    }

    @Composable
    private fun SquareNotebooks(context: Context, summary: NotebooksSummary) {
        val items = summary.items.take(2)
        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(26.dp)
                .background(WidgetTheme.cardBg)
                .padding(8.dp),
        ) {
            Column(modifier = GlanceModifier.fillMaxSize()) {
                for (index in 0 until 2) {
                    if (index > 0) Spacer(modifier = GlanceModifier.height(6.dp))
                    val item = items.getOrNull(index)
                    if (item != null) {
                        NotebookTile(
                            context = context,
                            item = item,
                            icons = summary.icons,
                            modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
                        )
                    } else {
                        Spacer(modifier = GlanceModifier.fillMaxWidth().defaultWeight())
                    }
                }
            }
        }
    }

    @Composable
    private fun MediumNotebooks(context: Context, summary: NotebooksSummary) {
        val items = summary.items.take(3)
        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(26.dp)
                .background(WidgetTheme.cardBg)
                .padding(8.dp),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                for (index in 0 until 3) {
                    if (index > 0) Spacer(modifier = GlanceModifier.width(8.dp))
                    val item = items.getOrNull(index)
                    if (item != null) {
                        NotebookTile(
                            context = context,
                            item = item,
                            icons = summary.icons,
                            modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                        )
                    } else {
                        Spacer(modifier = GlanceModifier.defaultWeight().fillMaxHeight())
                    }
                }
            }
        }
    }

    @Composable
    private fun LargeNotebooks(context: Context, summary: NotebooksSummary) {
        val items = summary.items.take(6)
        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .cornerRadius(26.dp)
                .background(WidgetTheme.cardBg)
                .padding(8.dp),
        ) {
            Column(modifier = GlanceModifier.fillMaxSize()) {
                val rows = (items.size + 1) / 2
                for (row in 0 until rows.coerceAtLeast(1)) {
                    if (row > 0) Spacer(modifier = GlanceModifier.height(8.dp))
                    Row(
                        modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        for (col in 0 until 2) {
                            if (col > 0) Spacer(modifier = GlanceModifier.width(8.dp))
                            val item = items.getOrNull(row * 2 + col)
                            if (item != null) {
                                NotebookTile(
                                    context = context,
                                    item = item,
                                    icons = summary.icons,
                                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                                )
                            } else {
                                Spacer(modifier = GlanceModifier.defaultWeight().fillMaxHeight())
                            }
                        }
                    }
                }
            }
        }
    }

    @Composable
    private fun NotebookTile(
        context: Context,
        item: WidgetNotebookItem,
        icons: org.json.JSONObject?,
        modifier: GlanceModifier,
    ) {
        val isDark = WidgetTheme.isDark(context)
        val iconBitmap = WidgetTheme.resolveIconBitmap(
            context = context,
            icons = icons,
            key = item.icon,
            fallbackRes = R.drawable.ic_widget_book_open,
            iconColor = WidgetTheme.inkArgb(isDark),
            sizeDp = 20f,
        )
        val roundsLabel = if (item.rounds == 1) "1 ronda" else "${item.rounds} rondas"

        Column(
            modifier = modifier
                .cornerRadius(18.dp)
                .background(WidgetTheme.blockSoftBg)
                .padding(12.dp)
                .clickable(actionStartActivity(notebookIntent(context, item.id))),
            horizontalAlignment = Alignment.Start,
            verticalAlignment = Alignment.Top,
        ) {
            Image(
                provider = ImageProvider(iconBitmap),
                contentDescription = null,
                modifier = GlanceModifier.size(20.dp),
            )
            Spacer(modifier = GlanceModifier.defaultWeight())
            Text(
                text = item.name,
                maxLines = 2,
                style = TextStyle(
                    color = WidgetTheme.textPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
            Spacer(modifier = GlanceModifier.height(2.dp))
            Text(
                text = roundsLabel,
                maxLines = 1,
                style = TextStyle(
                    color = WidgetTheme.textMuted,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Normal,
                ),
            )
        }
    }

    private fun notebookIntent(context: Context, id: String): Intent {
        return Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("octa://app/notebook/${Uri.encode(id)}")
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
    }
}
