package id.my.archiella.duitbot;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MeoWalletWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_WIDGET = "meowallet_widget";
    public static final String KEY_BALANCE = "balance";
    public static final String KEY_INCOME = "income";
    public static final String KEY_EXPENSE = "expense";
    public static final String KEY_PERIOD_KEY = "period_key";
    public static final String KEY_PERIOD = "period";
    public static final String KEY_UPDATED = "updated_at";
    public static final String KEY_WIDGET_TOKEN = "widget_token";
    public static final String KEY_WIDGET_URL = "widget_server_url";

    public static final String ACTION_REFRESH = "id.my.archiella.duitbot.ACTION_WIDGET_REFRESH";
    public static final String EXTRA_LAUNCH_ACTION = "meowallet_action";

    private static final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            renderWidget(context, appWidgetManager, appWidgetId);
        }
        fetchSummaryInBackground(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_REFRESH.equals(intent.getAction())) {
            fetchSummaryInBackground(context);
        }
    }

    public static String currentTimeLabel() {
        return new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, MeoWalletWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(cn);
        for (int id : ids) {
            renderWidget(context, manager, id);
        }
    }

    public static void fetchSummaryInBackground(Context context) {
        SharedPreferences wPrefs = context.getSharedPreferences(PREFS_WIDGET, Context.MODE_PRIVATE);
        SharedPreferences authPrefs = context.getSharedPreferences(
                DuitBotNotificationListener.PREFS_NAME,
                Context.MODE_PRIVATE
        );

        // Prefer active logged-in user's synced widget token, fall back to autocapture token
        String token = wPrefs.getString(KEY_WIDGET_TOKEN, "");
        if (token == null || token.isEmpty()) {
            token = authPrefs.getString(DuitBotNotificationListener.KEY_TOKEN, "");
        }
        String serverUrl = wPrefs.getString(KEY_WIDGET_URL, "");
        if (serverUrl == null || serverUrl.isEmpty()) {
            serverUrl = authPrefs.getString(DuitBotNotificationListener.KEY_SERVER_URL, "https://duit.archiella.my.id");
        }
        String periodKey = wPrefs.getString(KEY_PERIOD_KEY, "month");
        if (token == null || token.isEmpty()) return;

        final String finalToken = token;
        final String finalUrl = serverUrl;
        final String finalPeriod = periodKey;

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String endpoint = finalUrl.replaceAll("/+$", "") + "/api/integrations/summary?period=" + finalPeriod;
                URL url = new URL(endpoint);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(7000);
                conn.setReadTimeout(7000);
                conn.setRequestProperty("Authorization", "Bearer " + finalToken);

                if (conn.getResponseCode() == 200) {
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader br = new BufferedReader(
                            new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                    }
                    JSONObject obj = new JSONObject(sb.toString());
                    long bal = Math.round(obj.optDouble("totalBalance", 0));
                    long inc = Math.round(obj.optDouble("totalIncome", 0));
                    long exp = Math.round(obj.optDouble("totalExpense", 0));
                    String currency = obj.optString("currency", "IDR");
                    String period = obj.optString("periodLabel", "Bulan Ini");

                    wPrefs.edit()
                            .putString(KEY_BALANCE, formatMoney(bal, currency))
                            .putString(KEY_INCOME, "+" + formatMoney(inc, currency))
                            .putString(KEY_EXPENSE, "-" + formatMoney(exp, currency))
                            .putString(KEY_PERIOD, period)
                            .putString(KEY_UPDATED, currentTimeLabel())
                            .apply();

                    refreshAllWidgets(context);
                }
            } catch (Exception ignored) {
                // Keep cached widget values offline
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private static String formatMoney(long amount, String currency) {
        String sign = amount < 0 ? "-" : "";
        long abs = Math.abs(amount);
        NumberFormat nf = NumberFormat.getIntegerInstance(new Locale("id", "ID"));
        if ("USD".equalsIgnoreCase(currency)) return sign + "$" + nf.format(abs);
        if ("SGD".equalsIgnoreCase(currency)) return sign + "S$" + nf.format(abs);
        return sign + "Rp" + nf.format(abs);
    }

    private static void renderWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_WIDGET, Context.MODE_PRIVATE);
        String balance = prefs.getString(KEY_BALANCE, "Buka MeoWallet");
        String income = prefs.getString(KEY_INCOME, "+Rp0");
        String expense = prefs.getString(KEY_EXPENSE, "-Rp0");
        String period = prefs.getString(KEY_PERIOD, "Bulan Ini");
        String updated = prefs.getString(KEY_UPDATED, "");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_meowallet);
        views.setTextViewText(R.id.widget_period, period);
        views.setTextViewText(R.id.widget_updated, updated.isEmpty() ? "" : updated);
        views.setTextViewText(R.id.widget_balance, balance);
        views.setTextViewText(R.id.widget_expense, expense);
        views.setTextViewText(R.id.widget_income, income);

        views.setOnClickPendingIntent(R.id.widget_root, buildLaunchIntent(context, "overview", 101));
        views.setOnClickPendingIntent(R.id.widget_btn_qris, buildLaunchIntent(context, "qris", 102));
        views.setOnClickPendingIntent(R.id.widget_btn_quick, buildLaunchIntent(context, "quick", 103));

        Intent refreshIntent = new Intent(context, MeoWalletWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH);
        PendingIntent refreshPi = PendingIntent.getBroadcast(
                context,
                104,
                refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPi);

        manager.updateAppWidget(appWidgetId, views);
    }

    private static PendingIntent buildLaunchIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("id.my.archiella.duitbot.OPEN_" + action.toUpperCase(Locale.ROOT));
        intent.putExtra(EXTRA_LAUNCH_ACTION, action);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
