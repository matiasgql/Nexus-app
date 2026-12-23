package com.nexus.lifeos;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import kotlin.Pair;

public class MainActivity extends BridgeActivity {
    public static final String EXTRA_NEXUS_ROUTE = "nexus_route";
    private static final String DEFAULT_SERVER_URL = "https://nexus-life-os-2en.pages.dev";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HealthSyncPlugin.class);
        super.onCreate(savedInstanceState);

        View root = findViewById(android.R.id.content);
        if (root != null) {
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        handleWidgetRouteIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleWidgetRouteIntent(intent);
    }

    private void handleWidgetRouteIntent(Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra(EXTRA_NEXUS_ROUTE);
        if (route == null || !route.matches("^/[a-zA-Z0-9/_-]*$")) return;
        intent.removeExtra(EXTRA_NEXUS_ROUTE);

        Pair<String, String> creds = HealthSyncRunner.INSTANCE.getCredentials(this);
        String baseUrl = (creds != null && creds.getFirst() != null && !creds.getFirst().isEmpty())
            ? creds.getFirst()
            : DEFAULT_SERVER_URL;
        String targetUrl = baseUrl + route;

        if (bridge != null) {
            WebView webView = bridge.getWebView();
            if (webView != null) {
                webView.post(() -> webView.loadUrl(targetUrl));
            }
        }
    }
}
