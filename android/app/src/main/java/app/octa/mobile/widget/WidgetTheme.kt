package app.octa.mobile.widget

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color as AndroidColor
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.RectF
import org.json.JSONObject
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
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.ContentScale
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Paleta y helpers compartidos "Bloque pulido" (Tickets 04, 05, 06, 10).
 */
object WidgetTheme {
    val cardDark = Color(0xFF1B1B1D)
    val cardLight = Color(0xFFFFFFFF)
    val blockDark = Color(0xFF35353B)
    val blockLight = Color(0xFFE2E2DC)
    val hatchDark = 0xFF222225.toInt()
    val hatchLight = 0xFFF0F0EC.toInt()
    val textDark = Color(0xFFF2F2F2)
    val textLight = Color(0xFF111113)
    val mutedDark = Color(0xFF8A8C90)
    val mutedLight = Color(0xFF5C5E63)
    val greenDark = Color(0xFF35C26B)
    val greenLight = Color(0xFF15803D)
    val redDark = Color(0xFFF07A70)
    val redLight = Color(0xFFC2362B)

    val cardBg = ColorProvider(day = cardLight, night = cardDark)
    val textPrimary = ColorProvider(day = textLight, night = textDark)
    val textMuted = ColorProvider(day = mutedLight, night = mutedDark)
    val green = ColorProvider(day = greenLight, night = greenDark)
    val red = ColorProvider(day = redLight, night = redDark)

    fun isDark(context: Context): Boolean {
        return (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
    }

    fun dpToPx(context: Context, dp: Float): Float {
        return dp * context.resources.displayMetrics.density
    }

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

        // Base color
        if (fillCardBase) {
            canvas.drawColor(if (isDark) 0xFF1B1B1D.toInt() else 0xFFFFFFFF.toInt())
        }

        // Diagonal 135° hatch every 9dp (2dp dark / 1.5dp light)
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

        // Progress block
        val clamped = pct.coerceIn(0, 100)
        if (clamped > 0) {
            val blockPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = if (isDark) 0xFF35353B.toInt() else 0xFFE2E2DC.toInt()
                style = Paint.Style.FILL
            }
            val blockRect = if (verticalFill) {
                val filledH = h * (clamped / 100f)
                RectF(0f, h - filledH, w.toFloat(), h.toFloat())
            } else {
                val filledW = w * (clamped / 100f)
                RectF(0f, 0f, filledW, h.toFloat())
            }
            canvas.drawRoundRect(blockRect, radius, radius, blockPaint)
        }

        // Optional watermark icon at 7% opacity clipped to bottom-right corner
        if (watermarkRes != null) {
            ContextCompat.getDrawable(context, watermarkRes)?.mutate()?.let { raw ->
                val wrapped = DrawableCompat.wrap(raw)
                val tint = if (isDark) 0xFFF2F2F2.toInt() else 0xFF111113.toInt()
                DrawableCompat.setTint(wrapped, tint)
                wrapped.alpha = (255 * 0.07f).roundToInt()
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
        return if (met.toString().length + total.toString().length > 4) 38f else 56f
    }
}

@Composable
fun StaleOrEmptyCard(
    context: Context,
    text: String,
    @DrawableRes watermarkRes: Int,
    widthDp: Float,
    heightDp: Float,
    onClick: Action,
) {
    val isDark = WidgetTheme.isDark(context)
    val bg = WidgetTheme.renderProgressBitmap(
        context = context,
        isDark = isDark,
        widthDp = widthDp,
        heightDp = heightDp,
        cornerRadiusDp = 26f,
        pct = 0,
        verticalFill = true,
        fillCardBase = true,
        watermarkRes = watermarkRes,
        watermarkSizeDp = if (widthDp >= 200f) 128f else 88f,
        watermarkOffsetDp = if (widthDp >= 200f) -22f else -18f,
    )
    Box(
        modifier = GlanceModifier.fillMaxSize().clickable(onClick),
        contentAlignment = Alignment.BottomStart,
    ) {
        Image(
            provider = ImageProvider(bg),
            contentDescription = null,
            contentScale = ContentScale.FillBounds,
            modifier = GlanceModifier.fillMaxSize(),
        )
        Text(
            text = text,
            modifier = GlanceModifier.padding(16.dp),
            style = TextStyle(
                color = WidgetTheme.textPrimary,
                fontSize = 17.sp,
                fontWeight = FontWeight.Medium,
            ),
        )
    }
}
