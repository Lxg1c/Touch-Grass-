package dev.tempo.app;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.accessibility.AccessibilityManager;
import android.widget.Toast;

/** Both the dashboard and the setup page read live system state. Only Android can grant access. */
final class SystemAccess {
    static final String LISTENERS = "enabled_notification_listeners";

    private SystemAccess() {}

    static boolean hasListenerAccess(Context context) {
        try {
            ComponentName service = new ComponentName(context, PlaybackListener.class);
            if (Build.VERSION.SDK_INT >= 27) {
                NotificationManager manager = context.getSystemService(NotificationManager.class);
                return manager != null && manager.isNotificationListenerAccessGranted(service);
            }
            String enabled = Settings.Secure.getString(context.getContentResolver(), LISTENERS);
            if (enabled != null) {
                for (String item : enabled.split(":")) {
                    if (service.equals(ComponentName.unflattenFromString(item))) return true;
                }
            }
        } catch (IllegalStateException | SecurityException unavailable) {
            // Treat a denied or unavailable permission check as no grant.
        }
        return false;
    }

    static boolean hasGuardAccess(Context context) {
        AccessibilityManager manager = context.getSystemService(AccessibilityManager.class);
        ComponentName service = new ComponentName(context, AppGuard.class);
        // On some devices a stopped service disappears from AccessibilityManager
        // even though its switch is still on. Distinguish this case in the UI.
        try {
            String enabled = Settings.Secure.getString(context.getContentResolver(),
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (enabled != null) {
                for (String id : enabled.split(":")) {
                    if (service.equals(ComponentName.unflattenFromString(id))) return true;
                }
            }
        } catch (SecurityException ignored) {
            // Fall back to the public manager.
        }
        for (AccessibilityServiceInfo info :
                manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
            if (service.equals(ComponentName.unflattenFromString(info.getId()))) return true;
        }
        return false;
    }

    static void accessibility(Activity activity) {
        if (!open(activity, new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))) {
            Toast.makeText(AppLanguage.wrap(activity), R.string.open_accessibility, Toast.LENGTH_LONG).show();
        }
    }

    static void notifications(Activity activity) {
        if (Build.VERSION.SDK_INT >= 30) {
            ComponentName service = new ComponentName(activity, PlaybackListener.class);
            Intent detail = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, service.flattenToString());
            if (open(activity, detail)) return;
        }
        if (!open(activity, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))) {
            Toast.makeText(AppLanguage.wrap(activity), R.string.open_settings, Toast.LENGTH_LONG).show();
        }
    }

    static void battery(Activity activity) {
        Uri app = Uri.fromParts("package", activity.getPackageName(), null);
        if (!open(activity, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app))) {
            Toast.makeText(AppLanguage.wrap(activity), R.string.setup_battery_help, Toast.LENGTH_LONG).show();
        }
    }

    static void study(Activity activity) {
        Uri report = Uri.parse("https://datareportal.com/reports/digital-2025-july-global-statshot/");
        if (!open(activity, new Intent(Intent.ACTION_VIEW, report).addCategory(Intent.CATEGORY_BROWSABLE))) {
            Toast.makeText(AppLanguage.wrap(activity), R.string.study_unavailable, Toast.LENGTH_SHORT).show();
        }
    }

    private static boolean open(Activity activity, Intent intent) {
        try {
            activity.startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }
}
