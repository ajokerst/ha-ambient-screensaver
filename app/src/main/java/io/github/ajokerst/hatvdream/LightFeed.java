package io.github.ajokerst.hatvdream;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import java.util.Locale;

/**
 * Reads the device's ambient light sensor and hands the value to the page,
 * so the dashboard can switch between day and night colours instantly
 * (no round trip through Home Assistant).
 *
 * The page receives it two ways:
 *   window.__ambientLux = { lux: 123.0, t: <ms timestamp> }
 *   window event "ambient-lux" with detail = lux
 *
 * Devices without a light sensor (like the Fire TV) simply send nothing.
 */
final class LightFeed implements SensorEventListener {

    private static final long RESEND_MS = 30000; // keep the page's copy fresh even when the light doesn't change
    private static final long FIRST_SEND_MS = 3000; // first repeat, once the page has loaded

    private final SensorManager sensors;
    private final Sensor light;
    private final WebView web;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private float lastLux = -1f;
    private boolean running;

    private final Runnable resend = new Runnable() {
        @Override
        public void run() {
            if (!running) return;
            if (lastLux >= 0) push(lastLux);
            handler.postDelayed(this, RESEND_MS);
        }
    };

    LightFeed(Context context, WebView web) {
        this.web = web;
        this.sensors = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        this.light = sensors != null ? sensors.getDefaultSensor(Sensor.TYPE_LIGHT) : null;
    }

    void start() {
        if (light == null || running) return;
        running = true;
        sensors.registerListener(this, light, SensorManager.SENSOR_DELAY_NORMAL);
        handler.postDelayed(resend, FIRST_SEND_MS);
    }

    void stop() {
        running = false;
        handler.removeCallbacks(resend);
        if (light != null) sensors.unregisterListener(this);
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values == null || event.values.length == 0) return;
        float lux = event.values[0];
        // Skip tiny flickers; send anything that moves by more than 15% (or 2 lux in the dark).
        if (lastLux >= 0 && Math.abs(lux - lastLux) < Math.max(2f, lastLux * 0.15f)) return;
        lastLux = lux;
        push(lux);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // not needed
    }

    private void push(float lux) {
        if (web == null) return;
        String v = String.format(Locale.US, "%.1f", lux);
        web.evaluateJavascript(
                "window.__ambientLux={lux:" + v + ",t:Date.now()};"
                        + "window.dispatchEvent(new CustomEvent('ambient-lux',{detail:" + v + "}));",
                null);
    }
}
