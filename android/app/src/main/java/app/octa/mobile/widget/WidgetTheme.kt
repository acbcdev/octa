package app.octa.mobile.widget

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.RectF
import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.DrawableCompat
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Paleta y helpers compartidos "Monolito" (diseño D + soporte responsive desde 1×1).
 */
object WidgetTheme {
    val cardDark = Color(0xFF1B1B1D)
    val cardLight = Color(0xFFFFFFFF)
    val blockDark = Color(0xFF323238)
    val blockLight = Color(0xFFE4E4DE)
    val blockSoftDark = Color(0xFF26262B)
    val blockSoftLight = Color(0xFFEFEFEB)
    val hatchDark = 0xFF232327.toInt()
    val hatchLight = 0xFFF0F0EC.toInt()
    val textDark = Color(0xFFF2F2F2)
    val textLight = Color(0xFF111113)
    val mutedDark = Color(0xFF8A8C90)
    val mutedLight = Color(0xFF5C5E63)
    val greenDark = Color(0xFF35C26B)
    val greenLight = Color(0xFF15803D)
    val redDark = Color(0xFFF07A70)
    val redLight = Color(0xFFC2362B)
    val amberDark = Color(0xFFD5A75F)
    val amberLight = Color(0xFFB47D1C)

    const val AMBER_DARK_ARGB = 0xFFD5A75F.toInt()
    const val AMBER_LIGHT_ARGB = 0xFFB47D1C.toInt()
    const val GREEN_DARK_ARGB = 0xFF35C26B.toInt()
    const val GREEN_LIGHT_ARGB = 0xFF15803D.toInt()
    const val RED_DARK_ARGB = 0xFFF07A70.toInt()
    const val RED_LIGHT_ARGB = 0xFFC2362B.toInt()
    const val MUTED_DARK_ARGB = 0xFF8A8C90.toInt()
    const val MUTED_LIGHT_ARGB = 0xFF5C5E63.toInt()
    const val INK_DARK_ARGB = 0xFFF2F2F2.toInt()
    const val INK_LIGHT_ARGB = 0xFF111113.toInt()

    val cardBg = ColorProvider(day = cardLight, night = cardDark)
    val blockBg = ColorProvider(day = blockLight, night = blockDark)
    val blockSoftBg = ColorProvider(day = blockSoftLight, night = blockSoftDark)
    val textPrimary = ColorProvider(day = textLight, night = textDark)
    val textMuted = ColorProvider(day = mutedLight, night = mutedDark)
    val green = ColorProvider(day = greenLight, night = greenDark)
    val red = ColorProvider(day = redLight, night = redDark)
    val amber = ColorProvider(day = amberLight, night = amberDark)

    fun isDark(context: Context): Boolean {
        return (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
    }

    fun dpToPx(context: Context, dp: Float): Float {
        return dp * context.resources.displayMetrics.density
    }

    fun inkArgb(isDark: Boolean): Int = if (isDark) INK_DARK_ARGB else INK_LIGHT_ARGB
    fun mutedArgb(isDark: Boolean): Int = if (isDark) MUTED_DARK_ARGB else MUTED_LIGHT_ARGB
    fun greenArgb(isDark: Boolean): Int = if (isDark) GREEN_DARK_ARGB else GREEN_LIGHT_ARGB
    fun redArgb(isDark: Boolean): Int = if (isDark) RED_DARK_ARGB else RED_LIGHT_ARGB
    fun amberArgb(isDark: Boolean): Int = if (isDark) AMBER_DARK_ARGB else AMBER_LIGHT_ARGB

    /**
     * Genera un bitmap con fondo hatch diagonal 135° cada 9dp, bloque de progreso opcional
     * (de abajo hacia arriba o de izquierda a derecha) y watermark recortado abajo a la derecha.
     */
    fun renderProgressBitmap(
        context: Context,
        isDark: Boolean,
        widthDp: Float,
        heightDp: Float,
        cornerRadiusDp: Float,
        pct: Int,
        verticalFill: Boolean,
        fillCardBase: Boolean = true,
        @DrawableRes watermarkRes: Int? = null,
        watermarkSizeDp: Float = 88f,
        watermarkOffsetDp: Float = -18f,
    ): Bitmap {
        val density = context.resources.displayMetrics.density
        val w = max(1, (widthDp * density).roundToInt())
        val h = max(1, (heightDp * density).roundToInt())
        val radius = cornerRadiusDp * density

        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val rect = RectF(0f, 0f, w.toFloat(), h.toFloat())
        val clipPath = Path().apply {
            addRoundRect(rect, radius, radius, Path.Direction.CW)
        }
        canvas.save()
        canvas.clipPath(clipPath)

        if (fillCardBase) {
            canvas.drawColor(if (isDark) 0xFF1B1B1D.toInt() else 0xFFFFFFFF.toInt())
        }

        val hatchPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = if (isDark) hatchDark else hatchLight
            strokeWidth = (if (isDark) 2f else 1.5f) * density
            style = Paint.Style.STROKE
        }
        val step = 9f * density
        var x = -h.toFloat()
        while (x < w + h) {
            canvas.drawLine(x, h.toFloat(), x + h.toFloat(), 0f, hatchPaint)
            x += step
        }

        val clamped = pct.coerceIn(0, 100)
        if (clamped > 0) {
            val blockPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = if (isDark) 0xFF323238.toInt() else 0xFFE4E4DE.toInt()
                style = Paint.Style.FILL
            }
            val blockRadius = (cornerRadiusDp - 2f).coerceAtLeast(8f) * density
            val blockRect = if (verticalFill) {
                val filledH = h * (clamped / 100f)
                RectF(0f, h - filledH, w.toFloat(), h.toFloat())
            } else {
                val filledW = w * (clamped / 100f)
                RectF(0f, 0f, filledW, h.toFloat())
            }
            canvas.drawRoundRect(blockRect, blockRadius, blockRadius, blockPaint)
        }

        if (watermarkRes != null) {
            ContextCompat.getDrawable(context, watermarkRes)?.mutate()?.let { raw ->
                val wrapped = DrawableCompat.wrap(raw)
                val tint = inkArgb(isDark)
                DrawableCompat.setTint(wrapped, tint)
                wrapped.alpha = (255 * 0.06f).roundToInt()
                val sizePx = (watermarkSizeDp * density).roundToInt()
                val offsetPx = (watermarkOffsetDp * density).roundToInt()
                val left = w - sizePx - offsetPx
                val top = h - sizePx - offsetPx
                wrapped.setBounds(left, top, left + sizePx, top + sizePx)
                wrapped.draw(canvas)
            }
        }

        canvas.restore()
        return bitmap
    }

    /**
     * Genera un círculo sólido nítido para indicadores pequeños (stale dot, estado de hábito).
     */
    fun dotBitmap(context: Context, colorArgb: Int, sizeDp: Float): Bitmap {
        val px = max(2, dpToPx(context, sizeDp).roundToInt())
        val bitmap = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = colorArgb
            style = Paint.Style.FILL
        }
        val r = px / 2f
        canvas.drawCircle(r, r, r, paint)
        return bitmap
    }

    /**
     * Crea una versión coloreada de un drawable vectorial para Glance Image.
     */
    fun tintedIconBitmap(
        context: Context,
        @DrawableRes resId: Int,
        colorArgb: Int,
        sizeDp: Float,
    ): Bitmap {
        val sizePx = max(1, dpToPx(context, sizeDp).roundToInt())
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        ContextCompat.getDrawable(context, resId)?.mutate()?.let { raw ->
            val wrapped = DrawableCompat.wrap(raw)
            DrawableCompat.setTint(wrapped, colorArgb)
            wrapped.setBounds(0, 0, sizePx, sizePx)
            wrapped.draw(canvas)
        }
        return bitmap
    }

    fun tintBitmap(source: Bitmap, colorArgb: Int): Bitmap {
        val out = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            colorFilter = PorterDuffColorFilter(colorArgb, PorterDuff.Mode.SRC_IN)
        }
        canvas.drawBitmap(source, 0f, 0f, paint)
        return out
    }

    fun resolveIconBitmap(
        context: Context,
        icons: JSONObject?,
        key: String?,
        @DrawableRes fallbackRes: Int,
        iconColor: Int,
        sizeDp: Float,
    ): Bitmap {
        val decoded = WidgetStore.decodeIcon(icons, key)
        if (decoded != null) {
            return if (WidgetStore.shouldTintIcon(key)) {
                tintBitmap(decoded, iconColor)
            } else {
                decoded
            }
        }
        return tintedIconBitmap(context, fallbackRes, iconColor, sizeDp)
    }

    fun bigNumberSizeSp(met: Int, total: Int): Float {
        return if (met.toString().length + total.toString().length > 4) 38f else 52f
    }
}

@Composable
fun StaleDot(context: Context, isDark: Boolean, sizeDp: Float = 6f) {
    val bmp = WidgetTheme.dotBitmap(context, WidgetTheme.amberArgb(isDark), sizeDp)
    Image(
        provider = ImageProvider(bmp),
        contentDescription = null,
        modifier = GlanceModifier.size(sizeDp.dp),
    )
}

@Composable
fun StaleChip(context: Context, isDark: Boolean, compact: Boolean = false) {
    Row(
        modifier = GlanceModifier
            .cornerRadius(99.dp)
            .background(WidgetTheme.blockSoftBg)
            .padding(horizontal = 6.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        StaleDot(context, isDark, sizeDp = 5f)
        Spacer(modifier = GlanceModifier.width(4.dp))
        Text(
            text = if (compact) "ayer" else "ayer · abrir",
            maxLines = 1,
            style = TextStyle(
                color = WidgetTheme.textMuted,
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Medium,
            ),
        )
    }
}

@Composable
fun EmptyWidgetCard(
    context: Context,
    text: String,
    @DrawableRes iconRes: Int,
    isTiny: Boolean,
    widthDp: Float,
    heightDp: Float,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val radius = if (isTiny) 22f else 26f
    val bg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = widthDp.coerceAtLeast(80f),
        heightDp = heightDp.coerceAtLeast(80f),
        cornerRadiusDp = radius,
        pct = 0,
        verticalFill = true,
        fillCardBase = true,
        watermarkRes = if (isTiny) null else iconRes,
        watermarkSizeDp = if (widthDp >= 220f) 112f else 78f,
        watermarkOffsetDp = if (widthDp >= 220f) -20f else -16f,
    )
    val iconBmp = WidgetTheme.tintedIconBitmap(
        context = context,
        resId = iconRes,
        colorArgb = WidgetTheme.mutedArgb(isDark),
        sizeDp = if (isTiny) 15f else 18f,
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
            modifier = GlanceModifier
                .fillMaxSize()
                .padding(if (isTiny) 10.dp else 14.dp),
        ) {
            Image(
                provider = ImageProvider(iconBmp),
                contentDescription = null,
                modifier = GlanceModifier.size(if (isTiny) 15.dp else 18.dp),
            )
            Spacer(modifier = GlanceModifier.defaultWeight())
            Text(
                text = text,
                maxLines = 2,
                style = TextStyle(
                    color = WidgetTheme.textMuted,
                    fontSize = if (isTiny) 11.sp else 14.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
        }
    }
}
