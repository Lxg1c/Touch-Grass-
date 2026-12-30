package dev.tempo.app;

import android.content.Context;
import android.content.res.Configuration;
import java.util.Locale;

/** The WebView and background services must agree even if the device uses another language. */
final class AppLanguage {
    private static final String STORE = "display";
    private static final String LANGUAGE = "language";

    private AppLanguage() {}

    static String get(Context context) {
        return context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(LANGUAGE, "");
    }

    static void set(Context context, String value) {
        if (value == null || !value.matches("en|ru|es|de")) return;
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putString(LANGUAGE, value).apply();
    }

    static Context wrap(Context context) {
        String tag = get(context);
        if (tag.isEmpty()) return context;
        Configuration config = new Configuration(context.getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(tag));
        return context.createConfigurationContext(config);
    }
}
