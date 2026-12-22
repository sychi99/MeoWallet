package id.my.archiella.duitbot;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "DuitBotBridge")
public class DuitBotBridgePlugin extends Plugin {
    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();

    private boolean isNotificationAccessGranted() {
        String enabled = Settings.Secure.getString(
                getContext().getContentResolver(),
                "enabled_notification_listeners"
        );
        return enabled != null && enabled.contains(getContext().getPackageName());
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(
                DuitBotNotificationListener.PREFS_NAME,
                Context.MODE_PRIVATE
        );
        JSObject ret = new JSObject();
        ret.put("supported", true);
        ret.put("permissionGranted", isNotificationAccessGranted());
        ret.put("enabled", prefs.getBoolean(DuitBotNotificationListener.KEY_ENABLED, false));
        String tok = prefs.getString(DuitBotNotificationListener.KEY_TOKEN, "");
        ret.put("hasToken", tok != null && !tok.isEmpty());
        call.resolve(ret);
    }

    @PluginMethod
    public void configure(PluginCall call) {
        String serverUrl = call.getString("serverUrl", "https://duit.archiella.my.id");
        String token = call.getString("token", "");
        Boolean enabled = call.getBoolean("enabled", true);

        SharedPreferences prefs = getContext().getSharedPreferences(
                DuitBotNotificationListener.PREFS_NAME,
                Context.MODE_PRIVATE
        );
        prefs.edit()
                .putString(DuitBotNotificationListener.KEY_SERVER_URL, serverUrl)
                .putString(DuitBotNotificationListener.KEY_TOKEN, token)
                .putBoolean(DuitBotNotificationListener.KEY_ENABLED, enabled != null && enabled)
                .apply();

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationAccessSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void launchApp(PluginCall call) {
        JSArray packagesArr = call.getArray("packages");
        PackageManager pm = getContext().getPackageManager();
        JSObject ret = new JSObject();

        if (packagesArr != null) {
            try {
                List<String> pkgList = packagesArr.toList();
                for (String pkg : pkgList) {
                    if (pkg == null || pkg.isEmpty()) continue;
                    Intent launchIntent = pm.getLaunchIntentForPackage(pkg);
                    if (launchIntent != null) {
                        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        getContext().startActivity(launchIntent);
                        ret.put("launched", true);
                        ret.put("packageName", pkg);
                        call.resolve(ret);
                        return;
                    }
                }
            } catch (Exception ignored) {
                // fall through
            }
        }

        ret.put("launched", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        String balance = call.getString("totalBalance", "Rp0");
        String income = call.getString("totalIncome", "+Rp0");
        String expense = call.getString("totalExpense", "-Rp0");
        String periodKey = call.getString("periodKey", "month");
        String period = call.getString("periodLabel", "Bulan Ini");
        String serverUrl = call.getString("serverUrl", "https://duit.archiella.my.id");
        String webhookToken = call.getString("webhookToken", "");

        SharedPreferences prefs = getContext().getSharedPreferences(
                MeoWalletWidgetProvider.PREFS_WIDGET,
                Context.MODE_PRIVATE
        );
        SharedPreferences.Editor ed = prefs.edit()
                .putString(MeoWalletWidgetProvider.KEY_BALANCE, balance)
                .putString(MeoWalletWidgetProvider.KEY_INCOME, income)
                .putString(MeoWalletWidgetProvider.KEY_EXPENSE, expense)
                .putString(MeoWalletWidgetProvider.KEY_PERIOD_KEY, periodKey)
                .putString(MeoWalletWidgetProvider.KEY_PERIOD, period)
                .putString(MeoWalletWidgetProvider.KEY_UPDATED, MeoWalletWidgetProvider.currentTimeLabel());

        if (serverUrl != null && !serverUrl.isEmpty()) {
            ed.putString(MeoWalletWidgetProvider.KEY_WIDGET_URL, serverUrl);
        }
        if (webhookToken != null && !webhookToken.isEmpty()) {
            ed.putString(MeoWalletWidgetProvider.KEY_WIDGET_TOKEN, webhookToken);
            SharedPreferences autoPrefs = getContext().getSharedPreferences(
                    DuitBotNotificationListener.PREFS_NAME,
                    Context.MODE_PRIVATE
            );
            autoPrefs.edit()
                    .putString(DuitBotNotificationListener.KEY_TOKEN, webhookToken)
                    .putString(DuitBotNotificationListener.KEY_SERVER_URL, serverUrl)
                    .apply();
        }
        ed.apply();

        MeoWalletWidgetProvider.refreshAllWidgets(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumeLaunchAction(PluginCall call) {
        String action = MainActivity.consumePendingWidgetAction();
        JSObject ret = new JSObject();
        ret.put("action", action != null ? action : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? info.getLongVersionCode()
                    : info.versionCode;
            ret.put("versionCode", code);
            ret.put("versionName", info.versionName != null ? info.versionName : "1.0");
            ret.put("supported", true);
        } catch (Exception e) {
            ret.put("versionCode", 1);
            ret.put("versionName", "1.0");
            ret.put("supported", true);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstallUpdate(PluginCall call) {
        String urlStr = call.getString("url", "https://duit.archiella.my.id/downloads/MeoWallet.apk");
        Context ctx = getContext();

        // Check Android 8+ install permission before downloading
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + ctx.getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("needsPermission", true);
            ret.put("message", "Izinkan MeoWallet memasang pembaruan, lalu ketuk Perbarui lagi.");
            call.resolve(ret);
            return;
        }

        downloadExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File outFile = new File(ctx.getCacheDir(), "MeoWallet-update.apk");
                if (outFile.exists()) outFile.delete();

                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                int status = conn.getResponseCode();
                if (status != 200) {
                    call.reject("Gagal mengunduh APK (HTTP " + status + ")");
                    return;
                }

                try (InputStream is = conn.getInputStream();
                     FileOutputStream fos = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[8192];
                    int len;
                    while ((len = is.read(buf)) != -1) {
                        fos.write(buf, 0, len);
                    }
                    fos.flush();
                }

                Uri apkUri = FileProvider.getUriForFile(
                        ctx,
                        ctx.getPackageName() + ".fileprovider",
                        outFile
                );
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                ctx.startActivity(installIntent);

                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Gagal mengunduh pembaruan: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
