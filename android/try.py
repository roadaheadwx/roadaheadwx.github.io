"""Tries the app on a running emulator: try.py <debug.apk> <picture folder> offline|car. offline: downloads Idaho, plans and drives without a connection. car: plays the car (trial/CarTrial.java)"""
import json, pathlib, re, subprocess, sys, time, urllib.request
import websocket

def failed(kind, e, where):
    sys.__excepthook__(kind, e, where); print("CRASH", adb("logcat", "-d", "-b", "crash")[:3000])
sys.excepthook = failed

APP = "io.github.roadaheadwx.roadahead"
out = pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True)
def adb(*a, raw=False):
    r = subprocess.run(["adb", *a], capture_output=True, timeout=120)
    return r.stdout if raw else r.stdout.decode(errors="replace")
def shell(c): return adb("shell", c)
n = 0
def look(name):
    global n; n += 1
    (out / f"{n:02d}-{name}.png").write_bytes(adb("exec-out", "screencap", "-p", raw=True))
def page(js, car=False):
    pid = shell(f"pidof {APP}").strip()
    adb("forward", "tcp:9333", f"localabstract:webview_devtools_remote_{pid}")
    all = [t for t in json.load(urllib.request.urlopen("http://localhost:9333/json", timeout=20)) if t["type"] == "page"]
    t = ([t for t in all if ("#car" in t["url"]) == car] or [None])[0]
    if not t: raise RuntimeError(f"no such page among {[(t['url'], t.get('description')) for t in all]}")
    ws = websocket.create_connection(t["webSocketDebuggerUrl"], suppress_origin=True, timeout=90)
    ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": js, "awaitPromise": True, "returnByValue": True, "userGesture": True}}))
    while True:
        m = json.loads(ws.recv())
        if m.get("id") == 1: ws.close(); return m.get("error") if "result" not in m else m["result"]["result"].get("value", m["result"].get("exceptionDetails"))
bad = []
def check(what, ok, more=""):
    print("ok  " if ok else "BAD ", what, more, flush=True)
    if not ok: bad.append(what)
def until(js, seconds, every=2, car=False):
    end = time.time() + seconds
    while True:
        try: got = page(js, car)
        except Exception as e: got = repr(e)
        if got is True or time.time() > end:
            if got is not True: print("     last:", str(got)[:600])
            return got is True
        time.sleep(every)
def at(lon, lat): adb("emu", "geo", "fix", str(lon), str(lat))
def front(): m = re.search(r"mCurrentFocus=(.*)", shell("dumpsys window")); return m.group(1) if m else ""
def log(tag): return adb("logcat", "-d", "-s", f"{tag}:*", "AndroidRuntime:E")
def said(what, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if re.search(what, log("CarTrial")): return True
        time.sleep(2)
    return False

print(adb("install", "-r", sys.argv[1])); shell("input keyevent 82")
for p in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "POST_NOTIFICATIONS"): shell(f"pm grant {APP} android.permission.{p}")
at(-116.2023, 43.6150); shell(f"am start -W -n {APP}/.Main")
check("the page is open", until("!!window.planner&&!!window.regions&&!!window.ahead?.map", 60), front()); time.sleep(8); look("start")
check("it is the app's page", page("regions.can") is True)
check("the car's part keeps out of the phone", page("!window.car&&!document.body.classList.contains('car')") is True)

def drive():
    page("ahead.kept.agreed=true;guide.start(planner.drive,false)"); time.sleep(4)
    way = json.loads(page("JSON.stringify([...Array(12)].map((_,i)=>{const s=drive.spot(planner.drive.routes[0],60+i*120);return [s.lon,s.lat]}))"))
    for lon, lat in way: at(lon, lat); time.sleep(1.2)
    return way

if sys.argv[3] == "offline":
    # Idaho is downloaded, then the connection goes
    page("RoadAheadApp.cellAreas(true);regions.open()"); check("the list of regions is there", until("document.querySelectorAll('#areas li').length>3", 40), str(page("document.querySelectorAll('#areas li').length"))); look("regions")
    page("[...document.querySelectorAll('#areas li')].find(l=>/Idaho/.test(l.textContent)).querySelector('button').click()"); time.sleep(3); look("loading")
    got = until("!!JSON.parse(RoadAheadApp.areas()).have.ID", 420, 5); check("Idaho is downloaded and checked", got, str(page("RoadAheadApp.areas()"))); time.sleep(3); look("downloaded")
    time.sleep(15); page("document.getElementById('areas').close()")
    shell("cmd connectivity airplane-mode enable"); time.sleep(6); check("there is no connection", page("fetch('https://www.example.com/',{mode:'no-cors'}).then(()=>false,()=>true)") is True)
    page("ahead.map.jumpTo({center:[-111.785,43.826],zoom:13}),1"); time.sleep(8); look("map-offline")   # a place that was never looked at
    check("the map is drawn from the download", until("ahead.map.queryRenderedFeatures().length>20", 30), str(page("ahead.map.queryRenderedFeatures().length")))
    began = time.time(); page("(planner.drive={...planner.blank(),places:[{name:'Boise',lat:43.6150,lon:-116.2023},{name:'Salmon',lat:45.1757,lon:-113.8959}]},planner.show(),planner.find(),1)")
    check("a route is found without a connection", until("!!planner.drive.routes[0]?.local", 90, 1), f"{time.time() - began:.0f} s " + str(page("JSON.stringify([planner.problem,planner.drive.routes.map(r=>[r.title,Math.round(r.length/1609),Math.round(r.time/60)])])"))); time.sleep(6); look("route-offline")
    WAYS = "ahead.map.queryRenderedFeatures({layers:['ways']}).length>0"
    check("the route is on the map", until(WAYS, 20), str(page("JSON.stringify((m=>{const s=m.getSource('ways');return {src:!!s,layer:!!m.getLayer('ways'),loaded:s&&m.isSourceLoaded('ways'),n:s?._data?.geojson?.features?.length,busy:s?._isUpdatingWorker,wait:!!s?._pendingWorkerUpdate?.data,keys:s&&Object.keys(s).filter(k=>/pend|updat|abort/i.test(k)),styled:m.isStyleLoaded(),z:m.getZoom(),tiles:m.areTilesLoaded()}})(ahead.map))")) + adb("logcat", "-d", "-s", "chromium:*")[-1500:])
    print("memory:", re.search(r"TOTAL PSS:\s+(\d+)", shell(f"dumpsys meminfo {APP}")))

    # The drive, still without a connection
    drive(); look("driving"); print("route line while driving:", page(WAYS)); check("the directions follow", "Drive" in shell(f"dumpsys activity services {APP}") and page("!!guide.on&&!!document.querySelector('#guide')?.textContent") is True, str(page("document.querySelector('#guide')?.innerText?.slice(0,120)")))
    page("guide.stop(true)"); time.sleep(2); check("the service has ended", "ServiceRecord" not in shell(f"dumpsys activity services {APP}/.Drive"))
    page("RoadAheadApp.dropArea('ID')"); time.sleep(2); check("a region can be deleted", page("!JSON.parse(RoadAheadApp.areas()).have.ID") is True)
else:
    # A drive on the phone, then the car takes it over
    page("(planner.drive={...planner.blank(),places:[{name:'Boise',lat:43.6150,lon:-116.2023},{name:'Salmon',lat:45.1757,lon:-113.8959}]},planner.show(),planner.find(),1)"); check("a route is found", until("!!planner.drive.routes[0]", 60))
    way = drive()
    adb("logcat", "-c"); shell(f"am start -W -n {APP}/.CarTrial"); time.sleep(12); look("car-handed")
    check("the drive goes on in the car", until("!!guide.on", 30, car=True) and page("!guide.on") is True, adb("logcat", "-d", "-s", "CarTrial:*", "chromium:*", "RoadAhead:*")[-3000:])
    for lon, lat in way[-4:]: at(lon, lat); time.sleep(1.5)
    time.sleep(3); look("car-driving"); check("the car shows the directions", said(r"Going: .+ in .+rest \d+ s", 20), log("CarTrial")[-400:])
    print("sizes:", page("JSON.stringify([innerWidth,innerHeight,car.pad,document.getElementById('credit').getBoundingClientRect(),getComputedStyle(document.getElementById('credit')).cssText.slice(0,80),matchMedia('(prefers-color-scheme:dark)').matches,ahead.map.queryRenderedFeatures({layers:['ways']}).length])", True))
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press dark"); time.sleep(3); check("it goes on with another app in front", page("!!guide.on", True) is True)
    page("car.end()", True); time.sleep(3); check("End goes back to the list", said(r"Home: ", 10))

    # A new drive from the car
    adb("logcat", "-c"); at(-116.2023, 43.6150); shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press find --es text McCall"); check("the car finds places", said(r"Find: .*McCall", 25), log("CarTrial")[-600:])
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press 0"); check("the car lists the routes", said(r"Routes: .* \| .*mi", 45), log("CarTrial")[-500:])
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press 0"); time.sleep(4); at(-116.2024, 43.6151); check("a drive starts in the car", until("!!guide.on", 20, car=True)); look("car-new")
    page("RoadAheadApp.told('closed','US 95 at the test')", True); time.sleep(5); check("a closed road ahead is asked about", said(r"Going: ", 10) and page("!!guide.on", True) is True and APP not in adb("logcat", "-d", "-b", "crash"))
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press leave"); time.sleep(8); look("back-on-phone")
    check("leaving the car gives the drive back to the phone", until("!!guide.on", 20), str(page("document.querySelector('#guide')?.innerText?.slice(0,100)")))
    page("guide.stop(true)"); time.sleep(2); check("the service has ended", "ServiceRecord" not in shell(f"dumpsys activity services {APP}/.Drive"))
crash = adb("logcat", "-d", "-b", "crash"); check("nothing crashed", APP not in crash and "BROKEN" not in log("CarTrial"), "\n".join(l.split("AndroidRuntime:")[-1].strip() for l in crash.splitlines() if "Caused" in l or "Exception" in l or "roadahead" in l)[:4000] + "\n".join(l for l in log("CarTrial").splitlines() if "BROKEN" in l)[:800])
if bad: sys.exit("Bad: " + ", ".join(bad))
