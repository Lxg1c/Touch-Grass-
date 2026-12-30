package dev.tempo.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.provider.Settings;
import android.telecom.TelecomManager;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import org.json.JSONArray;
import org.json.JSONObject;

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

    // Called only when the user explicitly opens the picker. Labels stay on the phone.
    String list() {
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Map<String, String> labels = new HashMap<>();
        for (ResolveInfo app : packages.queryIntentActivities(launcher, 0)) {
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
