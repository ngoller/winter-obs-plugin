// Snow that piles up: along the bottom of the picture, and on top of whoever is in it.
// Kept per column, N columns across the overlay. All values are overlay pixels.
// The drift has a mass m and a density r in each column, and its height g is m / r: powder is light and tall, pressed snow is dense and low.
export const N = 480, MW = 240, MH = 135;
const NONE = 1e6;   // "nobody in this column"
const FRESH = .3, PACKED = .92;   // density of new powder, and the most a hand can press it
const packed = r => { const t = Math.max(0, Math.min(1, (r - .5) / .36)); return t * t * (3 - 2 * t); };

export class Pile {
  constructor(W, H) {
    Object.assign(this, { W, H, dx: W / N, g: new Float32Array(N), b: new Float32Array(N), top: new Float32Array(N).fill(NONE), next: new Float32Array(N), data: new Float32Array(N * 4), clumps: [], puffs: [], t: 0, depth: 0, m: new Float32Array(N), r: new Float32Array(N).fill(FRESH), slip: new Uint8Array(N) });
    const ph = [1, 2, 3].map(() => Math.random() * 9);
    this.drift = Float32Array.from({ length: N }, (_, i) => { const x = i / N; return .72 + .2 * Math.sin(x * 5 + ph[0]) + .1 * Math.sin(x * 13 + ph[1]) + .05 * Math.sin(x * 31 + ph[2]); });
  }
  clear() { this.g.fill(0); this.m.fill(0); this.r.fill(FRESH); this.b.fill(0); this.clumps = []; this.puffs = []; this.depth = 0; }
  noBody() { for (let i = 0; i < N; i++) this.shed(i, 1); this.top.fill(NONE); }
  height(x) { return this.g[Math.max(0, Math.min(N - 1, x / this.dx | 0))]; }
  add(i, mass, dens) {               // new snow mixes with what is there
    if (i < 0 || i >= N || mass <= 0) return; const v = this.g[i] + mass / dens; this.m[i] += mass; this.r[i] = Math.max(FRESH, Math.min(PACKED, this.m[i] / v)); this.g[i] = this.m[i] / this.r[i];
  }
  take(i, high) { const h = Math.min(this.g[i], high), mass = h * this.r[i]; this.g[i] -= h; this.m[i] = Math.max(0, this.m[i] - mass); return mass; }
  squash(i, by) {                    // presses a column down; the snow gets denser instead of going anywhere. Returns how far it gave way
    const g = this.g[i], to = Math.max(this.m[i] / PACKED, g - by); if (to >= g || g <= 0) return 0; this.r[i] = this.m[i] / to; this.g[i] = to; return g - to;
  }
  press(x, half, by) { for (let i = Math.max(0, (x - half) / this.dx | 0); i < Math.min(N, (x + half) / this.dx); i++) this.squash(i, by); }
  puff(x, y, vx, vy, r, life) { if (this.puffs.length < 260) this.puffs.push({ x, y, vx, vy, r, life, t: 0, k: Math.random() * 6.28 }); }
  chunk(x, y, vx, vy, r, pack, m) { if (this.clumps.length < 300) this.clumps.push({ x, y, vx, vy, r, m, pack, a: Math.random() * 6.28, w: (Math.random() - .5) * 9, k: Math.random() * 6 | 0 }); }
  // A hand in the drift. Pressing down packs the snow; what won't pack is ploughed to the side the hand moves to. Fast hands throw some, slow ones pick some up.
  scoop(h, dt) {
    const { g, dx, H, W } = this, k = Math.min(1, dt * 16), a = Math.max(0, Math.ceil((h.x - h.half) / dx)), z = Math.min(N - 1, Math.floor((h.x + h.half) / dx)); let sum = 0, dens = FRESH;
    const fast = Math.min(1, Math.max(0, Math.hypot(h.vx, Math.min(0, h.vy)) / W - .25) * 1.5), down = Math.max(.25, Math.min(1, .3 + h.vy / (H * .5) - Math.abs(h.vx) / W));
    for (let i = a; i <= z; i++) {
      const u = (i * dx - h.x) / h.half, d = (g[i] - Math.max(0, H - (h.low - h.half * .45 * u * u))) * k; if (d <= 0) continue;
      const rest = d - this.squash(i, d * down); if (rest <= .01) continue;
      let mass = this.take(i, rest); dens = this.r[i];
      if (h.load !== undefined && h.load < 420) { const t = mass * .3; h.load += t; mass -= t; }
      if (fast && rest > .4 && Math.random() < fast * .4) { const t = mass * .6, q = Math.random(); mass -= t;
        this.chunk(i * dx, H - g[i] - 6, h.vx * (.35 + .5 * q) + (Math.random() - .5) * 160, Math.min(0, h.vy) * .6 - H * (.12 + .4 * fast * Math.random()), (3 + 9 * q * q) * W / 1920, packed(dens), t);
        if (q < .5) this.puff(i * dx, H - g[i] - 8, h.vx * .3, -60 - 120 * q, (10 + 26 * q) * W / 1920, .6 + q); }
      sum += mass;
    }
    if (sum <= 0) return 0;
    // A heap higher than the hand can hold back spills over it and falls behind
    let base = 0; for (let i = 0; i < N; i += 8) base += g[i] / (N / 8); const over = i => Math.max(0, Math.min(.9, (Math.max(g[Math.min(N - 1, i)] || 0, g[Math.max(0, Math.min(N - 1, i))]) - base * 1.25 - H * .03) / (H * .10)));
    let right = .5 + .5 * Math.max(-1, Math.min(1, h.vx / (W * .1))); const spill = right > .5 ? over(z + 8) : over(a - 8); right = right > .5 ? right * (1 - spill) : 1 - (1 - right) * (1 - spill);
    const reach = 26, all = reach * (reach + 1) / 2, loose = Math.max(FRESH, dens * .88);
    for (let j = 1; j <= reach; j++) { const w = (reach + 1 - j) / all * sum; this.add(z + j, w * right, loose); this.add(a - j, w * (1 - right), loose); }
    this.slump(120);                  // a pushed heap keeps sliding, so it grows wide instead of tall
    return sum;
  }
  // Snow rests until it is too steep, then slides until it is a good deal flatter. Packed snow stands almost upright; powder doesn't.
  slump(times) {
    const { g, r, slip, dx } = this; let moved = 0;
    for (let k = 0; k < times; k++) for (let j = 0; j < N - 1; j++) {
      const i = k & 1 ? N - 2 - j : j, d = g[i] - g[i + 1], hi = d > 0 ? i : i + 1, lo = d > 0 ? i + 1 : i, steep = Math.abs(d) / dx, hold = 1 + 2.6 * packed(r[hi]);
      if (steep > hold) slip[i] = 1; else if (steep < hold * .66) slip[i] = 0;
      if (!slip[i]) continue; const by = (Math.abs(d) - hold * .64 * dx) * .3; if (by <= 0) continue;
      const mass = this.take(hi, by); this.add(lo, mass, Math.max(FRESH, r[hi] * .96)); moved += by;
      if (by > dx * .5 && Math.random() < .02) this.puff(lo * dx, this.H - g[lo], (lo - hi) * 70, -20, 8 + Math.random() * 14, .7);
    }
    return moved;
  }
  shed(i, part) {                  // snow falls off the person in lumps
    const m = this.b[i] * part; if (m < .3) { this.b[i] -= m; return; } this.b[i] -= m;
    if (Math.random() < .5) this.chunk((i + .5) * this.dx, this.top[i] - m * .5, (Math.random() - .5) * 90, 20 + Math.random() * 60, Math.min(13, 1.5 + Math.sqrt(m) * (.6 + 1.2 * Math.random())) * this.W / 1920, .3, m * .6);
    if (m > 3 && Math.random() < .12) this.puff((i + .5) * this.dx, this.top[i], (Math.random() - .5) * 60, 10, 8 + Math.random() * 16, .8);
  }
  // Takes the person mask (MW x MH alpha values, already placed in overlay space) and follows their outline.
  setMask(a) {
    const { next, top, b, H } = this, sy = H / MH;
    for (let i = 0; i < N; i++) {
      const f = Math.max(0, Math.min(MW - 1, (i + .5) / N * MW - .5)), c0 = f | 0, c1 = Math.min(MW - 1, c0 + 1), w = f - c0, at = y => a[y * MW + c0] * (1 - w) + a[y * MW + c1] * w;
      let y = 0, run = 0; next[i] = NONE;
      for (; y < MH; y++) { if (at(y) > 128) { if (++run === 6) { const s = y - 5, v = at(s), p = s ? at(s - 1) : v; next[i] = s ? (s + .5 - (v - 128) / Math.max(1, v - p)) * sy : 0; break; } } else run = 0; }
    }
    // Follow sideways movement: find the shift (in fractions of a column) that lines the old outline up with the new one
    const miss = s => { let e = 0, n = 0; for (let i = 14; i < N - 14; i += 2) { const p = top[i - s], q = next[i]; if (p < H || q < H) { e += Math.min(160, Math.abs(p - q)); n++; } } return n ? e / n + Math.abs(s) * .1 : 0; };
    let best = 0, low = miss(0) * .97; for (let s = -14; s <= 14; s++) { const e = miss(s); if (e < low) { low = e; best = s; } }
    if (best > -14 && best < 14) { const l = miss(best - 1), m = miss(best), r = miss(best + 1), d = l + r - 2 * m; if (d > 0) best += Math.max(-.5, Math.min(.5, (l - r) / (2 * d))); }
    if (Math.abs(best) > .05) { const old = b.slice(), was = top.slice();
      for (let i = 0; i < N; i++) { const x = i - best, j = Math.floor(x), f = x - j; b[i] = (old[j] || 0) * (1 - f) + (old[j + 1] || 0) * f; top[i] = was[Math.round(x)] ?? NONE; } }
    const prev = top.slice();
    for (let i = 0; i < N; i++) {
      let jump = Infinity; for (let j = Math.max(0, i - 4); j <= Math.min(N - 1, i + 4); j++) jump = Math.min(jump, Math.abs(next[i] - prev[j]));   // near a steep edge, a small misfit isn't a jump
      if (next[i] >= H) { this.shed(i, 1); top[i] = NONE; continue; }
      if (jump > H * .045 && top[i] < H) this.shed(i, .65); else if (Math.abs(best) > 6) this.shed(i, .15);
      top[i] = jump > H * .03 ? next[i] : top[i] + (next[i] - top[i]) * .55;
    }
  }
  // Snow on the person grows towards a depth set by how flat they are there: deep on the head and shoulders, none on steep sides
  settle(dt, on) {
    const { b, top, H, dx } = this; let wide = 0; for (let i = 0; i < N; i++) if (top[i] < H * .97) wide++;
    this.found = wide; const most = Math.min(H * .075, Math.max(H * .02, wide * dx * .085)) + this.depth, reach = 5; let want = this.want ??= new Float32Array(N), tmp = this.tmp ??= new Float32Array(N);
    for (let i = 0; i < N; i++) {
      want[i] = 0; if (top[i] >= H * .97) continue;
      const near = j => { j = Math.max(0, Math.min(N - 1, j)); return Math.min(top[j], top[i] + reach * dx * 4); }, l = near(i - reach), r = near(i + reach);
      const slope = Math.max(Math.abs(r - l) / 2, Math.min(Math.abs(l - top[i]), Math.abs(r - top[i]))) / (reach * dx); want[i] = most / (1 + (slope * 1.05) ** 4);
    }
    for (let k = 0; k < 3; k++) { for (let i = 0; i < N; i++) tmp[i] = top[i] < H ? (2 * want[i] + (want[i - 1] ?? 0) + (want[i + 1] ?? 0) + (want[i - 2] ?? 0) + (want[i + 2] ?? 0)) / 6 : 0; [want, tmp] = [tmp, want]; }
    const steep = dx * (1.1 + this.depth / (H * .2));                 // a tall heap needs a wide base, so no spikes
    for (let i = 0; i < N; i++) want[i] = Math.min(want[i], (want[i - 1] ?? 0) + steep);
    for (let i = N - 1; i >= 0; i--) want[i] = Math.min(want[i], (want[i + 1] ?? 0) + steep);
    if (on) for (let i = 0; i < N; i++) { const d = want[i] - b[i]; b[i] += d > 0 ? Math.min(d * dt / 9, H * .006 * dt) : d * Math.min(1, dt / 1.6); }
  }
  step(dt, on) {
    const { g, b, top, dx, H, W } = this; this.t += dt;
    // No upper limit: a quick first layer, then about 2 px a second for as long as it snows
    this.depth = on ? this.depth + dt * H * .0008 : 0;
    const { m, r } = this;
    if (!on) { const k = Math.exp(-dt * 1.5); for (let i = 0; i < N; i++) { m[i] = Math.max(0, m[i] * k - dt * 8 * r[i]); g[i] = m[i] / r[i]; b[i] = Math.max(0, b[i] * k - dt * 8); } }
    else for (let i = 0; i < N; i++) {
      if (g[i] < H * 1.1) this.add(i, this.drift[i] * H * dt * (.0043 + .006 * Math.exp(-g[i] / (H * .08))) * FRESH, FRESH);
      const sink = Math.min(.62, .36 + .5 * g[i] / H); if (r[i] < sink && g[i] > 0) { r[i] += (sink - r[i]) * Math.min(1, dt / 14); g[i] = m[i] / r[i]; }      // powder settles under its own weight
    }
    this.settle(dt, on);
    this.slump(8);
    for (let i = 0; i < N - 1; i++) { const d = g[i] - g[i + 1], hi = d > 0 ? i : i + 1, by = Math.abs(d) * .045 * (1 - packed(r[hi])); if (by > .01) this.add(d > 0 ? i + 1 : i, this.take(hi, by), r[hi]); }      // wind rounds off loose crests
    for (const c of this.clumps) { c.vy += H * 1.1 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a = (c.a || 0) + (c.w || 0) * dt; const i = Math.max(0, Math.min(N - 1, c.x / dx | 0));
      if (c.y > H - g[i] && c.vy > 0) { c.dead = true; if (!on) continue; const half = Math.max(1, Math.round(c.r * .8 / dx)), hard = Math.min(1, c.vy / H);       // lands: dents the powder, breaks up and joins the drift
        for (let j = -half; j <= half; j++) if (g[i + j] > 0) this.squash(i + j, c.r * .35 * hard);
        for (let j = -half; j <= half; j++) this.add(i + j, c.m / (2 * half + 1), .42 + .4 * (c.pack || 0));
        if (c.r > 6 * W / 1920) for (let j = 0; j < 3; j++) this.puff(c.x, H - g[i], (Math.random() - .5) * 170, -30 - 90 * Math.random(), c.r * (.8 + Math.random()), .6);
        if (c.r > 11 * W / 1920) for (let j = 0; j < 3; j++) this.chunk(c.x, H - g[i] - 4, c.vx * .3 + (Math.random() - .5) * 220, -H * (.08 + .12 * Math.random()), c.r * .33, c.pack, c.m * .04); } }
    if (this.clumps.length) this.clumps = this.clumps.filter(c => !c.dead && c.y < H + 60);
    for (const p of this.puffs) { p.t += dt / p.life; const q = Math.exp(-dt * 3); p.vx *= q; p.vy = p.vy * q + 26 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.r * .9 * dt; }
    if (this.puffs.length) this.puffs = this.puffs.filter(p => p.t < 1);
    for (let i = 0; i < N; i++) { const l = Math.max(0, i - 1), r = Math.min(N - 1, i + 1); this.data[i * 4] = g[i]; this.data[i * 4 + 1] = top[i]; this.data[i * 4 + 2] = (b[l] + 2 * b[i] + b[r]) / 4; this.data[i * 4 + 3] = packed(this.r[i]); }
  }
  get empty() { return !this.clumps.length && !this.puffs.length && !this.g.some(v => v > .2) && !this.b.some(v => v > .2); }
}

// Finds the person in a picture. Everything runs on this computer.
export async function loadFinder() {
  if (!window.SelfieSegmentation) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/selfie/selfie_segmentation.js'; s.onload = ok; s.onerror = () => no(Error('missing file')); document.head.append(s); });
  const f = new window.SelfieSegmentation({ locateFile: n => '/vendor/selfie/' + n }); let got;
  f.setOptions({ modelSelection: 0, selfieMode: false }); f.onResults(r => { got = r.segmentationMask; }); await f.initialize();
  let turn = Promise.resolve();          // one picture at a time
  return image => turn = turn.catch(() => {}).then(async () => { got = null; await f.send({ image }); return got; });
}

// GLSL
export const PILE_F = C => C + `in vec2 uv; uniform sampler2D tS; uniform float time,part; out vec4 o;   // part 0: snow on the person, 1: the drift
float h1(vec2 p){return h3(p).x;}
float vn(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
vec3 col(float x){float f=clamp(x/res.x*${N}.-.5,0.,${N - 1}.); int i=int(f); vec3 a=texelFetch(tS,ivec2(i,0),0).xyz,b=texelFetch(tS,ivec2(min(i+1,${N - 1}),0),0).xyz; return abs(a.y-b.y)>60.?(fract(f)<.5?a:b):mix(a,b,fract(f));}
float dens(float x){float f=clamp(x/res.x*${N}.-.5,0.,${N - 1}.); int i=int(f); return mix(texelFetch(tS,ivec2(i,0),0).w,texelFetch(tS,ivec2(min(i+1,${N - 1}),0),0).w,fract(f));}
vec3 tint(vec2 p,float deep,float tilt){ float n=vn(p*.05)*.5+vn(p*.17)*.3+vn(p*.6)*.2;
 vec3 c=mix(vec3(.985,.99,1.),vec3(.66,.76,.9),smoothstep(0.,1.,deep)); c*=.93+.1*n+clamp(tilt,-1.,1.)*.10*(1.-smoothstep(0.,.35,deep));
 float s=step(.9965,h1(floor(p*.5))); return c+s*pow(.5+.5*sin(time*2.5+h1(floor(p*.5)+3.)*60.),8.)*.5; }
void main(){ vec2 p=vec2(uv.x,1.-uv.y)*res; float u=res.x/1920.; vec3 c=col(p.x),l=col(p.x-10.*u),r=col(p.x+10.*u); vec4 a=vec4(0);
 float rough=(vn(p*.09/u)-.5)*5.*u+(vn(p*.4/u)-.5)*2.5*u;
 if(part<.5&&c.z>.4){ float ease=min(1.,c.z/8.),up=c.y-c.z+rough*ease,lo=c.y+(c.z*.32+3.*u)*ease+rough*1.6*ease; float in_=smoothstep(-.8,.8,p.y-up)*smoothstep(-1.5,1.5,lo-p.y)*ease;
  float tilt=((r.y-r.z)-(l.y-l.z))/(20.*u)*-.6; a=vec4(tint(p,(p.y-up)/(c.z*1.6+8.),tilt)*in_,in_);
  float sh=.3*ease*(1.-in_)*step(lo,p.y+2.)*exp(-(p.y-lo)/(9.*u)); a.a=max(a.a,sh); }
 if(part>.5&&c.x>.4){ float hard=dens(p.x); float up=res.y-c.x+rough*mix(1.25,.35,hard)*min(1.,c.x/10.),in_=smoothstep(-.9,.9,p.y-up)*min(1.,c.x/4.); float tilt=(r.x-l.x)/(20.*u)*1.6;
  vec3 k=tint(p,(p.y-up)/(res.y*.2),tilt); float crust=hard*exp(-max(p.y-up,0.)/(70.*u)); k=mix(k,k*vec3(.86,.91,.985)+(vn(vec2(p.x*.03,p.y*.16)/u)-.5)*.05,crust); a=mix(a,vec4(k,1),in_); a.a=max(a.a,.22*(1.-in_)*exp((p.y-up)/(12.*u))*step(p.y,up)*min(1.,c.x/20.)); }
 o=a; }`;
