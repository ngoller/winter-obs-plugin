# Pixel Burst

Live video effects for your webcam, through OBS Studio and into Zoom (or any app that accepts a camera).

Break your video into thousands of lit 3D pixels, let snow pile up on your head and shoulders, make a snowball with your own hands and throw it at the lens, or send a Samoyed and twenty trolls across the screen.

Everything runs on your own computer. The figure and hand detection work offline, and no video leaves your machine.

![Two hands press snow into a ball and throw it at the camera](docs/snowball.webp)

### Particle effects

Every particle keeps showing live video from its own spot in the picture, wherever it flies.

| | |
|---|---|
| ![The video bursts into pixels, spins into a tornado and comes back together](docs/burst.webp)<br>**Burst, Tornado, Reassemble** | ![The picture collapses to a point and explodes](docs/nova.webp)<br>**Supernova** |
| ![A glowing black hole pulls the picture into orbit](docs/hole.webp)<br>**Black hole** | ![The same black hole swallows the room while the person stays put](docs/mask.webp)<br>**Black hole with the mask on** |
| ![The picture melts down into a heap](docs/melt.webp)<br>**Melt** | ![The picture drifts apart](docs/float.webp)<br>**Zero-g** |
| ![A pointer drags a trail through the pixels](docs/drag.webp)<br>**Drag the pixels by hand** | |

### Snow and visitors

| | |
|---|---|
| ![Hands push the snow into heaps](docs/snow.webp)<br>**Snow you can push around** | ![A Samoyed trots across the snow](docs/dog.webp)<br>**Samoyed** |
| ![Twenty trolls in horned helmets run about](docs/trolls.webp)<br>**Trolls** | |

*Recorded from the real overlay, with a drawn character standing in for the webcam.*

## What you need

- Windows with [OBS Studio](https://obsproject.com/) (built and used with OBS 33)
- Python 3. Nothing to `pip install`
- A webcam and a reasonably modern graphics card (developed on an RTX 3070)

## Set up (once)

1. Download this repo with **Code > Download ZIP** and unzip it, or clone it.
2. In OBS, add your webcam to a scene as a **Video Capture Device**.
3. In OBS, open **Tools > WebSocket Server Settings**, tick **Enable WebSocket server** and press Apply. Then open **Show Connect Info** and copy the password.
4. In a terminal in this folder, run:

   ```
   python server.py
   ```

   Paste the password when asked, and keep the window open.
5. Open <http://127.0.0.1:8777/> in your browser. This is the control panel. To keep it inside OBS instead, add that address under **Docks > Custom Browser Docks**.
6. In the panel, choose your camera and press **Add overlay to this scene**.
7. Press **Start virtual camera**. In Zoom, choose **OBS Virtual Camera** as your camera.

> **Your password:** it is saved in `config.json` in this folder. Git ignores that file. Don't share it or commit it.

## Every time

Open OBS, run `python server.py`, open the panel and start the virtual camera.

## Effects

Keys work while the panel has focus.

| Effect | Key | What it does |
|---|---|---|
| Burst, Melt, Wind, Black hole, Tornado, Zero-g, Fall up, Supernova | `1`-`8` | Break the video apart. Press another to change the physics, or Burst again to kick |
| Reassemble | `Space` | Puts every pixel back |
| Snow | `S` | Snow piles up along the bottom and on you, until you press it again |
| Samoyed | `D` | A fluffy dog trots across, stops to look at you, and leaves |
| Trolls | `T` | Twenty trolls run about for a quarter of a minute |
| Zoom punch, Freeze, Glitch, Confetti | `Z` `F` `G` `C` | Quick hits. Freeze during a burst pauses the live video |
| Mask: leave me out | `M` | Pixel effects and Glitch hit everything except you |
| Reset | `Esc` | Stops everything and shows the camera again |

You can also drag on the picture in the panel to push or pull the pixels.

### Playing in the snow

- **Dig:** put a hand in the snow at the bottom of the picture to press it down, push it into heaps or throw it about.
- **Make a snowball:** scoop up some snow, then press both hands together until a ball forms.
- **Throw it:** hold it for a moment, then fling it. It bursts on the lens and slides off.

## If something goes wrong

- **The camera is hidden:** press `Esc` in the panel, or click the eye icon beside your webcam in the OBS Sources list.
- **Wrong password:** delete `config.json` and run `python server.py` again.
- **An effect is missing after an update:** restart `server.py`, then refresh the overlay source in OBS.
- **It's slow:** turn on **Settings > Advanced > Browser Source Hardware Acceleration** in OBS and restart OBS. Then try a bigger pixel size, or untick **Keep video live**.
- **Effects don't line up:** put the camera directly in the scene, unrotated, not inside a group or nested scene.

## How it works

`server.py` serves the panel and the overlay to this computer only. The panel sends commands through OBS's WebSocket server to the overlay, a transparent browser source that draws the effects with Three.js.

## Tests

```
pip install playwright websockets pillow
python tests/test_effects.py
node tests/fling.mjs
```

The first needs Chrome and a real GPU; add `looks`, `safety`, `snow`, `mask` or `ball` to run one group. The snow, mask and snowball checks also need a photo of a person: set `TEST_PHOTO` to one. The second needs Node.js, and replays noisy hand movements to check that snowballs fly only when flung.

## Third-party code

[Three.js](https://threejs.org/) (MIT) and Google's MediaPipe Hands and Selfie Segmentation (Apache 2.0) are included unmodified in `web/vendor`, with their licences.
