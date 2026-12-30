package dev.tempo.app;

import java.util.Map;

/** Existing installations can have either browser group enabled independently. */
enum BrowserConsent {
    NONE(false, false), CHROME_ONLY(true, false), OTHERS_ONLY(false, true), BOTH(true, true);

    final boolean chrome;
    final boolean others;

    BrowserConsent(boolean chrome, boolean others) {
        this.chrome = chrome;
        this.others = others;
    }

    static BrowserConsent from(Map<String, ?> snapshot) {
        boolean chrome = Boolean.TRUE.equals(snapshot.get(Pairing.CHROME_GUARD));
        boolean others = Boolean.TRUE.equals(snapshot.get(Pairing.OTHER_BROWSERS_GUARD));
        if (chrome) return others ? BOTH : CHROME_ONLY;
        return others ? OTHERS_ONLY : NONE;
    }

    boolean enabled() {
        return chrome && others;
    }

    boolean partial() {
        return chrome != others;
    }
}
