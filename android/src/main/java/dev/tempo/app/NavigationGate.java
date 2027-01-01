package dev.tempo.app;

/** Navigation requires one unambiguous full-screen app and a fresh visit. */
final class NavigationGate {
    private static final long COOLDOWN_MS = 1500;
    private String app;
    private boolean sentHome;
    private boolean sentBack;
    private long nextAction;
    private int dismissedWindow = -1;
    private int departureWindow = -1;
    private long watchUntil;

    /** One snapshot, evaluated independently of previous visits and window order. */
    static final class WindowCheck {
        private final int rootId;
        private boolean valid;
        private boolean rootSeen;
        private boolean inactivePip;

        WindowCheck(int rootId) {
            this.rootId = rootId;
            valid = rootId >= 0;
        }

        void add(int id, boolean application, boolean active, boolean focused, boolean pip) {
            if (id == rootId) {
                if (rootSeen || !application || !active || !focused || pip) valid = false;
                rootSeen = true;
            } else if (active || focused) {
                valid = false;
            } else if (application || pip) {
                // Only one other app window is safe, and only as a passive PiP.
                if (id < 0 || !application || !pip || inactivePip) valid = false;
                inactivePip = true;
            }
        }

        boolean eligible(boolean sameBounds) {
            return valid && rootSeen && (!inactivePip || sameBounds);
        }
    }

    static boolean fullSize(int width, int height, int left, int top, int right, int bottom) {
        if (width <= 0 || height <= 0 || left < 0 || top < 0 || right > width || bottom > height) {
            return false;
        }
        // Allow system bars on the long axis. A floating or split pane is unsafe.
        int inset = Math.min(width, height) * 15 / 100;
        return (left == 0 && right == width && top <= inset && height - bottom <= inset
                && bottom - top >= height * 0.85)
                || (top == 0 && bottom == height && left <= inset && width - right <= inset
                && right - left >= width * 0.85);
    }

    // Called only for a verified full-size foreground window. Null denotes a
    // confirmed app outside the selection. Missing or PiP roots never reset us.
    void observe(String selectedApp, boolean viewer) {
        departureWindow = -1;
        if (selectedApp == null || !selectedApp.equals(app)) {
            app = selectedApp;
            sentHome = false;
            dismissedWindow = -1;
            sentBack = false;
        }
        if (!viewer) sentBack = false;
    }

    void homeSent(int window, long now) {
        if (!sentHome) return;
        dismissedWindow = window;
        watchUntil = now + 1200;
    }

    boolean waitingForDeparture() {
        return sentHome && dismissedWindow >= 0;
    }

    // During the Home animation an outgoing activity can still own the
    // accessibility root. Its IPC can stall until after the next launch.
    // Observe only window metadata for a short time. This never rearms on
    // a timeout, a missing window, or the dismissed window itself.
    boolean watchingHome(long now) {
        return waitingForDeparture() && now < watchUntil;
    }

    // A launcher may expose a focused application window but no accessible
    // root. Two matching samples of a different window confirm departure.
    // A new foreground inspection is still required to authorize navigation.
    void observeDeparture(int window) {
        if (!waitingForDeparture() || window < 0 || window == dismissedWindow) {
            departureWindow = -1;
        } else if (window == departureWindow) {
            observe(null, false);
        } else {
            departureWindow = window;
        }
    }

    boolean ready(String id, AppRules.Mode action, long now) {
        return id.equals(app) && now >= nextAction && !sentHome
                && (action == AppRules.Mode.ALL || (!sentBack &&
                (action == AppRules.Mode.SHORTS || action == AppRules.Mode.REELS
                        || action == AppRules.Mode.PAGE)));
    }

    boolean claim(String id, AppRules.Mode action, long now) {
        if (!ready(id, action, now)) return false;
        if (action == AppRules.Mode.ALL) sentHome = true;
        else sentBack = true;
        nextAction = now + COOLDOWN_MS;
        return true;
    }
}
