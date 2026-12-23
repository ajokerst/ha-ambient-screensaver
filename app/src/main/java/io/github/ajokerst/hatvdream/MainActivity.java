package io.github.ajokerst.hatvdream;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.os.Bundle;
import android.text.InputType;
import android.view.KeyEvent;
import android.webkit.CookieManager;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.Toast;

/**
 * Setup screen. Open "HA Screensaver" from Your Apps to:
 *  - sign in to Home Assistant once (the screensaver reuses the same login), and
 *  - press the Menu (≡) button to change the URL, reload, or sign out.
 *
 * The URL can also be set over adb:
 *   adb shell am start -n io.github.ajokerst.hatvdream/.MainActivity --es url "http://..."  (http and https only)
 */
public class MainActivity extends Activity {

    private WebView web;
    private LightFeed lightFeed;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = Web.create(this);
        setContentView(web);
        lightFeed = new LightFeed(this, web);

        boolean urlFromIntent = applyIntentUrl(getIntent());
        web.loadUrl(Prefs.getUrl(this));

        if (!urlFromIntent && !Prefs.hasUrl(this)) {
            showUrlDialog();
        } else {
            Toast.makeText(this, "Press Menu (≡) for options", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (applyIntentUrl(intent)) web.loadUrl(Prefs.getUrl(this));
    }

    private boolean applyIntentUrl(Intent intent) {
        String url = intent != null ? intent.getStringExtra("url") : null;
        if (Prefs.isWebUrl(url)) {
            Prefs.setUrl(this, url);
            return true;
        }
        return false;
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            showMenu();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_BACK && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    private void showMenu() {
        final String[] items = {"Change dashboard URL", "Reload", "Sign out of Home Assistant"};
        new AlertDialog.Builder(this)
                .setTitle("HA Screensaver")
                .setItems(items, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface d, int which) {
                        if (which == 0) {
                            showUrlDialog();
                        } else if (which == 1) {
                            web.reload();
                        } else {
                            WebStorage.getInstance().deleteAllData();
                            CookieManager.getInstance().removeAllCookies(null);
                            web.clearCache(true);
                            web.loadUrl(Prefs.getUrl(MainActivity.this));
                        }
                    }
                })
                .show();
    }

    private void showUrlDialog() {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(Prefs.getUrl(this));
        input.setSelectAllOnFocus(false);

        new AlertDialog.Builder(this)
                .setTitle("Dashboard URL")
                .setMessage("The Home Assistant page the screensaver shows.")
                .setView(input)
                .setPositiveButton("Save", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface d, int which) {
                        String url = input.getText().toString().trim();
                        if (Prefs.isWebUrl(url)) {
                            Prefs.setUrl(MainActivity.this, url);
                            web.loadUrl(url);
                        } else {
                            Toast.makeText(MainActivity.this, "Not saved: the URL must start with http:// or https://",
                                    Toast.LENGTH_LONG).show();
                        }
                    }
                })
                .setNegativeButton("Cancel", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface d, int which) {
                        // Keep using the default so the screensaver still has something to show.
                        if (!Prefs.hasUrl(MainActivity.this)) {
                            Prefs.setUrl(MainActivity.this, Prefs.getUrl(MainActivity.this));
                        }
                    }
                })
                .show();
    }

    @Override
    protected void onPause() {
        lightFeed.stop();
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        lightFeed.start();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
