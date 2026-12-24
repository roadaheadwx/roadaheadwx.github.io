package io.github.roadaheadwx.roadahead;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.GeolocationPermissions;
import android.webkit.WebView;

/** Every few hours, also with the app closed: opens check.html, which looks at the commutes with notifications on, without showing it */
public class Commutes extends JobService {
    static final int JOB = 31;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Page page;

    static void plan(Context app, boolean on) {
        JobScheduler jobs = app.getSystemService(JobScheduler.class);
        if (!on) { jobs.cancel(JOB); return; }
        if (jobs.getPendingJob(JOB) == null) jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(app, Commutes.class)).setPeriodic(3 * 3600 * 1000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    }

    /** One notification for each commute: a newer one takes the place of the last */
    static void tell(Context app, String id, String title, String text) {
        NotificationManager notes = app.getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel("commute", "Hard commutes", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(app, Main.class).setData(Uri.fromParts("commute", id, null)).putExtra("commute", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        notes.notify("commute" + id, JOB, new Notification.Builder(app, "commute").setSmallIcon(R.drawable.note).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true).setContentIntent(PendingIntent.getActivity(app, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build());
        Log.i("RoadAheadCommute", "told: " + title);
    }

    @Override public boolean onStartJob(JobParameters job) {
        page = new Page() {
            @Override boolean car() { return false; }
            @Override void drive() { }
            @Override void rest() { }
            @Override void link(Uri to) { }
            @Override void place(String origin, GeolocationPermissions.Callback answer) { answer.invoke(origin, false, false); }
            @Override void gone() { end(job); }
            @Override void checked() { Log.i("RoadAheadCommute", "checked"); end(job); }
        };
        try { page.open(this, "check.html"); } catch (RuntimeException no) { Log.w("RoadAheadCommute", "The page could not be opened", no); page = null; return false; }   // while Android renews its browser
        main.postDelayed(() -> { Log.w("RoadAheadCommute", "too long"); end(job); }, 4 * 60 * 1000L);
        return true;
    }

    private void end(JobParameters job) { if (page == null) return; close(); jobFinished(job, false); }
    private void close() { main.removeCallbacksAndMessages(null); WebView old = page == null ? null : page.web; if (page != null) page.web = null; page = null; if (old != null) old.destroy(); }

    @Override public boolean onStopJob(JobParameters job) { close(); return false; }
}
