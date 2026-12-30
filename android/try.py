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
    all = [t for t in json.load(urllib.request.urlopen("http://localhost:9333/json", timeout=20)) if t["type"] == "page" and "check.html" not in t["url"]]
    t = ([t for t in all if ("#car" in t["url"]) == car] or [None])[0]
    if not t: raise RuntimeError(f"no such page among {[(t['url'], t.get('description')) for t in all]}")
    ws = websocket.create_connection(t["webSocketDebuggerUrl"], suppress_origin=True, timeout=90)
    ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": js, "awaitPromise": True, "returnByValue": True, "userGesture": True}}))
    while True:
        m = json.loads(ws.recv())
        if m.get("id") == 1: ws.close(); return m.get("error") if "result" not in m else m["result"]["result"].get("value", m["result"].get("exceptionDetails"))
bad = []
WAYS = "ahead.map.queryRenderedFeatures({layers:['ways']}).length>0"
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
def at(lon, lat, knots=None): adb("emu", "geo", "fix", str(lon), str(lat), *([] if knots is None else ["800", "8", str(knots)]))
def front(): m = re.search(r"mCurrentFocus=(.*)", shell("dumpsys window")); return m.group(1) if m else ""
def log(tag): return adb("logcat", "-d", "-s", f"{tag}:*", "AndroidRuntime:E")
def said(what, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if re.search(what, log("CarTrial")): return True
        time.sleep(2)
    return False

shell("settings put secure immersive_mode_confirmations confirmed")   # Android's own hint about full screen
print(adb("install", "-r", sys.argv[1])); shell("input keyevent 82")
for p in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "POST_NOTIFICATIONS"): shell(f"pm grant {APP} android.permission.{p}")
at(-116.2023, 43.6150); shell(f"am start -W -n {APP}/.Main")
check("the page is open", until("!!window.planner&&!!window.regions&&!!window.ahead?.map", 60), front()); time.sleep(8); look("start")
check("it is the app's page", page("regions.can") is True)
SPOT = "(()=>{const r=document.querySelector('#toggle').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,innerHeight].map(v=>Math.round(v*devicePixelRatio)).join()})()"
def still():   # the handle, once the panel has stopped moving: it grows while the reports load
    was = None
    for _ in range(12):
        now = page(SPOT)
        if now == was: return now
        was = now; time.sleep(1)
    return was
def ended():   # how long it takes is said: a service that stays is a fault
    began = time.time()
    while "ServiceRecord" in shell(f"dumpsys activity services {APP}/.Drive") and time.time() - began < 15: time.sleep(1)
    left = shell(f"dumpsys activity services {APP}/.Drive"); check("the service has ended", "ServiceRecord" not in left, f"{time.time() - began:.0f} s " + (left[:1500] + str(page("guide.on")) if "ServiceRecord" in left else ""))
TOUCHES = """window.T0=Date.now(),window.TT=[],['pointerdown','pointermove','pointerup','pointercancel','click'].forEach(n=>addEventListener(n,e=>TT.push([n.slice(5),Date.now()-T0,Math.round(e.clientY),(e.target.closest?.('[id]')||{}).id,document.getElementById('panel').classList.contains('low')].join(' ')),true)),1"""
def pull(up):   # the panel at the bottom, by its handle; what the page felt is said
    x, y, h = map(int, still().split(",")); page("TT.length=0,T0=Date.now(),1"); shell(f"input swipe {x} {y} {x} {y - h // 5 if up else min(h - 5, y + h // 8)} 300"); time.sleep(2)
    print("     handle", x, y, "then", page(SPOT), page("TT.slice(0,14).join(' | ')")); return page("document.querySelector('#panel').classList.contains('low')")
page(TOUCHES)
check("the panel is pulled up", pull(True) is False); look("panel"); check("and pushed down", pull(False) is True)
check("the car's part keeps out of the phone", page("!window.car&&!document.body.classList.contains('car')") is True)

# The map lies under the status bar, the buttons do not; full screen and back out of it
check("the map goes up under the status bar", page("+RoadAheadApp.room().split(',')[0]>10&&document.querySelector('#map').getBoundingClientRect().top===0") is True, str(page("RoadAheadApp.room()+' '+innerHeight")))
page("theme.change({look:'light'}),document.querySelectorAll('#base button')[1].click(),1"); time.sleep(8); look("satellite")   # whatever the time of day here
check("the title is white over satellite by day", page("getComputedStyle(document.getElementById('head')).color") == "rgb(255, 255, 255)"); page("theme.change({look:'auto'}),document.querySelectorAll('#base button')[0].click(),1"); time.sleep(5)
check("the buttons keep clear of it", page("document.querySelector('.maplibregl-ctrl-top-right').getBoundingClientRect().top>=+RoadAheadApp.room().split(',')[0]") is True)
shell("settings put secure immersive_mode_confirmations confirmed")   # without Android's own hint over the first full screen
tall = page("innerHeight"); page("ahead.bare(true)"); time.sleep(3); look("full"); check("full screen shows only the map", page("getComputedStyle(document.getElementById('panel')).display==='none'") is True and page("innerHeight") >= tall, f"{tall} {page('innerHeight')}")
if "ImmersiveModeConfirmation" in front(): shell("input keyevent 4"); time.sleep(2)   # the hint came all the same: Back closes only it
hint = "ImmersiveModeConfirmation" in front(); shell("input keyevent 4"); time.sleep(3)
if not hint and page("document.body.classList.contains('bare')") is True: print("the hint came late, Back once more:", front()); shell("input keyevent 4"); time.sleep(3)   # the hint can come between the look and the key
check("Back leaves full screen", page("!document.body.classList.contains('bare')&&+RoadAheadApp.room().split(',')[0]>10") is True and APP in front(), front())

def drive():
    page("ahead.kept.agreed=true;guide.start(planner.drive,false)"); time.sleep(4)
    way = json.loads(page("JSON.stringify([...Array(12)].map((_,i)=>{const s=drive.spot(planner.drive.routes[0],60+i*120);return [s.lon,s.lat]}))"))
    for lon, lat in way: at(lon, lat); time.sleep(1.2)
    return way

def roams(car):   # driving on I-84 without a route, through a made-up storm
    page("""(()=>{window.wayWas=alerts.onWay;alerts.onWay=async r=>{r.warnFailed=false;r.warned=[{id:'KBOI.SV.W.0002',title:'Severe Thunderstorm Warning',sort:'warning',level:3,from:null,until:Date.now()+30*6e4,text:'',by:'',at:[0,500,1000,1500],gap:1000,all:[[[[-116.6,43.45],[-116.3,43.45],[-116.3,43.75],[-116.6,43.75],[-116.6,43.45]]]],box:[-116.6,43.45,-116.3,43.75]}]};
      const t0=Date.now(),put=(...a)=>LOOKS.push([((Date.now()-t0)/1000).toFixed(1),...a].join(' ')),far=q=>q.map(v=>v.toFixed(4)).join(),F=follow.follow,G=navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);window.LOOKS=[];let p;Object.defineProperty(window,'roadAheadPlace',{configurable:true,get:()=>p,set:f=>{p=(...a)=>{put('place',a.slice(0,5).join());f(...a)}}});
      navigator.geolocation.getCurrentPosition=(ok,no,o)=>G(q=>{put('asked',far([q.coords.longitude,q.coords.latitude]),q.coords.speed);ok(q)},e=>{put('asked, none',e.code);no?.(e)},o);
      follow.follow=async(at,w,...r)=>{put('road?',far(at),Math.round(w));try{const g=await F(at,w,...r);put('road:',g?g.ref+' '+Math.round(follow.route(g,20).length):'none');return g}catch(e){put('road failed',e.message);throw e}}})()""", car)
    way = json.loads(page("""(async()=>{const l=(await roam.roads(follow.tileOf([-116.4,43.592]))).filter(r=>r.ref==='I-84'&&r.oneway===1).sort((a,b)=>b.line.length-a.line.length)[0],w=drive.bearing(l.line[0],l.line[1]),f=await follow.follow(l.line[0],w,9000,roam.roads,28),r=follow.route(f,28);return JSON.stringify([...Array(100)].map((_,i)=>{const s=drive.spot(r,i*70);return [s.lon,s.lat]}))})()""", car)); adb("logcat", "-c"); began = time.time(); on = False
    for i, (lon, lat) in enumerate(way):
        at(lon, lat, 54); time.sleep(1)
        if not on and i % 3 == 2: on = page("!!roam.on", car) is True
        if on and page("roam.on?.ref", car) == "I-84": break
    check("driving without a route is noticed", on, f"{time.time() - began:.0f} s " + str(page("JSON.stringify([RoadAheadApp.placed(),RoadAheadApp.roams(),document.hidden,ahead.kept.roam])", car)))
    print("     what the page was given:", page("LOOKS.join(' | ')", car)[:3500])
    print("     road:", page("JSON.stringify([roam.on?.ref,roam.on?.r?.length,roam.on?.speed])", car)); check("the road is known", page("roam.on?.ref", car) == "I-84")
    check("a notification says that warnings are on", "Weather warnings are on" in shell("dumpsys notification --noredact"))
    return way[i:]
def saving():   # a drive with a pulled line is saved at once, also while a forecast does not come
    said = page("""(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),F=window.fetch,shape=[],cum=[],sec=[];window.fetch=(u,o)=>/open-meteo|weather.gov/.test(String(u.url??u))?new Promise(()=>{}):F(u,o);for(let i=0;i<=60;i++){shape.push([-116.2+i*.012,43.6]);cum.push(i*966);sec.push(i*40)}
      const r={shape,cum,sec,turns:[],ends:[cum[30],cum[60]],length:cum[60],time:2400,title:'T',asked:Date.now()};planner.drive={...planner.blank(),places:[{name:'My location',me:true,lat:43.6,lon:-116.2},{name:'I-84',lat:43.6,lon:-115.84,via:true,reach:30},{name:'B',lat:43.6,lon:-115.48}],stays:[0],routes:[r],pick:0};planner.show();planner.weather(r);planner.render();await w(500);
      const b=()=>document.querySelectorAll('.going button')[1];b().click();await w(3000);const id=planner.drive.id,d=id&&await keeping.get(id),out=[b().textContent,d?.places.length];if(id)await keeping.drop(id);window.fetch=F;planner.drive=planner.blank();planner.render();return JSON.stringify(out)})()""")
    check("a changed drive is saved while the forecast is still loading", said == '["Saved",3]', str(said))
def job(): return shell(f"cmd jobscheduler get-job-state {APP} 31 2>&1").strip()   # its state, or that it could not be found
def commute():   # a commute through a storm, looked at in the background with the app closed
    page("""(async()=>{const H=36e5,t0=Math.floor(Date.now()/H)*H-6*H,hours=Array.from({length:120},(_,i)=>({t:t0+i*H,end:t0+i*H+H,temp:27,wind:10,gust:20,water:2.5,rain:0,snow:2.5,code:75,storm:0,sky:90,vis:700,kind:2,from:0}));
      const r={shape:[],cum:[],sec:[],turns:[],ends:[60000],length:60000,time:3600,title:'ID 55'};for(let i=0;i<=60;i++){r.shape.push([-116.2+i*.012,43.6]);r.cum.push(i*1000);r.sec.push(i*60)}const w={...r,places:[0,30000,60000].map(d=>({d,lat:43.6,lon:-116.2,h:900}))};w.all=w.places.map(p=>({...p,hours}));
      const p=n=>new Date(Date.now()+n*H).toTimeString().slice(0,5);await keeping.put({id:'trytry',name:'Boise to work',places:[{name:'Boise',lat:43.6,lon:-116.2},{name:'Work',lat:43.6,lon:-115.5}],stays:[],start:Date.now(),now:true,pick:0,avoid:[],routes:[r],at:Date.now(),commute:{days:[0,1,2,3,4,5,6],out:p(1),back:p(2),ahead:2,span:2,at:Date.now(),notify:true,there:w,home:w}});RoadAheadApp.commutes(true);return true})()"""); time.sleep(2)
    check("the look in the background is planned", "waiting" in job() or "ready" in job(), job())
    page("commutes.open('trytry')"); check("the page of the commute is there", until("document.querySelectorAll('#commute .ways button').length>2", 15), str(page("document.querySelector('#commute').innerText"))[:300]); time.sleep(1); look("commute")
    shell("input keyevent HOME"); time.sleep(3); shell(f"am kill {APP}"); time.sleep(2); print("closed:", not shell(f"pidof {APP}").strip()); adb("logcat", "-c")
    print(shell(f"cmd jobscheduler run -f {APP} 31")); end = time.time() + 90
    while time.time() < end and "checked" not in log("RoadAheadCommute"): time.sleep(2)
    print(log("RoadAheadCommute")[-900:]); notes = shell("dumpsys notification --noredact"); check("the notification came with the app closed", "Boise to work" in notes and "commute" in notes)
    shell("cmd statusbar expand-notifications"); time.sleep(3); look("commute-note"); shell("cmd statusbar collapse"); time.sleep(1)
    shell(f"am start -W -n {APP}/.Main --es commute trytry"); check("it opens the commute", until("commutes.shown==='trytry'&&!document.querySelector('#commute').hidden", 40), front()); look("commute-opened")
    page("(commutes.stop(),keeping.drop('trytry').then(()=>RoadAheadApp.commutes(false)))"); time.sleep(1); check("without a commute there is no look", "not find" in job(), job())
    page("planner.show(),1")

if sys.argv[3] == "offline":
    commute()
    # Warnings without a route go on with another app in front, and end when they are told to
    saving()
    got = page("(async()=>{const l=[];for(let k=1;k<8;k++){const i=new Image();i.src=`load-${k}.webp`;await i.decode().then(()=>l.push(i.naturalWidth),()=>l.push(0))}return JSON.stringify([l,!!document.getElementById('loading'),localStorage.getItem('roadahead-photo')])})()")
    check("the photos of the loading screen are there, and it has gone", got.startswith("[[760,760,760,760,760,760,760],false,") and "null" not in got, got)
    left = roams(False); look("roaming"); shell("input keyevent HOME"); time.sleep(2); page("roam.on.heard=0,1")
    for lon, lat in left[:5]: at(lon, lat, 54); time.sleep(2)
    check("the location comes with another app in front", page("roam.on?.heard>0") is True); check("the storm is in the notifications, once", shell("dumpsys notification --noredact").count("android.title=String (Severe Thunderstorm Warning)") == 1, str(page("JSON.stringify(guide.recall())")))
    shell("cmd statusbar expand-notifications"); time.sleep(3); look("roaming-note"); shell("cmd statusbar collapse"); shell(f"am start -W -n {APP}/.Main"); time.sleep(2)
    check("on the phone the storm waits for an answer", page("storms.open&&!!document.querySelector('#storm button')") is True); page("document.querySelector('#storm button').click(),1"); time.sleep(2); check("OK answers it, and its area stays", page("!storms.open&&!document.querySelector('#storm')&&storms.boxes.length===1") is True)
    page("alerts.onWay=wayWas;roam.quit()"); ended(); at(-116.2023, 43.6150, 0)
    # Idaho is downloaded, then the connection goes
    page("RoadAheadApp.cellAreas(true);regions.open()"); check("the list of regions is there", until("document.querySelectorAll('#areas li').length>3", 40), str(page("document.querySelectorAll('#areas li').length"))); look("regions")
    page("[...document.querySelectorAll('#areas li')].find(l=>/Idaho/.test(l.textContent)).querySelector('button').click()"); time.sleep(3); look("loading")
    got = until("!!JSON.parse(RoadAheadApp.areas()).have.ID", 420, 5); check("Idaho is downloaded and checked", got, str(page("RoadAheadApp.areas()"))); time.sleep(3); look("downloaded")
    time.sleep(15); page("document.getElementById('areas').close()")
    shell("cmd connectivity airplane-mode enable"); time.sleep(6); check("there is no connection", page("fetch('https://www.example.com/',{mode:'no-cors'}).then(()=>false,()=>true)") is True)
    page("ahead.map.jumpTo({center:[-111.785,43.826],zoom:13}),1"); time.sleep(8); look("map-offline")   # a place that was never looked at
    check("the map is drawn from the download", until("ahead.map.queryRenderedFeatures().length>20", 30), str(page("ahead.map.queryRenderedFeatures().length")))
    page("places.turn('gas')"); check("gas stations are found without a connection", until("/[1-9]\\d* gas/.test(document.querySelector('#near+.note').textContent)", 30), str(page("document.querySelector('#near+.note').textContent"))); look("gas-offline"); page("places.turn('gas')")
    began = time.time(); page("(planner.drive={...planner.blank(),places:[{name:'Boise',lat:43.6150,lon:-116.2023},{name:'Salmon',lat:45.1757,lon:-113.8959}]},planner.show(),planner.find(),1)")
    check("a route is found without a connection", until("!!planner.drive.routes[0]?.local", 90, 1), f"{time.time() - began:.0f} s " + str(page("JSON.stringify([planner.problem,planner.drive.routes.map(r=>[r.title,Math.round(r.length/1609),Math.round(r.time/60)])])"))); time.sleep(6); look("route-offline")
    check("the route is on the map", until(WAYS, 20), str(page("JSON.stringify((m=>{const s=m.getSource('ways');return {src:!!s,layer:!!m.getLayer('ways'),loaded:s&&m.isSourceLoaded('ways'),n:s?._data?.geojson?.features?.length,busy:s?._isUpdatingWorker,wait:!!s?._pendingWorkerUpdate?.data,keys:s&&Object.keys(s).filter(k=>/pend|updat|abort/i.test(k)),styled:m.isStyleLoaded(),z:m.getZoom(),tiles:m.areTilesLoaded()}})(ahead.map))")) + adb("logcat", "-d", "-s", "chromium:*")[-1500:])
    print("memory:", re.search(r"TOTAL PSS:\s+(\d+)", shell(f"dumpsys meminfo {APP}")))

    # The drive, still without a connection
    drive(); look("driving"); print("route line while driving:", page(WAYS)); check("the directions follow", "Drive" in shell(f"dumpsys activity services {APP}") and page("!!guide.on&&!!document.querySelector('#guide')?.textContent") is True, str(page("document.querySelector('#guide')?.innerText?.slice(0,120)")))
    page("document.querySelector('.bar [aria-expanded]').click();[...document.querySelectorAll('.stops .kinds button')][0].click()"); check("gas ahead is listed without a connection", until("document.querySelectorAll('.stops li').length>0", 40), str(page("document.querySelector('.stops')?.innerText?.slice(0,200)"))); look("stops-offline")
    page("guide.stop(true)"); time.sleep(2); ended()
    page("RoadAheadApp.dropArea('ID')"); time.sleep(2); check("a region can be deleted", page("!JSON.parse(RoadAheadApp.areas()).have.ID") is True)
else:
    # A drive on the phone, then the car takes it over
    page("(planner.drive={...planner.blank(),places:[{name:'Boise',lat:43.6150,lon:-116.2023},{name:'Salmon',lat:45.1757,lon:-113.8959}]},planner.show(),planner.find(),1)"); found = until("!!planner.drive.routes[0]", 60)
    for _ in range(3):   # the public route server is not always reached from the test's machine: only then it is asked again
        if found or "No connection to the route server" not in str(page("planner.problem")): break
        print("the route server was not reached, once more"); time.sleep(20); page("planner.find(),1"); found = until("!!planner.drive.routes[0]", 60)
    check("a route is found", found, str(page("JSON.stringify([planner.busy,planner.problem])")))
    way = drive()
    adb("logcat", "-c"); shell(f"am start -W -n {APP}/.CarTrial"); time.sleep(12); look("car-handed")
    check("the drive goes on in the car", until("!!guide.on", 30, car=True) and page("!guide.on") is True, adb("logcat", "-d", "-s", "CarTrial:*", "chromium:*", "RoadAhead:*")[-3000:])
    for lon, lat in way[-4:]: at(lon, lat); time.sleep(1.5)
    time.sleep(3); look("car-driving"); check("the car shows the directions", said(r"Going: .+ in .+rest \d+ s", 20), log("CarTrial")[-400:])
    check("the map goes with the car's day and night", page("theme.read().car==='car'&&theme.dark.matches===RoadAheadApp.night()", True) is True, str(page("[theme.dark.matches,RoadAheadApp.night()].join()", True)))
    page("theme.change({car:'light'})"); check("the phone's choice for the car's screen reaches it", until("!theme.dark.matches", 15, car=True)); look("car light"); page("theme.change({car:'car'})"); time.sleep(4)
    print("sizes:", page("JSON.stringify([innerWidth,innerHeight,car.pad,document.getElementById('credit').getBoundingClientRect(),getComputedStyle(document.getElementById('credit')).cssText.slice(0,80),matchMedia('(prefers-color-scheme:dark)').matches,ahead.map.queryRenderedFeatures({layers:['ways']}).length])", True))
    page("theme.change({car:'dark'})", True); time.sleep(3); check("the way stays on the map from day to night", until("theme.dark.matches&&ahead.ready&&" + WAYS, 25, car=True)); look("car-night")
    page("(()=>{const x=ahead.map.painter.context.gl.getExtension('WEBGL_lose_context');theme.change({car:'light'});setTimeout(()=>{x.loseContext();setTimeout(()=>x.restoreContext(),700)},150)})()", True); time.sleep(4)
    check("and when the phone took the graphics away meanwhile", until("ahead.ready&&" + WAYS, 30, car=True)); page("theme.change({car:'car'})", True); time.sleep(4)
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press dark"); time.sleep(3); check("it goes on with another app in front", page("!!guide.on", True) is True)
    before = adb("exec-out", "screencap", "-p", raw=True); shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press front"); time.sleep(3); at(*way[-6]); time.sleep(4); check("and the picture goes on when it is in front again", adb("exec-out", "screencap", "-p", raw=True) != before)
    page("car.end()", True); time.sleep(3); check("End goes back to the list", said(r"Home: ", 10))

    # Folders, the map alone, and out of the search
    press = lambda what: (shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press {what}"), time.sleep(3))
    page("planner.spots.change(v=>{v.places.push({id:'t1',name:'Test Hill',more:'',lon:-116.1,lat:43.7,folder:'Ski areas',at:Date.now()})}),car.list(),1", True); check("a folder is listed in the car", said(r"Home: .*Ski areas", 15), log("CarTrial")[-400:])
    adb("logcat", "-c"); press("0"); check("and opens", said(r"Box: .*Test Hill", 15), log("CarTrial")[-400:]); press("back")
    adb("logcat", "-c"); press("strip --es k 0"); check("the search opens", said(r"Find: ", 10), log("CarTrial")[-400:]); press("strip --es k 0"); check("and is left for the map", said(r"Look: ", 10), log("CarTrial")[-400:]); look("car-map")
    lay = page("guide.lie()", True); press("beside --es k 2"); check("the view changes without a route", page("guide.lie()", True) != lay, str(lay)); press("beside --es k 2"); press("beside --es k 2")
    adb("logcat", "-c"); press("beside --es k 3"); check("the base maps open", said(r"Bases: .*Standard.*Satellite", 15), log("CarTrial")[-400:]); press("choose --es k 1"); check("satellite is chosen in the car alone", until("ahead.ready&&ahead.base.want&&!!ahead.map.getLayer('photo0')&&!ahead.kept.photo", 25, car=True)); time.sleep(4)
    page("Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false}),1", True); check("without a signal the plain map shows", until("ahead.base.away&&ahead.map.getLayoutProperty('photo0','visibility')==='none'", 25, car=True)); check("and the choice says so", said(r"Bases: .*No signal", 15), log("CarTrial")[-400:])
    press("choose --es k 0"); check("the plain map is chosen at once without a signal", until("!ahead.base.want&&!ahead.base.away", 3, 1, car=True)); time.sleep(5); check("and it stays", page("!ahead.base.want&&ahead.map.getLayoutProperty('photo0','visibility')==='none'", True) is True)
    press("choose --es k 1"); check("satellite waits behind the plain map", until("ahead.base.want&&ahead.base.away&&ahead.map.getLayoutProperty('photo0','visibility')==='none'", 5, 1, car=True))
    page("delete navigator.onLine,1", True); check("satellite comes back with the signal", until("!ahead.base.away&&ahead.map.getLayoutProperty('photo0','visibility')!=='none'", 50, car=True)); press("choose --es k 0"); until("ahead.ready&&!ahead.base.want", 25, car=True); press("back"); check("and back to the map", said(r"Look: ", 10))
    adb("logcat", "-c"); press("strip --es k 1"); check("and from there back to the list", said(r"Home: ", 10), log("CarTrial")[-400:]); page("planner.spots.drop('t1'),1", True)

    # Without a route the car shows a storm too, over the list
    roams(True); time.sleep(4); look("car-roaming"); check("the storm's area and the car are in view without a route", page("(()=>{const b=ahead.map.getBounds();return b.contains([-116.6,43.45])&&b.contains([-116.3,43.75])&&storms.boxes.length>0})()", True) is True, str(page("[ahead.map.getZoom(),ahead.map.getCenter()].join()", True))); check("the storm is large on the car's screen without a route", adb("logcat", "-d", "-s", "RoadAhead:*").count("alert Severe Thunderstorm Warning") == 1, adb("logcat", "-d", "-s", "RoadAhead:*", "chromium:*")[-800:]); check("on the map, until it is answered", said(r"Look: ", 10) and page("storms.open", True) is True); press("strip --es k 0"); check("OK answers it", until("!storms.open", 10, car=True)); page("alerts.onWay=wayWas,1", True)

    # What is close by, from the search
    at(-116.2023, 43.6150); adb("logcat", "-c"); press("find --es text ''"); page("car.search(''),1", True); check("gas, food, groceries and hotels come first in the search", said(r"Find: +\| Gas \| Food \| Groceries \| Hotels", 15), log("CarTrial")[-400:])
    press("0"); check("the closest gas stations are listed", said(r"Near: .*\| .* mi", 40), log("CarTrial")[-500:]); shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press back"); time.sleep(2); shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press back"); time.sleep(2)

    # A new drive from the car
    adb("logcat", "-c"); at(-116.2023, 43.6150); shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press find --es text McCall"); check("the car finds places", said(r"Find: .*McCall", 25), log("CarTrial")[-600:])
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press 0"); check("the car lists the routes", said(r"Routes: .* \| .*mi", 45), log("CarTrial")[-500:])
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press 0"); time.sleep(4); at(-116.2024, 43.6151); check("a drive starts in the car", until("!!guide.on", 20, car=True)); look("car-new")
    until("!!guide.on?.f?.state?.turn", 15, 1, car=True)   # the first location can come after the start
    check("arrows lie at the turns, above everything", page("ahead.map.getStyle().layers.at(-1).id==='turn-next'&&guide.bends(guide.on.r,0,guide.on.f.state.turn,.6).filter(q=>q.big).length===1", True) is True, str(page("JSON.stringify([ahead.ready,ahead.map.getStyle()?.layers?.slice(-3).map(l=>l.id),guide.on?.f?.state,guide.on?.r?.turns?.slice(0,3),guide.on&&guide.bends(guide.on.r,0,guide.on.f.state.turn,.6).map(q=>q.big)])", True))[:1500])
    # The search during a drive: a stop on the way, then somewhere else instead
    press("strip --es k 0"); check("what to stop for opens during the drive", said(r"Stops: .*\| Gas .*\| Search", 15), log("CarTrial")[-400:]); time.sleep(5); look("car-stops"); check("and stays open while the directions go on", page("!!guide.on", True) is True)
    adb("logcat", "-c"); press("0"); check("gas ahead is listed", said(r"Near: .*ahead", 60), log("CarTrial")[-500:]); look("car-near")
    stops = page("guide.on.stops.length", True); press("0"); check("back at the directions", said(r"Going: ", 10)); check("the stop is on the way", until(f"guide.on.stops.length==={stops + 1}&&guide.on.stops[0].added", 40, car=True), str(page("JSON.stringify(guide.on.stops)", True)))
    page("planner.spots.change(v=>{v.places.push({id:'t2',name:'Test Lake',more:'',lon:-116.35,lat:43.61,at:Date.now()})}),1", True); adb("logcat", "-c"); press("strip --es k 0"); check("what is saved is there too", said(r"Stops: .*Saved places", 15), log("CarTrial")[-400:]); press("4"); check("and opens during the drive", said(r"Box: .*Test Lake", 10), log("CarTrial")[-400:])
    press("0"); check("a stop or somewhere else", said(r"Choice: .*Add stop.*Go there instead", 10), log("CarTrial")[-400:]); press("1"); check("another destination takes the place of the route", until("guide.on?.stops.length===1&&guide.on.stops[0].name==='Test Lake'", 60, car=True), str(page("JSON.stringify([guide.on?.stops,planner.problem])", True))); time.sleep(3); check("with its directions on the screen", said(r"Going: ", 10), log("CarTrial")[-400:]); page("planner.spots.drop('t2'),1", True); at(-116.2023, 43.6150); at(-116.2024, 43.6151)
    page("RoadAheadApp.told('closed','US 95 at the test')", True); time.sleep(5); check("a closed road ahead is asked about", said(r"Going: ", 10) and page("!!guide.on", True) is True and APP not in adb("logcat", "-d", "-b", "crash"))
    page("RoadAheadApp.told('offer',JSON.stringify({title:'Way around: 12 min longer',text:'Avoids chain controls on US 95.'}))", True); time.sleep(5); look("car-offer"); offered = (out / f"{n:02d}-car-offer.png").read_bytes(); check("a way around is offered", said(r"Going: ", 10) and page("!!guide.on", True) is True and APP not in adb("logcat", "-d", "-b", "crash"))
    # A warning of a severe storm that comes while one is in it: large on the car's screen, once
    adb("logcat", "-c"); page("""(()=>{const was=alerts.onWay;alerts.onWay=async(r,ask,span)=>{r.warned=[{id:'KBOI.SV.W.0001',title:'Severe Thunderstorm Warning',sort:'warning',level:3,from:null,until:Date.now()+30*6e4,text:'',by:'',at:[0,500,1000,1500],gap:1000,all:[[[[-116.4,43.4],[-116,43.4],[-116,43.8],[-116.4,43.8],[-116.4,43.4]]]],box:[-116.4,43.4,-116,43.8]}]};window.stormTest=()=>{alerts.onWay=was}})()""", True)
    page("planner.warnings(planner.drive.routes[0]),guide.watch()", True); time.sleep(2); at(-116.2023, 43.6150); time.sleep(2); at(-116.2024, 43.6151); check("the map zooms out to the storm at once", until("storms.open&&ahead.map.getZoom()<11&&!ahead.map.isMoving()", 9, car=True), str(page("[storms.open,ahead.map.getZoom()].join()", True))); time.sleep(3); look("car-storm"); check("and the picture on the car's screen shows it", (out / f"{n:02d}-car-storm.png").read_bytes() != offered)
    storm = adb("logcat", "-d", "-s", "RoadAhead:*").count("alert Severe Thunderstorm Warning"); page("guide.watch()", True); time.sleep(3); at(-116.2023, 43.6150); time.sleep(4)
    check("a severe storm is shown large, once", storm == 1 and adb("logcat", "-d", "-s", "RoadAhead:*").count("alert Severe") == 1, str(storm) + adb("logcat", "-d", "-s", "RoadAhead:*", "chromium:*")[-800:])
    check("its area and the car are in view until it is answered", page("storms.open&&storms.boxes.length===2&&guide.on.free&&ahead.map.getZoom()<11&&!!ahead.map.getLayer('storms')", True) is True, str(page("[storms.open,storms.boxes.length,guide.on.free,ahead.map.getZoom()].join()", True)))
    press("strip --es k 0"); check("OK goes back to the directions, and the area stays", until("!storms.open&&!guide.on.free&&storms.boxes.length===2", 10, car=True)); page("stormTest()", True)
    shell(f"am start -n {APP}/.CarTrial --activity-single-top --es press leave"); time.sleep(8); look("back-on-phone")
    check("leaving the car gives the drive back to the phone", until("!!guide.on", 20), str(page("document.querySelector('#guide')?.innerText?.slice(0,100)")))
    page("guide.stop(true)"); time.sleep(2); ended()
crash = adb("logcat", "-d", "-b", "crash"); check("nothing crashed", APP not in crash and "BROKEN" not in log("CarTrial"), "\n".join(l.split("AndroidRuntime:")[-1].strip() for l in crash.splitlines() if "Caused" in l or "Exception" in l or "roadahead" in l)[:4000] + "\n".join(l for l in log("CarTrial").splitlines() if "BROKEN" in l)[:800])
if bad: sys.exit("Bad: " + ", ".join(bad))
