import * as THREE from '/vendor/three.module.js';
import * as SH from '/shaders.js';
import { Pile, loadFinder, PILE_F, N, MW, MH } from '/snow.js';
import { Hands, loadHands } from '/hands.js';
import { Snowballs, MAX, BALL_V, BALL_F, SPLAT_V, SPLAT_F } from '/snowball.js';

const $ = id => document.getElementById(id), sleep = ms => new Promise(r => setTimeout(r, ms));
const obs = new OBS(), cv = $('gl'), fx = $('fx');
const W = cv.width = fx.width = innerWidth || 1920, H = cv.height = fx.height = innerHeight || 1080;
const c2 = fx.getContext('2d');
const report = e => obs.emit({ error: e.message || String(e) }).catch(() => {});

/* ---------- GPU setup ---------- */
const gl = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: false, powerPreference: 'high-performance' });
gl.setSize(W, H, false); gl.autoClear = false; gl.setClearColor(0, 0); gl.info.autoReset = true;
const ctx = gl.getContext(); ctx.getExtension('EXT_color_buffer_float'); ctx.getExtension('EXT_float_blend');
const V2 = (x = 0, y = 0) => new THREE.Vector2(x, y), V3 = (...a) => new THREE.Vector3(...a), V4 = (...a) => new THREE.Vector4(...a);
const DEPTH = W * 1.2, HOLE_R = H * .13;
const video = new THREE.Texture(); video.flipY = false; video.generateMipmaps = false; video.minFilter = video.magFilter = THREE.LinearFilter;
const val = { res: V2(W, H), org: V2(), cell: V2(1, 1), dim: V2(1, 1), t: 0, dt: 1 / 60, modeT: 0, homing: -1, hole: 0, holeR: HOLE_R, mode: 0,
  shocks: [V4(), V4(), V4(), V4()], hotA: V3(), hotB: V3(), shake: V2(), D: DEPTH, tP: null, tV: null, tA: null, tD: null, gs: 1, rest: 1, gdim: V2(1, 1),
  ptr: V4(), ptrV: V2(), uvr: V4(0, 0, 1, 1), tex: video, light: V4(), lightC: V3(1, 1, 1), src: null, src2: null, px: V2(), first: 0, keep: .86,
  tC: null, tE: null, tB: null, tT: null, bloom: .38, trail: .3, rect: V4(), amt: 0, time: 0, snow: V3(), snowAt: V2(), tS: null, tM: null, maskOn: 0, me: 0, tK: null, part: 0, dog: V4(), dogA: V4(), ...Object.fromEntries(['ball', 'ball2', 'splat', 'splat2'].map(k => [k, Array.from({ length: MAX }, () => V4())])), trA: Array.from({ length: 20 }, () => V4()), trB: Array.from({ length: 20 }, () => V4()) };
const U = Object.fromEntries(Object.entries(val).map(([k, value]) => [k, { value }]));   // one set, shared by every shader
const camera = new THREE.Camera();
const mat = (vertexShader, fragmentShader, o = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: U,
  depthTest: false, depthWrite: false, blending: THREE.NoBlending, side: THREE.DoubleSide, ...o });
const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true };
function mesh(geo, m, Kind = THREE.Mesh) { const o = new Kind(geo, m); o.frustumCulled = false; return o; }
const verts = n => { const b = new THREE.BufferGeometry(); b.setDrawRange(0, n); return b; };
const alone = o => new THREE.Scene().add(o);
const full = (f, v = SH.FULL, n = 3) => alone(mesh(verts(n), mat(v, f)));
const S = { init: full(SH.INIT), sim: full(SH.SIM), down: full(SH.DOWN), up: full(SH.UP), trail: full(SH.TRAIL), comp: full(SH.COMP), flat: full(SH.FLAT_F, SH.FLAT_V, 6) };
const dens = mesh(verts(1), mat(SH.DENS_V, SH.DENS_F, ADD), THREE.Points); S.dens = alone(dens);
const box = new THREE.BoxGeometry(), cubeGeo = new THREE.InstancedBufferGeometry(); cubeGeo.index = box.index;
cubeGeo.setAttribute('position', box.attributes.position); cubeGeo.setAttribute('normal', box.attributes.normal);
const cubes = mesh(cubeGeo, mat(SH.CUBE_V, SH.CUBE_F, { depthTest: true, depthWrite: true }));
const sparkGeo = new THREE.InstancedBufferGeometry(); sparkGeo.instanceCount = 7000; sparkGeo.setDrawRange(0, 6);
const sparks = mesh(sparkGeo, mat(SH.SPARK_V, SH.SPARK_F, { ...ADD, depthTest: true }));
const ring = mesh(verts(3), mat(SH.FULL, SH.RING_F, ADD));
S.world = new THREE.Scene().add(cubes, sparks); S.ring = alone(ring);
const snowGeo = new THREE.InstancedBufferGeometry(); snowGeo.instanceCount = 6000; snowGeo.setDrawRange(0, 6);
const pile = new Pile(W, H), maskPx = new Uint8Array(MW * MH);
const pileTex = U.tS.value = new THREE.DataTexture(pile.data, N, 1, THREE.RGBAFormat, THREE.FloatType);
const maskTex = U.tM.value = new THREE.DataTexture(maskPx, MW, MH, THREE.RedFormat, THREE.UnsignedByteType); maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter; maskTex.unpackAlignment = 1;
const KW = 480, KH = 270, keepPx = new Uint8Array(KW * KH), keepTex = U.tK.value = new THREE.DataTexture(keepPx, KW, KH, THREE.RedFormat, THREE.UnsignedByteType); keepTex.minFilter = keepTex.magFilter = THREE.LinearFilter; keepTex.unpackAlignment = 1; keepTex.needsUpdate = true;
S.me = full(SH.ME_F); S.me.children[0].material.setValues({ ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
S.pile = full(PILE_F(SH.COMMON)); S.pile.children[0].material.setValues({ ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
// Loaded separately: if the server is too old to serve it, everything else still works
let dog = null; const dogReady = import('/dog.js').then(m => { dog = new m.Dog(W, H); S.dog = full(m.DOG_F(SH.COMMON), m.DOG_V(SH.COMMON), 6);
  S.dog.children[0].material.setValues({ ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }); }).catch(() => {});
let trolls = null; const trollsReady = import('/trolls.js').then(m => { trolls = new m.Trolls(W, H); const g = new THREE.InstancedBufferGeometry(); g.instanceCount = m.COUNT; g.setDrawRange(0, 6);
  S.trolls = alone(mesh(g, mat(m.TROLL_V(SH.COMMON), m.TROLL_F(SH.COMMON), { ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }))); }).catch(() => {});
S.snow = alone(mesh(snowGeo, mat(SH.SNOW_V, SH.SNOW_F, { ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })));
const over = { ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }, many = n => { const g = new THREE.InstancedBufferGeometry(); g.instanceCount = n; g.setDrawRange(0, 6); return g; };
S.balls = alone(mesh(many(MAX), mat(BALL_V(SH.COMMON), BALL_F(SH.COMMON), over))); S.splats = alone(mesh(many(MAX), mat(SPLAT_V(SH.COMMON), SPLAT_F(SH.COMMON), over)));
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
const NEAR = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
const world = rt(W, H, { count: 2, samples: 4, depthBuffer: true });
const mips = Array.from({ length: 6 }, (_, i) => rt(W >> i + 1, H >> i + 1)), ups = mips.slice(0, -1).map(m => rt(m.width, m.height));
let trailA = rt(W / 2, H / 2), trailB = rt(W / 2, H / 2);
function draw(scene, target, clear) { gl.setRenderTarget(target); if (clear) gl.clear(); gl.render(scene, camera); }
const LOOKS = { burst: ['#ff5a14', '#ffe2a0'], melt: ['#ff3c0a', '#ffc861'], wind: ['#2f8cff', '#c8ecff'], hole: ['#ff6a1e', '#fff0d2'],
  tornado: ['#3c6cff', '#dbe8ff'], float: ['#19b8ff', '#d2fbff'], flip: ['#a03cff', '#f0d2ff'], nova: ['#6a3cff', '#d8f0ff'], touch: ['#1f9dff', '#d2f4ff'], blizzard: ['#7cc4ff', '#ffffff'], shatter: ['#6cc8ff', '#f0fbff'] };
const MODES = ['burst', 'melt', 'wind', 'hole', 'tornado', 'float', 'flip', 'nova', 'touch', 'blizzard', 'shatter'], HOME_TIME = 1.95;

/* ---------- camera frames and placement from OBS ---------- */
let cam = null;      // {src, scene, id, sw, sh, rect:[x,y,w,h], uv:[u0,v0,u1,v1]}
async function locate(t) {
  const [{ sceneItemTransform: m }, v] = await Promise.all([
    obs.req('GetSceneItemTransform', { sceneName: t.scene, sceneItemId: t.id }), obs.req('GetVideoSettings')]);
  const kx = W / v.baseWidth, ky = H / v.baseHeight, sw = m.sourceWidth, sh = m.sourceHeight;
  if (!sw || !sh) throw Error('The camera has no picture yet');
  const cw = sw - m.cropLeft - m.cropRight, ch = sh - m.cropTop - m.cropBottom;
  const fr = (a, lo, hi) => a & lo ? 0 : a & hi ? 1 : .5;
  let w = cw * m.scaleX, h = ch * m.scaleY, x, y;
  if (m.boundsType && m.boundsType !== 'OBS_BOUNDS_NONE') {
    const bw = m.boundsWidth, bh = m.boundsHeight, a = bw / cw, b = bh / ch, T = m.boundsType;
    let fw = bw, fh = bh;
    if (T !== 'OBS_BOUNDS_STRETCH') {
      const s = T === 'OBS_BOUNDS_SCALE_OUTER' ? Math.max(a, b) : T === 'OBS_BOUNDS_SCALE_TO_WIDTH' ? a
        : T === 'OBS_BOUNDS_SCALE_TO_HEIGHT' ? b : T === 'OBS_BOUNDS_MAX_ONLY' ? Math.min(1, a, b) : Math.min(a, b);
      fw = cw * s; fh = ch * s;
    }
    x = m.positionX - fr(m.alignment, 1, 2) * bw + fr(m.boundsAlignment, 1, 2) * (bw - fw);
    y = m.positionY - fr(m.alignment, 4, 8) * bh + fr(m.boundsAlignment, 4, 8) * (bh - fh);
    if (w < 0) { x += fw; fw = -fw; } if (h < 0) { y += fh; fh = -fh; }
    w = fw; h = fh;
  } else { x = m.positionX - fr(m.alignment, 1, 2) * w; y = m.positionY - fr(m.alignment, 4, 8) * h; }
  return { ...t, sw, sh, m, vw: v.baseWidth, vh: v.baseHeight, rect: [x * kx, y * ky, w * kx, h * ky],
    uv: [m.cropLeft / sw, m.cropTop / sh, 1 - m.cropRight / sw, 1 - m.cropBottom / sh] };
}
async function grab(maxW, q) {
  const w = Math.max(8, Math.min(maxW, cam.sw) | 0), h = Math.max(8, Math.round(w * cam.sh / cam.sw));
  const { imageData } = await obs.req('GetSourceScreenshot', { sourceName: cam.source, imageFormat: 'jpg', imageWidth: w, imageHeight: h, imageCompressionQuality: q });
  const b = Uint8Array.from(atob(imageData.split(',')[1]), c => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([b], { type: 'image/jpeg' }));
  if (keep) await findMe(bmp);     // outline and picture change together, so the edge doesn't trail behind
  if (video.image && (video.image.width !== bmp.width || video.image.height !== bmp.height)) video.dispose();   // the GPU texture's size is fixed
  const was = video.image; video.image = bmp; video.needsUpdate = true; gl.initTexture(video); was?.close();
}
/* ---------- leaving the person out of an effect ---------- */
let keep = false, finder = null, handFinder = null; const loads = {}, hands = new Hands(W, H), balls = new Snowballs(W, H);
const canvas = (w, h, o) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', o); };
const m2 = canvas(MW, MH, { willReadFrequently: true }), k2 = canvas(KW, KH, { willReadFrequently: true }), s2 = canvas(8, 8);
// Loads once, and tries again next time if it failed
const once = (k, load) => loads[k] ??= load().catch(e => { loads[k] = null; throw e; });
const getFinder = async () => finder = await once('person', loadFinder), getHands = async () => handFinder = await once('hands', loadHands);
function small(im, w, c) { const h = Math.round(w * c.sh / c.sw); if (s2.canvas.width !== w || s2.canvas.height !== h) { s2.canvas.width = w; s2.canvas.height = h; } s2.drawImage(im, 0, 0, w, h); return s2.canvas; }
function place(g, m, c, out) {       // puts a mask of the whole camera picture where the camera sits in the overlay
  const { width: w, height: h } = g.canvas, [x, y, rw, rh] = c.rect, [u0, v0, u1, v1] = c.uv, kx = w / W, ky = h / H, a = rw / (u1 - u0), d = rh / (v1 - v0);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.save(); g.beginPath(); g.rect(x * kx, y * ky, rw * kx, rh * ky); g.clip();
  g.setTransform(a * kx, 0, 0, d * ky, (x - u0 * a) * kx, (y - v0 * d) * ky); g.drawImage(m, 0, 0, 1, 1); g.restore();
  const px = g.getImageData(0, 0, w, h).data; let n = 0; for (let i = 0; i < out.length; i++) if ((out[i] = px[i * 4 + 3]) > 128) n++; return n / out.length;
}
function outline(m, c) { place(m2, m, c, maskPx); maskTex.needsUpdate = true; pile.setMask(maskPx); }
async function findMe(im) {
  const c = cam, m = await finder(small(im, 384, c)); if (!m) return 0;
  const part = place(k2, m, c, keepPx); keepTex.needsUpdate = true; if (snowing) outline(m, c); return part;
}
async function setKeep(on) {
  if (on) try { await getFinder(); } catch (e) { on = false; report(Error('Could not start figure detection, so the effect includes you (' + e.message + ')')); }
  if (!on) { keepPx.fill(0); keepTex.needsUpdate = true; } keep = !!on; U.me.value = keep ? 1 : 0;
}
const drawMe = () => { if (keep) { U.rect.value.set(...cam.rect); draw(S.me, null); } };
let feeding = false;
async function feed() {           // keeps the particles showing live video
  if (feeding) return; feeding = true;
  while ((P && P.live) || glitchEnd > performance.now()) {
    const t = performance.now();
    try { await grab(960, 80); } catch { await sleep(300); }
    await sleep(Math.max(4, 33 - (performance.now() - t)));
  }
  feeding = false;
}
const remember = t => { try { t ? localStorage.setItem('hidden', JSON.stringify(t)) : localStorage.removeItem('hidden'); } catch {} };
async function show(t, on) {     // the note is only cleared once OBS confirms, so a dropped connection can't leave the camera hidden
  if (!on) remember(t);
  await obs.req('SetSceneItemEnabled', { sceneName: t.scene, sceneItemId: t.id, sceneItemEnabled: on });
  if (on) remember(null);
}

/* ---------- particles (all physics runs on the GPU, see SIM in shaders.js) ---------- */
let P = null, frozen = false, glitchEnd = 0, glitchStart = 0, shakeAmt = 0, flash = 0;
const LOOSE = .74, ptr = { on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, mode: 'push' };
function free(q) { q.a.dispose(); q.b.dispose(); q.grid.dispose(); }
function makeParticles(o) {
  if (P) free(P);
  const [x, y, w, h] = cam.rect, cols = o.cols, rows = Math.max(2, Math.round(cols * Math.abs(h / w))), n = cols * rows, cw = w / cols, ch = h / rows;
  const gs = Math.max(8, Math.abs(cw) * 1.6), gw = Math.ceil(W / gs) + 2, gh = Math.ceil(H / gs) + 2;
  const state = () => rt(cols, rows, { count: 3, type: THREE.FloatType, ...NEAR });
  const q = { n, cols, rows, a: state(), b: state(), grid: rt(gw, gh, { format: THREE.RedFormat, ...NEAR }), t: 0, live: o.live, homing: 0, back: Infinity, mode: 'burst' };
  U.org.value.set(x, y); U.cell.value.set(cw, ch); U.dim.value.set(cols, rows); U.gs.value = gs; U.gdim.value.set(gw, gh);
  U.rest.value = gs * gs / Math.abs(cw * ch) / (LOOSE * LOOSE) * .8; U.uvr.value.set(...cam.uv);
  U.homing.value = -1; U.hole.value = 0; U.shocks.value.forEach(s => s.set(0, 0, 0, 0)); shakeAmt = flash = 0;
  dens.geometry.setDrawRange(0, n); cubeGeo.instanceCount = n;
  draw(S.init, q.a);
  for (const r of [trailA, trailB]) { gl.setRenderTarget(r); gl.clear(); }
  return q;
}
function blast(cx, cy, power) {
  const s = U.shocks.value; s.unshift(s.pop()); s[0].set(cx, cy, P.t, power);
  shakeAmt = Math.min(40, shakeAmt + 18 * power); flash = Math.max(flash, Math.min(2.2, 1.6 * power)); U.light.value.set(cx, cy, W * .12, 0);
}
function setMode(mode, power) {
  P.homing = 0; P.power = power; P.mode = MODES.includes(mode) ? mode : 'burst'; P.modeT = P.touched = P.t;
  LOOKS[P.mode].forEach((c, i) => { const k = new THREE.Color().setStyle(c); U[i ? 'hotB' : 'hotA'].value.set(k.r, k.g, k.b); }); U.lightC.value.copy(U.hotA.value).lerp(U.hotB.value, .5);
  if (P.mode === 'burst') blast(W / 2, H * .45, power);
}
function goHome() { if (P && !P.homing && !P.done) P.homing = P.t + 1e-6; }
function step(dt) {
  if (P.done) return; P.t += dt; const t = P.t;
  if (!P.homing && t > P.back) goHome();
  if (P.mode === 'nova' && !P.homing && t - P.modeT > 1.25) { P.mode = 'burst'; blast(W / 2, H * .45, 2.4 * P.power); }
  if (P.mode === 'shatter' && !P.homing && t - P.modeT >= 1.35 && t - dt - P.modeT < 1.35) { shakeAmt = 16; flash = 1.4; U.light.value.set(W / 2, H / 2, W * .15, 0); }   // the crack
  const touch = P.mode === 'touch' && !P.homing;
  const pOn = ptr.on && performance.now() - ptr.t < 400 || touch && t - P.modeT < .2;   // so a quick click shows too
  if (touch) { if (pOn) P.touched = t; else if (t - P.touched > 2) P.done = true; }
  U.t.value = t; U.dt.value = dt; U.mode.value = MODES.indexOf(P.mode); U.modeT.value = touch ? pOn ? 1e9 : P.touched : P.modeT; U.homing.value = P.homing ? t - P.homing : -1;
  U.ptr.value.set(ptr.x, ptr.y, 0, pOn ? ptr.mode === 'pull' ? -1 : 1 : 0); U.ptrV.value.set(ptr.vx, ptr.vy);
  const want = P.mode === 'hole' && !P.homing ? 1 : 0; U.hole.value += (want - U.hole.value) * Math.min(1, dt * (want ? 1.8 : 7)); if (!want && U.hole.value < .01) U.hole.value = 0;
  shakeAmt *= Math.exp(-dt * 4.5); flash *= Math.exp(-dt * 3.5);
  if (P.mode === 'tornado' && !P.homing && Math.random() < dt * 1.6) { flash = 2.5; U.light.value.set(W * (.4 + Math.random() * .2), H * (.15 + Math.random() * .5), 0, 0); }
  U.light.value.w = flash + (P.homing ? 0 : P.mode === 'hole' ? U.hole.value * 1.3 : P.mode === 'nova' ? (t - P.modeT) * 1.2 : 0);
  if (P.mode === 'hole' || P.mode === 'nova') U.light.value.set(W / 2, H * .45, 0, U.light.value.w);
  const [tP, tV, tA] = P.a.textures; U.tP.value = tP; U.tV.value = tV; U.tA.value = tA;
  if (!P.homing) draw(S.dens, P.grid, true);
  U.tD.value = P.grid.texture; draw(S.sim, P.b); [P.a, P.b] = [P.b, P.a];
  if (P.homing && t - P.homing >= HOME_TIME) P.done = true;
}
function blit(scene, target, src, src2) { U.src.value = src.texture ?? src; if (src2) U.src2.value = src2.texture; const i = src.texture ? src.texture.image : src.image; U.px.value.set(1 / i.width, 1 / i.height); draw(scene, target); }
function render(now) {
  const [tP, tV, tA] = P.a.textures; U.tP.value = tP; U.tV.value = tV; U.tA.value = tA;
  const s = shakeAmt > .3 ? shakeAmt : 0; U.shake.value.set(Math.sin(now * .071) * s, Math.sin(now * .093 + 1) * s);
  sparks.visible = !P.homing && U.shocks.value.some(q => q.w > 0 && P.t - q.z < 1.9);
  draw(S.world, world, true); const em = world.textures[1];
  mips.forEach((m, i) => { U.first.value = i ? 0 : 1; blit(S.down, m, i ? mips[i - 1] : em); if (!i && U.hole.value > 0) draw(S.ring, m); });
  for (let i = ups.length - 1; i >= 0; i--) blit(S.up, ups[i], i === ups.length - 1 ? mips[i + 1] : ups[i + 1], mips[i]);
  blit(S.trail, trailB, mips[0], trailA); [trailA, trailB] = [trailB, trailA];
  U.tC.value = world.textures[0]; U.tE.value = em; U.tB.value = ups[0].texture; U.tT.value = trailA.texture;
  draw(S.comp, null, true); drawMe();
}

/* ---------- confetti and caption ---------- */
let bits = [], capTimer;
// Pictures of lumps of snow and of powder hanging in the air
const CHUNKS = Array.from({ length: 6 }, () => {
  const g = canvas(64, 64), ps = Array.from({ length: 11 }, (_, i) => { const a = i / 11 * 6.283, r = 17 + Math.random() * 12; return [32 + Math.cos(a) * r, 32 + Math.sin(a) * r]; }), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  g.beginPath(); g.moveTo(...mid(ps[10], ps[0])); ps.forEach((p, i) => g.quadraticCurveTo(...p, ...mid(p, ps[(i + 1) % 11]))); g.closePath(); g.save(); g.clip(); const f = g.createLinearGradient(16, 8, 46, 58); f.addColorStop(0, '#ffffff'); f.addColorStop(.55, '#e9f0fc'); f.addColorStop(1, '#a9bfe2'); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 46; i++) { const r = 1.5 + Math.random() * 4; g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.35)' : 'rgba(150,175,215,.20)'; g.beginPath(); g.arc(Math.random() * 64, Math.random() * 64, r, 0, 7); g.fill(); } g.restore(); return g.canvas; });
const PUFF = (() => { const g = canvas(64, 64), f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, 'rgba(255,255,255,.9)'); f.addColorStop(.4, 'rgba(248,251,255,.45)'); f.addColorStop(1, 'rgba(240,246,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return g.canvas; })();
function confetti() {
  const pal = ['#ff4d6d', '#ffd23f', '#3ddc97', '#4cc9f0', '#b388ff', '#ffffff'];
  for (let i = 0; i < 260; i++) { const L = i & 1, a = (L ? -1.05 : -2.09) + (Math.random() - .5) * .7, s = H * (1 + Math.random() * 1.25);
    bits.push({ x: L ? 0 : W, y: H * .95, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: Math.random() * 6, w: W * (.005 + Math.random() * .006), c: pal[i % 6], s: 4 + Math.random() * 8 }); }
}
function caption(t) { clearTimeout(capTimer); $('cap').textContent = t; $('cap').classList.toggle('on', !!t); if (t) capTimer = setTimeout(() => $('cap').classList.remove('on'), 4500); }

/* ---------- commands ---------- */
let punching = false, starting = false;
async function punch(t) {
  if (punching || P || frozen) return; punching = true;
  try {
    const { m, vw, vh } = await locate(t), cx = vw * .5, cy = vh * .4, r = [];
    const put = s => { const d = { positionX: cx + (m.positionX - cx) * s, positionY: cy + (m.positionY - cy) * s };
      if (m.boundsType && m.boundsType !== 'OBS_BOUNDS_NONE') { d.boundsWidth = m.boundsWidth * s; d.boundsHeight = m.boundsHeight * s; }
      else { d.scaleX = m.scaleX * s; d.scaleY = m.scaleY * s; }
      r.push({ requestType: 'SetSceneItemTransform', requestData: { sceneName: t.scene, sceneItemId: t.id, sceneItemTransform: d } }); };
    const nap = n => r.push({ requestType: 'Sleep', requestData: { sleepFrames: n } });
    for (const s of [1.12, 1.3, 1.46, 1.55, 1.52, 1.5]) { put(s); nap(1); }
    nap(36);
    for (let i = 1; i <= 14; i++) { const e = i / 14; put(1 + .5 * (1 - e * e * (3 - 2 * e))); nap(1); }
    put(1); await obs.frames(r);
  } finally { punching = false; }
}
async function run(d) {
  const t = d.target;
  if (d.fx === 'pointer') {
    const now = performance.now(), x = d.x * W, y = d.y * H, dt = Math.max(.016, (now - ptr.t) / 1000);
    if (ptr.on && d.on) { ptr.vx = (x - ptr.x) / dt; ptr.vy = (y - ptr.y) / dt; } else ptr.vx = ptr.vy = 0;
    Object.assign(ptr, { on: d.on, x, y, t: now, mode: d.mode });
    if (d.start && (!P || P.done)) return run({ ...d.start, fx: 'pixels', mode: 'touch', power: 1, back: 0 });   // drag on the untouched picture
    return;
  }
  if (d.fx === 'confetti') return confetti();
  if (d.fx === 'caption') return caption(d.text);
  if (d.fx === 'snow') { snowing = !snowing; tellSnow(); if (snowing) watch(t); return; }
  if (d.fx === 'dog') { await dogReady; if (!dog) throw Error('Close the server window and run it again to add the Samoyed'); await ready('dog'); return dog.start(); }
  if (d.fx === 'trolls') { await trollsReady; if (!trolls) throw Error('The trolls could not load. Close the server window and run it again'); await ready('trolls'); return trolls.start(); }
  if (d.fx === 'home') return goHome();
  if (d.fx === 'reset') { const c = cam; drop(); frozen = false; glitchEnd = 0; bits = []; dog?.stop(); trolls?.stop(); pile.clear(); hands.clear(); balls.clear(); if (snowing) { snowing = false; tellSnow(); } caption(''); if (c) await show(c, true); return; }
  if (!t) return;
  if (d.fx === 'punch') return punch(t);
  if (d.fx === 'freeze') {
    if (P) { P.live = !P.live; if (P.live) feed(); return; }
    if (frozen) { frozen = false; return; }
    cam = await locate(t); await grab(1920, 92); frozen = true; return;
  }
  if (d.fx === 'glitch') {
    if (P || frozen) return; cam = await locate(t); await setKeep(d.keep); await grab(960, 80);
    glitchStart = performance.now(); glitchEnd = glitchStart + 1000; feed(); return;
  }
  if (d.fx === 'pixels') {
    if (P?.done) while (P) await sleep(30);          // finishing: let the camera come back, then start fresh
    if (P) { if (d.mode !== 'touch' && !!d.keep !== keep) { await setKeep(d.keep); if (keep && !P.live) { P.live = true; feed(); } } if (!P) return; setMode(d.mode, d.power); P.back = d.back ? P.t + d.back : Infinity; return; }
    if (starting || punching) return; starting = true;
    try {
      await setKeep(d.keep); if (keep) frozen = false;       // you stay live, so the picture can't stay frozen
      if (!frozen) { cam = await locate(t); await grab(1920, 90); if (keep && !keepPx.some(v => v > 128)) report(Error("Can't find you in the picture, so the effect includes everything. More light or a plainer background helps")); }
      const p = makeParticles({ cols: d.cols, live: (d.live || keep) && !frozen }); frozen = false; P = p; P.hold = true;
      await sleep(60); await show(t, false);          // particles already cover the camera, so no flash
      if (P !== p) return show(t, true);              // reset was pressed meanwhile
      setMode(d.mode, d.power); P.back = d.back || Infinity; P.hold = false; if (P.live) feed();
    } catch (e) { drop(); show(t, true).catch(() => {}); throw e; } finally { starting = false; }
  }
}
function drop() { if (P) free(P); P = null; }
async function finish() {          // keep covering the camera until OBS confirms it is visible again
  const p = P; p.hold = true;
  for (let i = 0; i < 20 && P === p; i++) try { await show(cam, true); break; } catch { await sleep(500); }
  await sleep(120); if (P === p) drop();
}

/* ---------- main loop ---------- */
function drawDog() {
  U.dog.value.set(dog.x, H - dog.y + dog.unit * (dog.y > 4 ? .075 : -.03), dog.unit, dog.dir); U.dogA.value.set(dog.phase, dog.gait < .03 ? 0 : dog.gait, dog.turn, dog.wag); draw(S.dog, null);
  if (dog.y > 4 && dog.gait > .3) pile.press(dog.x, dog.unit * .55, dog.unit * .0009);     // light tracks, only while walking
}
function drawTrolls() { trolls.fill(U.trA.value, U.trB.value); draw(S.trolls, null); }
let last = 0, acc = 0, dirty = true, snowing = false;
const tellSnow = () => obs.emit({ snowing }).catch(() => {});      // lets the panel light its button
let watching = false, seen = false; const cost = { person: 0, hands: 0 };
async function watch(t) {            // finds the person about 12 times a second while it snows
  if (watching) return; watching = true; seen = false; let c = null, when = 0, idle = 0, lost = 0, told = false;
  try {
    try { await getFinder(); } catch (e) { return report(Error('Could not start figure detection, so snow only piles up at the bottom (' + e.message + '). If you just updated, restart server.py')); }
    try { await getHands(); } catch (e) { report(Error('Your hands can\'t move the snow yet. Close the server window, run it again, then refresh the overlay in OBS')); }
    while (snowing) {
      const t0 = performance.now();
      if (P || frozen) { seen = false; await sleep(150); continue; }
      try {
        if (!c || t0 - when > 1500) { c = await locate(t); when = t0; }
        const w = Math.min(640, c.sw), h = Math.round(w * c.sh / c.sw), { imageData } = await obs.req('GetSourceScreenshot', { sourceName: t.source, imageFormat: 'jpg', imageWidth: w, imageHeight: h, imageCompressionQuality: 70 });
        const im = new Image(); im.src = imageData; await im.decode();
        if (P || !snowing) continue; const t1 = performance.now(), m = await finder(small(im, 384, c)); cost.person = performance.now() - t1;
        if (m && !P && snowing) {
          outline(m, c); seen = true;
          lost = pile.top.some(v => v < H) ? 0 : lost + 1;
          if (lost > 50 && !told) { told = true; report(Error("The snow can't find you in the picture, so it only piles up at the bottom. More light or a plainer background helps")); }
        }
        if (handFinder && !P && snowing && (hands.list.length || ++idle % 3 === 0)) {     // looks less often while no hand is up
          await new Promise(requestAnimationFrame);             // don't do both searches in one frame

          const t2 = performance.now(), found = await handFinder(small(im, w, c)); cost.hands = performance.now() - t2;
          const [x, y, rw, rh] = c.rect, [u0, v0, u1, v1] = c.uv; hands.update(found.map(l => l.map(p => [x + (p.x - u0) / (u1 - u0) * rw, y + (p.y - v0) / (v1 - v0) * rh])), performance.now() / 1000);
        }
      } catch (e) { c = null; watch.error = e.message; if (++lost > 8 && !told) { told = true; report(Error('Figure detection has a problem: ' + e.message)); } await sleep(500); }
      await sleep(Math.max(10, (balls.held || hands.list.length > 1 ? 50 : 80) - (performance.now() - t0)));   // a throw is quick, so look more often
    }
  } finally { watching = false; seen = false; if (snowing) setTimeout(() => finder && snowing && watch(t), 500); }
}
function snow(dt, now) {
  const s = U.snow.value, storm = P && P.mode === 'blizzard' && !P.homing, k = Math.min(1, dt * 1.6), gust = Math.sin(now * .0004) * 60;
  s.x += ((storm ? 1.1 : snowing ? .3 : -.1) - s.x) * k; s.y += ((storm ? 2300 : gust) - s.y) * k; s.z += ((storm ? 420 : 150) - s.z) * k;
  if (P && !keep) pile.noBody();              // the person has just turned into pixels
  U.maskOn.value = frozen || !snowing || !(P ? keep : seen) ? 0 : 1;
  if (snowing) hands.step(dt, now / 1000, pile);
  if (snowing || !pile.empty) { pile.step(dt, snowing); pileTex.needsUpdate = true; }
  if (s.x <= 0) { s.x = 0; if (pile.empty) return false; }
  U.snowAt.value.x += s.y * dt; U.snowAt.value.y += s.z * dt; U.time.value = now / 1000; return true;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
  if (P) {
    if (!P.hold) { acc = Math.min(acc + dt, .05); while (acc >= 1 / 60) { acc -= 1 / 60; step(1 / 60); if (P.done) { finish(); break; } } }
    render(now); dirty = true;
  } else if (frozen || now < glitchEnd) {
    U.rect.value.set(...cam.rect); U.uvr.value.set(...cam.uv); U.amt.value = frozen ? 0 : 1; U.time.value = (now - glitchStart) / 1000;
    draw(S.flat, null, true); if (!frozen) drawMe(); dirty = true;
  } else if (dirty || U.snow.value.x > 0 || !pile.empty || dog?.on || trolls?.on || balls.busy) { gl.setRenderTarget(null); gl.clear(); dirty = false; }     // idle costs nothing
  const snowy = snow(dt, now);        // back to front: snow on the person, the dog, the drift, falling flakes
  if (snowy && !pile.empty) { U.part.value = 0; draw(S.pile, null); }
  if (dog?.on) { dog.step(dt, x => pile.height(x)); drawDog(); dirty = true; }
  if (trolls?.on) { trolls.step(dt, x => pile.height(x)); for (const o of trolls.list) if (!o.gone && o.gy > 4 && o.y === 0 && o.gait > .3) pile.press(o.x, o.s * .3, o.s * .004); drawTrolls(); dirty = true; }
  if (snowy) { if (!pile.empty) { U.part.value = 1; draw(S.pile, null); } draw(S.snow, null); dirty = true; }
  if (P || frozen || !snowing) { if (balls.held) balls.held = null; }
  if (snowing || balls.busy) { balls.step(dt, now / 1000, P || frozen || !snowing ? [] : hands.list, pile); const [b, s] = balls.fill(U); if (b) draw(S.balls, null); if (s) draw(S.splats, null); if (b || s) dirty = true; }
  if (bits.length || pile.clumps.length || pile.puffs.length || frame.dirty) {
    c2.clearRect(0, 0, W, H); frame.dirty = bits.length + pile.clumps.length + pile.puffs.length > 0;
    for (const p of pile.puffs) { c2.globalAlpha = .42 * (1 - p.t) * Math.min(1, p.t * 12); c2.drawImage(PUFF, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
    c2.globalAlpha = 1;
    for (const b of pile.clumps) { const c = Math.cos(b.a || 0), s = Math.sin(b.a || 0), r = b.r * 1.25; c2.setTransform(c, s, -s, c, b.x, b.y); c2.drawImage(CHUNKS[b.k || 0], -r, -r, r * 2, r * 2); }
    c2.setTransform(1, 0, 0, 1, 0, 0);
    for (const b of bits) { b.vy += H * 1.5 * dt; b.vx *= 1 - 1.1 * dt; if (b.vy > H * .4) b.vy = H * .4; b.x += b.vx * dt + Math.sin(b.r) * 1.5; b.y += b.vy * dt; b.r += b.s * dt;
      c2.save(); c2.translate(b.x, b.y); c2.rotate(b.r); c2.scale(1, Math.abs(Math.cos(b.r * 1.3)) + .1); c2.fillStyle = b.c; c2.fillRect(-b.w / 2, -b.w / 3, b.w, b.w * .66); c2.restore(); }
    bits = bits.filter(b => b.y < H + 40);
  }
}
requestAnimationFrame(frame);
cv.addEventListener('webglcontextlost', () => { if (P) show(cam, true).catch(() => {}).finally(() => location.reload()); else location.reload(); });
obs.on.ready = () => { tellSnow(); // if a reload or lost connection interrupted an effect, bring the camera back
  try { const h = JSON.parse(localStorage.getItem('hidden')); if (h && !P) show(h, true).catch(() => {}); } catch {}
  const info = ctx.getExtension('WEBGL_debug_renderer_info'), name = info ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  if (/swiftshader|basic render/i.test(name)) report(Error('Effects are running without your graphics card and will be slow. In OBS: Settings > Advanced > turn on Browser Source Hardware Acceleration, then restart OBS'));
};
obs.on.event = (type, d) => { if (type === 'CustomEvent' && d.app === 'pixelburst' && d.fx) run(d).catch(report); };
obs.start();
// Reload when the overlay's files change. OBS otherwise keeps running the old page until its cache is refreshed by hand.
async function files() {
  let all = '';
  for (const f of ['overlay.html', 'overlay.js', 'shaders.js', 'snow.js', 'common.js', 'dog.js', 'hands.js', 'trolls.js', 'snowball.js']) { const r = await fetch('/' + f); if (!r.ok) { if (f === 'dog.js' || f === 'hands.js' || f === 'trolls.js') continue; throw Error(f); } all += await r.text(); }
  return all;
}
// Prepares an effect's shader without freezing the page. Its first draw would otherwise wait for it
const ready = k => once('shader ' + k, () => gl.compileAsync(S[k], camera));
// The first use of the dog and the finders takes seconds, so get that over with while nothing is showing
let warm = false;
(async () => {
  await sleep(800); const c = canvas(384, 216), idle = async () => { while (P || snowing || frozen || starting || dog?.on || trolls?.on || glitchEnd > performance.now()) await sleep(500); }; c.fillRect(0, 0, 384, 216);
  await dogReady; if (dog) await ready('dog'); await idle(); if (dog) { U.dog.value.set(W / 2, H * .9, H * .165, 1); draw(S.dog, trailA); gl.setRenderTarget(trailA); gl.clear(); }
  await trollsReady; if (trolls) await ready('trolls'); await idle(); if (trolls) { U.trA.value.forEach(v => v.set(0, 0, 0, 0)); U.trA.value[0].set(W / 2, H * .9, H * .1, 0); draw(S.trolls, trailA); gl.setRenderTarget(trailA); gl.clear(); }
  await idle(); try { await (await getFinder())(c.canvas); } catch {}
  await idle(); try { await (await getHands())(c.canvas); } catch {}
  await ready('balls'); await ready('splats'); await idle(); U.ball.value[0].set(W / 2, H / 2, 50, .5); U.splat.value[0].set(W / 2, H / 2, 100, .1); draw(S.balls, trailA); draw(S.splats, trailA); gl.setRenderTarget(trailA); gl.clear(); balls.fill(U);
  warm = true;
})();
(async () => {
  let mine = null, seenNew = null; await sleep(1500);
  for (;; await sleep(4000)) try {
    const now = await files(); mine ??= now;
    if (now === mine) { seenNew = null; continue; }
    if (now === seenNew && !P && !dog?.on && !trolls?.on && !snowing && !frozen && !starting) return location.reload();   // unchanged for one more check, and nothing on screen
    seenNew = now;
  } catch {}                                       // server not running: try again later
})();

// For the tests only
window.PB = { balls, drawTrolls, get trolls() { return trolls; }, get warm() { return warm; }, hands, cost, get keep() { return keep; }, get handsReady() { return !!handFinder; }, drawDog: () => { dog.y ??= 0; drawDog(); }, get dog() { return dog; }, get P() { return P; }, get frozen() { return frozen; }, get glitching() { return glitchEnd > performance.now(); }, pile, get seen() { return seen; }, get watchError() { return watch.error; }, get snow() { return U.snow.value.x; }, ptr, step, gl, W, H,
  adv(s) { for (let i = 0; i < s * 60 && P && !P.done; i++) step(1 / 60); render(performance.now()); },
  homes() { const o = [], u = U.org.value, c = U.cell.value; for (let i = 0; i < P.n; i++) o.push(u.x + (i % P.cols + .5) * c.x, u.y + ((i / P.cols | 0) + .5) * c.y); return o; },
  positions() { const b = new Float32Array(P.n * 4); gl.readRenderTargetPixels(P.a, 0, 0, P.cols, P.rows, b); return b; } };
