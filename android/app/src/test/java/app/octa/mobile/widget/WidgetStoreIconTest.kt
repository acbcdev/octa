package app.octa.mobile.widget

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetStoreIconTest {

    @Test
    fun shouldTintIcon_onlyUntintedLucideKeys() {
        assertTrue(WidgetStore.shouldTintIcon("lucide:Book"))
        assertTrue(WidgetStore.shouldTintIcon("lucide:Flame"))

        assertFalse(WidgetStore.shouldTintIcon("lucide:Book|text-green-500"))
        assertFalse(WidgetStore.shouldTintIcon("lucide:Flame|text-red-500"))
        assertFalse(WidgetStore.shouldTintIcon("🚀"))
        assertFalse(WidgetStore.shouldTintIcon("https://cdn.example/icon.png"))
        assertFalse(WidgetStore.shouldTintIcon("data:image/png;base64,AAA="))
        assertFalse(WidgetStore.shouldTintIcon(""))
        assertFalse(WidgetStore.shouldTintIcon("   "))
        assertFalse(WidgetStore.shouldTintIcon(null))
    }

    @Test
    fun decodeIconBytes_decodesRawAndDataUrlBase64() {
        val expected = byteArrayOf(0x01, 0x02, 0x03)
        assertArrayEquals(expected, WidgetStore.decodeIconBytes("AQID"))
        assertArrayEquals(expected, WidgetStore.decodeIconBytes("data:image/png;base64,AQID"))
    }

    @Test
    fun decodeIconBytes_returnsNullForMissingOrInvalidBase64() {
        assertNull(WidgetStore.decodeIconBytes(null))
        assertNull(WidgetStore.decodeIconBytes(""))
        assertNull(WidgetStore.decodeIconBytes("   "))
        assertNull(WidgetStore.decodeIconBytes("data:image/png;base64,"))
        assertNull(WidgetStore.decodeIconBytes("!!!not-valid-base64!!!"))
    }

    @Test
    fun rolloverStatsDays_keepsHistoryAndAppendsGhostWhenStale() {
        val days = listOf(
            WidgetStatsDay(met = 5, total = 5, progress = 1f, full = true),
            WidgetStatsDay(met = 3, total = 5, progress = 0.6f, full = false),
            WidgetStatsDay(met = 4, total = 5, progress = 0.8f, full = false),
        )

        val fresh = WidgetStore.rolloverStatsDays(days, isStale = false)
        assertTrue(fresh == days)

        val stale = WidgetStore.rolloverStatsDays(days, isStale = true)
        assertTrue(stale.size == 3)
        assertTrue(stale[0] == days[1])
        assertTrue(stale[1] == days[2])
        assertTrue(stale[2].isGhost)
        assertFalse(stale[2].full)
    }
}
