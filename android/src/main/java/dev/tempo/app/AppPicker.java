package dev.tempo.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.provider.Settings;
import android.telecom.TelecomManager;
import android.util.Base64;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.text.Collator;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Resolve critical handlers locally, even for custom rules received from another device. */
final class AppPicker {
    private final PackageManager packages;
    private final Set<String> protectedIds = new HashSet<>();

    AppPicker(Context context) {
        packages = context.getPackageManager();
        protectedIds.add(context.getPackageName());
        protect(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME));
        protect(new Intent(Intent.ACTION_DIAL));
        protect(new Intent(Settings.ACTION_SETTINGS));
        TelecomManager telecom = context.getSystemService(TelecomManager.class);
        if (telecom != null) protectedIds.add(telecom.getDefaultDialerPackage());
        for (InputMethodInfo input : context.getSystemService(InputMethodManager.class).getEnabledInputMethodList()) {
            protectedIds.add(input.getPackageName());
        }
    }

    private void protect(Intent intent) {
        for (ResolveInfo app : packages.queryIntentActivities(intent, 0)) {
            protectedIds.add(app.activityInfo.packageName);
        }
    }

    boolean allowed(String id) {
        return !protectedIds.contains(id)
                && packages.checkSignatures("android", id) != PackageManager.SIGNATURE_MATCH
                && packages.getLaunchIntentForPackage(id) != null;
    }

    private static boolean contains(JSONArray values, String id) {
        if (values == null) return false;
        for (int i = 0; i < values.length(); i++) if (id.equals(values.opt(i))) return true;
        return false;
    }

    // Resolve only apps already selected for an individual timer on this phone.
    @SuppressWarnings("deprecation")
    static String selectedLabel(Context context, Pairing pairing, String id) {
        if (!AppRules.selectable(id) || pairing.current() == null) return "";
        try {
            JSONObject rules = new JSONObject(pairing.prefs.getString(Pairing.RULES, ""));
            if (!contains(rules.optJSONArray("apps"), id)
                    || !rules.getJSONObject("app_limits").has(id)) return "";
            PackageManager manager = context.getPackageManager();
            return manager.getApplicationInfo(id, 0).loadLabel(manager).toString().trim();
        } catch (PackageManager.NameNotFoundException | JSONException | RuntimeException unavailable) {
            return "";
        }
    }

    // The collapsed list needs only one named package per request. Avoid
    // constructing the picker or enumerating any other installed apps.
    @SuppressWarnings("deprecation") // The int flags overload also supports API 26.
    static String selectedIcon(Context context, Pairing pairing, String id) {
        if (!AppRules.selectable(id)) return "";
        Bitmap bitmap = null;
        try {
            if (pairing.current() == null) return "";
            String cached = pairing.prefs.getString(Pairing.RULES, "");
            JSONObject rules = new JSONObject(cached);
            JSONArray timed = rules.getJSONArray("apps");
            JSONArray blocked = rules.optJSONArray("blocked_apps");
            if (timed.length() + (blocked == null ? 0 : blocked.length()) > AppRules.MAX_EXTRA_APPS
                    || !(contains(timed, id) || contains(blocked, id))) return "";

            PackageManager manager = context.getPackageManager();
            ApplicationInfo app = manager.getApplicationInfo(id, 0);
            if (app.icon == 0 || !id.equals(app.packageName)) return "";
            Drawable icon = manager.getDrawable(id, app.icon, app);
            if (icon == null) return "";
            bitmap = Bitmap.createBitmap(72, 72, Bitmap.Config.ARGB_8888);
            icon.setBounds(0, 0, 72, 72);
            icon.draw(new Canvas(bitmap));
            ByteArrayOutputStream png = new ByteArrayOutputStream();
            if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, png)
                    || !cached.equals(pairing.prefs.getString(Pairing.RULES, ""))) return "";
            return "data:image/png;base64," + Base64.encodeToString(png.toByteArray(), Base64.NO_WRAP);
        } catch (PackageManager.NameNotFoundException | JSONException | RuntimeException unavailable) {
            return "";
        } finally {
            if (bitmap != null) bitmap.recycle();
        }
    }

    // Called only when the user explicitly opens the picker. Labels stay on the phone.
    String list() {
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Map<String, String> labels = new HashMap<>();
        for (ResolveInfo app : packages.queryIntentActivities(launcher, 0)) {
            if (Thread.currentThread().isInterrupted()) return "[]";
            String id = app.activityInfo.packageName;
            if (!AppRules.selectable(id) || !allowed(id)) continue;
            String label = app.loadLabel(packages).toString().replaceAll("\\p{Cntrl}", " ").trim();
            labels.put(id, label.isEmpty() ? id : label);
        }
        List<String> sorted = new ArrayList<>(labels.keySet());
        Collator names = Collator.getInstance();
        sorted.sort((a, b) -> names.compare(labels.get(a), labels.get(b)));
        JSONArray result = new JSONArray();
        for (String id : sorted) {
            Map<String, String> row = new HashMap<>();
            row.put("id", id);
            row.put("name", labels.get(id));
            result.put(new JSONObject(row));
        }
        return result.toString();
    }
}
