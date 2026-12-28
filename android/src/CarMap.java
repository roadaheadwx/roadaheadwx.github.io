package io.github.roadaheadwx.roadahead;

import android.Manifest;
import android.app.Presentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.car.app.AppManager;
import androidx.car.app.CarContext;
import androidx.car.app.CarToast;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.navigation.NavigationManager;
import androidx.car.app.navigation.NavigationManagerCallback;
import java.util.Arrays;
import java.util.Locale;

/** The page on the car's screen: it finds the routes, follows the drive and draws the map there. What it says goes to the screen in front (CarScreens) */
final class CarMap extends Page implements SurfaceCallback {
    /** What a screen wants to hear of the page */
    interface Ear { void heard(String what, String json); }

    static volatile CarMap on;
    final CarContext car;
    /** The screen in front */
    private void hear(String what, String json) {
        Object top;
        try { top = car.getCarService(androidx.car.app.ScreenManager.class).getTop(); } catch (RuntimeException none) { return; }
        if (top instanceof Ear) ((Ear) top).heard(what, json);
    }
    String step;   // the last directions, or null when none are on
    String storm;   // a storm that waits for an answer, or null
    private final Handler main = new Handler(Looper.getMainLooper());
    private VirtualDisplay display;
    private Presentation stage;
    private Rect room;
    private int dots = 160;
    private boolean driving, roaming;

    CarMap(CarContext car) {
        this.car = car;
        on = this;
        begin();
        car.getCarService(AppManager.class).setSurfaceCallback(this);
        car.getCarService(NavigationManager.class).setNavigationManagerCallback(new NavigationManagerCallback() { 
            /** Another app navigates now. The library also calls this when the car is left: then the drive goes back to the phone, see end() */
            @Override public void onStopNavigation() { main.post(() -> { if (on == CarMap.this) run("window.car?.end()"); }); }
        });
    }

    /** With the app's own colors, as on the phone. The page itself is light or dark as the car is, or as chosen: theme.js */
    private void begin() { open(new android.view.ContextThemeWrapper(car, R.style.App), "#car"); }
    @Override boolean car() { return true; }
    @Override boolean night() { return car.isDarkMode(); }
    @Override boolean allowed() { return car.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    // ---- The map: the page is on a display of its own, whose picture goes onto the car's screen
    @Override public void onSurfaceAvailable(@NonNull SurfaceContainer to) {
        if (to.getSurface() == null || to.getWidth() < 1 || to.getHeight() < 1 || web == null) return;
        dots = to.getDpi() > 0 ? to.getDpi() : 160;
        if (display != null) { display.resize(to.getWidth(), to.getHeight(), dots); display.setSurface(to.getSurface()); return; }
        display = car.getSystemService(DisplayManager.class).createVirtualDisplay("Road Ahead", to.getWidth(), to.getHeight(), dots, to.getSurface(), DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY);
        if (display == null) return;
        stage = new Presentation(car, display.getDisplay(), R.style.App);
        show();
    }
    private void show() {
        if (stage == null || web == null) return;
        if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
        stage.setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        try { stage.show(); } catch (RuntimeException no) { android.util.Log.w("RoadAhead", "no map on the car's screen", no); }
    }
    /** Another app is in front: the page goes on without being drawn */
    @Override public void onSurfaceDestroyed(@NonNull SurfaceContainer gone) { if (display != null) display.setSurface(null); }
    @Override public void onVisibleAreaChanged(@NonNull Rect free) { room = free; tellRoom(); }
    void tellRoom() {
        if (room == null || display == null) return;
        android.graphics.Point all = new android.graphics.Point();
        display.getDisplay().getRealSize(all);
        run(String.format(Locale.ROOT, "window.car?.room(%d,%d,%d,%d,%d)", room.left, room.top, Math.max(0, all.x - room.right), Math.max(0, all.y - room.bottom), all.x));
    }
    @Override public void onScroll(float x, float y) { run(String.format(Locale.ROOT, "window.car?.pan(%.1f,%.1f)", x, y)); }
    @Override public void onScale(float x, float y, float by) { run(String.format(Locale.ROOT, "window.car?.zoom(%.3f)", by)); }

    // ---- What the page asks for
    @Override void drive() {
        if (!allowed()) {
            CarToast.makeText(car, "Allow the location on your phone.", CarToast.LENGTH_LONG).show();
            car.requestPermissions(Arrays.asList(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), (yes, no) -> { if (allowed()) drive(); else run("window.car?.end()"); });
            return;
        }
        driving = true;
        roaming = false;
        Drive.page = this;
        try { car.startForegroundService(new Intent(car, Drive.class)); car.getCarService(NavigationManager.class).navigationStarted(); }
        catch (RuntimeException no) { android.util.Log.w("RoadAhead", "no navigation", no); CarToast.makeText(car, "Android did not allow navigation to start. Open Road Ahead on your phone once.", CarToast.LENGTH_LONG).show(); }
    }
    @Override void roam(boolean on) {
        if (on) {
            if (driving || roaming || !allowed()) return;
            roaming = true;
            Drive.page = this;
            try { car.startForegroundService(new Intent(car, Drive.class).putExtra("quiet", true)); }
            catch (RuntimeException no) { roaming = false; Drive.page = null; android.util.Log.w("RoadAhead", "no warnings without a route", no); }
        } else if (roaming) {
            roaming = false;
            if (Drive.page == this) { Drive.page = null; car.stopService(new Intent(car, Drive.class)); }
        }
    }
    @Override void rest() {
        roam(false);
        step = null;
        if (!driving) return;
        driving = false;
        try { car.getCarService(NavigationManager.class).navigationEnded(); } catch (RuntimeException none) { }
        if (Drive.page == this) { Drive.page = null; car.stopService(new Intent(car, Drive.class)); }
    }
    @Override void step(String what) { step = what; hear("step", what); }
    @Override void told(String what, String json) {
        if (what.equals("ready")) { tellRoom(); if (Main.phone != null) Main.phone.run(Main.phone.driving() ? "window.guide?.hand()" : "window.roam?.stop()"); }   // a drive that began on the phone goes on here
        if (what.equals("ended")) step = null;
        if (what.equals("storm")) storm = json;
        if (what.equals("calm") || what.equals("ready")) storm = null;
        if (what.equals("handed")) { finish(); return; }
        hear(what, json);
    }
    @Override void link(Uri to) { }
    @Override void place(String origin, GeolocationPermissions.Callback answer) {
        if (allowed()) { answer.invoke(origin, true, false); return; }
        CarToast.makeText(car, "Allow the location on your phone.", CarToast.LENGTH_LONG).show();
        car.requestPermissions(Arrays.asList(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), (yes, no) -> answer.invoke(origin, allowed(), false));
    }
    @Override void gone() {
        if (driving) Drive.speak("Navigation stopped.");
        rest();
        WebView old = web; web = null;
        if (old != null) { if (old.getParent() instanceof ViewGroup) ((ViewGroup) old.getParent()).removeView(old); old.destroy(); }
        if (on != this) return;
        begin(); show();
        hear("ended", "");
    }

    /** The car was left: a drive that is on goes back to the phone if the app is open there */
    void end() {
        if (on == this) on = null;
        if (driving && Main.phone != null && web != null) { run("window.guide?.hand()"); main.postDelayed(this::finish, 20000); } else finish();   // it ends as soon as the page has written the drive down ("handed"); a busy phone needs more than a few seconds, and ending sooner loses the drive
    }
    private void finish() {
        if (web == null) return;
        boolean was = driving;
        rest();
        WebView old = web; web = null;
        if (stage != null) stage.dismiss();
        if (display != null) display.release();
        stage = null; display = null;
        old.destroy();
        if (was && Main.phone != null) Main.phone.run("window.guide?.resume()");
    }
}
