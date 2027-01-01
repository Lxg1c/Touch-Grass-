package dev.tempo.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Activity-only updater. No worker runs when just the Android guard starts. */
final class AppUpdates {
    private final Activity activity;
    private final Runnable changed;
    private final PackageManager packages;
    private final SharedPreferences prefs;
    private final File archive;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final String current = BuildConfig.VERSION_NAME;
    private String latest;
    private String state = "idle";
    private boolean busy;
    private boolean verified;
    private boolean foreground;

    AppUpdates(Activity activity, Runnable changed) {
        this.activity = activity;
        this.changed = changed;
        packages = activity.getPackageManager();
        prefs = activity.getSharedPreferences("updates", Context.MODE_PRIVATE);
        archive = new File(activity.getCacheDir(), "updates/TouchGrass.apk");
        latest = prefs.getString("latest", "");
        if (!ReleaseFeed.newer(latest, current)) latest = "";
        else state = "available";
    }

    private boolean canInstall() {
        try {
            return packages.canRequestPackageInstalls();
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    String status() {
        Map<String, Object> status = new HashMap<>();
        status.put("automatic", prefs.getBoolean("automatic", true));
        status.put("current", current);
        status.put("latest", latest);
        status.put("state", state);
        status.put("busy", busy);
        status.put("verified", verified);
        status.put("permitted", verified && canInstall());
        return new JSONObject(status).toString();
    }

    void resume() {
        foreground = true;
        if (busy) return;
        long now = System.currentTimeMillis();
        if (ReleaseFeed.due(prefs.getBoolean("automatic", true), prefs.getLong("attempt", 0), now)) {
            check();
        } else if (!verified && !latest.isEmpty() && archive.isFile()) {
            verifyCached(false);
        } else {
            changed.run();
        }
    }

    void pause() {
        foreground = false;
    }

    void close() {
        foreground = false;
        worker.shutdownNow();
    }

    // Only the packaged dashboard can send these fixed actions. It cannot
    // choose a URL, package, file or intent.
    void action(String name) {
        if (!foreground || worker.isShutdown() || name == null) return;
        if ("autoOn".equals(name) || "autoOff".equals(name)) {
            prefs.edit().putBoolean("automatic", "autoOn".equals(name)).apply();
            changed.run();
            return;
        }
        if (busy) return;
        if ("check".equals(name)) check();
        else if (!latest.isEmpty() && "download".equals(name)) download();
        else if (verified && "allow".equals(name) && !canInstall()) {
            launch(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.fromParts("package", activity.getPackageName(), null)));
        } else if (verified && "install".equals(name) && canInstall()) {
            verifyCached(true);
        }
    }

    private void update(String next, boolean pending) {
        state = next;
        busy = pending;
        changed.run();
    }

    private void post(Runnable result) {
        activity.runOnUiThread(() -> {
            if (!worker.isShutdown()) result.run();
        });
    }

    private void check() {
        // Persist attempts, including failed ones, so an offline launch never
        // produces a loop of network calls. The manual check always works.
        prefs.edit().putLong("attempt", System.currentTimeMillis()).apply();
        update("checking", true);
        worker.execute(() -> {
            try {
                String found = ReleaseFeed.check(current);
                post(() -> {
                    latest = found;
                    prefs.edit().putString("latest", latest).apply();
                    verified = false;
                    if (latest.isEmpty()) {
                        archive.delete();
                        update("current", false);
                    } else if (archive.isFile()) verifyCached(false);
                    else update("available", false);
                });
            } catch (IOException | JSONException | RuntimeException unavailable) {
                post(() -> update("checkFailed", false));
            }
        });
    }

    @SuppressWarnings("deprecation")
    private static byte[][] certificates(PackageInfo info) {
        Signature[] signatures = Build.VERSION.SDK_INT >= 28
                ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners()) : info.signatures;
        if (signatures == null) return null;
        byte[][] values = new byte[signatures.length][];
        for (int i = 0; i < signatures.length; i++) values[i] = signatures[i].toByteArray();
        return values;
    }

    @SuppressWarnings("deprecation")
    private static long code(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private boolean valid(File file, String version) {
        try {
            int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES
                    : PackageManager.GET_SIGNATURES;
            PackageInfo app = packages.getPackageInfo(activity.getPackageName(), flags);
            PackageInfo apk = packages.getPackageArchiveInfo(file.getAbsolutePath(), flags);
            return apk != null && ReleaseFeed.compatible(app.packageName, version, code(app), certificates(app),
                    apk.packageName, apk.versionName, code(apk), certificates(apk));
        } catch (PackageManager.NameNotFoundException | RuntimeException invalid) {
            return false;
        }
    }

    private void download() {
        verified = false;
        String version = latest;
        update("downloading", true);
        worker.execute(() -> {
            File temp = null;
            try {
                // Incomplete or untrusted files stay outside the FileProvider path.
                temp = File.createTempFile("update-", ".apk", activity.getCacheDir());
                try (FileOutputStream stream = new FileOutputStream(temp)) {
                    ReleaseFeed.download(version, stream);
                }
                if (!valid(temp, version)) {
                    post(() -> update("invalid", false));
                    return;
                }
                Files.createDirectories(archive.getParentFile().toPath());
                Files.move(temp.toPath(), archive.toPath(), StandardCopyOption.REPLACE_EXISTING);
                post(() -> {
                    verified = true;
                    update("ready", false);
                });
            } catch (IOException | RuntimeException unavailable) {
                post(() -> update("downloadFailed", false));
            } finally {
                if (temp != null) temp.delete();
            }
        });
    }

    private void verifyCached(boolean install) {
        String version = latest;
        verified = false;
        update("verifying", true);
        worker.execute(() -> {
            boolean valid = valid(archive, version);
            post(() -> {
                verified = valid;
                if (!valid) archive.delete();
                update(valid ? "ready" : "available", false);
                // Returning from Settings never launches an installer. A
                // foreground tap and another package check are both required.
                if (valid && install && foreground && canInstall()) {
                    try {
                        Uri content = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", archive);
                        launch(new Intent(Intent.ACTION_VIEW)
                                .setDataAndType(content, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                    } catch (RuntimeException unavailable) {
                        update("installFailed", false);
                    }
                }
            });
        });
    }

    private void launch(Intent intent) {
        try {
            activity.startActivity(intent);
        } catch (RuntimeException unavailable) {
            update("installFailed", false);
        }
    }
}
