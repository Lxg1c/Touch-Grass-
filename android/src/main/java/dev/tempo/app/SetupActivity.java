package dev.tempo.app;

import android.app.Activity;
import android.app.ActivityManager;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.TextView;

/** Optional setup with explicit jumps to the Android settings owned by the user. */
public final class SetupActivity extends Activity {
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setContentView(R.layout.setup);
        if (Build.VERSION.SDK_INT >= 35) {
            findViewById(R.id.setup).setOnApplyWindowInsetsListener((view, insets) -> {
                Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        findViewById(R.id.back).setOnClickListener(v -> finish());
        section(R.id.limits, R.string.setup_limits, R.string.setup_limits_help,
                R.string.setup_limits_action, v -> SystemAccess.accessibility(this));
        section(R.id.media, R.string.setup_media, R.string.setup_media_help,
                R.string.setup_media_action, v -> SystemAccess.notifications(this));
        section(R.id.power, R.string.setup_battery, R.string.setup_battery_help,
                R.string.setup_battery_action, v -> SystemAccess.battery(this));
    }

    private void section(int id, int title, int help, int action, View.OnClickListener open) {
        View panel = findViewById(id);
        TextView heading = panel.findViewById(R.id.heading);
        heading.setText(title);
        if (Build.VERSION.SDK_INT >= 28) heading.setAccessibilityHeading(true);
        TextView explanation = panel.findViewById(R.id.explanation);
        explanation.setText(help);
        Button button = panel.findViewById(R.id.open);
        button.setText(action);
        button.setOnClickListener(open);
    }

    @Override
    protected void onResume() {
        super.onResume();
        permission(R.id.limits, SystemAccess.hasGuardAccess(this));
        permission(R.id.media, SystemAccess.hasListenerAccess(this));
        // These are Android framework signals. HyperOS controls its own separate policy.
        boolean restricted = Build.VERSION.SDK_INT >= 28
                && getSystemService(ActivityManager.class).isBackgroundRestricted();
        boolean exempt = getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName());
        int battery = restricted ? R.string.setup_battery_restricted
                : exempt ? R.string.setup_battery_exempt : R.string.setup_battery_standard;
        status(R.id.power, battery, exempt && !restricted);
    }

    private void permission(int id, boolean enabled) {
        status(id, enabled ? R.string.setup_enabled : R.string.setup_disabled, enabled);
    }

    private void status(int id, int label, boolean enabled) {
        TextView state = findViewById(id).findViewById(R.id.state);
        state.setText(label);
        state.setTextColor(getColor(enabled ? R.color.grass : R.color.setup_secondary));
    }
}
