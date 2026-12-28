package io.github.roadaheadwx.roadahead;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** The page inside the app, on the phone's screen (Main) or on the car's (CarMap): its files, what it may ask for, and what each of the two does with that */
abstract class Page {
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
    WebView web;
    private final android.os.Handler main = new android.os.Handler(android.os.Looper.getMainLooper());
    /** What the page asked for, on the main thread and only while the page is there */
    private void later(Runnable what) { main.post(() -> { if (web != null) what.run(); }); }

    abstract boolean car();
    /** Navigation begins: the page wants to hear every location */
    abstract void drive();
    abstract void rest();
    /** The location for warnings without a route, on or off */
    void roam(boolean on) { }
    boolean allowed() { return false; }   // the look at a commute in the background follows no drive
    abstract void link(Uri to);
    abstract void place(String origin, GeolocationPermissions.Callback answer);
    /** The page's process ended. The view cannot be used any more */
    abstract void gone();
    void notes() { }
    void step(String what) { }
    void told(String what, String json) { }
    /** The map fills the whole screen, without the phone's bars */
    void full(boolean on) { }
    /** Dark symbols in the status bar, for a light map under them */
    void light(boolean on) { }
    /** Whether the car shows its night colors; on the phone the page does not ask */
    boolean night() { return true; }
    /** How far the page's buttons have to stay from the edges: above, left, right */
    volatile int[] room = {0, 0, 0};
    /** The look at the commutes is over */
    void checked() { }

    void run(String script) { later(() -> web.evaluateJavascript(script, null)); }

    @SuppressLint("SetJavaScriptEnabled")
    WebView open(Context c, String at) {
        Context app = c.getApplicationContext();
        if ((app.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(c);
        web.setBackgroundColor(app.getColor(R.color.night));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(app), "RoadAheadApp");
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);   // the page works out the directions also when it is not seen
        web.setWebViewClient(new Client(app));
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback answer) { if (HOME.startsWith(origin)) place(origin, answer); else answer.invoke(origin, false, false); }
        });
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) { return answer(app, request); }
        });
        web.loadUrl(HOME + (at.endsWith(".html") ? at : "index.html" + at));
        return web;
    }

    /** The page's own files, downloaded regions, and the road reports by way of the app. Null: as usual */
    static WebResourceResponse answer(Context app, WebResourceRequest request) {
        Uri u = request.getUrl();
        if (!u.toString().startsWith(HOME)) return null;
        String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
        if (path.startsWith("get/")) return fetch(path.substring(4));
        if (path.startsWith("area/")) return area(app, u.getPathSegments());
        String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".svg") ? "image/svg+xml" : path.endsWith(".webp") ? "image/webp" : "application/json";
        try { return new WebResourceResponse(type, "utf-8", 200, "OK", new HashMap<>(), app.getAssets().open(path)); }
        catch (IOException none) { return failed(404); }
    }

    /** area/index.json: the list there; area/roads/WA; area/14/2624/5722.pbf: a tile */
    private static WebResourceResponse area(Context app, List<String> p) {
        try {
            if (p.size() == 2 && p.get(1).equals("index.json")) return get(Areas.FROM + "index.json");
            if (p.size() == 3 && p.get(1).equals("roads")) return new WebResourceResponse("application/octet-stream", null, 200, "OK", new HashMap<>(), Areas.of(app).roads(p.get(2)));
            if (p.size() != 4) return failed(404);
            byte[] tile = Areas.of(app).tile(Integer.parseInt(p.get(1)), Integer.parseInt(p.get(2)), Integer.parseInt(p.get(3).replace(".pbf", "")));
            return tile == null ? failed(404) : new WebResourceResponse("application/x-protobuf", null, 200, "OK", new HashMap<>(), new ByteArrayInputStream(tile));
        } catch (IOException | NumberFormatException none) { return failed(404); }
    }

    static WebResourceResponse failed(int code) {
        return new WebResourceResponse("text/plain", "utf-8", code, "Failed", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    static WebResourceResponse fetch(String address) {
        try {
            URL url = new URL(address);
            return "https".equals(url.getProtocol()) && SOURCES.contains(url.getHost()) ? get(address) : failed(403);
        } catch (IOException none) { return failed(502); }
    }

    private static WebResourceResponse get(String address) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(40000);
            if (c.getResponseCode() != 200) { c.disconnect(); return failed(502); }
            Map<String, String> head = new HashMap<>();
            if (c.getHeaderField("Last-Modified") != null) head.put("Last-Modified", c.getHeaderField("Last-Modified"));
            return new WebResourceResponse("application/octet-stream", "utf-8", 200, "OK", head, c.getInputStream());
        } catch (IOException none) { return failed(502); }
    }

    private class Client extends WebViewClient {
        private final Context app;
        Client(Context app) { this.app = app; }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) { return answer(app, request); }
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri to = request.getUrl();
            if (to.toString().startsWith(HOME)) return false;
            if ("https".equals(to.getScheme()) || "http".equals(to.getScheme())) link(to);
            return true;
        }
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail why) { gone(); return true; }
    }

    /** What the page can ask of the app */
    private class Bridge {
        private final Areas areas;
        private final Context app;
        Bridge(Context app) { this.app = app; areas = Areas.of(app); }
        @JavascriptInterface public boolean get() { return true; }   // it can ask the sources of road reports by way of the app
        @JavascriptInterface public boolean car() { return Page.this.car(); }
        @JavascriptInterface public void start() { later(Page.this::drive); }
        @JavascriptInterface public void stop() { later(Page.this::rest); }
        @JavascriptInterface public void roam(boolean on) { later(() -> Page.this.roam(on)); }
        @JavascriptInterface public boolean placed() { return allowed(); }
        @JavascriptInterface public boolean roams() { return Page.this.car() || CarMap.on == null; }   // the car's screen does it when it is there
        @JavascriptInterface public void say(String text, boolean urgent) { Drive.speak(text, urgent); }
        @JavascriptInterface public void warn(String title, String text) { Drive.warn(title, text); }
        @JavascriptInterface public void askNotes() { later(Page.this::notes); }
        @JavascriptInterface public void note(String far, String text) { Drive.note(far, text); }
        @JavascriptInterface public void step(String json) { later(() -> Page.this.step(json)); }
        @JavascriptInterface public boolean storms() { return true; }   // the car's screens can hold a storm until it is answered
        @JavascriptInterface public void told(String what, String json) { later(() -> Page.this.told(what, json)); }
        @JavascriptInterface public void commutes(boolean on) { Commutes.plan(app, on); }
        @JavascriptInterface public void commute(String id, String title, String text) { Commutes.tell(app, id, title, text); }
        @JavascriptInterface public void checked() { later(Page.this::checked); }
        @JavascriptInterface public void full(boolean on) { later(() -> Page.this.full(on)); }
        @JavascriptInterface public void light(boolean on) { later(() -> Page.this.light(on)); }
        @JavascriptInterface public boolean night() { return Page.this.night(); }
        @JavascriptInterface public String room() { return room[0] + "," + room[1] + "," + room[2]; }
        @JavascriptInterface public String areas() { return areas.state(); }
        @JavascriptInterface public void takeArea(String id, String what) { areas.take(id, what); }
        @JavascriptInterface public void dropArea(String id) { areas.drop(id); }
        @JavascriptInterface public void cellAreas(boolean on) { areas.cell(on); }
    }
}
