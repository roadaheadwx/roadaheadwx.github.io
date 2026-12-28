package io.github.roadaheadwx.roadahead;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Rect;
import android.os.Bundle;
import android.util.Log;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import androidx.car.app.AppManager;
import androidx.car.app.Screen;
import androidx.car.app.ScreenManager;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.model.Template;
import androidx.car.app.testing.SessionController;
import androidx.car.app.testing.TestAppManager;
import androidx.car.app.testing.TestCarContext;
import androidx.lifecycle.Lifecycle;

/** Only in the test build: stands in for the car. The map is drawn on this screen, and the templates are written into the log */
public class CarTrial extends Activity {
    static CarTrial on;
    TestCarContext car;
    SessionController session;
    SurfaceCallback map;
    private SurfaceContainer glass;

    @Override protected void onCreate(Bundle none) {
        super.onCreate(none);
        on = this;
        car = TestCarContext.createCarContext(getApplicationContext());
        car.getLifecycleOwner().getRegistry().setCurrentState(Lifecycle.State.RESUMED);   // a real car does this itself: the screens start
        car.updateHandshakeInfo(new androidx.car.app.HandshakeInfo("trial", 7));   // and it tells what it can do
        session = new SessionController(new CarApp.Drives(), car, new Intent());
        session.moveToState(Lifecycle.State.RESUMED);
        map = car.getCarService(TestAppManager.class).getSurfaceCallback();
        SurfaceView v = new SurfaceView(this);
        v.getHolder().addCallback(new SurfaceHolder.Callback() {
            @Override public void surfaceCreated(SurfaceHolder h) { }
            @Override public void surfaceChanged(SurfaceHolder h, int f, int w, int t) { map.onSurfaceAvailable(glass = new SurfaceContainer(h.getSurface(), w, t, 320)); map.onVisibleAreaChanged(new Rect(w / 3, 0, w, t - 80)); }
            @Override public void surfaceDestroyed(SurfaceHolder h) { map.onSurfaceDestroyed(new SurfaceContainer(null, 0, 0, 0)); }
        });
        setContentView(v);
        tell();
    }
    private void tell() {
        if (on != this) return;
        Screen top = car.getCarService(ScreenManager.class).getTop();
        try { Template t = top.onGetTemplate(); Log.i("CarTrial", top.getClass().getSimpleName() + ": " + words(t)); } catch (RuntimeException bad) { Log.e("CarTrial", "BROKEN " + top.getClass().getSimpleName(), bad); }
        getWindow().getDecorView().postDelayed(this::tell, 2000);
    }
    private static String words(Template t) {
        if (t instanceof androidx.car.app.model.ListTemplate) { androidx.car.app.model.ListTemplate l = (androidx.car.app.model.ListTemplate) t; StringBuilder s = new StringBuilder(l.isLoading() ? "loading" : ""); if (l.getSingleList() != null) { s.append(l.getSingleList().getNoItemsMessage()); for (Object r : l.getSingleList().getItems()) s.append(" | ").append(((androidx.car.app.model.Row) r).getTitle()).append(" / ").append(((androidx.car.app.model.Row) r).getTexts()); } return s.toString(); }
        if (t instanceof androidx.car.app.navigation.model.NavigationTemplate) { androidx.car.app.navigation.model.NavigationTemplate n = (androidx.car.app.navigation.model.NavigationTemplate) t; Object i = n.getNavigationInfo(); String s = ""; if (i instanceof androidx.car.app.navigation.model.RoutingInfo) { androidx.car.app.navigation.model.RoutingInfo r = (androidx.car.app.navigation.model.RoutingInfo) i; s = r.isLoading() ? "loading" : r.getCurrentStep().getCue() + " in " + r.getCurrentDistance() + ", then " + (r.getNextStep() == null ? "" : r.getNextStep().getCue()); } else if (i != null) s = ((androidx.car.app.navigation.model.MessageInfo) i).getTitle() + ""; androidx.car.app.navigation.model.TravelEstimate e = n.getDestinationTravelEstimate(); return s + (e == null ? "" : ", rest " + e.getRemainingTimeSeconds() + " s, " + e.getRemainingDistance() + ", " + e.getTripText()); }
        if (t instanceof androidx.car.app.model.SearchTemplate) { androidx.car.app.model.SearchTemplate q = (androidx.car.app.model.SearchTemplate) t; StringBuilder s = new StringBuilder(q.isLoading() ? "loading" : ""); if (q.getItemList() != null) for (Object r : q.getItemList().getItems()) s.append(" | ").append(((androidx.car.app.model.Row) r).getTitle()); return s.toString(); }
        return t.toString();
    }
    /** adb shell am start --es press …: what a person in the car would tap */
    @Override protected void onNewIntent(Intent i) {
        String p = i.getStringExtra("press");
        if (p == null) return;
        Log.i("CarTrial", "pressed " + p);
        Screen top = car.getCarService(ScreenManager.class).getTop();
        if (p.equals("leave")) { car.getLifecycleOwner().getRegistry().setCurrentState(Lifecycle.State.DESTROYED); on = null; finish(); return; }
        if (p.equals("dark")) { map.onSurfaceDestroyed(new SurfaceContainer(null, 0, 0, 0)); return; }
        if (p.equals("front")) { map.onSurfaceAvailable(glass); return; }   // and back from the other app
        if (p.equals("back")) { car.getCarService(ScreenManager.class).pop(); return; }
        if (p.equals("strip")) {   // the k-th button of the strip above
            Template w = top.onGetTemplate(); androidx.car.app.model.ActionStrip a = w instanceof androidx.car.app.model.ListTemplate ? ((androidx.car.app.model.ListTemplate) w).getActionStrip() : w instanceof androidx.car.app.model.SearchTemplate ? ((androidx.car.app.model.SearchTemplate) w).getActionStrip() : ((androidx.car.app.navigation.model.NavigationTemplate) w).getActionStrip();
            ((androidx.car.app.model.Action) a.getActions().get(Integer.parseInt(i.getStringExtra("k")))).getOnClickDelegate().sendClick(new androidx.car.app.OnDoneCallback() { }); return;
        }
        if (p.equals("beside")) { ((androidx.car.app.navigation.model.NavigationTemplate) top.onGetTemplate()).getMapActionStrip().getActions().get(Integer.parseInt(i.getStringExtra("k"))).getOnClickDelegate().sendClick(new androidx.car.app.OnDoneCallback() { }); return; }   // the k-th button beside the map
        if (p.equals("choose")) { ((androidx.car.app.model.ListTemplate) top.onGetTemplate()).getSingleList().getOnSelectedDelegate().sendSelected(Integer.parseInt(i.getStringExtra("k")), new androidx.car.app.OnDoneCallback() { }); return; }
        if (p.equals("find")) { car.getCarService(ScreenManager.class).push(new CarScreens.Find(car, CarMap.on)); CarMap.on.run("window.car?.search(" + org.json.JSONObject.quote(i.getStringExtra("text")) + ")"); return; }
        Template t = top.onGetTemplate();
        Object l = t instanceof androidx.car.app.model.ListTemplate ? ((androidx.car.app.model.ListTemplate) t).getSingleList() : t instanceof androidx.car.app.model.SearchTemplate ? ((androidx.car.app.model.SearchTemplate) t).getItemList() : null;
        int k = Integer.parseInt(p);
        if (l == null || ((androidx.car.app.model.ItemList) l).getItems().size() <= k) { Log.e("CarTrial", "nothing to press on " + top.getClass().getSimpleName()); return; }
        ((androidx.car.app.model.Row) ((androidx.car.app.model.ItemList) l).getItems().get(Integer.parseInt(p))).getOnClickDelegate().sendClick(new androidx.car.app.OnDoneCallback() { });
    }
}
