package io.github.ajokerst.hatvdream;

import android.content.Context;
import android.content.SharedPreferences;

/** Stores the dashboard URL the screensaver opens. */
final class Prefs {

    // ---- SETTING: the page shown before you enter your own URL (app menu or adb). ----
    static final String DEFAULT_URL = "http://homeassistant.local:8123/tv-ambient/0";

    private static final String FILE = "settings";
    private static final String KEY_URL = "url";

    private Prefs() {}

    static String getUrl(Context c) {
        return prefs(c).getString(KEY_URL, DEFAULT_URL);
    }

    static boolean hasUrl(Context c) {
        return prefs(c).contains(KEY_URL);
    }

    /**
     * Only web pages may be saved. MainActivity is exported, so any app on the device
     * can send it a "url" extra; a javascript: URL would run inside the signed-in
     * Home Assistant page and could read the login token.
     */
    static boolean isWebUrl(String url) {
        if (url == null) return false;
        String u = url.trim();
        return u.regionMatches(true, 0, "http://", 0, 7) || u.regionMatches(true, 0, "https://", 0, 8);
    }

    static void setUrl(Context c, String url) {
        prefs(c).edit().putString(KEY_URL, url.trim()).apply();
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }
}
