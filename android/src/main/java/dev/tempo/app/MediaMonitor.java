package dev.tempo.app;

import android.content.ComponentName;
import android.content.Context;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;

/**
 * One main-thread subscription for the paired phone. Either service can keep
 * the process alive. Only the user's notification listener grant authorizes
 * media access, even if Android stopped binding that listener after an update.
 */
final class MediaMonitor {
    private final Context app;
    private final UsageMonitor monitor;
    private final ComponentName service;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<MediaSession.Token, Player> players = new HashMap<>();
    private MediaSessionManager.OnActiveSessionsChangedListener sessions;
    private MediaSessionManager manager;
    private volatile boolean connected;

    MediaMonitor(Context app, UsageMonitor monitor) {
        this.app = app;
        this.monitor = monitor;
        service = new ComponentName(app, PlaybackListener.class);
    }

    boolean connected() {
        return connected;
    }

    private boolean authorized() {
        return monitor.hasMediaSource() && SystemAccess.hasListenerAccess(app);
    }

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

        void pause() {
            controller.getTransportControls().pause();
        }

        @Override
        public void onPlaybackStateChanged(PlaybackState state) {
            if (players.get(controller.getSessionToken()) == this) monitor.refresh();
        }

        @Override
        public void onSessionDestroyed() {
            if (players.remove(controller.getSessionToken(), this)) {
                unregister();
                monitor.refresh();
            }
        }

        void unregister() {
            try {
                controller.unregisterCallback(this);
            } catch (IllegalStateException | SecurityException ignored) {
                // Session destroyed or grant already withdrawn.
            }
        }
    }

    void sync() {
        if (!authorized()) {
            stop();
            return;
        }
        if (manager != null) return;
        manager = app.getSystemService(MediaSessionManager.class);
        if (manager == null) return;
        sessions = new MediaSessionManager.OnActiveSessionsChangedListener() {
            @Override
            public void onActiveSessionsChanged(List<MediaController> controllers) {
                if (sessions != this) return; // A queued callback from a previous pairing.
                updatePlayers(controllers);
                monitor.refresh();
            }
        };
        try {
            manager.addOnActiveSessionsChangedListener(sessions, service, main);
            if (!authorized()) {
                stop();
                return;
            }
            updatePlayers(manager.getActiveSessions(service));
            connected = manager != null;
        } catch (IllegalStateException | SecurityException unavailable) {
            stop();
        }
    }

    private void updatePlayers(List<MediaController> controllers) {
        if (!authorized()) {
            stop();
            return;
        }
        try {
            Set<MediaSession.Token> live = new HashSet<>();
            if (controllers != null) {
                for (MediaController controller : controllers) {
                    if (!PlaybackSchedule.tracks(controller.getPackageName())) continue;
                    live.add(controller.getSessionToken());
                    players.computeIfAbsent(controller.getSessionToken(), ignored -> new Player(controller));
                }
            }
            for (MediaSession.Token token : new ArrayList<>(players.keySet())) {
                if (!live.contains(token)) players.remove(token).unregister();
            }
        } catch (IllegalStateException | SecurityException unavailable) {
            stop();
        }
    }

    boolean playing() {
        return checkPlayers(false, false);
    }

    boolean youtubePlaying() {
        return checkPlayers(false, true);
    }

    boolean pausePlaying() {
        return checkPlayers(true, false);
    }

    enum Result { DENIED, IDLE, PLAYING }

    // Permission can be revoked while getPlaybackState is waiting for the
    // remote player. A previous successful read never authorizes a pause.
    static Result inspect(BooleanSupplier authorized, BooleanSupplier playing, Runnable pause) {
        if (!authorized.getAsBoolean()) return Result.DENIED;
        if (!playing.getAsBoolean()) return Result.IDLE;
        if (pause != null) {
            if (!authorized.getAsBoolean()) return Result.DENIED;
            pause.run();
        }
        return Result.PLAYING;
    }

    private boolean checkPlayers(boolean pause, boolean youtubeOnly) {
        if (manager == null) return false;
        if (players.isEmpty()) {
            if (!authorized()) stop();
            return false;
        }
        boolean paused = false;
        try {
            for (Player player : players.values()) {
                MediaController controller = player.controller;
                if (youtubeOnly && !AppRules.YOUTUBE.equals(controller.getPackageName())) continue;
                Result result = inspect(this::authorized, player::playing, pause ? player::pause : null);
                if (result == Result.DENIED) {
                    stop();
                    return paused;
                }
                if (result == Result.IDLE) continue;
                if (!pause) return true;
                paused = true;
            }
        } catch (IllegalStateException | SecurityException unavailable) {
            stop();
        }
        return paused;
    }

    void stop() {
        if (manager == null) return;
        connected = false;
        MediaSessionManager.OnActiveSessionsChangedListener previous = sessions;
        sessions = null;
        try {
            manager.removeOnActiveSessionsChangedListener(previous);
        } catch (IllegalStateException | SecurityException ignored) {
            // Android can already have removed the registration.
        }
        manager = null;
        for (Player player : players.values()) player.unregister();
        players.clear();
    }
}
