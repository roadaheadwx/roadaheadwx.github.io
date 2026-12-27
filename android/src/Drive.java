package io.github.roadaheadwx.roadahead;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.ArrayDeque;
import java.util.Locale;

/** During a drive: gives every location to the page and speaks its directions, also with the screen off or another app in front, with a notification for as long */
public class Drive extends Service implements LocationListener {
    static final int NOTE = 1;
    static volatile Page page;
    static volatile Drive on;
    private TextToSpeech voice;
    private boolean ready;
    private final ArrayDeque<String> waiting = new ArrayDeque<>();
    private AudioFocusRequest focus;
    private PowerManager.WakeLock awake;
    private String title = "Navigation is on", text = "", shown = "";
    private int count, warned;
    private boolean quiet;   // only for warnings, without a route

    @Override public IBinder onBind(Intent none) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        on = this;
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("drive", "Navigation", NotificationManager.IMPORTANCE_LOW));
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("ahead", "Hazards ahead", NotificationManager.IMPORTANCE_HIGH));
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RoadAhead:drive");
        awake.setReferenceCounted(false);
        AudioAttributes how = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(how).build();   // music gets quieter meanwhile
        voice = new TextToSpeech(this, state -> {
            if (state != TextToSpeech.SUCCESS) return;
            voice.setLanguage(Locale.US);
            voice.setAudioAttributes(how);
            voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { quiet(id); }
                @Override public void onError(String id) { quiet(id); }
            });
            synchronized (waiting) { ready = true; while (!waiting.isEmpty()) speech(waiting.poll(), false); }
        });
    }

    @Override public int onStartCommand(Intent what, int flags, int id) {
        if (what != null && what.hasExtra("quit")) {
            Page p = page;
            if (quiet && p != null) p.run("window.roam?.quit()");
            if (quiet || p == null) stopSelf();
            return START_NOT_STICKY;
        }
        quiet = what != null && what.getBooleanExtra("quiet", false);
        title = quiet ? "Weather warnings are on" : "Navigation is on";
        text = quiet ? "For the road ahead while you drive" : "";
        shown = "";
        int each = quiet ? 5000 : 1000;
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, make(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); else startForeground(NOTE, make());
            awake.acquire(16 * 3600 * 1000L);
            LocationManager where = getSystemService(LocationManager.class);
            String by = Build.VERSION.SDK_INT >= 31 && where.hasProvider(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER;
            where.removeUpdates(this);
            if (Build.VERSION.SDK_INT >= 31) where.requestLocationUpdates(by, new android.location.LocationRequest.Builder(each).setQuality(android.location.LocationRequest.QUALITY_HIGH_ACCURACY).build(), getMainExecutor(), this);
            else where.requestLocationUpdates(by, each, 0, this, Looper.getMainLooper());
        } catch (RuntimeException no) { if (!quiet) speech("Your location is not available.", true); stopSelf(); }
        return START_NOT_STICKY;
    }

    @Override public void onLocationChanged(Location l) {
        Page p = page;
        if (p == null) { stopSelf(); return; }
        p.run(String.format(Locale.ROOT, "window.roadAheadPlace?.(%.7f,%.7f,%.1f,%.2f,%.1f,%d)", l.getLongitude(), l.getLatitude(), l.hasAccuracy() ? l.getAccuracy() : 30f,
            l.hasSpeed() ? l.getSpeed() : -1f, l.hasBearing() && l.getSpeed() > 1.5f ? l.getBearing() : -1f, l.getTime()));
    }
    @Override public void onStatusChanged(String by, int state, Bundle more) { }
    @Override public void onProviderEnabled(String by) { }
    @Override public void onProviderDisabled(String by) { }

    static void speak(String text) { speak(text, true); }
    static void speak(String text, boolean urgent) { Drive d = on; if (d != null) d.speech(text, urgent); }

    private void speech(String what, boolean urgent) {
        synchronized (waiting) {
            if (!ready) { if (waiting.size() < 3) waiting.add(what); return; }
            getSystemService(AudioManager.class).requestAudioFocus(focus);
            voice.speak(what, urgent ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, String.valueOf(++count));
        }
    }
    private void quiet(String id) { if (id.equals(String.valueOf(count))) getSystemService(AudioManager.class).abandonAudioFocusRequest(focus); }

    static void note(String far, String what) {
        Drive d = on;
        if (d == null || (far + what).equals(d.shown)) return;
        d.shown = far + what; d.title = far; d.text = what;
        d.getSystemService(NotificationManager.class).notify(NOTE, d.make());
    }

    /** What is ahead: one notification each, gone by itself after half an hour */
    static void warn(String title, String text) {
        Drive d = on;
        if (d == null) return;
        d.getSystemService(NotificationManager.class).notify(100 + (d.warned = (d.warned + 1) % 8), new Notification.Builder(d, "ahead").setSmallIcon(R.drawable.note).setContentTitle(title).setContentText(text)
            .setCategory(Notification.CATEGORY_NAVIGATION).setVisibility(Notification.VISIBILITY_PUBLIC).setAutoCancel(true).setTimeoutAfter(30 * 60 * 1000L).setContentIntent(d.open()).build());
    }

    private PendingIntent open() { return PendingIntent.getActivity(this, 0, new Intent(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE); }

    private Notification make() {
        Notification.Builder b = new Notification.Builder(this, "drive").setSmallIcon(R.drawable.note).setContentTitle(title).setContentText(text).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
            .setCategory(Notification.CATEGORY_NAVIGATION).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(open());
        if (quiet) b.addAction(new Notification.Action.Builder(null, "Stop", PendingIntent.getService(this, 1, new Intent(this, Drive.class).putExtra("quit", true), PendingIntent.FLAG_IMMUTABLE)).build());
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    /** The app was swiped away: the page that knows the way is gone, unless that is the one in the car */
    @Override public void onTaskRemoved(Intent root) { Page p = page; if (p == null || !p.car()) stopSelf(); }

    @Override public void onDestroy() {
        on = null;
        for (int i = 100; i < 108; i++) getSystemService(NotificationManager.class).cancel(i);
        getSystemService(LocationManager.class).removeUpdates(this);
        if (voice != null) voice.shutdown();
        getSystemService(AudioManager.class).abandonAudioFocusRequest(focus);
        if (awake.isHeld()) awake.release();
        super.onDestroy();
    }
}
