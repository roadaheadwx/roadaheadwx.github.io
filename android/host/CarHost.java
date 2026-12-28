package io.github.roadaheadwx.roadahead;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.RemoteException;
import android.os.SystemClock;
import android.util.Log;
import android.view.Surface;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.media.Image;
import android.media.ImageReader;
import java.io.File;
import java.io.FileOutputStream;
import androidx.car.app.CarContext;
import androidx.car.app.FailureResponse;
import androidx.car.app.HandshakeInfo;
import androidx.car.app.IAppHost;
import androidx.car.app.IAppManager;
import androidx.car.app.ICarApp;
import androidx.car.app.ICarHost;
import androidx.car.app.IOnDoneCallback;
import androidx.car.app.ISurfaceCallback;
import androidx.car.app.OnDoneCallback;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.constraints.IConstraintHost;
import androidx.car.app.model.Action;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.ListTemplate;
import androidx.car.app.model.Row;
import androidx.car.app.model.SearchTemplate;
import androidx.car.app.model.Template;
import androidx.car.app.model.TemplateWrapper;
import androidx.car.app.navigation.INavigationHost;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.navigation.model.RoutingInfo;
import androidx.car.app.serialization.Bundleable;

/** Only in a test build: opens the app as Android Auto does, by its service, from another process and in the same steps. Each answer and how long it took are in the log */
public class CarHost extends Activity {
    interface Then { void go(Object got) throws Exception; }
    interface Ask { void go(IOnDoneCallback c) throws RemoteException; }
    private final Handler main = new Handler(Looper.getMainLooper());
    private ICarApp app;
    private IAppManager screens;
    private ISurfaceCallback map;
    private Surface glass;   // the car's screen: not a part of the phone's, as in a car
    private ImageReader reader;
    private int wide, tall, dots;
    private Bitmap last;
    private long frames, came;
    private boolean given;

    private void ask(String what, Ask a, Then then) {
        long from = SystemClock.elapsedRealtime();
        try {
            a.go(new IOnDoneCallback.Stub() {
                @Override public void onSuccess(Bundleable got) {
                    long ms = SystemClock.elapsedRealtime() - from;
                    try { Object o = got == null ? null : got.get(); Log.i("CarHost", what + " answered in " + ms + " ms"); main.post(() -> { try { then.go(o); } catch (Exception bad) { Log.e("CarHost", "BROKEN after " + what, bad); } }); }
                    catch (Exception bad) { Log.e("CarHost", "BROKEN answer to " + what, bad); }
                }
                @Override public void onFailure(Bundleable why) {
                    try { FailureResponse f = (FailureResponse) why.get(); Log.e("CarHost", "BROKEN " + what + ": " + f.getErrorType() + " " + f.getStackTrace()); } catch (Exception bad) { Log.e("CarHost", "BROKEN " + what, bad); }
                }
            });
        } catch (RemoteException bad) { Log.e("CarHost", "BROKEN call " + what, bad); }
    }
    private static final Then NONE = got -> { };

    private final IAppHost.Stub appHost = new IAppHost.Stub() {
        @Override public void invalidate() { main.post(CarHost.this::template); }
        @Override public void showToast(CharSequence text, int how) { Log.i("CarHost", "toast " + text); }
        @Override public void setSurfaceCallback(ISurfaceCallback c) { main.post(() -> { map = c; surface(); }); }
        @Override public void sendLocation(android.location.Location at) { }
        @Override public void showAlert(Bundleable a) { }
        @Override public void dismissAlert(int id) { }
        @Override public Bundleable openMicrophone(Bundleable b) { return null; }
    };
    private final ICarHost.Stub host = new ICarHost.Stub() {
        @Override public void startCarApp(Intent i) { }
        @Override public void finish() { Log.i("CarHost", "the app finished"); }
        @Override public IBinder getHost(String of) {
            if (of.equals(CarContext.APP_SERVICE)) return appHost;
            if (of.equals(CarContext.CONSTRAINT_SERVICE)) return new IConstraintHost.Stub() { @Override public int getContentLimit(int type) { return 6; } @Override public boolean isAppDrivenRefreshEnabled() { return false; } };
            if (of.equals(CarContext.NAVIGATION_SERVICE)) return new INavigationHost.Stub() { @Override public void navigationStarted() { } @Override public void navigationEnded() { } @Override public void updateTrip(Bundleable t) { } };
            return null;
        }
    };

    private void template() {
        if (screens == null) return;
        ask("getTemplate", c -> screens.getTemplate(c), got -> {
            Template t = ((TemplateWrapper) got).getTemplate();
            Log.i("CarHost", "shows " + t.getClass().getSimpleName() + (t instanceof ListTemplate ? ((ListTemplate) t).isLoading() ? " loading" : " with " + ((ListTemplate) t).getSingleList().getItems().size() + " rows" : ""));
            next(t);
        });
    }
    /** Taps through a whole trip, each tap by way of the connection: search, the first place, the first route, the directions */
    private int at;
    private void next(Template t) throws Exception {
        OnDoneCallback done = new OnDoneCallback() { @Override public void onFailure(Bundleable why) { Log.e("CarHost", "BROKEN tap"); } };
        if (at == 0 && t instanceof ListTemplate && !((ListTemplate) t).isLoading()) { at = 1; ((Action) ((ListTemplate) t).getActionStrip().getActions().get(0)).getOnClickDelegate().sendClick(done); }
        else if (at == 1 && t instanceof SearchTemplate) { at = 2; ((SearchTemplate) t).getSearchCallbackDelegate().sendSearchSubmitted("McCall, Idaho", done); }
        else if (at == 2 && t instanceof SearchTemplate && !((SearchTemplate) t).isLoading() && !((SearchTemplate) t).getItemList().getItems().isEmpty() && String.valueOf(((Row) ((SearchTemplate) t).getItemList().getItems().get(0)).getTitle()).contains("McCall")) { at = 3; tap(((SearchTemplate) t).getItemList(), done); }
        else if (at == 3 && t instanceof ListTemplate && !((ListTemplate) t).isLoading() && !((ListTemplate) t).getSingleList().getItems().isEmpty()) { at = 4; tap(((ListTemplate) t).getSingleList(), done); }
        else if (at == 4 && t instanceof NavigationTemplate && ((NavigationTemplate) t).getNavigationInfo() instanceof RoutingInfo && !((RoutingInfo) ((NavigationTemplate) t).getNavigationInfo()).isLoading()) { at = 5; Log.i("CarHost", "DIRECTIONS " + ((RoutingInfo) ((NavigationTemplate) t).getNavigationInfo()).getCurrentStep().getCue()); ((NavigationTemplate) t).getMapActionStrip().getActions().get(2).getOnClickDelegate().sendClick(done); }   // and the button for how the map lies
        else return;
        Log.i("CarHost", "step " + at);
    }
    private static void tap(ItemList l, OnDoneCallback done) { ((Row) l.getItems().get(0)).getOnClickDelegate().sendClick(done); }
    private void surface() {
        if (map == null || glass == null || given) return;
        given = true;
        try {
            Bundleable b = Bundleable.create(new SurfaceContainer(glass, wide, tall, dots));
            ask("onSurfaceAvailable", c -> map.onSurfaceAvailable(b, c), n -> ask("onVisibleAreaChanged", c -> map.onVisibleAreaChanged(new Rect(wide / 3, 0, wide, tall), c), NONE));
        } catch (Exception bad) { Log.e("CarHost", "BROKEN surface", bad); }
    }

    @Override protected void onCreate(Bundle none) {
        super.onCreate(none);
        wide = getIntent().getIntExtra("wide", 1280); tall = getIntent().getIntExtra("tall", 720); dots = getIntent().getIntExtra("dots", 160);
        reader = ImageReader.newInstance(wide, tall, PixelFormat.RGBA_8888, 3); glass = reader.getSurface();
        reader.setOnImageAvailableListener(r -> { try (Image i = r.acquireLatestImage()) {
            if (i == null) return; Image.Plane p = i.getPlanes()[0]; int row = p.getRowStride() / p.getPixelStride();
            if (last == null) last = Bitmap.createBitmap(row, tall, Bitmap.Config.ARGB_8888);
            last.copyPixelsFromBuffer(p.getBuffer()); frames++; came = SystemClock.elapsedRealtime();
        } }, main);
        main.postDelayed(new Runnable() { int n; @Override public void run() {
            Log.i("CarHost", "picture " + ++n + ": " + frames + " frames, the last " + (came == 0 ? "never" : (SystemClock.elapsedRealtime() - came) + " ms ago"));
            if (last != null) try (FileOutputStream f = new FileOutputStream(new File(getFilesDir(), "car.png"))) { last.compress(Bitmap.CompressFormat.PNG, 100, f); } catch (Exception bad) { Log.e("CarHost", "no picture", bad); }
            main.postDelayed(this, 5000);
        } }, 5000);
        main.postDelayed(this::connect, getIntent().getIntExtra("wait", 0));
    }
    private void connect() {
        long from = SystemClock.elapsedRealtime();
        boolean there = bindService(new Intent("androidx.car.app.CarAppService").setComponent(new ComponentName(this, CarApp.class)), new ServiceConnection() {
            @Override public void onServiceConnected(ComponentName n, IBinder b) {
                Log.i("CarHost", "connected in " + (SystemClock.elapsedRealtime() - from) + " ms");
                app = ICarApp.Stub.asInterface(b);
                ask("getAppInfo", c -> app.getAppInfo(c), info -> {
                    Log.i("CarHost", "" + info);
                    Bundleable hello = Bundleable.create(new HandshakeInfo(getPackageName(), 7));
                    ask("onHandshakeCompleted", c -> app.onHandshakeCompleted(hello, c), a -> ask("onAppCreate", c -> app.onAppCreate(host, new Intent(), getResources().getConfiguration(), c), d -> ask("onAppStart", c -> app.onAppStart(c), e -> ask("getManager", c -> app.getManager(CarContext.APP_SERVICE, c), m -> {
                        screens = (IAppManager) m;
                        template();
                        ask("onAppResume", c -> app.onAppResume(c), NONE);
                    }))));
                });
            }
            @Override public void onServiceDisconnected(ComponentName n) { Log.e("CarHost", "BROKEN the app's process ended"); }
        }, Context.BIND_AUTO_CREATE);
        if (!there) Log.e("CarHost", "BROKEN no service");
    }
}
