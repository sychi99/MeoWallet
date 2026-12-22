package id.my.archiella.duitbot;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int CAMERA_PERMISSION_CODE = 1001;
    private static volatile String pendingWidgetAction = null;

    public static String consumePendingWidgetAction() {
        String act = pendingWidgetAction;
        pendingWidgetAction = null;
        return act;
    }

    private void captureWidgetAction(Intent intent) {
        if (intent != null && intent.hasExtra(MeoWalletWidgetProvider.EXTRA_LAUNCH_ACTION)) {
            String act = intent.getStringExtra(MeoWalletWidgetProvider.EXTRA_LAUNCH_ACTION);
            if (act != null && !act.isEmpty()) {
                pendingWidgetAction = act;
            }
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DuitBotBridgePlugin.class);
        captureWidgetAction(getIntent());
        super.onCreate(savedInstanceState);

        // Request camera permission upfront if needed for smooth QRIS scanning inside WebView
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                    this,
                    new String[]{Manifest.permission.CAMERA},
                    CAMERA_PERMISSION_CODE
            );
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureWidgetAction(intent);
    }
}
