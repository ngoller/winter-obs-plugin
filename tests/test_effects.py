"""Runs the panel and overlay in Chrome against a pretend OBS. Safe while the real OBS and Pixel Burst are running.
Usage: python tests/test_effects.py [looks|safety|snow|mask]   (default: all). Screenshots go to tests/out."""
import asyncio, base64, hashlib, io, json, math, os, subprocess, sys, tempfile, time
from pathlib import Path
import websockets
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "tests" / "out"; OUT.mkdir(exist_ok=True)
PW = "mock-only"
fails = []


def check(name, ok, info=""):
    print("ok  " if ok else "FAIL", name, info, flush=True)
    if not ok: fails.append(name)


def h(s): return base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()


class FakeOBS:
    def __init__(self):
        self.log, self.clients, self.enabled, self.alt, self.deny_show, self.photo = [], set(), True, False, 0, None
        self.items = [{"sourceName": "Webcam", "sceneItemId": 1, "inputKind": "dshow_input"}]
        self.T = dict(positionX=1920, positionY=0, scaleX=-1.5, scaleY=1.5, alignment=5, boundsType="OBS_BOUNDS_NONE", boundsAlignment=0, boundsWidth=0,
                      boundsHeight=0, cropLeft=0, cropRight=0, cropTop=0, cropBottom=0, sourceWidth=1280, sourceHeight=720)

    def picture(self):
        if self.photo: return self.photo() if callable(self.photo) else self.photo
        im = Image.new("RGB", (1280, 720), (150, 60, 40) if self.alt else (40, 70, 95)); d = ImageDraw.Draw(im)
        for i in range(8): d.rectangle([i*160, 0, i*160+80, 300], fill=(60+i*20, 90, 120))
        d.rectangle([60, 330, 260, 560], fill=(245, 245, 240)); d.rectangle([1040, 350, 1200, 700], fill=(40, 120, 70))
        d.ellipse([380, 480, 900, 1000], fill=(200, 70, 60)); d.ellipse([510, 160, 770, 500], fill=(235, 190, 155))
        d.ellipse([570, 290, 600, 320], fill=0); d.ellipse([680, 290, 710, 320], fill=0); d.arc([580, 340, 700, 430], 0, 180, fill=0, width=8)
        return im

    async def handler(self, ws):
        await ws.send(json.dumps({"op": 0, "d": {"rpcVersion": 1, "authentication": {"challenge": "cc", "salt": "ss"}}}))
        m = json.loads(await ws.recv())
        if m["d"].get("authentication") != h(h(PW+"ss")+"cc"): return await ws.close(4009)
        await ws.send(json.dumps({"op": 2, "d": {}})); self.clients.add(ws)
        async for raw in ws:
            m = json.loads(raw); d = m["d"]
            if m["op"] == 8:
                self.log.append(("batch", d)); await ws.send(json.dumps({"op": 9, "d": {"requestId": d["requestId"], "results": []}})); continue
            t = d["requestType"]; q = d.get("requestData", {}); r = {}; ok = True
            if t == "GetSourceScreenshot":
                b = io.BytesIO(); self.picture().resize((q["imageWidth"], q["imageHeight"])).save(b, "JPEG", quality=95)
                r = {"imageData": "data:image/jpg;base64," + base64.b64encode(b.getvalue()).decode()}
            else: self.log.append((t, q))
            if t == "GetCurrentProgramScene": r = {"currentProgramSceneName": "Scene"}
            if t == "GetSceneItemList": r = {"sceneItems": self.items}
            if t == "GetInputList": r = {"inputs": []}
            if t == "CreateInput": self.items.append({"sourceName": q["inputName"], "sceneItemId": 2, "inputKind": "browser_source"})
            if t == "GetVideoSettings": r = {"baseWidth": 1920, "baseHeight": 1080}
            if t == "GetSceneItemTransform": r = {"sceneItemTransform": self.T}
            if t == "SetSceneItemEnabled":
                if q["sceneItemEnabled"] and self.deny_show > 0: self.deny_show -= 1; ok = False
                else: self.enabled = q["sceneItemEnabled"]
            if t in ("GetVirtualCamStatus", "ToggleVirtualCam"): r = {"outputActive": t[0] == "T"}
            await ws.send(json.dumps({"op": 7, "d": {"requestType": t, "requestId": d["requestId"], "requestStatus": {"result": ok, "code": 100 if ok else 600}, "responseData": r}}))
            if t == "BroadcastCustomEvent":
                for c in list(self.clients):
                    try: await c.send(json.dumps({"op": 5, "d": {"eventType": "CustomEvent", "eventIntent": 1, "eventData": q["eventData"]}}))
                    except Exception: self.clients.discard(c)


class Rig:
    """One pretend OBS, one Pixel Burst server and two pages, on ports of their own."""
    async def __aenter__(self):
        self.obs = FakeOBS(); self.ws = await websockets.serve(self.obs.handler, "127.0.0.1", 0, max_size=None)
        with __import__("socket").socket() as s: s.bind(("127.0.0.1", 0)); self.port = s.getsockname()[1]
        self.tmp = tempfile.TemporaryDirectory(); cfg = Path(self.tmp.name) / "config.json"
        cfg.write_text(json.dumps({"url": f"ws://127.0.0.1:{self.ws.sockets[0].getsockname()[1]}", "password": PW}))
        self.srv = subprocess.Popen([sys.executable, str(ROOT/"server.py")], stdout=subprocess.DEVNULL, env={**os.environ, "PIXELBURST_PORT": str(self.port), "PIXELBURST_CONFIG": str(cfg)})
        self.pw = await async_playwright().start()
        self.browser = await self.pw.chromium.launch(channel=os.environ.get("TEST_BROWSER", "chrome"), args=["--no-proxy-server", "--ignore-gpu-blocklist"])
        self.P = await self.browser.new_page(viewport={"width": 420, "height": 1000}); self.O = await self.browser.new_page(viewport={"width": 1920, "height": 1080})
        self.errors = []
        for pg, nm in ((self.P, "panel"), (self.O, "overlay")):
            pg.on("pageerror", lambda e, nm=nm: self.errors.append(f"{nm}: {e}"))
            pg.on("console", lambda m, nm=nm: m.type == "error" and self.errors.append(f"{nm}: {m.text[:900]}"))
        await asyncio.sleep(1); self.url = f"http://127.0.0.1:{self.port}/"
        await self.O.goto(self.url + "overlay.html"); await self.P.goto(self.url); await self.until("window.PB"); await asyncio.sleep(.6)
        await self.P.click("#setup"); await asyncio.sleep(.4)
        return self

    async def __aexit__(self, *a):
        for e in dict.fromkeys(self.errors): print("PAGE ERROR", e)
        check("no page errors", not self.errors)
        await self.browser.close(); await self.pw.stop(); self.srv.kill(); self.srv.wait(); self.ws.close(); self.tmp.cleanup()

    async def until(self, cond, t=15):
        for _ in range(t*20):
            if await self.O.evaluate(f"!!({cond})"): return True
            await asyncio.sleep(.05)
        check("waited for " + cond, False)

    async def shot(self, name):
        await self.O.evaluate("document.body.style.background='#14161c'"); await self.O.screenshot(path=OUT/(name+".png"))

    async def start(self, mode):
        await self.P.evaluate("m => pixels(m)", mode)  # also reaches effects without a button
        await self.until("PB.P&&!PB.P.hold"); await self.O.evaluate("PB.P.hold=true")

    async def adv(self, s): await self.O.evaluate("s=>PB.adv(s)", s)

    async def home(self):
        await self.O.evaluate("PB.P.hold=false"); await self.P.click("#home"); await self.until("PB.P===null")


async def looks():
    async with Rig() as r:
        print(await r.O.evaluate("(()=>{const c=PB.gl.getContext(),i=c.getExtension('WEBGL_debug_renderer_info');return c.getParameter(i.UNMASKED_RENDERER_WEBGL)})()"))
        await r.P.screenshot(path=OUT/"panel.png")
        for mode, times in dict(burst=[.12, .35, 1.1, 2.5], melt=[1.1, 1.2], wind=[1.3], hole=[1.2, 3], tornado=[2.5], float=[2.2], flip=[1.6], nova=[1.1, .3, .5], blizzard=[1.2, 1.5], shatter=[1.0, .6, .75, .5, 1.5]).items():
            await r.start(mode); hidden = not r.obs.enabled
            for i, s in enumerate(times): await r.adv(s); await r.shot(f"{mode}{i+1}")
            pos = await r.O.evaluate("(()=>{const p=PB.positions();let bad=0,off=0;for(let i=0;i<p.length;i+=4){if(![p[i],p[i+1],p[i+2]].every(isFinite))bad++;if(Math.abs(p[i]-960)>3000||Math.abs(p[i+1]-540)>3000)off++}return [bad,off]})()")
            check(mode, hidden and pos == [0, 0], f"camera hidden {hidden}, broken/lost particles {pos}")
            if mode == "burst": await home_match(r)
            await r.home(); check(mode + " camera back", r.obs.enabled)
        await r.P.click("[data-f=glitch]"); await r.until("PB.glitching"); await asyncio.sleep(.2); await r.shot("glitch"); await asyncio.sleep(1.2)
        await r.P.click("[data-f=confetti]"); await r.P.fill("#cap", "Ship it!"); await r.P.press("#cap", "Enter"); await asyncio.sleep(1.2); await r.shot("confetti")


async def home_match(r):
    """The last frame before the camera returns must look exactly like the camera, or there is a visible jump."""
    await r.P.click("#home"); await r.until("PB.P.homing"); await r.adv(1.2); await r.shot("home_mid"); await r.adv(3); await r.shot("home_end")
    want = ImageOps.mirror(r.obs.picture()).resize((1920, 1080), Image.BILINEAR); got = Image.open(OUT/"home_end.png").convert("RGB")
    d = ImageChops.difference(want, got).convert("L"); px = sorted(d.resize((480, 270), Image.BOX).tobytes())
    check("matches the camera before handing back", px[len(px)//2] <= 3 and px[int(len(px)*.98)] <= 14, f"median {px[len(px)//2]}, 98% {px[int(len(px)*.98)]}")


async def safety():
    async with Rig() as r:
        O, P, obs = r.O, r.P, r.obs
        # live video stays attached to each particle
        await r.start("float"); await r.adv(1.5); before = await O.evaluate("PB.positions().slice(0,80).join()"); await r.shot("live1")
        obs.alt = True; await asyncio.sleep(1); await r.shot("live2"); a, b = (Image.open(OUT/f"live{i}.png").convert("RGB").resize((1, 1), Image.BOX).getpixel((0, 0)) for i in (1, 2))
        check("live video on moving particles", b[0] > a[0] + 15 and before == await O.evaluate("PB.positions().slice(0,80).join()"), f"{a} -> {b}"); obs.alt = False
        await r.home()
        # snowfall sits over the normal video and never touches the camera
        await P.click("#snow"); await r.until("PB.snow>.25"); await r.shot("snow"); on = await P.get_attribute("#snow", "aria-pressed"); shown = obs.enabled
        await P.click("#snow"); await r.until("PB.snow===0"); await asyncio.sleep(.2); check("snowfall on and off", on == "true" and shown and await P.get_attribute("#snow", "aria-pressed") == "false")
        # dragging on the plain picture loosens pixels only near the pointer, then hands the camera back by itself
        moved = "(()=>{const p=PB.positions(),o=PB.homes();let near=0,far=0;for(let i=0;i<p.length;i+=4){if(Math.hypot(p[i]-o[i/2],p[i+1]-o[i/2+1])<4)continue;Math.hypot(o[i/2]-PB.ptr.x,o[i/2+1]-PB.ptr.y)<500?near++:far++}return [near,far]})()"
        for mode in ("push", "pull"):
            await P.select_option("#pmode", mode); bx = await P.locator("#pad").bounding_box(); X, Y = bx["x"], bx["y"]
            await P.mouse.move(X+190, Y+110); await P.mouse.down(); await r.until("PB.P&&!PB.P.hold"); await P.mouse.move(X+215, Y+120, steps=10); await asyncio.sleep(.5)
            near, far = await O.evaluate(moved); await r.shot("drag_"+mode); check(f"drag on the plain picture: {mode}", near > 300 and far == 0 and not obs.enabled, f"moved near {near}, far {far}")
            await P.mouse.up(); await asyncio.sleep(1.95); left = await O.evaluate(f"PB.P?{moved}:[0,0]"); await r.until("PB.P===null"); check("  settles and camera returns", obs.enabled and left == [0, 0], left)
        await P.mouse.move(X+100, Y+80); await P.mouse.down(); await P.mouse.up(); await r.until("PB.P&&!PB.P.hold"); await r.until("PB.P===null"); check("quick click", obs.enabled); await P.select_option("#pmode", "push")
        # dragging during an effect
        await r.start("burst"); await O.evaluate("PB.P.hold=false"); bx = await P.locator("#pad").bounding_box(); await P.mouse.move(bx["x"]+60, bx["y"]+100); await P.mouse.down(); await P.mouse.move(bx["x"]+200, bx["y"]+90, steps=8)
        await asyncio.sleep(.3); check("drag reaches the overlay", await O.evaluate("PB.ptr.on")); await P.mouse.up()
        # OBS refuses to show the camera at first: keep covering it and retry
        obs.deny_show = 2; await P.click("#home"); await asyncio.sleep(2.3); await r.until("PB.P===null"); check("retries until the camera is back", obs.enabled and obs.deny_show == 0)
        # reload mid effect
        await r.start("burst"); check("hidden during effect", not obs.enabled); await O.reload(); await asyncio.sleep(1.5); check("camera back after reload", obs.enabled); await r.until("window.PB")
        # dropped connection mid effect
        await r.start("melt"); await O.evaluate("PB.P.hold=false")
        for c in list(obs.clients): await c.close()
        await asyncio.sleep(3); await P.click("#home"); await r.until("PB.P===null"); check("camera back after a dropped connection", obs.enabled)
        # the Samoyed crosses the whole picture, stops to look, and leaves
        await P.click("[data-f=dog]"); await r.until("PB.dog&&PB.dog.on"); x0 = await O.evaluate("PB.dog.x"); await r.until("PB.dog.turn>.9", 20); await r.shot("dog"); x1 = await O.evaluate("PB.dog.x"); shown = obs.enabled
        await r.until("!PB.dog.on", 25); x2 = await O.evaluate("PB.dog.x"); check("Samoyed crosses and looks at you", abs(x1-960) < 250 and (x0 < 0) != (x2 < 0) and shown, f"{x0:.0f} -> {x1:.0f} -> {x2:.0f}")
        ms = await O.evaluate("(()=>{PB.dog.start();PB.dog.x=960;const g=PB.gl.getContext(),b=new Uint8Array(4),f=()=>{PB.drawDog();g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,b)};for(let i=0;i<10;i++)f();const t=performance.now();for(let i=0;i<40;i++)f();const r=(performance.now()-t)/40;PB.dog.stop();return r})()"); check("Samoyed speed", ms < 8, f"{ms:.1f} ms per frame")
        # twenty trolls run in, stay on the picture, stop to grin, and all leave
        await P.click("[data-f=trolls]"); await r.until("PB.trolls&&PB.trolls.on"); await asyncio.sleep(7); await r.shot("trolls")
        n = await O.evaluate("PB.trolls.list.filter(o=>o.x>-o.s&&o.x<PB.W+o.s).length"); stood = await O.evaluate("PB.trolls.list.some(o=>o.next>0&&o.up>.4)"); shown = obs.enabled
        ms = await O.evaluate("(()=>{const g=PB.gl.getContext(),b=new Uint8Array(4),f=()=>{PB.drawTrolls();g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,b)};for(let i=0;i<10;i++)f();const t=performance.now();for(let i=0;i<40;i++)f();return (performance.now()-t)/40})()"); check("trolls speed", ms < 8, f"{ms:.1f} ms per frame")
        await O.evaluate("for(let i=0;i<60*30&&PB.trolls.on;i++)PB.trolls.step(1/60,()=>0)"); check("20 trolls run about and then leave", n == 20 and stood and shown and not await O.evaluate("PB.trolls.on"), f"{n} on the picture")
        await P.click("[data-f=trolls]"); await r.until("PB.trolls.on"); await P.click("#reset"); await asyncio.sleep(.3); check("reset clears the trolls", not await O.evaluate("PB.trolls.on"))
        # changed files: the overlay reloads itself, but not while an effect is running
        await O.evaluate("window.oldPage=1"); await r.start("float"); extra = {"on": True}
        async def newer(route): resp = await route.fetch(); await route.fulfill(response=resp, body=await resp.text() + ("\n// newer" if extra["on"] else ""))
        await O.route("**/snow.js", newer); await asyncio.sleep(9); held = await O.evaluate("window.oldPage===1"); await r.home()
        await r.until("!window.oldPage && window.PB", 14); check("reloads itself when files change, never mid-effect", held and obs.enabled); extra["on"] = False; await O.unroute("**/snow.js"); await asyncio.sleep(.6)
        # lost graphics card
        await r.start("burst"); await O.evaluate("PB.gl.getContext().getExtension('WEBGL_lose_context').loseContext()"); await asyncio.sleep(2); check("camera back after a graphics reset", obs.enabled); await r.until("window.PB"); r.errors = [e for e in r.errors if "Context Lost" not in e]
        await asyncio.sleep(.5)
        await P.select_option("#back", "2"); await P.click("[data-m=burst]"); await r.until("PB.P&&!PB.P.hold"); await r.until("PB.P===null"); check("comes back by itself", obs.enabled)
        await P.click("[data-m=hole]"); await r.until("PB.P&&!PB.P.hold"); await P.click("#reset"); await asyncio.sleep(.6); check("reset", obs.enabled and await O.evaluate("PB.P===null"))
        await P.click("[data-f=freeze]"); await r.until("PB.frozen"); await P.click("[data-f=freeze]"); await r.until("!PB.frozen")
        await P.click("[data-f=punch]"); await asyncio.sleep(.5); b = [x[1] for x in obs.log if x[0] == "batch"]; end = b[0]["requests"][-1]["requestData"]["sceneItemTransform"] if b else {}
        check("zoom punch ends where it began", end.get("positionX") == 1920 and end.get("scaleX") == -1.5)
        check("other hostnames refused", (await P.request.get(r.url+"config.json", headers={"Host": "evil.com"})).status == 403); check("only listed files served", (await P.request.get(r.url+"server.py")).status == 404)
        # speed: GPU time per full frame (physics + drawing), forced to finish by reading a pixel back
        for cols in ("128", "224", "384", "512"):
            await P.select_option("#back", "0"); await P.select_option("#cols", cols); await r.start("burst"); await r.adv(.6)
            ms = await O.evaluate("(()=>{const f=()=>{PB.adv(1/60);PB.positions()};for(let i=0;i<20;i++)f();const t=performance.now();for(let i=0;i<60;i++)f();return (performance.now()-t)/60})()")
            check(f"speed at {cols}", ms < 16, f"{await O.evaluate('PB.P.n')} particles, {ms:.1f} ms per frame"); await r.shot("size"+cols); await r.home()


def portrait(dx=0):
    """A real photo of a person (set TEST_PHOTO, or scikit-image's bundled portrait); the drawn face isn't enough for figure detection."""
    f = Path(os.environ.get("TEST_PHOTO", Path.home()/"anaconda3/Lib/site-packages/skimage/data/astronaut.png"))
    if not f.exists(): return None
    im = Image.new("RGB", (1280, 720), (92, 98, 104)); p = Image.open(f).convert("RGB"); s = 720 / p.height; p = p.resize((int(p.width*s), 720)); im.paste(p, (280+dx, 0)); return im


async def snow():
    async with Rig() as r:
        O, P, obs = r.O, r.P, r.obs; obs.photo = portrait()
        top = "(()=>{const p=PB.pile,s=[...p.top];const m=Math.min(...s),i=s.indexOf(m);return [Math.round(m),i*p.dx|0,s.filter(v=>v<PB.H).length]})()"
        most = "Math.max(...PB.pile.%s)"
        async def look(name):  # the overlay is transparent, so put the camera picture behind it
            b = io.BytesIO(); ImageOps.mirror(obs.picture()).save(b, "PNG"); await O.evaluate("d=>{document.body.style.background=`url(${d}) 0 0/100% 100%`}", "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()); await O.screenshot(path=OUT/(name+".png"))
        await P.click("#snow"); await r.until("PB.snow>.2")
        if not obs.photo: print("skip figure detection: no photo"); return
        await r.until("PB.seen", 20); await asyncio.sleep(1); print("outline: top, x, columns", await O.evaluate(top), await O.evaluate("PB.watchError"))
        for i, s in enumerate((6, 14, 30)): await O.evaluate("s=>{for(let i=0;i<s*60;i++)PB.pile.step(1/60,true)}", s); await look(f"snow{i+1}")
        g, b = await O.evaluate(most % "g"), await O.evaluate(most % "b"); check("snow piles up", g > 60 and b > 12, f"ground {g:.0f} px, person {b:.0f} px"); check("camera never hidden", obs.enabled)
        # a person is never still: the cap must keep growing while they sway like someone talking
        await O.evaluate("PB.pile.clear()"); obs.photo = lambda: portrait(int(22*math.sin(time.time()*1.7) + 9*math.sin(time.time()*4.1)))
        cap = "(()=>{const p=PB.pile,t=[...p.top],c=t.indexOf(Math.min(...t));return Math.max(...p.b.slice(Math.max(0,c-14),c+14))})()"
        caps = [await asyncio.sleep(4.5) or await O.evaluate(cap) for _ in range(3)]; check("snow stays on someone who is moving", caps[2] > 25 and caps[2] > caps[0], [round(c) for c in caps])
        obs.photo = portrait(); await asyncio.sleep(.6); await O.evaluate("for(let i=0;i<900;i++)PB.pile.step(1/60,true)")
        x0 = (await O.evaluate(top))[1]; b0 = await O.evaluate("PB.pile.b.reduce((a,v)=>a+v)")
        for dx in range(0, 61, 6): obs.photo = portrait(dx); await asyncio.sleep(.12)
        await asyncio.sleep(.4); await look("snow_lean"); x1 = (await O.evaluate(top))[1]; b1 = await O.evaluate("PB.pile.b.reduce((a,v)=>a+v)"); check("snow follows a slow lean", x1 < x0 - 40 and b1 > b0 * .5, f"head {x0} -> {x1}, snow kept {b1/b0:.0%}")
        obs.photo = portrait(-160); await asyncio.sleep(.35); await look("snow_jump"); await asyncio.sleep(.6); b2 = await O.evaluate("PB.pile.b.reduce((a,v)=>a+v)"); check("a sudden move shakes snow off", b2 < b1 * .8, f"kept {b2/b1:.0%}")
        await P.click("[data-m=burst]"); await r.until("PB.P&&!PB.P.hold"); await asyncio.sleep(.5); check("works with other effects", await O.evaluate("PB.P!==null&&PB.snow>0")); await P.click("#home"); await r.until("PB.P===null"); await r.until("PB.seen")
        # no upper limit
        await O.evaluate("PB.pile.clear()"); hs = []
        for i, s in enumerate((60, 60, 120, 360)): await O.evaluate("s=>{for(let i=0;i<s*60;i++)PB.pile.step(1/60,true)}", s); hs.append(await O.evaluate("PB.pile.g.reduce((a,v)=>a+v)/480")); await look(f"snow_long{i+1}")
        check("keeps piling with no limit", hs[1] > hs[0]+60 and hs[2] > hs[1]+120 and hs[3] > 900, "ground after 1, 2, 4 and 10 min: " + ", ".join(f"{v:.0f}" for v in hs))
        ms = await O.evaluate("(()=>{const t=performance.now();for(let i=0;i<200;i++)PB.pile.step(1/60,true);return (performance.now()-t)/200})()"); check("snow speed", ms < 2, f"{ms:.2f} ms per step")
        await P.click("#snow"); await r.until("PB.pile.empty&&PB.snow===0"); check("snow melts away", obs.enabled)


def hand(size):
    """A drawn open hand, shaded enough for the tracker. size: height in pixels"""
    im=Image.new("L",(600,800),0); d=ImageDraw.Draw(im)
    def cap(a,b,r1,r2):
        for i in range(61):
            t=i/60; x=a[0]+(b[0]-a[0])*t; y=a[1]+(b[1]-a[1])*t; r=r1+(r2-r1)*t; d.ellipse([x-r,y-r,x+r,y+r],fill=255)
    for a,b,r in (((205,400),(150,175),32),((275,380),(255,110),34),((345,385),(360,130),32),((405,420),(455,220),27)): cap(a,b,r+4,r-7)
    cap((205,560),(75,400),48,28); d.rounded_rectangle([165,370,440,640],80,fill=255); cap((300,620),(300,800),88,82)
    a=im.filter(ImageFilter.GaussianBlur(2)); edge=im.filter(ImageFilter.GaussianBlur(16)); s=Image.new("RGB",im.size,(222,170,140)); dark=Image.new("RGB",im.size,(140,85,65))
    out=Image.composite(s,dark,edge.point(lambda v:max(0,min(255,int((v-110)*1.9))))); q=ImageDraw.Draw(out)
    for l in ([(215,470),(300,440),(400,455)],[(200,520),(300,500),(410,480)],[(235,440),(225,540),(270,630)]): q.line(l,fill=(178,120,98),width=5,joint="curve")
    for a_,b_ in (((205,400),(150,175)),((275,380),(255,110)),((345,385),(360,130)),((405,420),(455,220))):
        for t in (.12,.42,.7): x=a_[0]+(b_[0]-a_[0])*t; y=a_[1]+(b_[1]-a_[1])*t; q.line([(x-22,y),(x+22,y)],fill=(180,122,100),width=4)
    out=out.filter(ImageFilter.GaussianBlur(1.5)); out.putalpha(a); return out.resize((int(size*.75),size))


async def mask():
    async with Rig() as r:
        O, P, obs = r.O, r.P, r.obs; obs.photo = portrait()
        if not obs.photo: print("skip mask: no photo"); return
        await r.until("PB.warm", 60)
        def differs(name, box, dx=0):          # how far part of the overlay is from the camera picture (median)
            want = ImageOps.mirror(portrait(dx)).resize((1920, 1080), Image.BILINEAR).crop(box); d = ImageChops.difference(want, Image.open(OUT/(name+".png")).convert("RGB").crop(box)).convert("L"); px = sorted(d.tobytes()); return px[len(px)//2]
        body, face, wall = (880, 600, 1250, 1050), (940, 130, 1100, 350), (60, 100, 380, 900)
        await r.start("burst"); await r.adv(1); await r.shot("mask_off"); check("mask off: the effect includes the person", differs("mask_off", body) > 25, differs("mask_off", body)); await r.home()
        await P.check("#keep")
        for mode, s in dict(burst=.5, melt=2.2, hole=2.5, tornado=2.5, nova=2).items():
            await r.start(mode); await r.adv(s); await r.shot("mask_"+mode); a = [differs("mask_"+mode, b) for b in (body, face, wall)]
            check(f"mask on, {mode}: person untouched, background hit", max(a[:2]) <= 4 and a[2] > 15 and not obs.enabled, a)
            if mode == "burst":
                obs.photo = portrait(60); await asyncio.sleep(.8); await r.adv(.1); await r.shot("mask_moved"); f2 = tuple(v - (90 if i % 2 == 0 else 0) for i, v in enumerate(face)); check("mask follows the person", differs("mask_moved", f2, 60) <= 4, differs("mask_moved", f2, 60)); obs.photo = portrait(); await asyncio.sleep(.5)
                await home_match(r)
            await r.home(); check("  camera back", obs.enabled)
        await P.click("[data-f=glitch]"); await r.until("PB.glitching"); await asyncio.sleep(.3); await r.shot("mask_glitch"); check("glitch leaves the person alone", differs("mask_glitch", face) <= 4); await asyncio.sleep(1)
        await P.uncheck("#keep"); await r.start("burst"); check("unticking turns it off", not await O.evaluate("PB.keep")); await r.home()
        # hands: the tracker finds a hand in the picture, and the drift moves with it
        hd, pos = hand(330), [60, 80]
        def pic(): im = portrait(); im.paste(hd, tuple(pos), hd); return im
        obs.photo = pic; await P.click("#snow"); await r.until("PB.hands.list.length", 15); await O.evaluate("for(let i=0;i<3000;i++)PB.pile.step(1/60,true)"); g0 = await O.evaluate("[...PB.pile.g]"); mass = "PB.pile.m.reduce((a,v)=>a+v)"; m0 = await O.evaluate(mass)
        for y in range(80, 441, 60): pos[1] = y; await asyncio.sleep(.1)
        for x in range(60, 641, 20): pos[0] = x; await asyncio.sleep(.07)
        await asyncio.sleep(.2); g1 = await O.evaluate("[...PB.pile.g]"); m1 = await O.evaluate(mass); await r.shot("hands"); hx = await O.evaluate("PB.hands.list[0]?.x")
        check("a hand digs into the snow and piles it up", hx and min(b-a for a, b in zip(g0, g1)) < -40 and max(b-a for a, b in zip(g0, g1)) > 40 and .8 < m1/m0 < 1.3, f"hand at {hx}, lowest {min(b-a for a, b in zip(g0, g1)):.0f}, highest {max(b-a for a, b in zip(g0, g1)):.0f}, snow kept {m1/m0:.0%}")
        gaps = await O.evaluate("new Promise(ok=>{const a=[];let l=0;requestAnimationFrame(function f(n){if(l)a.push(n-l);l=n;a.length<240?requestAnimationFrame(f):ok((a.sort((x,y)=>x-y),[a[120],a[228],a[239]].map(v=>+v.toFixed(1))))})})"); print("frame gaps while tracking (median, 95%, max):", gaps, await O.evaluate("PB.cost"))


async def ball():
    """Snow packs, slides and keeps its weight; two tracked hands make a snowball and throw it at the lens"""
    async with Rig() as r:
        O, P, obs = r.O, r.P, r.obs; obs.photo = portrait(-250)
        if not obs.photo: print("skip ball: no photo"); return
        await r.until("PB.warm", 60); await P.click("#snow"); await r.until("PB.seen", 20)
        await O.evaluate("PB.hands.update=()=>{}; for(let i=0;i<5400;i++)PB.pile.step(1/60,true)")
        now = lambda: O.evaluate("(()=>{const p=PB.pile,g=[...p.g];return {mass:p.m.reduce((a,v)=>a+v),top:Math.max(...g),dens:p.r[Math.round(400/p.dx)],g:g[Math.round(400/p.dx)]}})()")
        move = "async([x0,y0,x1,y1,t])=>{const p=PB.pile,n=t*60|0,h={x:x0,low:y0,half:110,vx:(x1-x0)/t,vy:(y1-y0)/t,load:0};for(let i=0;i<n;i++){h.x=x0+(x1-x0)*i/n;h.low=y0+(y1-y0)*i/n;p.scoop(h,1/60);p.step(1/60,true)}}"
        a = await now(); await O.evaluate(move, [400, 820, 400, 1045, .6]); b = await now()
        check("pressing packs the snow and loses none", b["dens"] > .8 > a["dens"] and b["g"] < a["g"]*.6 and .97 < b["mass"]/a["mass"] < 1.05, f"packed {a['dens']:.2f} -> {b['dens']:.2f}, height {a['g']:.0f} -> {b['g']:.0f}, weight {b['mass']/a['mass']:.1%}")
        await O.evaluate(move, [800, 1040, 1250, 1040, 1.2]); c = await now(); await r.shot("snow_plough"); check("a pushed heap spreads instead of towering", c["top"] < a["top"]*2.2 and .97 < c["mass"]/b["mass"] < 1.05, f"top {a['top']:.0f} -> {c['top']:.0f}, weight {c['mass']/b['mass']:.1%}")
        st = dict(gap=290, s=1.0, x=0, on=False); right = hand(300)
        def pic():
            im = portrait(-250).copy()
            if st["on"]:
                n = int(300*st["s"]); h = right.resize((int(n*.75), n)); y, g = int(330-(n-300)/2), int(st["gap"]*st["s"]/2)
                for im2, x in ((ImageOps.mirror(h), 1010+st["x"]-g), (h, 1010+st["x"]+g)): im.paste(im2, (int(x-h.width/2), y), im2)
            return im
        obs.photo = pic; st["on"] = True; await O.evaluate("void delete PB.hands.update"); await r.until("PB.hands.list.length>1", 15); await asyncio.sleep(.5); check("hands apart make no ball", not await O.evaluate("!!PB.balls.held"))
        st["gap"] = 195; t0 = time.time(); moved = await O.evaluate("[...PB.pile.g]"); most = 0
        while time.time()-t0 < 8: st["x"] = 80*math.sin((time.time()-t0)*6); await asyncio.sleep(.03); most = max(most, await O.evaluate("Math.max(0,...PB.hands.list.map(h=>h.move))"))
        now_g = await O.evaluate("[...PB.pile.g]"); check("pushing snow with both hands never throws", await O.evaluate("PB.balls.thrown") == 0 and max(abs(a-b) for a, b in zip(moved, now_g)) > 30, f"fastest hand {most:.0f} px/s, snow moved up to {max(abs(a-b) for a, b in zip(moved, now_g)):.0f} px")
        st["x"] = 0; st["gap"] = 290; await O.evaluate("PB.balls.clear()"); await asyncio.sleep(.6)
        for g in range(290, 190, -15): st["gap"] = g; await asyncio.sleep(.06)
        await r.until("PB.balls.held", 5); f0 = await O.evaluate("PB.balls.held?.pack")
        for i in range(30): st["gap"] = 185+(i % 2)*15; await asyncio.sleep(.1)
        f1 = await O.evaluate("PB.balls.held?.pack"); await r.shot("ball_made"); check("cupped hands make a ball, rubbing packs it, and it stays in hand", f1 is not None and f1 > f0+.2 and await O.evaluate("PB.balls.thrown") == 0, f"packed {f0} -> {f1}")
        for i in range(8): st["s"] = 1+i*.11; await asyncio.sleep(.05)
        await r.until("PB.balls.thrown>0", 3); st["on"] = False; await r.until("PB.balls.splats.length", 3); await asyncio.sleep(.3); await r.shot("ball_splat"); check("pushing at the camera throws it onto the lens", await O.evaluate("PB.balls.splats.length") == 1)
        await asyncio.sleep(4); await r.shot("ball_slide"); await r.until("!PB.balls.splats.length", 15); check("the splat melts off", not await O.evaluate("PB.balls.splats.length") and obs.enabled)
        await O.evaluate("PB.pile.puff(500,500,0,0,20,1)"); await P.click("#snow"); await r.until("PB.pile.empty&&PB.snow===0", 20); check("snow and balls clear away", not await O.evaluate("!!PB.balls.held||PB.balls.splats.length>0"))


async def main():
    which = sys.argv[1:] or ["looks", "safety", "snow", "mask", "ball"]
    for w in which: await {"looks": looks, "safety": safety, "snow": snow, "mask": mask, "ball": ball}[w]()
    print("\nAll passed" if not fails else f"\n{len(fails)} failed: {fails}"); sys.exit(bool(fails))
if __name__ == "__main__": asyncio.run(main())
