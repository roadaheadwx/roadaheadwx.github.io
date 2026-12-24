package io.github.roadaheadwx.roadahead;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPInputStream;
import org.json.JSONException;
import org.json.JSONObject;

/** Maps and roads of whole states and provinces, from github.com/roadaheadwx/maps: Android's download service gets them, also with the app closed, and they are checked before use */
final class Areas {
    static final String FROM = "https://github.com/roadaheadwx/maps/releases/download/maps/";
    private static Areas only;
    static synchronized Areas of(Context c) { return only == null ? only = new Areas(c.getApplicationContext()) : only; }

    private final Context app;
    private final DownloadManager loads;
    private final SharedPreferences notes;
    private final File dir;
    private final Map<String, Tiles> maps = new HashMap<>();
    private final Set<String> checking = new HashSet<>();
    private volatile String trouble = "";

    private Areas(Context c) {
        app = c;
        loads = c.getSystemService(DownloadManager.class);
        notes = c.getSharedPreferences("areas", Context.MODE_PRIVATE);
        File out = c.getExternalFilesDir("areas");   // the download service may write here, other apps may not
        dir = out != null ? out : new File(c.getNoBackupFilesDir(), "areas");
        dir.mkdirs();
        for (String id : notes.getAll().keySet()) if (id.length() == 2) { JSONObject o = note(id); if (o == null || !o.has("ready")) continue; if (file(id, "pmtiles", true).exists() && file(id, "roads", true).exists()) open(id); else if (!o.has("next")) notes.edit().remove(id).apply(); }   // the files can be gone, as after a move to another phone
    }

    static boolean known(String id) { return id != null && id.matches("[A-Z]{2}"); }
    private JSONObject note(String id) { try { return new JSONObject(notes.getString(id, "")); } catch (JSONException none) { return null; } }
    private void write(String id, JSONObject o) { notes.edit().putString(id, o.toString()).apply(); }
    private File file(String id, String kind, boolean done) { return new File(dir, id + "." + kind + (done ? "" : ".new")); }
    private void open(String id) {
        try { Tiles t = new Tiles(file(id, "pmtiles", true)), old = maps.put(id, t); if (old != null) old.close(); }
        catch (IOException broken) { trouble = "The map of " + id + " cannot be read. Delete it and download it again."; }
    }

    /** What is there and what is on its way, for the page. Finished downloads are taken over here */
    synchronized String state() {
        JSONObject out = new JSONObject(), have = new JSONObject(), doing = new JSONObject();
        try {
            for (String id : notes.getAll().keySet()) {
                if (id.length() != 2) continue;
                JSONObject o = note(id);
                if (o == null) continue;
                if (o.has("ready")) have.put(id, o.getJSONObject("ready"));
                if (!o.has("next")) continue;
                JSONObject next = o.getJSONObject("next");
                long done = 0, all = 0; boolean held = false, whole = true; String wrong = null;
                for (String kind : new String[] {"pmtiles", "roads"}) {
                    JSONObject one = next.getJSONObject(kind);
                    all += one.getLong("bytes");
                    try (Cursor q = loads.query(new DownloadManager.Query().setFilterById(one.getLong("load")))) {
                        if (q == null || !q.moveToFirst()) { wrong = "was stopped"; continue; }
                        int s = q.getInt(q.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        if (s == DownloadManager.STATUS_SUCCESSFUL) { done += one.getLong("bytes"); continue; }
                        whole = false;
                        done += Math.max(0, q.getLong(q.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                        if (s == DownloadManager.STATUS_FAILED) wrong = q.getInt(q.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)) == DownloadManager.ERROR_INSUFFICIENT_SPACE ? "needs more room" : "failed";
                        if (s == DownloadManager.STATUS_PAUSED) held = true;
                    }
                }
                if (wrong != null && !checking.contains(id)) { trouble = "The download of " + id + " " + wrong + "."; stop(id, o); continue; }
                doing.put(id, new JSONObject().put("done", done).put("all", all).put("held", held));
                if (whole && checking.add(id)) { JSONObject was = o; new Thread(() -> finish(id, was)).start(); }
            }
            out.put("have", have).put("doing", doing).put("free", dir.getUsableSpace()).put("cell", notes.getBoolean("cell", false)).put("trouble", trouble);
        } catch (JSONException never) { }
        return out.toString();
    }

    /** Checks both files and puts them in the place of the old ones */
    private void finish(String id, JSONObject o) {
        boolean good = true;
        try {
            JSONObject next = o.getJSONObject("next");
            for (String kind : new String[] {"pmtiles", "roads"}) good &= sum(file(id, kind, false)).equals(next.getJSONObject(kind).getString("sha256"));
            synchronized (this) {
                checking.remove(id);
                JSONObject now = note(id);
                if (now == null || !now.has("next") || !now.getJSONObject("next").toString().equals(next.toString())) return;   // stopped or begun anew meanwhile
                if (!good) { trouble = "The download of " + id + " arrived damaged. Try it again."; stop(id, now); return; }
                Tiles old = maps.remove(id);
                if (old != null) old.close();
                long bytes = 0;
                for (String kind : new String[] {"pmtiles", "roads"}) {
                    File to = file(id, kind, true);
                    to.delete();
                    if (!file(id, kind, false).renameTo(to)) throw new IOException("rename");
                    bytes += to.length();
                }
                write(id, new JSONObject().put("ready", new JSONObject().put("made", next.getString("made")).put("bytes", bytes)));
                open(id);
                for (String kind : new String[] {"pmtiles", "roads"}) loads.remove(next.getJSONObject(kind).getLong("load"));   // only its notes: the files have other names now
            }
        } catch (IOException | JSONException | RuntimeException no) { synchronized (this) { checking.remove(id); trouble = "The download of " + id + " could not be kept."; JSONObject now = note(id); if (now != null) try { stop(id, now); } catch (JSONException never) { } } }
    }

    private static String sum(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0;) d.update(b, 0, n);
            StringBuilder s = new StringBuilder();
            for (byte x : d.digest()) s.append(String.format("%02x", x));
            return s.toString();
        } catch (java.security.NoSuchAlgorithmException never) { throw new IOException(never); }
    }

    private void stop(String id, JSONObject o) throws JSONException {
        JSONObject next = o.optJSONObject("next");
        if (next == null) return;
        for (String kind : new String[] {"pmtiles", "roads"}) { loads.remove(next.getJSONObject(kind).getLong("load")); file(id, kind, false).delete(); }
        o.remove("next");
        if (o.has("ready")) write(id, o); else notes.edit().remove(id).apply();
    }

    /** what: { made, map: { bytes, sha256 }, roads: { … } } from the list there */
    synchronized void take(String id, String what) {
        if (!known(id)) return;
        try {
            JSONObject w = new JSONObject(what), o = note(id), next = new JSONObject().put("made", w.getString("made"));
            if (o == null) o = new JSONObject();
            stop(id, o);
            trouble = "";
            for (String kind : new String[] {"pmtiles", "roads"}) {
                JSONObject one = w.getJSONObject(kind.equals("roads") ? "roads" : "map");
                file(id, kind, false).delete();
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(FROM + id + "." + kind)).setTitle("Road Ahead: map of " + id).setAllowedOverMetered(notes.getBoolean("cell", false)).setAllowedOverRoaming(false)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE).setDestinationUri(Uri.fromFile(file(id, kind, false)));
                next.put(kind, new JSONObject().put("load", loads.enqueue(r)).put("bytes", one.getLong("bytes")).put("sha256", one.getString("sha256")));
            }
            write(id, o.put("next", next));
        } catch (JSONException | RuntimeException no) { trouble = "The download of " + id + " could not begin."; }
    }

    /** Stops a download, or else deletes the region */
    synchronized void drop(String id) {
        if (!known(id)) return;
        JSONObject o = note(id);
        if (o == null) return;
        trouble = "";
        try { if (o.has("next")) { stop(id, o); return; } } catch (JSONException never) { }
        Tiles t = maps.remove(id);
        if (t != null) t.close();
        file(id, "pmtiles", true).delete(); file(id, "roads", true).delete();
        notes.edit().remove(id).apply();
    }

    /** Whether downloads may use mobile data. Those waiting for Wi-Fi begin anew with it */
    synchronized void cell(boolean on) {
        notes.edit().putBoolean("cell", on).commit();
        for (String id : new HashSet<>(notes.getAll().keySet())) {
            JSONObject o = id.length() == 2 ? note(id) : null, next = o == null ? null : o.optJSONObject("next");
            if (next == null || checking.contains(id)) continue;
            try { take(id, new JSONObject().put("made", next.getString("made")).put("map", next.getJSONObject("pmtiles")).put("roads", next.getJSONObject("roads")).toString()); } catch (JSONException never) { }
        }
    }

    InputStream roads(String id) throws IOException { if (!known(id)) throw new IOException("no region"); return new FileInputStream(file(id, "roads", true)); }

    /** A tile, unpacked, or null. Where regions meet, the one with more in it */
    byte[] tile(int z, int x, int y) {
        byte[] best = null;
        Tiles[] all;
        synchronized (this) { all = maps.values().toArray(new Tiles[0]); }
        for (Tiles t : all) try { byte[] b = t.get(z, x, y); if (b != null && (best == null || b.length > best.length)) best = b; } catch (IOException | RuntimeException broken) { }
        return best;
    }

    /** A PMTiles file, version 3, whose directories and tiles are gzip (docs.protomaps.com/pmtiles) */
    static final class Tiles {
        private final RandomAccessFile file;
        private final long leaves, data;
        private final int least, most;
        private final long[][] root;
        private final Map<Long, long[][]> near = new LinkedHashMap<Long, long[][]>(16, .75f, true) { @Override protected boolean removeEldestEntry(Map.Entry<Long, long[][]> e) { return size() > 24; } };

        Tiles(File f) throws IOException {
            file = new RandomAccessFile(f, "r");
            byte[] h = read(0, 127);
            if (h[0] != 'P' || h[1] != 'M' || h[7] != 3 || h[97] != 2 || h[98] != 2) { file.close(); throw new IOException("not this kind of map"); }
            leaves = number(h, 40); data = number(h, 56); least = h[100]; most = h[101];
            root = directory(read(number(h, 8), (int) number(h, 16)));
        }
        synchronized void close() { try { file.close(); } catch (IOException gone) { } }
        private static long number(byte[] b, int at) { long v = 0; for (int i = 7; i >= 0; i--) v = v << 8 | b[at + i] & 255; return v; }
        private synchronized byte[] read(long at, int n) throws IOException { if (n < 0 || n > 20_000_000) throw new IOException("size"); byte[] b = new byte[n]; file.seek(at); file.readFully(b); return b; }
        private static byte[] unpack(byte[] b) throws IOException {
            try (GZIPInputStream in = new GZIPInputStream(new ByteArrayInputStream(b))) {
                ByteArrayOutputStream out = new ByteArrayOutputStream(b.length * 3);
                byte[] part = new byte[1 << 14];
                for (int n; (n = in.read(part)) > 0;) out.write(part, 0, n);
                return out.toByteArray();
            }
        }
        /** Four columns: first tile, how many tiles (0: another directory), length, place */
        private static long[][] directory(byte[] packed) throws IOException {
            byte[] b = unpack(packed);
            int[] at = {0};
            int n = (int) varint(b, at);
            long[][] d = new long[4][n];
            long id = 0;
            for (int i = 0; i < n; i++) d[0][i] = id += varint(b, at);
            for (int i = 0; i < n; i++) d[1][i] = varint(b, at);
            for (int i = 0; i < n; i++) d[2][i] = varint(b, at);
            for (int i = 0; i < n; i++) { long v = varint(b, at); d[3][i] = v == 0 && i > 0 ? d[3][i - 1] + d[2][i - 1] : v - 1; }
            return d;
        }
        private static long varint(byte[] b, int[] at) { long v = 0; for (int s = 0; ; s += 7) { byte c = b[at[0]++]; v |= (long) (c & 127) << s; if (c >= 0) return v; } }
        /** The number of a tile: all of the zooms before, then along a Hilbert curve */
        static long number(int z, int x, int y) {
            long before = 0, d = 0;
            for (int i = 0; i < z; i++) before += 1L << 2 * i;
            int n = 1 << z;
            for (int s = n / 2; s > 0; s /= 2) {
                int rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
                d += (long) s * s * (3 * rx ^ ry);
                if (ry == 0) { if (rx == 1) { x = n - 1 - x; y = n - 1 - y; } int t = x; x = y; y = t; }
            }
            return before + d;
        }
        byte[] get(int z, int x, int y) throws IOException {
            if (z < least || z > most || x < 0 || y < 0 || x >= 1 << z || y >= 1 << z) return null;
            long id = number(z, x, y);
            long[][] d = root;
            for (int deep = 0; deep < 4; deep++) {
                int a = 0, b = d[0].length - 1, i = -1;
                while (a <= b) { int m = a + b >>> 1; if (d[0][m] <= id) { i = m; a = m + 1; } else b = m - 1; }
                if (i < 0) return null;
                if (d[1][i] > 0) return id < d[0][i] + d[1][i] ? unpack(read(data + d[3][i], (int) d[2][i])) : null;
                long[][] next;
                synchronized (near) { next = near.get(d[3][i]); }
                if (next == null) { next = directory(read(leaves + d[3][i], (int) d[2][i])); synchronized (near) { near.put(d[3][i], next); } }
                d = next;
            }
            return null;
        }
    }
}
