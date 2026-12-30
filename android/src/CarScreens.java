package io.github.roadaheadwx.roadahead;

import androidx.annotation.NonNull;
import androidx.car.app.AppManager;
import androidx.car.app.CarContext;
import androidx.car.app.CarToast;
import androidx.car.app.Screen;
import androidx.car.app.constraints.ConstraintManager;
import androidx.car.app.model.Action;
import androidx.car.app.model.ActionStrip;
import androidx.car.app.model.Alert;
import androidx.car.app.model.CarColor;
import androidx.car.app.model.CarIcon;
import androidx.car.app.model.CarText;
import androidx.car.app.model.DateTimeWithZone;
import androidx.car.app.model.Distance;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.ListTemplate;
import androidx.car.app.model.Row;
import androidx.car.app.model.SearchTemplate;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.model.Maneuver;
import androidx.car.app.navigation.model.MessageInfo;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.navigation.model.RoutingInfo;
import androidx.car.app.navigation.model.Step;
import androidx.car.app.navigation.model.TravelEstimate;
import androidx.core.graphics.drawable.IconCompat;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The screens in the car: what is saved, a folder of it, search, the map, the routes to choose from, and the directions */
final class CarScreens {
    private CarScreens() { }

    /** A screen that hears the page while it is in front */
    abstract static class Base extends Screen implements CarMap.Ear, DefaultLifecycleObserver {
        final CarMap map;
        /** Opened during a drive, whose directions go on under it */
        final boolean over;
        Base(CarContext c, CarMap map) { super(c); this.map = map; over = map.step != null; getLifecycle().addObserver(this); }
        Going going() { for (Screen s : getScreenManager().getScreenStack()) if (s instanceof Going) return (Going) s; return null; }
        /** Back to the directions, or without them to the list */
        void home() { if (going() != null) getScreenManager().popTo("going"); else getScreenManager().popToRoot(); }
        void toast(String text) { CarToast.makeText(getCarContext(), text, CarToast.LENGTH_LONG).show(); }
        int room() { return getCarContext().getCarService(ConstraintManager.class).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST); }
        static final CarColor TEAL = CarColor.createCustom(0xff0b4f4c, 0xff0b4f4c);   // of the directions, as on the phone (.turn in drive.css)
        CarIcon icon(int of) { return new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), of)).build(); }
        /** Directions are on, begun here or handed over by the phone */
        void begun() { if (!over && !(this instanceof Going)) getScreenManager().push(new Going(getCarContext(), map)); }
        @Override public void heard(String what, String json) {
            if (over && (what.equals("closed") || what.equals("offer") || what.equals("ended"))) { Going under = going(); home(); if (under != null) under.heard(what, json); return; }
            if (what.equals("storm")) storm();
            if (what.equals("calm")) calm();
            if (what.equals("step")) begun();
            if (what.equals("say")) toast(json);
            if (what.equals("grave")) grave(json);   // also without a route
        }
        /** A storm: the map shows its area and the car until it is answered. The buttons are in the strip above, as the car may take the message away by itself */
        void storm() {
            if (!(this instanceof Going || this instanceof Look)) {
                Going under = going();
                if (under != null) { home(); under.storm(); return; }
                Look all = new Look(getCarContext(), map);
                getScreenManager().popToRoot(); getScreenManager().push(all); all.storm(); return;
            }
            JSONObject o = now();
            if (o == null) return;
            if (getCarContext().getCarAppApiLevel() >= 5) {
                Alert.Builder a = new Alert.Builder(4, CarText.create(o.optString("title")), 600000).setSubtitle(CarText.create(o.optString("text"))).setIcon(icon(R.drawable.danger));
                for (Action b : answers(o)) a.addAction(b);
                getCarContext().getCarService(AppManager.class).showAlert(a.build());
                android.util.Log.i("RoadAhead", "alert " + o.optString("title"));
            } else toast(o.optString("title") + ": " + o.optString("text"));
            invalidate();
        }
        void calm() { if (getCarContext().getCarAppApiLevel() >= 5) getCarContext().getCarService(AppManager.class).dismissAlert(4); invalidate(); }
        JSONObject now() { try { return map.storm == null ? null : new JSONObject(map.storm); } catch (JSONException none) { return null; } }
        private Action[] answers(JSONObject o) { return o.optBoolean("way") ? new Action[] { answer("Way around", "around"), answer("Keep going", "keep") } : new Action[] { answer("OK", "ok") }; }
        private Action answer(String name, String what) { return new Action.Builder().setTitle(name).setOnClickListener(() -> { map.storm = null; map.run("window.car?.storm('" + what + "')"); invalidate(); }).build(); }
        /** The strip while a storm waits, or null */
        ActionStrip waiting() {
            JSONObject o = now();
            if (o == null) return null;
            ActionStrip.Builder b = new ActionStrip.Builder();
            for (Action a : answers(o)) b.addAction(a);
            return b.build();
        }
        /** A warning of a tornado, a severe storm or a flash flood: large, over what is there */
        void grave(String json) {
            String title, text;
            try { JSONObject o = new JSONObject(json); title = o.getString("title"); text = o.optString("text"); } catch (JSONException none) { return; }
            if (getCarContext().getCarAppApiLevel() >= 5) {
                getCarContext().getCarService(AppManager.class).showAlert(new Alert.Builder(2, CarText.create(title), 20000).setSubtitle(CarText.create(text)).setIcon(icon(R.drawable.danger))
                    .addAction(new Action.Builder().setTitle("OK").setOnClickListener(() -> { }).build()).build());
                android.util.Log.i("RoadAhead", "alert " + title);
            } else toast(title + ": " + text);
        }
        /** From any list to the map alone */
        Action toMap() { return new Action.Builder().setTitle("Map").setOnClickListener(() -> { if (over) { home(); return; } getScreenManager().popToRoot(); getScreenManager().push(new Look(getCarContext(), map)); }).build(); }
        /** Places, drives and folders as rows. What the car has no room for comes after one more tap */
        ItemList rows(String name, JSONArray all, boolean more, String none) {
            ItemList.Builder l = new ItemList.Builder().setNoItemsMessage(none);
            int fit = Math.max(2, room()), n = all.length() <= fit ? all.length() : more ? fit - 1 : fit;
            for (int i = 0; i < n; i++) {
                JSONObject o = all.optJSONObject(i);
                if (o == null) continue;
                String title = o.optString("name").isEmpty() ? "Drive" : o.optString("name"), text = o.optString("more");
                JSONArray in = o.optJSONArray("in");
                Row.Builder r = new Row.Builder().setTitle(title).setBrowsable(true).setOnClickListener(() -> getScreenManager().push(in != null ? new Box(getCarContext(), map, title, in, true) : to(title, o)));
                if (in == null && quick()) r.setBrowsable(false).setOnClickListener(() -> { home(); map.run("window.car?.stop(" + o + ")"); });
                if (in != null) r.setImage(icon(R.drawable.folder));
                if (!text.isEmpty()) r.addText(text);
                l.addItem(r.build());
            }
            if (n < all.length() && more) {
                JSONArray rest = new JSONArray();
                for (int i = n; i < all.length(); i++) rest.put(all.opt(i));
                l.addItem(new Row.Builder().setTitle("More").addText(rest.length() + " more").setBrowsable(true).setOnClickListener(() -> getScreenManager().push(new Box(getCarContext(), map, name, rest, false))).build());
            }
            return l.build();
        }
        /** Whether a place becomes a stop as soon as it is picked */
        boolean quick() { return false; }
        /** A place was picked: its routes, or during a drive what to do with it */
        Screen to(String title, JSONObject o) { return over ? new Choice(getCarContext(), map, title, o) : new Routes(getCarContext(), map, title, open(o)); }
        /** Asks for the routes of a saved drive, or for those to a place */
        static String open(JSONObject p) { return p.has("saved") ? "window.car?.saved(" + JSONObject.quote(p.optString("saved")) + ")" : "window.car?.go(" + p + ")"; }
        /** The way the map lies, and which map it is: among the buttons beside the map, with a route and without */
        Action lying(String look) { return new Action.Builder().setIcon(icon(look.equals("north") ? R.drawable.look_north : look.equals("ahead") ? R.drawable.look_ahead : R.drawable.look_tilt)).setOnClickListener(() -> map.run("window.car?.look()")).build(); }
        Action layers() { return new Action.Builder().setIcon(icon(R.drawable.layers)).setOnClickListener(() -> getScreenManager().push(new Bases(getCarContext(), map))).build(); }
        CarIcon kindOf(String kind) { return icon(kind.equals("gas") ? R.drawable.gas : kind.equals("charge") ? R.drawable.charge : kind.equals("food") ? R.drawable.food : kind.equals("store") ? R.drawable.store : R.drawable.bed); }
        static JSONArray list(String json) { try { return new JSONArray(json); } catch (JSONException none) { return new JSONArray(); } }
    }

    static final class Home extends Base {
        private JSONArray drives;
        Home(CarContext c, CarMap map) { super(c, map); map.run("window.car?.list()"); }
        @Override public void onStart(@NonNull LifecycleOwner me) { map.run("window.car?.list()"); }
        @Override public void heard(String what, String json) {
            super.heard(what, json);
            if (what.equals("ready")) map.run("window.car?.list()");   // asked before the page was there
            if (what.equals("drives")) { drives = list(json); invalidate(); }
        }
        @NonNull @Override public Template onGetTemplate() {
            ListTemplate.Builder t = new ListTemplate.Builder().setTitle("Road Ahead").setHeaderAction(Action.APP_ICON)
                .setActionStrip(new ActionStrip.Builder().addAction(new Action.Builder().setIcon(icon(R.drawable.search)).setOnClickListener(() -> getScreenManager().push(new Find(getCarContext(), map))).build()).addAction(toMap()).build());
            if (drives == null) return t.setLoading(true).build();
            return t.setSingleList(rows("Road Ahead", drives, true, "Search for a place. Places and drives saved on your phone also show here.")).build();
        }
    }

    /** What is in a folder, or the rest of a long list */
    static final class Box extends Base {
        private final String name;
        private final JSONArray in;
        private final boolean more;
        Box(CarContext c, CarMap map, String name, JSONArray in, boolean more) { super(c, map); this.name = name; this.in = in; this.more = more; }
        @NonNull @Override public Template onGetTemplate() {
            return new ListTemplate.Builder().setTitle(name).setHeaderAction(Action.BACK).setActionStrip(new ActionStrip.Builder().addAction(toMap()).build()).setSingleList(rows(name, in, more, "This folder is empty.")).build();
        }
    }

    /** The map without a route */
    static final class Look extends Base {
        private String look = "tilt";
        Look(CarContext c, CarMap map) { super(c, map); }
        @Override public void onStart(@NonNull LifecycleOwner me) { map.run("window.car?.map(true)"); }
        @Override public void onStop(@NonNull LifecycleOwner me) { map.run("window.car?.map(false)"); }
        @Override public void heard(String what, String json) { super.heard(what, json); if (what.equals("ready")) map.run("window.car?.map(true)"); if (what.equals("view")) { look = json; invalidate(); } }
        @NonNull @Override public Template onGetTemplate() {
            ActionStrip storm = waiting();
            return new NavigationTemplate.Builder().setActionStrip(storm != null ? storm : new ActionStrip.Builder()
                    .addAction(new Action.Builder().setIcon(icon(R.drawable.search)).setOnClickListener(() -> { getScreenManager().popToRoot(); getScreenManager().push(new Find(getCarContext(), map)); }).build())
                    .addAction(new Action.Builder().setTitle("Saved").setOnClickListener(() -> getScreenManager().popToRoot()).build()).build())
                .setMapActionStrip(new ActionStrip.Builder().addAction(Action.PAN)
                    .addAction(new Action.Builder().setIcon(icon(R.drawable.center)).setOnClickListener(() -> map.run("window.car?.center()")).build()).addAction(lying(look)).addAction(layers()).build()).build();
        }
    }

    /** Which map lies under the roads. Without a signal it says that the downloaded one shows */
    static final class Bases extends Base {
        private JSONObject now;
        Bases(CarContext c, CarMap map) { super(c, map); }
        @Override public void onStart(@NonNull LifecycleOwner me) { map.run("window.car?.bases(true)"); }
        @Override public void onStop(@NonNull LifecycleOwner me) { map.run("window.car?.bases(false)"); }
        @Override public void heard(String what, String json) {
            if (what.equals("base")) { try { now = new JSONObject(json); } catch (JSONException none) { return; } invalidate(); return; }
            super.heard(what, json);
        }
        @NonNull @Override public Template onGetTemplate() {
            ListTemplate.Builder t = new ListTemplate.Builder().setTitle("Base map").setHeaderAction(Action.BACK);
            if (now == null) return t.setLoading(true).build();
            boolean photo = now.optBoolean("photo"), off = now.optBoolean("off");
            String signal = now.optBoolean("weak") ? "Weak signal" : "No signal";
            Row.Builder plain = new Row.Builder().setTitle("Standard").setImage(icon(R.drawable.map)), aerial = new Row.Builder().setTitle("Satellite").setImage(icon(R.drawable.satellite));
            if (off) plain.addText(signal + (now.optBoolean("kept") ? ": showing downloaded maps" : ", and no downloaded map here"));
            if (off) aerial.addText(photo ? "Returns when the signal is good" : "Needs a good signal");
            return t.setSingleList(new ItemList.Builder().addItem(plain.build()).addItem(aerial.build()).setSelectedIndex(photo ? 1 : 0).setOnSelectedListener(i -> map.run("window.car?.base(" + (i == 1) + ")")).build()).build();
        }
    }

    /** During a drive: the place as a stop on the way, or in the place of the route */
    static final class Choice extends Base {
        private final String name;
        private final JSONObject place;
        Choice(CarContext c, CarMap map, String name, JSONObject place) { super(c, map); this.name = name; this.place = place; }
        private Row row(String title, String text, String call) { return new Row.Builder().setTitle(title).addText(text).setOnClickListener(() -> { home(); map.run("window.car?." + call + "(" + place + ")"); }).build(); }
        @NonNull @Override public Template onGetTemplate() {
            ItemList.Builder l = new ItemList.Builder();
            if (!place.has("saved")) l.addItem(row("Add stop", "Keeps your destination", "stop"));
            l.addItem(row(place.has("saved") ? "Start this drive instead" : "Go there instead", "Replaces the current route", "instead"));
            return new ListTemplate.Builder().setTitle(name).setHeaderAction(Action.BACK).setSingleList(l.build()).build();
        }
    }

    /** The closest gas stations, places to eat, grocery stores or hotels */
    static final class Near extends Base {
        private final String name;
        private final boolean quick;
        private JSONArray all;
        private String problem = "";
        Near(CarContext c, CarMap map, String name, String kind, boolean quick) { super(c, map); this.name = name; this.quick = quick; map.run("window.car?.near(" + JSONObject.quote(kind) + ")"); }
        @Override public void heard(String what, String json) {
            super.heard(what, json);
            if (what.equals("near")) { all = list(json); problem = ""; invalidate(); }
            if (what.equals("nothing")) { all = new JSONArray(); problem = json; invalidate(); }
        }
        @Override boolean quick() { return quick; }
        @NonNull @Override public Template onGetTemplate() {
            ListTemplate.Builder t = new ListTemplate.Builder().setTitle(name).setHeaderAction(Action.BACK).setActionStrip(new ActionStrip.Builder().addAction(toMap()).build());
            return all == null ? t.setLoading(true).build() : t.setSingleList(rows(name, all, false, problem.isEmpty() ? "Nothing was found." : problem)).build();
        }
    }

    /** During a drive: what to stop for. What is picked in the lists of the first rows is added at once */
    static final class Stops extends Base {
        private JSONArray found;
        Stops(CarContext c, CarMap map) { super(c, map); map.run("window.car?.search(\"\")"); }
        @Override public void heard(String what, String json) { super.heard(what, json); if (what.equals("found")) { found = list(json); invalidate(); } }
        /** In the place of this one: the car allows only a few screens on top of each other */
        private void instead(Screen next) { getScreenManager().pop(); getScreenManager().push(next); }
        @NonNull @Override public Template onGetTemplate() {
            ListTemplate.Builder t = new ListTemplate.Builder().setTitle("Add stop").setHeaderAction(Action.BACK).setActionStrip(new ActionStrip.Builder().addAction(toMap()).build());
            if (found == null) return t.setLoading(true).build();
            ItemList.Builder l = new ItemList.Builder();
            int left = Math.max(2, room()) - 1;
            for (int i = 0; i < found.length() && left > 0; i++) {
                JSONObject p = found.optJSONObject(i);
                String kind = p == null ? "" : p.optString("kind"), name = p == null ? "" : p.optString("name");
                JSONArray in = p == null ? null : p.optJSONArray("in");
                if (!kind.isEmpty()) l.addItem(new Row.Builder().setTitle(name).setImage(kindOf(kind)).setBrowsable(true).setOnClickListener(() -> getScreenManager().push(new Near(getCarContext(), map, name, kind, true))).build());
                else if (in != null) l.addItem(new Row.Builder().setTitle(name).addText(p.optString("more")).setImage(icon(R.drawable.folder)).setBrowsable(true).setOnClickListener(() -> instead(new Box(getCarContext(), map, name, in, true))).build());
                else continue;
                left--;
            }
            l.addItem(new Row.Builder().setTitle("Search").setImage(icon(R.drawable.search)).setBrowsable(true).setOnClickListener(() -> instead(new Find(getCarContext(), map))).build());
            return t.setSingleList(l.build()).build();
        }
    }

    static final class Find extends Base {
        private JSONArray found = new JSONArray();
        private boolean busy;
        Find(CarContext c, CarMap map) { super(c, map); map.run("window.car?.search(\"\")"); }   // the saved drives and the last places, without typing
        @Override public void heard(String what, String json) {
            super.heard(what, json);
            if (what.equals("found")) { found = list(json); busy = false; invalidate(); }
        }
        private void ask(String text) { if (!text.trim().isEmpty() && text.trim().length() < 3) return; map.run("window.car?.search(" + JSONObject.quote(text.trim()) + ")"); }
        @NonNull @Override public Template onGetTemplate() {
            ItemList.Builder l = new ItemList.Builder().setNoItemsMessage("Say or type a place or a saved drive.");
            for (int i = 0; i < Math.min(room(), found.length()); i++) {
                JSONObject p = found.optJSONObject(i);
                if (p == null) continue;
                String kind = p.optString("kind");
                JSONArray in = p.optJSONArray("in");
                if (in != null) {   // what is saved: on the first screen anyway, and during a drive in the place of this one. The car allows only a few screens on top of each other
                    l.addItem(new Row.Builder().setTitle(p.optString("name")).addText(p.optString("more")).setImage(icon(R.drawable.folder)).setBrowsable(true).setOnClickListener(() -> { if (!over) { getScreenManager().popToRoot(); return; } Box saved = new Box(getCarContext(), map, p.optString("name"), in, true); getScreenManager().pop(); getScreenManager().push(saved); }).build());
                    continue;
                }
                if (!kind.isEmpty()) { l.addItem(new Row.Builder().setTitle(p.optString("name")).setImage(kindOf(kind)).setBrowsable(true).setOnClickListener(() -> getScreenManager().push(new Near(getCarContext(), map, p.optString("name"), kind, false))).build()); continue; }
                Row.Builder r = new Row.Builder().setTitle(p.optString("name", "Place")).setBrowsable(true).setOnClickListener(() -> getScreenManager().push(to(p.optString("name", "Place"), p)));
                if (!p.optString("more").isEmpty()) r.addText(p.optString("more"));
                l.addItem(r.build());
            }
            SearchTemplate.Builder t = new SearchTemplate.Builder(new SearchTemplate.SearchCallback() {
                @Override public void onSearchTextChanged(@NonNull String text) { ask(text); }
                @Override public void onSearchSubmitted(@NonNull String text) { ask(text); if (text.trim().length() > 2) { busy = true; invalidate(); } }
            }).setHeaderAction(Action.BACK).setActionStrip(new ActionStrip.Builder().addAction(toMap()).build()).setSearchHint("Where to?").setShowKeyboardByDefault(false);   // the keyboard would lie over the list and the ways out of it
            return busy ? t.setLoading(true).build() : t.setItemList(l.build()).build();
        }
    }

    /** The routes to a place, each with what is hard on it */
    static final class Routes extends Base {
        private final String name;
        private JSONArray routes;
        private String problem = "";
        Routes(CarContext c, CarMap map, String name, String ask) { super(c, map); this.name = name; map.run(ask); }
        @Override public void heard(String what, String json) {
            super.heard(what, json);
            if (what.equals("routes")) { routes = list(json); problem = ""; invalidate(); }
            if (what.equals("problem")) { routes = new JSONArray(); problem = json; invalidate(); }
        }
        @NonNull @Override public Template onGetTemplate() {
            ListTemplate.Builder t = new ListTemplate.Builder().setTitle(name).setHeaderAction(Action.BACK);
            if (routes == null) return t.setLoading(true).build();
            ItemList.Builder l = new ItemList.Builder().setNoItemsMessage(problem.isEmpty() ? "No route was found." : problem);
            for (int i = 0; i < Math.min(room(), routes.length()); i++) {
                JSONObject r = routes.optJSONObject(i);
                if (r == null) continue;
                int k = i;
                l.addItem(new Row.Builder().setTitle(r.optString("title", "Route")).addText(r.optString("text", " ")).addText(r.optString("more", " ")).setOnClickListener(() -> map.run("window.car?.start(" + k + ")")).build());
            }
            return t.setSingleList(l.build()).build();
        }
        @Override void begun() { getScreenManager().popToRoot(); getScreenManager().push(new Going(getCarContext(), map)); }
    }

    static final class Going extends Base {
        private JSONObject step;
        private String offer;   // the last way around that was found
        Going(CarContext c, CarMap map) { super(c, map); setMarker("going"); read(map.step); }
        @Override public void onStart(@NonNull LifecycleOwner me) { if (map.step != null) read(map.step); }   // back from another screen
        private void read(String json) { try { step = json == null ? null : new JSONObject(json); } catch (JSONException none) { step = null; } }
        @Override public void heard(String what, String json) {
            switch (what) {
                case "step": read(json); invalidate(); break;
                case "ended": getScreenManager().popToRoot(); break;
                case "say": toast(json); break;
                case "closed": closed(json); break;
                case "offer": offer(json); break;
                case "grave": grave(json); break;
                case "storm": storm(); break;
                case "calm": calm(); break;
                default:
            }
        }
        /** A closed road ahead: what to do is asked on the screen, and stays in the strip above */
        private void closed(String text) {
            if (getCarContext().getCarAppApiLevel() >= 5) {
                getCarContext().getCarService(AppManager.class).showAlert(new Alert.Builder(1, CarText.create("Road closed ahead"), 20000).setSubtitle(CarText.create(text)).setIcon(icon(R.drawable.closed))
                    .addAction(new Action.Builder().setTitle("Way around").setOnClickListener(() -> map.run("window.car?.around()")).build())
                    .addAction(new Action.Builder().setTitle("Keep going").setOnClickListener(() -> map.run("window.car?.keep()")).build()).build());
            } else toast("Road closed ahead: " + text);
            invalidate();
        }
        /** Another way around something serious: how much longer it takes and what it avoids. It stays in the strip until it is answered or passed */
        private void offer(String json) {
            try {
                JSONObject o = new JSONObject(json); offer = json;
                if (getCarContext().getCarAppApiLevel() >= 5) {
                    getCarContext().getCarService(AppManager.class).showAlert(new Alert.Builder(3, CarText.create(o.optString("title")), 30000).setSubtitle(CarText.create(o.optString("text"))).setIcon(icon(R.drawable.turn_right))
                        .addAction(new Action.Builder().setTitle("Take it").setOnClickListener(() -> map.run("window.car?.accept()")).build())
                        .addAction(new Action.Builder().setTitle("Keep going").setOnClickListener(() -> map.run("window.car?.refuse()")).build()).build());
                } else toast(o.optString("title") + ". " + o.optString("text"));
            } catch (JSONException none) { offer = null; }
            invalidate();
        }
        /** The button for it, by what the page says is possible now; null if nothing is */
        private Action way() {
            String now = step == null ? "" : step.optString("way");
            switch (now) {
                case "closed": return button("Way around", () -> map.run("window.car?.around()"));
                case "seek": return button("Way around", () -> map.run("window.car?.seek()"));
                case "offer": return getCarContext().getCarAppApiLevel() >= 5 && offer != null ? button("Way around", () -> offer(offer)) : button("Take it", () -> map.run("window.car?.accept()"));
                case "again": return button("Way around", () -> map.run("window.car?.again()"));
                case "back": return button("Original", () -> map.run("window.car?.original()"));
                default: return null;
            }
        }
        private static Action button(String name, Runnable what) { return new Action.Builder().setTitle(name).setOnClickListener(what::run).build(); }
        private static Distance far(double m, boolean km) {
            if (km) return m < 950 ? Distance.create(Math.round(m / 10) * 10, Distance.UNIT_METERS) : Distance.create(m / 1000, m < 9950 ? Distance.UNIT_KILOMETERS_P1 : Distance.UNIT_KILOMETERS);
            double feet = m * 3.28084;
            return feet < 950 ? Distance.create(Math.round(feet / 50) * 50, Distance.UNIT_FEET) : Distance.create(m / 1609.344, m / 1609.344 < 9.95 ? Distance.UNIT_MILES_P1 : Distance.UNIT_MILES);
        }
        /** The kinds of turn of the route server as those of the car, and their arrows */
        private Maneuver turn(int type) {
            int m, i;
            switch (type) {
                case 1: case 2: case 3: m = Maneuver.TYPE_DEPART; i = R.drawable.turn_up; break;
                case 4: case 5: case 6: m = Maneuver.TYPE_DESTINATION; i = R.drawable.turn_end; break;
                case 9: m = Maneuver.TYPE_TURN_SLIGHT_RIGHT; i = R.drawable.turn_soft_right; break;
                case 10: m = Maneuver.TYPE_TURN_NORMAL_RIGHT; i = R.drawable.turn_right; break;
                case 11: m = Maneuver.TYPE_TURN_SHARP_RIGHT; i = R.drawable.turn_sharp_right; break;
                case 12: m = Maneuver.TYPE_U_TURN_RIGHT; i = R.drawable.turn_u_right; break;
                case 13: m = Maneuver.TYPE_U_TURN_LEFT; i = R.drawable.turn_u_left; break;
                case 14: m = Maneuver.TYPE_TURN_SHARP_LEFT; i = R.drawable.turn_sharp_left; break;
                case 15: m = Maneuver.TYPE_TURN_NORMAL_LEFT; i = R.drawable.turn_left; break;
                case 16: m = Maneuver.TYPE_TURN_SLIGHT_LEFT; i = R.drawable.turn_soft_left; break;
                case 18: m = Maneuver.TYPE_ON_RAMP_NORMAL_RIGHT; i = R.drawable.turn_ramp_right; break;
                case 19: m = Maneuver.TYPE_ON_RAMP_NORMAL_LEFT; i = R.drawable.turn_ramp_left; break;
                case 20: m = Maneuver.TYPE_OFF_RAMP_SLIGHT_RIGHT; i = R.drawable.turn_ramp_right; break;
                case 21: m = Maneuver.TYPE_OFF_RAMP_SLIGHT_LEFT; i = R.drawable.turn_ramp_left; break;
                case 23: m = Maneuver.TYPE_KEEP_RIGHT; i = R.drawable.turn_soft_right; break;
                case 24: m = Maneuver.TYPE_KEEP_LEFT; i = R.drawable.turn_soft_left; break;
                case 25: case 37: case 38: m = Maneuver.TYPE_MERGE_SIDE_UNSPECIFIED; i = R.drawable.turn_join; break;
                case 26: m = Maneuver.TYPE_ROUNDABOUT_ENTER_CCW; i = R.drawable.turn_ring; break;
                case 27: m = Maneuver.TYPE_ROUNDABOUT_EXIT_CCW; i = R.drawable.turn_ring; break;
                case 28: m = Maneuver.TYPE_FERRY_BOAT; i = R.drawable.turn_up; break;
                default: m = Maneuver.TYPE_STRAIGHT; i = R.drawable.turn_up;
            }
            return new Maneuver.Builder(m).setIcon(icon(i)).build();
        }
        @NonNull @Override public Template onGetTemplate() {
            boolean voice = step == null || step.optBoolean("voice", true);
            String look = step == null ? "tilt" : step.optString("look", "tilt");   // how the map lies
            ActionStrip.Builder top = new ActionStrip.Builder();
            Action way = way();
            top.addAction(button("Add stop", () -> getScreenManager().push(new Stops(getCarContext(), map))));
            top.addAction(new Action.Builder().setIcon(icon(voice ? R.drawable.voice : R.drawable.mute)).setOnClickListener(() -> map.run("window.car?.voice()")).build());
            if (way != null) top.addAction(way);   // after the others, which stay where they are
            top.addAction(new Action.Builder().setTitle("End").setOnClickListener(() -> { map.run("window.car?.end()"); getScreenManager().popToRoot(); }).build());
            NavigationTemplate.Builder t = new NavigationTemplate.Builder().setBackgroundColor(TEAL).setActionStrip(waiting() != null ? waiting() : top.build()).setMapActionStrip(new ActionStrip.Builder().addAction(Action.PAN)
                .addAction(new Action.Builder().setIcon(icon(R.drawable.center)).setOnClickListener(() -> map.run("window.car?.center()")).build())
                .addAction(lying(look)).addAction(layers()).build());
            if (step == null) return t.setNavigationInfo(new RoutingInfo.Builder().setLoading(true).build()).build();
            boolean km = step.optBoolean("km");
            String note = step.optString("note");
            if (step.optBoolean("done")) return t.setNavigationInfo(new MessageInfo.Builder("Arrived").setText(step.optString("road", "")).build()).build();
            if (step.optBoolean("off")) t.setNavigationInfo(new MessageInfo.Builder(step.optString("text", "Finding a new route")).build());
            else {
                String text = step.optString("text", "Continue");
                Step.Builder s = new Step.Builder(text).setManeuver(turn(step.optInt("type")));
                if (!step.optString("road").isEmpty()) s.setRoad(step.optString("road"));
                RoutingInfo.Builder r = new RoutingInfo.Builder().setCurrentStep(s.build(), far(Math.max(0, step.optDouble("left", 0)), km));
                JSONObject then = step.optJSONObject("then");
                if (then != null) r.setNextStep(new Step.Builder(then.optString("text", "Continue")).setManeuver(turn(then.optInt("type"))).build());
                t.setNavigationInfo(r.build());
            }
            long rest = Math.max(0, step.optLong("rest"));
            TravelEstimate.Builder e = new TravelEstimate.Builder(far(Math.max(0, step.optDouble("togo", 0)), km), DateTimeWithZone.create(System.currentTimeMillis() + rest * 1000, TimeZone.getDefault())).setRemainingTimeSeconds(rest);
            if (!note.isEmpty() && getCarContext().getCarAppApiLevel() >= 5) e.setTripText(CarText.create(note));   // what is next on the road
            return t.setDestinationTravelEstimate(e.build()).build();
        }
    }
}
