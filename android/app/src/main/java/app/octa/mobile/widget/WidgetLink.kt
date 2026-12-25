package app.octa.mobile.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.glance.action.Action
import androidx.glance.appwidget.action.actionStartActivity
import app.octa.mobile.MainActivity

/** Opens the app at [path], a route of the web router. */
fun openRoute(context: Context, path: String): Action = actionStartActivity(
    Intent(context, MainActivity::class.java).apply {
        action = Intent.ACTION_VIEW
        data = Uri.parse("octa://app$path")
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    },
)
