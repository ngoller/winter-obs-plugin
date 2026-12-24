// Hands that move the snow. loadHands finds them in the picture; Hands follows them between pictures and digs into the drift.
export async function loadHands() {
  if (!window.Hands) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/hands/hands.js'; s.onload = ok; s.onerror = () => no(Error('missing file')); document.head.append(s); });
  const f = new window.Hands({ locateFile: n => '/vendor/hands/' + n }); let got = [];
  f.setOptions({ maxNumHands: 2, modelComplexity: 0, minDetectionConfidence: .55, minTrackingConfidence: .5, selfieMode: false }); f.onResults(r => { got = r.multiHandLandmarks || []; }); await f.initialize();
  let turn = Promise.resolve();          // one picture at a time
  return image => turn = turn.catch(() => {}).then(async () => { got = []; await f.send({ image }); return got; });
}

export class Hands {
  constructor(W, H) { Object.assign(this, { W, H, list: [], gone: [] }); }
  clear() { this.list = []; this.gone = []; }
  // found: for each hand, its points in overlay pixels. now: seconds
  update(found, now) {
    let seen = found.map(pts => {
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), l = Math.min(...xs), r = Math.max(...xs), size = Math.max(Math.hypot(pts[9][0] - pts[0][0], pts[9][1] - pts[0][1]), 1.25 * Math.hypot(pts[17][0] - pts[5][0], pts[17][1] - pts[5][1]));
      return { size, px: (pts[0][0] + pts[5][0] + pts[17][0]) / 3, py: (pts[0][1] + pts[5][1] + pts[17][1]) / 3, x: (l + r) / 2, half: Math.max(this.W * .025, (r - l) / 2 * 1.15), low: Math.max(...ys) + this.H * .012 };
    });
    const far = (a, b) => Math.hypot(a.px - b.px, a.py - b.py);
    seen = seen.filter((h, i) => !seen.slice(0, i).some(o => far(o, h) < (o.size + h.size) * .15));       // the tracker sometimes reports one hand twice
    // Two hands are matched together, by the shortest total way, so they don't swap places when close. A swap looks like a very fast move
    const match = new Map(), L = this.list, reach = this.W * .22;
    if (seen.length === 2 && L.length === 2) { const [a, b] = seen, same = far(L[0].to, a) + far(L[1].to, b) <= far(L[0].to, b) + far(L[1].to, a), o = same ? L : [L[1], L[0]]; if (far(o[0].to, a) < reach) match.set(a, o[0]); if (far(o[1].to, b) < reach) match.set(b, o[1]); }
    else for (const [, h, o] of seen.flatMap(h => L.map(o => [far(o.to, h), h, o])).filter(p => p[0] < reach).sort((a, b) => a[0] - b[0])) if (!match.has(h) && ![...match.values()].includes(o)) match.set(h, o);
    for (const h of seen) {
      const near = match.get(h);
      if (!near) { const i = this.gone.findIndex(o => far(o, h) < reach), load = i < 0 ? 0 : this.gone.splice(i, 1)[0].load; L.push({ ...h, vx: 0, vy: 0, to: h, at: now, load, gain: 1, move: 0, up: 0, go: [0, 0], n: 1, past: [[now, h.size, h.px, h.py]] }); continue; }
      const dt = Math.max(.02, now - near.at); near.vx = near.vx * .4 + (h.x - near.to.x) / dt * .6; near.vy = near.vy * .4 + (h.low - near.to.low) / dt * .6; near.to = h; near.at = now; near.n++;
      near.past = near.past.filter(p => now - p[0] < .42); const old = near.past.find(p => now - p[0] < .3); near.past.push([now, h.size, h.px, h.py]);
      if (!old) { near.gain = 1; near.move = near.up = 0; near.go = [0, 0]; continue; }
      const sizes = near.past.slice(0, -1).map(p => p[1]).sort((a, b) => a - b); near.gain = h.size / (sizes.length > 2 ? sizes[1] : sizes[0]);          // how much bigger it got: pushed towards the camera. The very smallest may be a bad reading
      const t = Math.max(.12, now - old[0]); near.go = [(h.px - old[2]) / t, (h.py - old[3]) / t]; near.move = Math.hypot(...near.go); near.up = -near.go[1];      // palm speed over the last .3 s
    }
  }
  step(dt, now, pile) {
    this.list = this.list.filter(h => { if (now - h.at < .35) return true; if (h.load > 1) this.gone.push({ px: h.px, py: h.py, load: h.load, at: now }); return false; });
    this.gone = this.gone.filter(o => now - o.at < 1.5);         // a hand that is found again still has its snow
    for (const h of this.list) { const k = Math.min(1, dt * 20); h.x += (h.to.x - h.x) * k; h.low += (h.to.low - h.low) * k; h.half += (h.to.half - h.half) * k; h.px += (h.to.px - h.px) * k; h.py += (h.to.py - h.py) * k; h.size += (h.to.size - h.size) * k; h.load *= Math.exp(-dt * .15); if (pile.scoop(h, dt) > .5) h.dug = now; }
  }
}
