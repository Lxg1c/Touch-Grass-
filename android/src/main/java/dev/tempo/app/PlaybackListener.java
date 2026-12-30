package dev.tempo.app;

import android.content.ComponentName;
import android.content.SharedPreferences;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.notification.NotificationListenerService;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Android binds this service after a user grants notification access. The only
 * information needed from each YouTube media session is its playback state.
 * The dashboard has a separate network queue and can be closed at any time.
 */
public final class PlaybackListener extends NotificationListenerService {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final Map<MediaSession.Token, Player> players = new HashMap<>();
    private final MediaSessionManager.OnActiveSessionsChangedListener sessions = this::updatePlayers;
    private final SharedPreferences.OnSharedPreferenceChangeListener preferences =
            (prefs, key) -> refreshPairing();
    private final Runnable tick = this::refresh;
    private final Runnable timeout = this::connectionTimedOut;
    private boolean timeoutArmed;
    private MediaSessionManager manager;
    private Pairing pairing;
    private Endpoint endpoint;
    private PlaybackSchedule schedule = new PlaybackSchedule();
    private long nextToast;

    private final class Player extends MediaController.Callback {
        final MediaController controller;

        Player(MediaController controller) {
            this.controller = controller;
            controller.registerCallback(this, main);
        }

        boolean playing() {
            PlaybackState state = controller.getPlaybackState();
            return state != null && state.getState() == PlaybackState.STATE_PLAYING;
        }

        @Override
        public void onPlaybackStateChanged(PlaybackState state) {
            refresh();
        }

        @Override
        public void onSessionDestroyed() {
            if (players.remove(controller.getSessionToken(), this)) {
                controller.unregisterCallback(this);
                refresh();
            }
        }
    }

    @Override
    public void onListenerConnected() {
        if (manager != null) return;
        pairing = new Pairing(this);
        manager = getSystemService(MediaSessionManager.class);
        ComponentName service = new ComponentName(this, PlaybackListener.class);
        try {
            manager.addOnActiveSessionsChangedListener(sessions, service, main);
            updatePlayers(manager.getActiveSessions(service));
            pairing.prefs.registerOnSharedPreferenceChangeListener(preferences);
            refreshPairing();
        } catch (SecurityException revoked) {
            // Permission may have been withdrawn while the listener was binding.
            stopMonitoring();
        }
    }

    private void updatePlayers(List<MediaController> controllers) {
        if (manager == null) return;
        Set<MediaSession.Token> live = new HashSet<>();
        if (controllers != null) {
            for (MediaController controller : controllers) {
                if (!PlaybackSchedule.tracks(controller.getPackageName())) continue;
                live.add(controller.getSessionToken());
                players.computeIfAbsent(controller.getSessionToken(), ignored -> new Player(controller));
            }
        }
        for (MediaSession.Token token : new ArrayList<>(players.keySet())) {
            if (!live.contains(token)) {
                Player old = players.remove(token);
                old.controller.unregisterCallback(old);
            }
        }
        refresh();
    }

    private void refreshPairing() {
        if (manager == null) return;
        Endpoint current = pairing.current();
        if (endpoint != null && endpoint.sameAs(current)) return;
        endSession();
        endpoint = current;
        refresh();
    }

    private void refresh() {
        main.removeCallbacks(tick);
        if (endpoint == null) return;
        boolean active = players.values().stream().anyMatch(Player::playing);
        if (!active) clearTimeout();
        if (active && !timeoutArmed) {
            // Also covers playback starting while an inactive request is stuck in DNS.
            timeoutArmed = true;
            main.postDelayed(timeout, 4000);
        }
        long now = SystemClock.elapsedRealtime();
        long delay = schedule.delay(active, now);
        if (delay == PlaybackSchedule.IDLE) return;
        if (delay > 0) {
            main.postDelayed(tick, delay);
            return;
        }

        Endpoint host = endpoint;
        String deviceId = pairing.deviceId;
        schedule.start(active, now);
        network.execute(() -> {
            Api.Result result = Api.pulse(host, deviceId, active);
            main.post(() -> {
                if (host != endpoint) return; // A different session owns the timer now.
                schedule.finished();
                if (active) {
                    clearTimeout();
                    if (result.status != 200 || !(result.data.opt("blocked") instanceof Boolean)) {
                        pausePlaying(R.string.offline);
                    } else if (result.data.optBoolean("blocked")) {
                        pausePlaying(R.string.limit_reached);
                    }
                }
                refresh();
            });
        });
    }

    private void connectionTimedOut() {
        pausePlaying(R.string.offline);
        main.postDelayed(timeout, 2000);
    }

    private void clearTimeout() {
        main.removeCallbacks(timeout);
        timeoutArmed = false;
    }

    private void pausePlaying(int message) {
        boolean paused = false;
        for (Player player : players.values()) {
            if (player.playing()) {
                player.controller.getTransportControls().pause();
                paused = true;
            }
        }
        long now = SystemClock.elapsedRealtime();
        if (paused && now >= nextToast) {
            Toast.makeText(this, message, Toast.LENGTH_LONG).show();
            nextToast = now + 8000;
        }
    }

    private void endSession() {
        main.removeCallbacks(tick);
        clearTimeout();
        if (endpoint != null && schedule.wasPlaying()) {
            Endpoint previous = endpoint;
            String id = pairing.deviceId;
            network.execute(() -> Api.pulse(previous, id, false));
        }
        endpoint = null;
        schedule = new PlaybackSchedule();
    }

    private void stopMonitoring() {
        if (manager == null) return;
        pairing.prefs.unregisterOnSharedPreferenceChangeListener(preferences);
        manager.removeOnActiveSessionsChangedListener(sessions);
        manager = null;
        for (Player player : players.values()) player.controller.unregisterCallback(player);
        players.clear();
        endSession();
    }

    @Override
    public void onListenerDisconnected() {
        stopMonitoring();
    }

    @Override
    public void onDestroy() {
        stopMonitoring();
        network.shutdown();
        super.onDestroy();
    }
}
