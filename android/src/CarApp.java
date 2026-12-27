package io.github.roadaheadwx.roadahead;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.Screen;
import androidx.car.app.Session;
import androidx.car.app.validation.HostValidator;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;

/** Where Android Auto finds the app. The lists and directions are CarScreens, the map behind them is CarMap */
public class CarApp extends CarAppService {
    @NonNull @Override public HostValidator createHostValidator() {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR;
        return new HostValidator.Builder(getApplicationContext()).addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample).build();   // Google's own list: Android Auto and Android Automotive
    }

    @NonNull @Override public Session onCreateSession() { return new Drives(); }

    static class Drives extends Session implements DefaultLifecycleObserver {
        private CarMap map;
        Drives() { getLifecycle().addObserver(this); }
        @NonNull @Override public Screen onCreateScreen(@NonNull Intent why) {
            map = new CarMap(getCarContext());
            return new CarScreens.Home(getCarContext(), map);
        }
        /** Day or night in the car */
        @Override public void onCarConfigurationChanged(@NonNull Configuration now) { if (map != null) map.run("window.theme?.update()"); }
        @Override public void onDestroy(@NonNull LifecycleOwner none) { if (map != null) map.end(); }
    }
}
