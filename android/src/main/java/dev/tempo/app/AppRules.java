package dev.tempo.app;

import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Only explicit custom timer keys can be included in a pulse. */
final class AppRules {
    enum Mode { OFF, ALL, SHORTS, REELS, ALWAYS, PAGE }

    static final String YOUTUBE = "com.google.android.youtube";
    static final String MUSIC = "com.google.android.apps.youtube.music";
    static final String INSTAGRAM = "com.instagram.android";
    static final int MAX_EXTRA_APPS = 64;
    static final Set<String> TIKTOK = new HashSet<>(Arrays.asList(
            "com.zhiliaoapp.musically", "com.ss.android.ugc.trill",
            "com.zhiliaoapp.musically.go", "com.ss.android.ugc.tiktok.lite"));
    static final AppRules NONE = new AppRules("off", "off", "off", Collections.emptySet());
    private final String youtube;
    private final String instagram;
    private final String tiktok;
    private final boolean blockShorts;
    private final boolean blockReels;
    final boolean always;
    private final Set<String> extras = new HashSet<>();
    private final Set<String> blockedExtras = new HashSet<>();
    private final Set<String> customTimers = new HashSet<>();

    AppRules(String youtube, String instagram, String tiktok, Collection<String> apps) {
        this(youtube, instagram, tiktok, apps, false);
    }

    AppRules(String youtube, String instagram, String tiktok, Collection<String> apps, boolean always) {
        this(youtube, instagram, tiktok, apps, always, false, false);
    }

    AppRules(String youtube, String instagram, String tiktok, Collection<String> apps,
             boolean always, boolean blockShorts, boolean blockReels) {
        this(youtube, instagram, tiktok, apps, Collections.emptySet(), always, blockShorts, blockReels);
    }

    AppRules(String youtube, String instagram, String tiktok, Collection<String> apps,
             Collection<String> blockedApps, boolean always, boolean blockShorts, boolean blockReels) {
        this(youtube, instagram, tiktok, apps, blockedApps, always, blockShorts, blockReels,
                Collections.emptyMap());
    }

    AppRules(String youtube, String instagram, String tiktok, Collection<String> apps,
             Collection<String> blockedApps, boolean always, boolean blockShorts, boolean blockReels,
             Map<String, Integer> limits) {
        this.youtube = youtube;
        this.instagram = instagram;
        this.tiktok = tiktok;
        this.always = always;
        this.blockShorts = blockShorts;
        this.blockReels = blockReels;
        if (apps.size() + blockedApps.size() <= MAX_EXTRA_APPS) {
            for (String id : blockedApps) if (selectable(id)) blockedExtras.add(id);
            for (String id : apps) if (selectable(id) && !blockedExtras.contains(id)) extras.add(id);
        }
        for (Map.Entry<String, Integer> entry : limits.entrySet()) {
            String key = entry.getKey();
            Integer seconds = entry.getValue();
            if (seconds == null || seconds < 60 || seconds > 86_400) continue;
            if (extras.contains(key) || "youtube".equals(key) || "instagram".equals(key)
                    || "tiktok".equals(key)) customTimers.add(key);
        }
    }

    static boolean selectable(String id) {
        if (id == null || id.length() > 200 || !id.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")
                || YOUTUBE.equals(id) || MUSIC.equals(id) || INSTAGRAM.equals(id) || TIKTOK.contains(id)
                || "dev.tempo.app".equals(id) || "com.google.android.apps.safetyhub".equals(id)) return false;
        // Also checked against the actual OS handlers on the device.
        return !id.matches(".*\\.(systemui|settings|phone|dialer|incallui|emergency|"
                + "emergencydialer|permissioncontroller|packageinstaller|keyguard|"
                + "launcher|launcher3|nexuslauncher|setupwizard|devicepolicy)(\\..*)?");
    }

    // Daily accounting. A permanently hidden section by itself costs no time.
    Mode mode(String id) {
        if (YOUTUBE.equals(id) && !blockShorts && "shorts".equals(youtube)) return Mode.SHORTS;
        if (INSTAGRAM.equals(id) && !blockReels && "reels".equals(instagram)) return Mode.REELS;
        if (YOUTUBE.equals(id) || MUSIC.equals(id)) return all(youtube);
        if (INSTAGRAM.equals(id)) return all(instagram);
        if (TIKTOK.contains(id)) return all(tiktok);
        if (blockedExtras.contains(id)) return Mode.ALWAYS;
        return extras.contains(id) ? Mode.ALL : Mode.OFF;
    }

    // Which viewer needs a resource-ID check, independently of daily accounting.
    Mode viewer(String id) {
        if (mode(id) == Mode.ALWAYS) return Mode.OFF;
        if (YOUTUBE.equals(id) && (blockShorts || "shorts".equals(youtube))) return Mode.SHORTS;
        if (INSTAGRAM.equals(id) && (blockReels || "reels".equals(instagram))) return Mode.REELS;
        return Mode.OFF;
    }

    boolean charge(String id, Mode screen) {
        Mode daily = mode(id);
        return daily == Mode.ALL || ((daily == Mode.REELS || daily == Mode.SHORTS) && daily == screen);
    }

    Mode restriction(String id, Mode screen, boolean dailyBlocked) {
        if (mode(id) == Mode.ALWAYS) return Mode.ALL;
        if (dailyBlocked && charge(id, screen)) return mode(id);
        if (screen == Mode.SHORTS && blockShorts && YOUTUBE.equals(id)) return Mode.SHORTS;
        if (screen == Mode.REELS && blockReels && INSTAGRAM.equals(id)) return Mode.REELS;
        return Mode.OFF;
    }

    Set<String> enabled() {
        Set<String> ids = new HashSet<>(extras);
        ids.addAll(blockedExtras);
        ids.add(YOUTUBE);
        ids.add(MUSIC);
        ids.add(INSTAGRAM);
        ids.addAll(TIKTOK);
        ids.removeIf(id -> mode(id) == Mode.OFF && viewer(id) == Mode.OFF);
        return ids;
    }

    // Null means the shared timer. A browser page passes its service's package
    // here, independently of any explicit rule on the browser itself.
    String customKey(String id) {
        if (customTimers.isEmpty() || id == null) return null;
        String key;
        if (YOUTUBE.equals(id) || MUSIC.equals(id)) key = "youtube";
        else if (INSTAGRAM.equals(id)) key = "instagram";
        else if (TIKTOK.contains(id)) key = "tiktok";
        else if (extras.contains(id)) key = id;
        else return null;
        return customTimers.contains(key) ? key : null;
    }

    static final class Usage {
        static final Usage IDLE = new Usage();
        private boolean shared;
        private final Set<String> apps = new HashSet<>();

        private void include(String key) {
            if (key == null) shared = true;
            else apps.add(key);
        }

        boolean shared() { return shared; }
        Set<String> apps() { return Collections.unmodifiableSet(apps); }
        boolean active() { return shared || !apps.isEmpty(); }

        boolean sameAs(Usage other) {
            return other != null && shared == other.shared && apps.equals(other.apps);
        }
    }

    Usage usage(String id, Mode screen, ChromeSite page, boolean media) {
        if (id == null && !media) return Usage.IDLE;
        Usage usage = new Usage();
        if (id != null && charge(id, screen)) usage.include(customKey(id));
        if (page != null && ChromeSite.chargePage(this, id, page)) {
            usage.include(customKey(page.service));
        }
        if (media && tracksMedia()) usage.include(customKey(YOUTUBE));
        return usage;
    }

    boolean tracksMedia() {
        // A media session has no reliable Shorts marker. Only the guard can match Shorts.
        return "all".equals(youtube);
    }

    boolean alwaysBlockMedia() {
        return "always".equals(youtube);
    }

    static boolean viewerSize(int width, int height, int windowWidth, int windowHeight) {
        return windowWidth > 0 && windowHeight > 0 && width >= windowWidth * 0.6
                && height >= windowHeight * 0.6;
    }

    private static Mode all(String setting) {
        if ("always".equals(setting)) return Mode.ALWAYS;
        return "all".equals(setting) ? Mode.ALL : Mode.OFF;
    }
}
