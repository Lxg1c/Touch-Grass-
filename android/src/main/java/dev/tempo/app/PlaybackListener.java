package dev.tempo.app;

import android.content.ComponentName;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Android binds this service after a user grants notification access. The only
 * information needed from each YouTube media session is its playback state.
 * The dashboard has a separate network queue and can be closed at any time.
 */
public final class PlaybackListener extends NotificationListenerService {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<MediaSession.Token, Player> players = new HashMap<>();
    private final MediaSessionManager.OnActiveSessionsChangedListener sessions = this::updatePlayers;
    private MediaSessionManager manager;
    private UsageMonitor monitor;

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
        monitor = UsageMonitor.get(this);
        manager = getSystemService(MediaSessionManager.class);
        ComponentName service = new ComponentName(this, PlaybackListener.class);
        try {
            manager.addOnActiveSessionsChangedListener(sessions, service, main);
            updatePlayers(manager.getActiveSessions(service));
            monitor.attachMedia(this);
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

    private void refresh() {
        if (monitor != null) monitor.refresh();
    }

    boolean playing() {
        return players.values().stream().anyMatch(Player::playing);
    }

    boolean pausePlaying(boolean shortsOnly) {
        boolean paused = false;
        for (Player player : players.values()) {
            if (shortsOnly && !AppRules.YOUTUBE.equals(player.controller.getPackageName())) continue;
            if (player.playing()) {
                player.controller.getTransportControls().pause();
                paused = true;
            }
        }
        return paused;
    }

    private void stopMonitoring() {
        if (manager == null) return;
        manager.removeOnActiveSessionsChangedListener(sessions);
        manager = null;
        for (Player player : players.values()) player.controller.unregisterCallback(player);
        players.clear();
        monitor.detachMedia(this);
        monitor = null;
    }

    @Override
    public void onListenerDisconnected() {
        stopMonitoring();
    }

    @Override
    public void onDestroy() {
        stopMonitoring();
        super.onDestroy();
    }
}
