package dev.tempo.app;

import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Package policies are evaluated locally. No foreground package is sent in a pulse. */
final class AppRules {
    enum Mode { OFF, ALL, SHORTS, REELS }

    static final String YOUTUBE = "com.google.android.youtube";
    static final String MUSIC = "com.google.android.apps.youtube.music";
    static final String INSTAGRAM = "com.instagram.android";
    static final Set<String> TIKTOK = new HashSet<>(Arrays.asList(
            "com.zhiliaoapp.musically", "com.ss.android.ugc.trill",
            "com.zhiliaoapp.musically.go", "com.ss.android.ugc.tiktok.lite"));
    static final AppRules NONE = new AppRules("off", "off", "off", Collections.emptySet());
    private final String youtube;
    private final String instagram;
    private final String tiktok;
    final boolean always;
    private final Set<String> extras = new HashSet<>();

    AppRules(String youtube, String instagram, String tiktok, Collection<String> apps) {
        this(youtube, instagram, tiktok, apps, false);
    }

    AppRules(String youtube, String instagram, String tiktok, Collection<String> apps, boolean always) {
        this.youtube = youtube;
        this.instagram = instagram;
        this.tiktok = tiktok;
        this.always = always;
        for (String id : apps) if (selectable(id)) extras.add(id);
    }

    static boolean selectable(String id) {
        if (id == null || !id.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")
                || YOUTUBE.equals(id) || MUSIC.equals(id) || INSTAGRAM.equals(id) || TIKTOK.contains(id)
                || "dev.tempo.app".equals(id) || "com.google.android.apps.safetyhub".equals(id)) return false;
        // Also checked against the actual OS handlers on the device.
        return !id.matches(".*\\.(systemui|settings|phone|dialer|incallui|emergency|"
                + "emergencydialer|permissioncontroller|packageinstaller|keyguard|"
                + "launcher|launcher3|nexuslauncher|setupwizard|devicepolicy)(\\..*)?");
    }

    Mode mode(String id) {
        if (YOUTUBE.equals(id) && "shorts".equals(youtube)) return Mode.SHORTS;
        if (INSTAGRAM.equals(id) && "reels".equals(instagram)) return Mode.REELS;
        if (YOUTUBE.equals(id) || MUSIC.equals(id)) return all(youtube);
        if (INSTAGRAM.equals(id)) return all(instagram);
        if (TIKTOK.contains(id)) return all(tiktok);
        return extras.contains(id) ? Mode.ALL : Mode.OFF;
    }

    Set<String> enabled() {
        Set<String> ids = new HashSet<>(extras);
        ids.add(YOUTUBE);
        ids.add(MUSIC);
        ids.add(INSTAGRAM);
        ids.addAll(TIKTOK);
        ids.removeIf(id -> mode(id) == Mode.OFF);
        return ids;
    }

    boolean active(boolean foreground, boolean media) {
        return foreground || (media && tracksMedia());
    }

    boolean tracksMedia() {
        // A media session has no reliable Shorts marker. Only the guard can match Shorts.
        return "all".equals(youtube);
    }

    static boolean viewerSize(int width, int height, int windowWidth, int windowHeight) {
        return windowWidth > 0 && windowHeight > 0 && width >= windowWidth * 0.6
                && height >= windowHeight * 0.6;
    }

    private static Mode all(String setting) {
        return "all".equals(setting) ? Mode.ALL : Mode.OFF;
    }
}
