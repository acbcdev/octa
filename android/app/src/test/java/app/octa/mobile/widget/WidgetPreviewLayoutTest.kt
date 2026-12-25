package app.octa.mobile.widget

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

class WidgetPreviewLayoutTest {

    // Views annotated with @RemoteView that Android launchers allow inside previewLayout.
    private val allowedRemoteViews = setOf(
        "AdapterViewFlipper",
        "AnalogClock",
        "Button",
        "CheckBox",
        "Chronometer",
        "FrameLayout",
        "GridLayout",
        "GridView",
        "ImageButton",
        "ImageView",
        "LinearLayout",
        "ListView",
        "ProgressBar",
        "RadioButton",
        "RadioGroup",
        "RelativeLayout",
        "StackView",
        "Switch",
        "TextClock",
        "TextView",
        "ViewFlipper",
        "ViewStub",
    )

    @Test
    fun widgetPreviewLayouts_onlyUseRemoteViewSafeTags() {
        val layoutDir = File("src/main/res/layout")
        val previewFiles = layoutDir.listFiles { _, name ->
            name.startsWith("widget_preview_") && name.endsWith(".xml")
        }?.sortedBy { it.name }.orEmpty()

        assertTrue(
            "Expected widget_preview_*.xml layouts in ${layoutDir.absolutePath}",
            previewFiles.isNotEmpty(),
        )

        val dbf = DocumentBuilderFactory.newInstance()
        val violations = mutableListOf<String>()

        for (file in previewFiles) {
            val doc = dbf.newDocumentBuilder().parse(file)
            val nodes = doc.getElementsByTagName("*")
            for (i in 0 until nodes.length) {
                val tag = (nodes.item(i) as Element).tagName
                if (tag !in allowedRemoteViews) {
                    violations.add("${file.name}: <$tag>")
                }
            }
        }

        assertTrue(
            "Non-@RemoteView tags break widget picker preview inflation: $violations",
            violations.isEmpty(),
        )
    }
}
