package id.my.archiella.duitbot;

import android.app.Notification;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DuitBotNotificationListener extends NotificationListenerService {
    private static final String TAG = "DuitBotListener";
    public static final String PREFS_NAME = "duitbot_autocapture";
    public static final String KEY_SERVER_URL = "server_url";
    public static final String KEY_TOKEN = "webhook_token";
    public static final String KEY_ENABLED = "enabled";

    // Strictly whitelisted Indonesian bank & e-wallet package names only (privacy-first)
    private static final Set<String> ALLOWED_PACKAGES = new HashSet<>(Arrays.asList(
            "com.bca",
            "com.bca.mybca.omni.android",
            "id.bmri.livin",
            "id.co.bri.brimo",
            "src.com.bni",
            "id.bni.wondr",
            "com.jago.digitalbanking",
            "id.co.bankbkemobile.digitalbank",
            "com.gojek.gopay",
            "com.gojek.app",
            "ovo.id",
            "id.dana",
            "com.shopee.id",
            "com.shopeepay.id",
            "com.telkom.mwallet"
    ));

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    // Bounded cache of already-forwarded (pkg|postTime|text) keys to prevent redundant HTTP calls
    private final Set<String> recentForwarded = Collections.synchronizedSet(new LinkedHashSet<>());

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (pkg == null || !ALLOWED_PACKAGES.contains(pkg.toLowerCase())) return;

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_ENABLED, false);
        String token = prefs.getString(KEY_TOKEN, "");
        String serverUrl = prefs.getString(KEY_SERVER_URL, "https://duit.archiella.my.id");
        if (!enabled || token == null || token.isEmpty()) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;
        Bundle extras = notification.extras;

        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        String title = titleCs != null ? titleCs.toString().trim() : "";
        long postTime = sbn.getPostTime();

        // Collect all candidate transaction texts:
        // When previous bank notifications are NOT cleared, Android stacks new ones in EXTRA_TEXT_LINES
        // or updates the group summary. Reading both EXTRA_TEXT_LINES and EXTRA_BIG_TEXT/EXTRA_TEXT
        // guarantees every new transaction is captured even while old notifications remain unread!
        List<String> lines = new ArrayList<>();
        CharSequence[] textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (textLines != null && textLines.length > 0) {
            for (CharSequence cs : textLines) {
                if (cs != null) {
                    String s = cs.toString().trim();
                    if (!s.isEmpty()) lines.add(s);
                }
            }
        }

        boolean isGroupSummary = (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0;
        if (lines.isEmpty()) {
            // Skip empty group summary stubs like "2 new notifications"
            if (isGroupSummary) return;
            CharSequence bigTextCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
            String body = bigTextCs != null ? bigTextCs.toString().trim() : (textCs != null ? textCs.toString().trim() : "");
            if (!body.isEmpty() || !title.isEmpty()) {
                lines.add(body);
            }
        }

        for (int i = 0; i < lines.size(); i++) {
            String lineText = lines.get(i);
            // For grouped InboxStyle lines, use stable text-based key so previously-sent unread lines
            // are skipped locally while the brand-new line is immediately forwarded!
            String cacheKey = isGroupSummary || (textLines != null && textLines.length > 1)
                    ? pkg + "|grp|" + title + "|" + lineText
                    : pkg + "|" + postTime + "|" + title + "|" + lineText;

            if (!markSeenIfNew(cacheKey)) continue;

            // Give each distinct line inside a stacked InboxStyle notification a deterministic postTime offset
            long effectivePostTime = (textLines != null && textLines.length > 1) ? postTime + i : postTime;
            executor.execute(() -> postToServer(serverUrl, token, pkg, title, lineText, effectivePostTime));
        }
    }

    private boolean markSeenIfNew(String key) {
        synchronized (recentForwarded) {
            if (recentForwarded.contains(key)) return false;
            if (recentForwarded.size() >= 200) {
                String oldest = recentForwarded.iterator().next();
                recentForwarded.remove(oldest);
            }
            recentForwarded.add(key);
            return true;
        }
    }

    private void postToServer(String serverUrl, String token, String pkg, String title, String text, long postTime) {
        HttpURLConnection conn = null;
        try {
            String endpoint = serverUrl.replaceAll("/+$", "") + "/api/integrations/notification";
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("Authorization", "Bearer " + token);

            JSONObject body = new JSONObject();
            body.put("packageName", pkg);
            body.put("title", title);
            body.put("text", text);
            body.put("postTime", postTime);

            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }
            int code = conn.getResponseCode();
            Log.d(TAG, "Forwarded " + pkg + " (postTime=" + postTime + ") -> HTTP " + code);
            if (code == 201) {
                MeoWalletWidgetProvider.fetchSummaryInBackground(getApplicationContext());
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed forwarding notification: " + e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
