package io.github.roadaheadwx.roadahead;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;

/** Shows the page, which is inside the app, over the whole screen. Following the location and speaking are in Drive, and go on with the screen off */
public class Main extends Activity {
    static final int PLACE = 1, DRIVE = 2, NOTES = 3;
    static Phone phone;
    boolean driving, roaming, front, full, light;   // full: the map without the phone's bars; light: a light map lies under the status bar
    GeolocationPermissions.Callback asking;
    private Phone page;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        phone = page = new Phone();
        WebView web = page.open(this, commute(getIntent()));
        FrameLayout frame = new FrameLayout(this);
        frame.addView(web);
        // The map goes up to the edges, under the status bar and beside the camera, and the page keeps its buttons clear of them, see room(). Below, all stays clear of the navigation bar and the keyboard
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams w = getWindow().getAttributes();
            w.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30 ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(w);
        }
        frame.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(0, 0, 0, i.bottom);
                room(i.top, i.left, i.right);
                return WindowInsets.CONSUMED;
            }
            boolean camera = Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null;
            v.setPadding(0, 0, 0, in.getSystemWindowInsetBottom());
            room(Math.max(camera ? in.getDisplayCutout().getSafeInsetTop() : 0, in.getSystemWindowInsetTop()), Math.max(camera ? in.getDisplayCutout().getSafeInsetLeft() : 0, in.getSystemWindowInsetLeft()), Math.max(camera ? in.getDisplayCutout().getSafeInsetRight() : 0, in.getSystemWindowInsetRight()));
            return in.consumeSystemWindowInsets();
        });
        setContentView(frame);
        bars();
    }

    /** Tells the page how far its buttons have to stay from the edges */
    private void room(int above, int left, int right) {
        float d = getResources().getDisplayMetrics().density;
        int[] now = {(int) Math.ceil(above / d), (int) Math.ceil(left / d), (int) Math.ceil(right / d)};
        if (java.util.Arrays.equals(now, page.room)) return;
        page.room = now;
        page.run("window.edges?.()");
    }

    /** The status bar lies over the map; in full screen the bars are hidden, and a swipe from the edge shows them for a moment */
    private void bars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.setSystemBarsAppearance(light ? WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS : 0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
            if (full) c.hide(WindowInsets.Type.systemBars()); else c.show(WindowInsets.Type.systemBars());
        } else getWindow().getDecorView().setSystemUiVisibility((full ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION : 0)
            | (light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0) | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        getWindow().getDecorView().requestApplyInsets();
    }

    /** They can come back with the keyboard or another window */
    @Override public void onWindowFocusChanged(boolean here) { super.onWindowFocusChanged(here); if (here && full) bars(); }

    /** From a notification about a commute: the address of its page */
    private static String commute(Intent from) {
        String id = from == null ? null : from.getStringExtra("commute");
        return id != null && id.matches("[\\w-]{1,64}") ? "#commute=" + id : "";
    }
    @Override protected void onNewIntent(Intent from) { super.onNewIntent(from); String at = commute(from); if (!at.isEmpty() && !driving) page.run("location.hash='" + at + "'"); }

    boolean allowed() { return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    /** The page on the phone's screen */
    class Phone extends Page {
        @Override boolean car() { return false; }
        boolean driving() { return driving; }
        @Override boolean allowed() { return Main.this.allowed(); }

        @Override void roam(boolean on) {
            if (on) {
                if (driving || roaming || !allowed() || CarMap.on != null) return;
                roaming = true;
                Drive.page = this;
                try { startForegroundService(new Intent(Main.this, Drive.class).putExtra("quiet", true)); }
                catch (RuntimeException no) { roaming = false; Drive.page = null; }   // not while another app is in front
            } else if (roaming) {
                roaming = false;
                if (Drive.page == this) { Drive.page = null; stopService(new Intent(Main.this, Drive.class)); }
                if (!front && web != null) web.onPause();
            }
        }

        @Override void drive() {
            if (CarMap.on != null) { run("window.guide?.hand()"); return; }   // the car's screen goes on with it
            if (!allowed()) {
                String[] ask = Build.VERSION.SDK_INT >= 33 ? new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS}
                    : new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
                requestPermissions(ask, DRIVE);
                return;
            }
            driving = true;
            roaming = false;
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            Drive.page = this;
            try { startForegroundService(new Intent(Main.this, Drive.class)); }
            catch (RuntimeException no) { say("Android did not allow navigation to start."); }
        }

        @Override void full(boolean on) { if (on != full) { full = on; bars(); } }
        @Override void light(boolean on) { if (on != light) { light = on; bars(); } }

        @Override void rest() {
            driving = roaming = false;
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (Drive.page == this) { Drive.page = null; stopService(new Intent(Main.this, Drive.class)); }
        }

        /** The drive is written down for the other screen */
        @Override void told(String what, String json) { if (what.equals("handed") && CarMap.on != null) CarMap.on.run("window.car?.take()"); }

        /** Asks to show notifications, or tells the page that they are turned off */
        @Override void notes() {
            boolean on = getSystemService(android.app.NotificationManager.class).areNotificationsEnabled();
            if (!on && Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTES);
            else run("window.roadAheadNotes?.(" + on + ")");
        }

        @Override void link(Uri to) { try { startActivity(new Intent(Intent.ACTION_VIEW, to)); } catch (RuntimeException none) { say("No app can open that link."); } }

        @Override void place(String origin, GeolocationPermissions.Callback answer) {
            if (allowed()) { answer.invoke(origin, true, false); return; }
            asking = answer;
            requestPermissions(new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, PLACE);
        }

        @Override void gone() { if (driving) Drive.speak("Navigation stopped."); if (driving || roaming) rest(); recreate(); }
    }

    @Override public void onRequestPermissionsResult(int what, String[] names, int[] given) {
        if (what == NOTES) page.run("window.roadAheadNotes?.(" + (given.length > 0 && given[0] == PackageManager.PERMISSION_GRANTED) + ")");
        else if (what == DRIVE) { if (allowed()) page.drive(); else say("Navigation needs your precise location."); }
        else if (what == PLACE && asking != null) { asking.invoke(Page.HOME, allowed() || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED, false); asking = null; }
    }

    @Override protected void onPause() { super.onPause(); front = false; if (!driving && !roaming && page.web != null) page.web.onPause(); }   // while driving the page goes on
    @Override protected void onResume() { super.onResume(); front = true; if (page.web != null) page.web.onResume(); }
    @Override protected void onDestroy() {
        if (driving || roaming) page.rest();
        if (phone == page) phone = null;
        WebView old = page.web; page.web = null; old.destroy();
        super.onDestroy();
    }

    /** Back closes a window of the page or a report's popup, then goes back in it; during a drive and on the map it only leaves the app's screen */
    @Override public void onBackPressed() {
        page.web.evaluateJavascript("(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){d.close();return true}const p=document.querySelector('.report .maplibregl-popup-close-button');if(p){p.click();return true}if(document.body.classList.contains('bare')){window.ahead.bare(false);return true}if(document.body.classList.contains('guiding'))return false;const b=[...document.querySelectorAll('#scroll section:not([hidden]) .back')][0];b?.click();return !!b})()", done -> { if (!"true".equals(done)) moveTaskToBack(true); });
    }
}
