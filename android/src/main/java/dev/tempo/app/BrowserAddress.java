package dev.tempo.app;

import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Known package / address view pairs. Builds without this exact view are skipped. */
final class BrowserAddress {
    static final String CHROME = "com.android.chrome";
    private static final Map<String, String> VIEWS;

    static {
        Map<String, String> views = new HashMap<>();
        for (String id : new String[]{CHROME, "com.chrome.beta", "com.chrome.dev", "com.chrome.canary",
                "com.microsoft.emmx", "com.brave.browser", "org.chromium.chrome", "com.vivaldi.browser"}) {
            views.put(id, "url_bar");
        }
        views.put("com.opera.browser", "url_field");
        views.put("com.sec.android.app.sbrowser", "location_bar_edit_text");
        // Mozilla's Compose toolbar may omit the older display-only URL view.
        views.put("org.mozilla.firefox", "mozac_browser_toolbar_url_view");
        views.put("org.mozilla.firefox_beta", "mozac_browser_toolbar_url_view");
        views.put("org.mozilla.focus", "mozac_browser_toolbar_url_view");
        views.put("com.duckduckgo.mobile.android", "omnibarTextInput");
        views.put("com.yandex.browser", "bro_omnibar_address_title_text");
        VIEWS = Collections.unmodifiableMap(views);
    }

    private BrowserAddress() {}

    static boolean allowed(String id, boolean chrome, boolean others) {
        return VIEWS.containsKey(id) && (CHROME.equals(id) ? chrome : others);
    }

    static Set<String> enabled(boolean chrome, boolean others) {
        Set<String> ids = new HashSet<>();
        for (String id : VIEWS.keySet()) if (allowed(id, chrome, others)) ids.add(id);
        return ids;
    }

    static String resource(String id) {
        String view = VIEWS.get(id);
        return view == null ? null : id + ":id/" + view;
    }

    static boolean matches(String owner, int window, String nodePackage, int nodeWindow, String view) {
        String expected = resource(owner);
        return expected != null && window >= 0 && window == nodeWindow
                && owner.equals(nodePackage) && expected.equals(view);
    }
}
