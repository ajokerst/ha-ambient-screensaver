package io.github.ajokerst.hatvdream;

import android.os.Handler;
import android.os.Looper;
import android.service.dreams.DreamService;
import android.webkit.WebView;

/**
 * The screensaver itself. Fire OS calls this when the TV goes idle
 * (once it's set with: settings put secure screensaver_components
 * io.github.ajokerst.hatvdream/.WebDream). It shows the saved Home Assistant URL
 * full-screen. Any remote button press ends the screensaver as usual.
 */
public class WebDream extends DreamService {

    private static final long RELOAD_EVERY_MS = 6L * 60L * 60L * 1000L; // keep WebView memory in check

    private WebView web;
    private LightFeed lightFeed;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable reload = new Runnable() {
        @Override
        public void run() {
            if (web != null) {
                web.reload();
                handler.postDelayed(this, RELOAD_EVERY_MS);
            }
        }
    };

    @Override
    public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setInteractive(false);   // a button press wakes the TV, like the stock screensaver
        setFullscreen(true);
        setScreenBright(true);

        web = Web.create(this);
        setContentView(web);
        web.loadUrl(Prefs.getUrl(this));
        lightFeed = new LightFeed(this, web);
    }

    @Override
    public void onDreamingStarted() {
        super.onDreamingStarted();
        if (web != null) {
            web.onResume();
            web.resumeTimers();
        }
        handler.postDelayed(reload, RELOAD_EVERY_MS);
        if (lightFeed != null) lightFeed.start();
    }

    @Override
    public void onDreamingStopped() {
        handler.removeCallbacks(reload);
        if (lightFeed != null) lightFeed.stop();
        if (web != null) web.onPause();
        super.onDreamingStopped();
    }

    @Override
    public void onDetachedFromWindow() {
        handler.removeCallbacksAndMessages(null);
        if (lightFeed != null) {
            lightFeed.stop();
            lightFeed = null;
        }
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
        super.onDetachedFromWindow();
    }
}
