package dev.tempo.app;

import android.service.notification.NotificationListenerService;

/** Lifecycle only. No notification or notification content callbacks. */
public final class PlaybackListener extends NotificationListenerService {
    private UsageMonitor monitor;

    @Override
    public void onListenerConnected() {
        monitor = UsageMonitor.get(this);
        monitor.attachMedia(this);
    }

    @Override
    public void onListenerDisconnected() {
        detach();
    }

    private void detach() {
        if (monitor != null) monitor.detachMedia(this);
        monitor = null;
    }

    @Override
    public void onDestroy() {
        detach();
        super.onDestroy();
    }
}
