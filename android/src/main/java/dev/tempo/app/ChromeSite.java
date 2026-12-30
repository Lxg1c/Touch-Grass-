package dev.tempo.app;

import java.net.URI;
import java.util.Locale;

import static dev.tempo.app.AppRules.Mode;

/** Only this category survives a single address-bar observation. */
enum ChromeSite {
    YOUTUBE(AppRules.YOUTUBE, Mode.ALL),
    SHORTS(AppRules.YOUTUBE, Mode.SHORTS),
    INSTAGRAM(AppRules.INSTAGRAM, Mode.ALL),
    REELS(AppRules.INSTAGRAM, Mode.REELS),
    TIKTOK("com.zhiliaoapp.musically", Mode.ALL),
    OTHER(null, Mode.OFF);

    final String service;
    final Mode screen;

    ChromeSite(String service, Mode screen) {
        this.service = service;
        this.screen = screen;
    }

    boolean applies(AppRules rules) {
        return this != OTHER && (rules.charge(service, screen)
                || rules.restriction(service, screen, false) != Mode.OFF);
    }

    static boolean hasRules(AppRules rules) {
        for (ChromeSite site : values()) if (site.applies(rules)) return true;
        return false;
    }

    static boolean chargePage(AppRules rules, String browser, ChromeSite site) {
        if (browser == null || rules.mode(browser) == Mode.ALWAYS) return false;
        return BrowserAddress.resource(browser) != null && site != null && site != OTHER
                && rules.charge(site.service, site.screen)
                && rules.restriction(site.service, site.screen, false) == Mode.OFF;
    }

    static Mode action(AppRules rules, String browser, ChromeSite site,
                       boolean browserBlocked, boolean siteBlocked) {
        // An explicitly selected whole-browser limit is independent of page access.
        if (rules.restriction(browser, Mode.ALL, browserBlocked) == Mode.ALL) return Mode.ALL;
        if (BrowserAddress.resource(browser) != null && site != null && site != OTHER
                && rules.restriction(site.service, site.screen, siteBlocked) != Mode.OFF) return Mode.PAGE;
        return Mode.OFF;
    }

    // Unknown or ambiguous input returns null. Only a valid unrelated address
    // can confirm departure from a blocked page while staying in the browser.
    static ChromeSite classify(CharSequence displayed) {
        if (displayed == null || displayed.length() < 3 || displayed.length() > 8192) return null;
        String text = displayed.toString();
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.isWhitespace(c) || Character.isISOControl(c)
                    || Character.getType(c) == Character.FORMAT || c == '\\') return null;
        }
        try {
            boolean explicit = text.regionMatches(true, 0, "https://", 0, 8)
                    || text.regionMatches(true, 0, "http://", 0, 7);
            URI uri = URI.create(explicit ? text : "https://" + text);
            String host = uri.getHost();
            if (host == null || uri.getRawUserInfo() != null || uri.getRawAuthority().endsWith(":")
                    || uri.getPort() == 0 || uri.getPort() > 65535) return null;
            host = host.toLowerCase(Locale.ROOT);
            if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
            if (!host.contains(".") || host.startsWith(".") || host.endsWith(".") || host.contains("..")) {
                return null;
            }
            String[] path = uri.normalize().getRawPath().split("/", 4);
            String first = path.length > 1 ? path[1] : "";
            if (domain(host, "youtube.com") || domain(host, "youtu.be")
                    || domain(host, "youtube-nocookie.com")) {
                return first.equalsIgnoreCase("shorts") ? SHORTS : YOUTUBE;
            }
            if (domain(host, "instagram.com")) {
                return reel(first) || (path.length > 2 && first.matches("[a-zA-Z0-9._]{1,30}")
                        && reel(path[2])) ? REELS : INSTAGRAM;
            }
            return domain(host, "tiktok.com") ? TIKTOK : OTHER;
        } catch (IllegalArgumentException invalid) {
            // Never log a parse exception. It can contain the address.
            return null;
        }
    }

    private static boolean domain(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    private static boolean reel(String segment) {
        return "reel".equalsIgnoreCase(segment) || "reels".equalsIgnoreCase(segment);
    }
}
