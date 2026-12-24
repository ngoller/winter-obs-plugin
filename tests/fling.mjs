// Fake hands through the real Hands and Snowballs, with the tracker's jitter, swaps, doubles and dropouts.
// Pushing snow must never throw a ball; making one and flinging it must. Run: node tests/fling.mjs
import { readFileSync } from 'fs';
const dir = process.argv[2] ? process.argv[2] + '/' : new URL('../web/', import.meta.url), load = f => import('data:text/javascript,' + encodeURIComponent(readFileSync(typeof dir === 'string' ? dir + f : new URL(f, dir), 'utf8')));
const { Hands } = await load('hands.js'), { Snowballs } = await load('snowball.js');
const W = 1920, H = 1080, R = Math.random, S = Math.sin, g = () => R() + R() + R() - 1.5, ease = (t, a, d) => Math.max(0, Math.min(1, (t - a) / d));
const points = (x, y, s) => { const p = Array.from({ length: 21 }, () => [x + g() * 6, y + g() * 6]); p[0] = [x + g() * 6, y + s * .55 + g() * 6]; p[5] = [x - s * .4 + g() * 5, y - s * .4]; p[9] = [x, y - s * .45 + g() * 8]; p[17] = [x + s * .4 + g() * 5, y - s * .3]; p[12] = [x, y - s * 1.2]; return p; };
function run(T, pose, digging) {
  const hs = new Hands(W, H), b = new Snowballs(W, H), at = []; let made = false, t = 0, next = 0;
  const pile = { puff() {}, chunk() {}, scoop(h) { if (!digging(t)) return 0; h.load = Math.min(420, h.load + 8); return 5; } };
  for (; t < T; t += 1 / 60) {
    if (t >= next) {
      next = t + .055 + R() * .03; const f = pose(t).filter(() => R() > .06).map(p => points(p[0], p[1], p[2] * (1 + g() * .07)));
      if (R() < .3) f.reverse(); if (R() < .08 && f.length === 1) f.push(f[0].map(p => [p[0] + g() * 14, p[1] + g() * 14])); hs.update(f, t);
    }
    hs.step(1 / 60, t, pile); const n = b.thrown; b.step(1 / 60, t, hs.list, pile); made ||= !!b.held; if (b.thrown > n) at.push(t);
  }
  return { made, at };
}
const start = t => t < 1 && [[700, 850, 140], [1200, 850, 140]], cup = (t, x = 950, y = 650, s = 140) => [[x - 125 - 12 * S(t * 14), y, s], [x + 125 + 12 * S(t * 14), y, s]], scoop = t => t < 1, make = t => start(t) || cup(t);
// name: seconds, hands at time t, digging?, ball wanted (null: either), throw wanted
const stories = {
  'push snow with one hand': [12, t => [[960 + 600 * S(t * 2.2), 850 + 60 * S(t * 5), 140]], () => 1, 0, 0],
  'push snow, hands side by side': [12, t => [[820 + 420 * S(t * 2), 860, 140], [1100 + 420 * S(t * 2), 860, 145]], () => 1, null, 0],
  'push snow, hands crossing': [12, t => [[960 + 450 * S(t * 2), 860, 140], [960 - 450 * S(t * 2), 830, 140]], () => 1, null, 0],
  'hands together without snow': [6, t => cup(t), () => 0, 0, 0],
  'make a ball and hold it': [10, make, scoop, 1, 0],
  'make a ball and carry it about': [10, t => start(t) || cup(t, 950 + 250 * S((t - 1) * .9)), scoop, 1, 0],
  'fling at the camera': [5, t => start(t) || cup(t, 950, 650, 140 * (1 + .9 * ease(t, 3.5, .3))), scoop, 1, 1],
  'fling upwards, one hand': [5, t => t < 3 ? make(t) : [[1075 - 250 * ease(t, 3.8, .25), 650 - 420 * ease(t, 3.8, .25), 140 * (1 + .3 * ease(t, 3.8, .25))], [500, 900, 140]], scoop, 1, 1],
  'fling sideways, one hand': [5, t => t < 3 ? make(t) : [[1075 - 650 * ease(t, 3.8, .3), 650 - 60 * ease(t, 3.8, .3), 140]], scoop, 1, 1],
};
let bad = 0; const N = 300;
for (const [name, [T, pose, dig, ball, thrown]] of Object.entries(stories)) {
  let made = 0, flew = 0, early = 0; for (let i = 0; i < N; i++) { const r = run(T, pose, dig); made += r.made; flew += r.at.length > 0; early += thrown && r.at[0] < 3.4 ? 1 : 0; }
  const ok = (ball === null || (ball ? made > N * .97 : made === 0)) && (thrown ? flew > N * .9 && early < N * .01 : flew < N * .01); bad += !ok;
  console.log(ok ? 'ok  ' : 'FAIL', name.padEnd(32), `ball made ${(made / N * 100).toFixed(0)}%, thrown ${(flew / N * 100).toFixed(1)}%${thrown ? `, too early ${early}` : ''}`);
}
console.log(bad ? `\n${bad} failed` : '\nAll passed'); process.exit(bad ? 1 : 0);
