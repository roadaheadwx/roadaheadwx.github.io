package io.github.roadaheadwx.roadahead;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;

/** Shows the page, which is inside the app, over the whole screen. Following the location and speaking are in Drive, and go on with the screen off */
public class Main extends Activity {
    static final int PLACE = 1, DRIVE = 2, NOTES = 3;
    static Phone phone;
    boolean driving;
    GeolocationPermissions.Callback asking;
    private Phone page;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        phone = page = new Phone();
        WebView web = page.open(this, commute(getIntent()));
        FrameLayout frame = new FrameLayout(this);
        frame.addView(web);
        frame.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        setContentView(frame);
    }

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

        @Override void drive() {
            if (CarMap.on != null) { run("window.guide?.hand()"); return; }   // the car's screen goes on with it
            if (!allowed()) {
                String[] ask = Build.VERSION.SDK_INT >= 33 ? new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS}
                    : new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
                requestPermissions(ask, DRIVE);
                return;
            }
            driving = true;
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            Drive.page = this;
            try { startForegroundService(new Intent(Main.this, Drive.class)); }
            catch (RuntimeException no) { say("Android did not allow navigation to start."); }
        }

        @Override void rest() {
            driving = false;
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

        @Override void gone() { if (driving) { Drive.speak("Navigation stopped."); rest(); } recreate(); }
    }

    @Override public void onRequestPermissionsResult(int what, String[] names, int[] given) {
        if (what == NOTES) page.run("window.roadAheadNotes?.(" + (given.length > 0 && given[0] == PackageManager.PERMISSION_GRANTED) + ")");
        else if (what == DRIVE) { if (allowed()) page.drive(); else say("Navigation needs your precise location."); }
        else if (what == PLACE && asking != null) { asking.invoke(Page.HOME, allowed() || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED, false); asking = null; }
    }

    @Override protected void onPause() { super.onPause(); if (!driving && page.web != null) page.web.onPause(); }   // while driving the page goes on
    @Override protected void onResume() { super.onResume(); if (page.web != null) page.web.onResume(); }
    @Override protected void onDestroy() {
        if (driving) page.rest();
        if (phone == page) phone = null;
        WebView old = page.web; page.web = null; old.destroy();
        super.onDestroy();
    }

    /** Back closes a window of the page or a report's popup, then goes back in it; during a drive and on the map it only leaves the app's screen */
    @Override public void onBackPressed() {
        page.web.evaluateJavascript("(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){d.close();return true}const p=document.querySelector('.report .maplibregl-popup-close-button');if(p){p.click();return true}if(document.body.classList.contains('guiding'))return false;const b=[...document.querySelectorAll('#scroll section:not([hidden]) .back')][0];b?.click();return !!b})()", done -> { if (!"true".equals(done)) moveTaskToBack(true); });
    }
}
