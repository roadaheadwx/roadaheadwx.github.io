package io.github.roadaheadwx.roadahead;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.RenderProcessGoneDetail;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Shows the page, which is inside the app, over the whole screen. Following the location and speaking are in Drive, and go on with the screen off. */
public class Main extends Activity {
    static final String HOME = "https://appassets.androidplatform.net/";   // a name that Google keeps free for pages inside apps
    /** The sources of road reports that do not let a page ask them itself: see roads.js */
    static final Set<String> SOURCES = new HashSet<>(Arrays.asList(
        "roadaheadwx.github.io",
        "media.chp.ca.gov",
        "cwwp2.dot.ca.gov",
        "api.open511.gov.bc.ca",
        "data.wsdot.wa.gov",
        "wzdx.wsdot.wa.gov",
        "wzdxapi.aztech.org",
        "sd.cdn.iteris-atis.com",
        "services.arcgis.com",
        "iowa-atms.cloud-q-free.com",
        "mn.carsprogram.org",
        "511wi.gov",
        "traveler.modot.org",
        "oktraffic.org",
        "in.carsprogram.org",
        "storage.googleapis.com",
        "api.mdottraffic.com",
        "us-datacloud.one.network",
        "api.depot.fdot.gov",
        "filter.ritis.org",
        "smartworkzones.njit.edu",
        "api.dx.ne-compass.com"));
    static final int PLACE = 1, DRIVE = 2, NOTES = 3;
    WebView page;
    boolean driving;
    GeolocationPermissions.Callback asking;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        page = new WebView(this);
        page.setBackgroundColor(getColor(R.color.night));
        WebSettings s = page.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        page.addJavascriptInterface(new Bridge(), "RoadAheadApp");
        page.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);   // the page works out the directions also when it is not seen
        page.setWebViewClient(new Client());
        page.setWebChromeClient(new Chrome());
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) { return answer(request); }
        });
        FrameLayout frame = new FrameLayout(this);
        frame.addView(page);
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
        Drive.page = this;
        page.loadUrl(HOME + "index.html");
    }

    /** The page's own files, and the road reports by way of the app. Null: as usual */
    WebResourceResponse answer(WebResourceRequest request) {
        Uri u = request.getUrl();
        if (!u.toString().startsWith(HOME)) return null;
        String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
        if (path.startsWith("get/")) return fetch(path.substring(4));
        String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".svg") ? "image/svg+xml" : "application/json";
        try { return new WebResourceResponse(type, "utf-8", 200, "OK", new HashMap<>(), getAssets().open(path)); }
        catch (IOException none) { return failed(404); }
    }

    static WebResourceResponse failed(int code) {
        return new WebResourceResponse("text/plain", "utf-8", code, "Failed", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    static WebResourceResponse fetch(String address) {
        try {
            URL url = new URL(address);
            if (!"https".equals(url.getProtocol()) || !SOURCES.contains(url.getHost())) return failed(403);
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(40000);
            if (c.getResponseCode() != 200) { c.disconnect(); return failed(502); }
            Map<String, String> head = new HashMap<>();
            if (c.getHeaderField("Last-Modified") != null) head.put("Last-Modified", c.getHeaderField("Last-Modified"));
            InputStream in = c.getInputStream();
            return new WebResourceResponse("application/octet-stream", "utf-8", 200, "OK", head, in);
        } catch (IOException none) { return failed(502); }
    }

    void run(String script) { runOnUiThread(() -> { if (page != null) page.evaluateJavascript(script, null); }); }

    boolean allowed() { return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    void drive() {
        if (!allowed()) {
            String[] ask = Build.VERSION.SDK_INT >= 33 ? new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS}
                : new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
            requestPermissions(ask, DRIVE);
            return;
        }
        driving = true;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try { startForegroundService(new Intent(this, Drive.class)); }
        catch (RuntimeException no) { say("Android did not allow navigation to start."); }
    }

    /** Asks to show notifications, or tells the page that they are turned off */
    void notes() {
        boolean on = getSystemService(android.app.NotificationManager.class).areNotificationsEnabled();
        if (!on && Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTES);
        else run("window.roadAheadNotes?.(" + on + ")");
    }

    void rest() {
        driving = false;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        stopService(new Intent(this, Drive.class));
    }

    void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    @Override public void onRequestPermissionsResult(int what, String[] names, int[] given) {
        if (what == NOTES) run("window.roadAheadNotes?.(" + (given.length > 0 && given[0] == PackageManager.PERMISSION_GRANTED) + ")");
        else if (what == DRIVE) { if (allowed()) drive(); else say("Navigation needs your precise location."); }
        else if (what == PLACE && asking != null) { asking.invoke(HOME, allowed() || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED, false); asking = null; }
    }

    @Override protected void onPause() { super.onPause(); if (!driving) page.onPause(); }   // while driving the page goes on
    @Override protected void onResume() { super.onResume(); page.onResume(); }
    @Override protected void onDestroy() {
        if (driving) stopService(new Intent(this, Drive.class));
        if (Drive.page == this) Drive.page = null;
        WebView old = page; page = null; old.destroy();
        super.onDestroy();
    }

    /** Back closes a window of the page, then goes back in it; during a drive and on the map it only leaves the app's screen */
    @Override public void onBackPressed() {
        page.evaluateJavascript("(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){d.close();return true}if(document.body.classList.contains('guiding'))return false;const b=[...document.querySelectorAll('#scroll section:not([hidden]) .back')][0];b?.click();return !!b})()", done -> { if (!"true".equals(done)) moveTaskToBack(true); });
    }

    class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) { return answer(request); }
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri to = request.getUrl();
            if (to.toString().startsWith(HOME)) return false;
            if ("https".equals(to.getScheme()) || "http".equals(to.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, to)); } catch (RuntimeException none) { say("No app can open that link."); }
            }
            return true;
        }
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail why) {
            if (driving) { Drive.speak("Navigation stopped."); rest(); }
            recreate();
            return true;
        }
    }

    class Chrome extends WebChromeClient {
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback answer) {
            if (!HOME.startsWith(origin)) { answer.invoke(origin, false, false); return; }
            if (allowed()) { answer.invoke(origin, true, false); return; }
            asking = answer;
            requestPermissions(new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, PLACE);
        }
    }

    /** What the page can ask of the app */
    class Bridge {
        @JavascriptInterface public boolean get() { return true; }   // it can ask the sources of road reports by way of the app
        @JavascriptInterface public void start() { runOnUiThread(Main.this::drive); }
        @JavascriptInterface public void stop() { runOnUiThread(Main.this::rest); }
        @JavascriptInterface public void say(String text, boolean urgent) { Drive.speak(text, urgent); }
        @JavascriptInterface public void warn(String title, String text) { Drive.warn(title, text); }
        @JavascriptInterface public void askNotes() { runOnUiThread(Main.this::notes); }
        @JavascriptInterface public void note(String far, String text) { Drive.note(far, text); }
    }
}
