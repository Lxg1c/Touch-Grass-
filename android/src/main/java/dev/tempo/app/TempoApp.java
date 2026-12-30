package dev.tempo.app;

import android.app.Application;

/** The two system-bound services and the dashboard run in this one process. */
public final class TempoApp extends Application {
    UsageMonitor monitor;

    @Override public void onCreate() {
        super.onCreate();
        monitor = new UsageMonitor(this);
    }
}
