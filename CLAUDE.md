# Pixel Burst

Live video effects (and, next, sounds) for Zoom calls through OBS Studio on Windows.
User setup steps are in README.md.
`start.bat` is only on the user's computer: they asked to keep it out of the repo.
The public GitHub copy (ngoller/winter-obs-plugin) comes from the local branch `public`, not `main`: main's old commits hold things the user wants kept private, so never push main.

## Status
- Milestone 1 (video effects): built, then rebuilt on Three.js with GPU physics. Passes against a simulated OBS; the user has run the Three.js version on real OBS and says it works well. Snow runs on real OBS too.
- Milestone 2 (sounds): not started.

## How it works
Webcam -> OBS -> OBS Virtual Camera -> Zoom. No build step, no runtime dependencies beyond Python's stdlib.
- `server.py`: serves the pages on 127.0.0.1:8777 only. Fixed file list and Host check, because config.json holds the OBS WebSocket password. New files must be added to `FILES`.
- `web/common.js`: obs-websocket v5 client (ws://127.0.0.1:4455).
- `web/panel.html`: control panel. Sends commands with BroadcastCustomEvent, `{app:'pixelburst', fx, ...}`.
- `web/overlay.html` + `web/overlay.js`: transparent OBS browser source; receives the commands and runs the render passes.
- The overlay checks its own files every 4 s and reloads when they change and nothing is showing. Before this, OBS silently kept running an old overlay while the panel was up to date.
- `web/shaders.js`: all GLSL. `SIM` is the physics (state in float textures, one texel per particle), `CUBE_*` the lit cubes, `COMP` the final image.
- Dragging on the panel picture with nothing running starts mode `touch`: only pixels near the pointer come loose, and the camera returns about 2 s after letting go.
- `web/snow.js`: the Snow effect. Snow height per column on the ground and on the person; `watch()` in overlay.js finds the person about 12 times a second with MediaPipe Selfie Segmentation (`web/vendor/selfie`, offline). Never hides the camera. The user wants it to keep piling slowly with no limit. Real people sway constantly, so test snow with a moving picture.
- `web/dog.js`: the Samoyed (user asked for fluffy and cute). One ray-marched shape in a single quad: `skin()` is the body, fur is marched strand by strand over it, `bits()` are nose, eyes and tongue. Walks on the drift.
- `web/trolls.js`: 20 trolls (from the user's photo of a horned-helmet troll). One instanced quad each, ray-marched by `map()`; about 5 ms a frame at 2560x1440, so check the speed after changing it.
- Mask ("Mask: leave me out", `keep` in commands): the person stays live in front of pixel effects and Glitch. `findMe()` finds the outline on the same picture the particles show, `ME_F` draws the person, and SIM keeps their pixels at home. Freeze and Zoom punch ignore it.
- `web/hands.js`: MediaPipe Hands (`web/vendor/hands`, offline; the user approved the download) finds hands while it snows, and `Pile.scoop()` moves the drift.
- Snow in `Pile` has weight (`m`) and density (`r`); height `g` is `m/r`. Pressing packs it and must not lose weight; steep heaps slide. Settling lowers the pile, so the snowfall rate makes up for it.
- `web/snowball.js`: snow in the hands -> pressed together with two hands -> held still a moment -> flung. The user complained that pushing snow threw balls by itself, so a throw needs two fast readings in a row; run `node tests/fling.mjs` after changing these rules. Pressed hands hide each other, so one may drop out of tracking.
- Shader normals for the dog and trolls use a loop (`CORN`): written out four times, the dog took 21 s to compile instead of 5 s. `ready()` compiles without freezing the page.
- The overlay warms up the dog, trolls and both finders a second after loading, because their first use stalls for seconds.
- The live overlay reloads as soon as `web/` changes, so build in a copy and move finished work in: the user may be on a call.
- New `web/*.js` files are served without listing them in `FILES` (lower-case names only).
- `blizzard` and `shatter` are finished, tested particle modes with no panel button: the user preferred one Snow effect. Ask before deleting or restoring them.
- The user asked for the light sweep at the end of Reassemble to be removed. Don't bring it back.
- `web/vendor/`: Three.js 0.188.0, unmodified. The user's OBS 33.0.3 embeds Chromium 150 (see the obs-browser line in the OBS log).

Frame: density count -> SIM -> cubes and sparks (colour + glow targets) -> bloom -> trails -> COMP.

Pixel effects: overlay grabs the camera with GetSourceScreenshot, draws particles exactly over it, hides the webcam scene item, simulates, then shows the item again after reassembly.

## Must stay true
- Each particle keeps its original place in the camera image and shows LIVE video from there wherever it moves. The user asked for this explicitly.
- The camera must always come back: Reset, overlay reload and errors all re-enable the webcam item.
- Particles must cover the camera before it is hidden, so there is no flash.
- Zoom punch is one frame-clocked request batch ending on the original transform.
- Never commit or print config.json.
- At rest and at the end of Reassemble the overlay must match the camera exactly (lighting and glow scale with displacement). `home_match` tests this.

## Check first on real OBS
Screenshot polling rate and stutter, alignment over the camera (mirrored, cropped, bounded), and whether the virtual camera shows it all.

## Known limits
Rotated cameras, groups and nested scenes may misalign. Panel keys work only while it has focus.

## Milestone 2 plan
- Play sounds in overlay.html, so one command fires sound and visual together. The source is already created with `reroute_audio: true`.
- Routing: VB-Cable as OBS monitoring device; mic and overlay on Monitor and Output; "CABLE Output" as Zoom's mic; Zoom "Original sound for musicians" on.
- Monitoring to the cable means the user can't hear it, so the panel should also play each sound locally.
- Idea: a sound per effect (boom on Burst, reverse whoosh on Reassemble). Open question for the user: their own sounds or generated ones?

## Tests
`pip install playwright websockets pillow`, then `python tests/test_effects.py` (or just `looks` / `safety` / `snow` / `mask` / `ball`). Run at most two side by side: three crashed Chrome once.
A `timeout` that is too short kills Chrome and looks just like a page crash.
Uses installed Chrome and the real GPU. Runs on its own ports and a temporary config, so OBS and Pixel Burst can stay open.
It has hard assertions, but also look at the screenshots in tests/out after any visual change.
