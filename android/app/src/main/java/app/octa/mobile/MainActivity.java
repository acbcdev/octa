package app.octa.mobile;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import app.octa.mobile.widget.WidgetStore;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        // Habilita edge-to-edge antes de super.onCreate para que SystemBars de Capacitor 9
        // sea el único responsable final de WindowInsets y estilos de barras sin sobreescrituras.
        EdgeToEdge.enable(this);
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(TimerNotificationPlugin.class);
        registerPlugin(WalletNotificationsPlugin.class);
        super.onCreate(savedInstanceState);
        saveDeepLinkIfPresent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String route = extractDeepLinkRoute(intent);
        if (route == null) return;

        if (getBridge() != null && getBridge().getWebView() != null) {
            String js = "window.dispatchEvent(new CustomEvent('octa:navigate',{detail:"
                + JSONObject.quote(route)
                + "}));";
            getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(js, null));
        } else {
            WidgetStore.INSTANCE.savePendingRoute(getApplicationContext(), route);
        }
    }

    private void saveDeepLinkIfPresent(Intent intent) {
        String route = extractDeepLinkRoute(intent);
        if (route != null) {
            WidgetStore.INSTANCE.savePendingRoute(getApplicationContext(), route);
        }
    }

    private String extractDeepLinkRoute(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri data = intent.getData();
        if (data == null) return null;
        if (!"octa".equals(data.getScheme()) || !"app".equals(data.getHost())) return null;
        String path = data.getPath();
        if (path == null || !path.startsWith("/")) return null;
        return path;
    }
}
