// Snowballs: scoop snow, press it together with two hands, hold it, then fling it. It bursts on the lens, slides and melts.
// Pushing snow about must never throw one, so each step waits for the one before: snow in the hands -> pressed together -> held still for a moment -> flung
export const MAX = 4;
const R = Math.random, mix = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const FLY = .4, LIFE = 11;

export class Snowballs {
  constructor(W, H) { Object.assign(this, { W, H }); this.clear(); }
  clear() { this.held = null; this.fly = []; this.splats = []; this.press = 0; this.joined = false; this.rest = 0; this.thrown = 0; }
  get busy() { return !!this.held || this.fly.length > 0 || this.splats.length > 0; }
  step(dt, now, hands, pile) {
    const { W, H } = this, two = hands.length > 1 && hands.slice().sort((a, b) => b.size - a.size).slice(0, 2);
    const close = two && Math.hypot(two[0].px - two[1].px, two[0].py - two[1].py) < (two[0].size + two[1].size) * 1.1, calm = hands.every(h => h.move < W * .15), snow = hands.reduce((a, h) => a + h.load, 0);
    if (two) this.joined = close;                    // pressed hands hide each other, so one of them may drop out
    this.press = close && calm ? Math.min(.6, this.press + dt) : Math.max(0, this.press - dt * (two ? 3 : .5));
    const cupped = hands.length > 0 && this.joined;
    this.rest = Math.max(0, this.rest - dt);
    let b = this.held;
    if (!b && close && this.press > .4 && snow > 90 && !this.rest) b = this.held = { x: (two[0].px + two[1].px) / 2, y: (two[0].py + two[1].py) / 2, r: 0, full: 0, pack: 0, a: 0, seed: R() * 40, lost: 0, size: two[0].size, still: 0, fling: 0, seen: 0 };
    if (b) {
      if (hands.length) {
        const by = hands.slice().sort((p, q) => Math.hypot(p.px - b.x, p.py - b.y) - Math.hypot(q.px - b.x, q.py - b.y)), h = by[0], tx = close ? (two[0].px + two[1].px) / 2 : h.px, ty = close ? (two[0].py + two[1].py) / 2 : h.py - h.size * .25;
        const k = Math.min(1, dt * 18), mx = (tx - b.x) * k, my = (ty - b.y) * k; b.x += mx; b.y += my; b.a += mx / Math.max(20, b.r) * .7; b.lost = 0; b.size = mix(b.size, h.size, Math.min(1, dt * 6));
        if (cupped) {                       // made of the snow the hands picked up
          let load = 0; for (const q of hands) { const t = Math.min(q.load, dt * 420); q.load -= t; load += t; }
          b.full = Math.min(1, b.full + load / 300 + dt * .22); const rub = two ? Math.abs(Math.hypot(two[0].vx - two[1].vx, two[0].vy - two[1].vy)) / W : 0; b.pack = Math.min(1, b.pack + dt * (.22 + Math.min(1.4, rub * 3)) * b.full);
          if (b.full < 1 && R() < dt * 16) pile.puff(b.x + (R() - .5) * b.r * 2, b.y + b.r * .6, (R() - .5) * 60, 40, 5 + R() * 6, .5);
        }
        if (b.full > .4 && h.move < W * .15 && h.gain < 1.2) b.still += dt;
        // A fling: the hand holding the ball swings up or across fast, or comes at the camera fast. Judged once per camera picture, and two in a row are needed
        if (h.at !== b.seen) {
          b.seen = h.at; const grew = close ? (two[0].gain + two[1].gain) / 2 > 1.27 : h.gain > 1.32, dug = h.dug && h.at - h.dug < .15, swing = h.move > W * .5 && h.up > h.move * (dug ? .6 : -.35);
          b.fling = b.still > .35 && h.n > 3 && (grew || swing) ? b.fling + 1 : 0; [b.vx, b.vy] = h.go;
        }
      } else b.lost += dt;
      b.r = b.size * (.20 + .36 * Math.sqrt(b.full)) * (1 - .12 * b.pack) * Math.min(1, b.full * 6 + .15);
      if (b.fling > 1 || b.fling && b.lost > .03) this.toss(b, pile);         // a fast hand blurs and is lost, so one good reading is enough then
      else if (b.lost > 1) { this.held = null; pile.chunk(b.x, b.y, 0, 0, b.r, b.pack, b.r * b.r * .5); }     // hands gone: it drops
    }
    for (const f of this.fly) {
      f.t += dt / FLY; const z = Math.min(1, f.t), e = z * z * (1.6 - .6 * z); f.x = mix(f.x0, f.x1, z); f.y = mix(f.y0, f.y1, z) - Math.sin(z * Math.PI) * H * .05; f.r = mix(f.r0, f.r1, e); f.a += dt * 9;
      if (R() < dt * 60) pile.puff(f.x + (R() - .5) * f.r, f.y + (R() - .5) * f.r, (R() - .5) * 120, (R() - .5) * 90, f.r * (.12 + .2 * R()), .5);
      if (f.t >= 1) this.hit(f, pile);
    }
    this.fly = this.fly.filter(f => f.t < 1);
    for (const s of this.splats) {
      s.t += dt; if (s.t > .8 && s.t < LIFE * .7 && R() < dt * 2.2) { const x = (R() - .5) * s.R; pile.chunk(s.x + x, s.y + s.R * (.35 + .5 * R()), 0, 30, H * (.004 + .009 * R()), .5, 60); }      // bits let go of the glass
    }
    this.splats = this.splats.filter(s => s.t < LIFE);
  }
  toss(b, pile) {
    const { W, H } = this, m = mix(b.x, W / 2, .3) + clamp((b.vx || 0) * .16, -W * .2, W * .2), n = mix(b.y, H * .45, .45) + clamp((b.vy || 0) * .08, -H * .12, H * .12);
    this.fly.push({ x0: b.x, y0: b.y, x: b.x, y: b.y, x1: clamp(m, W * .12, W * .88), y1: clamp(n, H * .16, H * .8), r0: b.r, r: b.r, r1: H * (.12 + .07 * b.full), full: b.full, pack: b.pack, a: b.a, seed: b.seed, t: 0 });
    this.held = null; this.press = 0; this.rest = .9; this.thrown++; for (let i = 0; i < 10; i++) pile.puff(b.x, b.y, (R() - .5) * 300, (R() - .5) * 240, 6 + R() * 12, .5);
  }
  hit(f, pile) {
    const { W, H } = this, size = H * (.24 + .10 * f.full) * (1.08 - .16 * f.pack);
    if (this.splats.length >= MAX) this.splats.shift(); this.splats.push({ x: f.x1, y: f.y1, R: size, t: 0, seed: f.seed });
    for (let i = 0; i < 46; i++) { const a = R() * 6.283, v = H * (.25 + 1.15 * R() * R()), d = size * (.2 + .5 * R()); pile.chunk(f.x1 + Math.cos(a) * d, f.y1 + Math.sin(a) * d, Math.cos(a) * v, Math.sin(a) * v - H * .22, H * (.003 + .013 * R() * R()), f.pack * .7, 70); }
    for (let i = 0; i < 34; i++) { const a = R() * 6.283, v = H * (.1 + .5 * R()); pile.puff(f.x1 + Math.cos(a) * size * .5, f.y1 + Math.sin(a) * size * .5, Math.cos(a) * v, Math.sin(a) * v, H * (.02 + .05 * R()), .7 + R() * .6); }
  }
  // ball: x, y, radius, how packed. ball2: turn, seed. splat: x, y, size, age 0..1. splat2: seed, seconds
  fill(U) {
    const b = [...(this.held ? [this.held] : []), ...this.fly].slice(0, MAX), z = [0, 0, 0, 0];
    for (let i = 0; i < MAX; i++) { const o = b[i], s = this.splats[i]; U.ball.value[i].set(...(o ? [o.x, o.y, o.r, o.pack] : z)); U.ball2.value[i].set(...(o ? [o.a, o.seed, o.t || 0, 0] : z)); U.splat.value[i].set(...(s ? [s.x, s.y, s.R, s.t / LIFE] : z)); U.splat2.value[i].set(...(s ? [s.seed, s.t, 0, 0] : z)); }
    return [b.length, this.splats.length];
  }
}

const NOISE = `float n1(vec3 p){return h3(p.xy+p.z*17.3).x;}
float n3(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(n1(i),n1(i+vec3(1,0,0)),f.x),mix(n1(i+vec3(0,1,0)),n1(i+vec3(1,1,0)),f.x),f.y),mix(mix(n1(i+vec3(0,0,1)),n1(i+vec3(1,0,1)),f.x),mix(n1(i+vec3(0,1,1)),n1(i+1.),f.x),f.y),f.z);}
const vec3 K=vec3(-.46,.72,.52);
`;
const QUAD = `vec2 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5);`;
export const BALL_V = C => C + `uniform vec4 ball[${MAX}],ball2[${MAX}]; out vec2 p2; flat out vec4 A,B;
void main(){ A=ball[gl_InstanceID]; B=ball2[gl_InstanceID]; ${QUAD} p2=(q*2.-1.)*1.35; vec2 s=A.xy+vec2(p2.x,-p2.y)*A.z; gl_Position=A.z>0.?vec4(s/res*vec2(2,-2)+vec2(-1,1),0,1):vec4(2,2,2,1); }`;
export const BALL_F = C => C + NOISE + `in vec2 p2; flat in vec4 A,B; out vec4 o;
float bump(vec3 d){ float loose=1.-A.w; return (n3(d*2.6+B.y)-.5)*(.10+.26*loose)+(n3(d*6.5+B.y)-.5)*(.05+.13*loose)+(n3(d*17.+B.y)-.5)*(.025+.035*loose); }
vec3 turn(vec3 v){ float c=cos(B.x),s=sin(B.x); return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z); }
void main(){ float l=length(p2),px=1.5/A.z; vec3 d=vec3(p2,sqrt(max(0.,1.-l*l))); d=normalize(d); float edge=1.+bump(turn(normalize(vec3(p2,.0001)))),cov=smoothstep(edge+px,edge-px,l); if(cov<=0.){ o=vec4(0); return; }
 vec3 n=normalize(vec3(p2/edge,sqrt(max(.0,1.-l*l/(edge*edge)))+.02)),u=normalize(cross(n,vec3(0,1,.13))),v=cross(n,u); float e=.05,b0=bump(turn(n)); vec3 m=normalize(n-(u*(bump(turn(normalize(n+u*e)))-b0)+v*(bump(turn(normalize(n+v*e)))-b0))/e*.85);
 float k=dot(m,normalize(K)),df=smoothstep(-.55,1.,k),ao=clamp(.72+b0*2.6,.45,1.08); vec3 c=mix(vec3(.50,.62,.84),vec3(1.,.99,.965),df)*ao; c+=vec3(.55,.70,1.)*pow(1.-max(n.z,0.),3.)*.16;
 vec3 g=turn(n)*38.; c+=step(.985,h3(floor(g.xy)+floor(g.z)*7.).x)*.35*df; o=vec4(min(c,1.)*cov,cov); }`;

export const SPLAT_V = C => C + `uniform vec4 splat[${MAX}],splat2[${MAX}]; out vec2 p2; flat out vec4 A,B;
void main(){ A=splat[gl_InstanceID]; B=splat2[gl_InstanceID]; ${QUAD} p2=mix(vec2(-2.1,-2.1),vec2(2.1,3.4),q); vec2 s=A.xy+p2*A.z; gl_Position=A.z>0.?vec4(s/res*vec2(2,-2)+vec2(-1,1),0,1):vec4(2,2,2,1); }`;
// p2 is in splat sizes, y down. thick() is the depth of snow on the glass
export const SPLAT_F = C => C + NOISE + `in vec2 p2; flat in vec4 A,B; out vec4 o;
float slide(float x){ float s=max(0.,B.y-.7); return (.018*s+.0085*s*s)*(.35+1.3*n3(vec3(x*2.2,B.x,1.))+.5*n3(vec3(x*7.,B.x,4.))); }
const mat2 TW=mat2(.80,.60,-.60,.80);   // turning each layer hides the noise's square grid
float thick(vec2 p){
 float grow=1.-exp(-B.y*26.); p.y-=slide(p.x); p/=mix(.35,1.,grow); float l=length(p)+1e-4; vec2 d=p/l; vec3 s=vec3(0,0,B.x);
 float ray=n3(vec3(d*2.1,B.x+3.)),fine=n3(vec3(d*8.5,B.x+9.)); float edge=.50+.34*ray+.55*pow(fine,3.5);
 float lump=n3(vec3(TW*p*3.2,B.x))*.62+n3(vec3(TW*TW*p*6.7,B.x+5.))*.28+n3(vec3(TW*TW*TW*p*14.,B.x+8.))*.10; float th=smoothstep(edge,edge-.42,l)*(.35+1.25*lump)*(1.+.35*smoothstep(.5,.0,l));
 th+=smoothstep(edge+.05,edge-.1,l)*.22*lump;
 for(int k=0;k<2;k++){ float f=k==0?5.:10.; vec2 g=p*f,i=floor(g); vec3 h=h3(i+B.x*3.+float(k)*31.); vec2 c=(fract(g)-.5-(h.xy-.5)*.55); c*=mat2(d.x,d.y,-d.y,d.x); c.x*=.62; float r=.10+.26*h.z*h.z; float far=smoothstep(1.75,.45,l); th+=smoothstep(r,r*.25,length(c))*step(1.-far*.62,fract(h.x*7.7+h.y*3.))*step(edge*.8,l)*.62; }
 float melt=smoothstep(.12,1.,A.w); return th-melt*(.55+1.1*n3(vec3(p*2.6,B.x+20.)))*1.05; }
void main(){ float e=.011,h=thick(p2); float wet=0.; vec2 w=p2; w.y-=slide(p2.x)*.45; wet=smoothstep(.95,.35,length(w))*smoothstep(.10,.4,A.w)*(1.-smoothstep(.8,1.,A.w));
 float a=smoothstep(.015,.20,h); vec2 g=vec2(thick(p2+vec2(e,0))-h,thick(p2+vec2(0,e))-h)/e; vec3 n=normalize(vec3(-g.x,g.y,2.3)); float df=clamp(dot(n,normalize(K))*.62+.42,0.,1.);
 vec3 c=mix(vec3(.55,.67,.88),vec3(1.,.995,.975),smoothstep(.12,.9,df)); c=mix(c*vec3(.86,.92,1.),c,smoothstep(.05,.45,h)); c+=pow(max(dot(n,normalize(K+vec3(0,0,1.))),0.),40.)*.12; c+=step(.9975,h3(floor(p2*A.z*.5)).x)*.3;
 float al=a*mix(.80,.985,smoothstep(.05,.4,h)); float gl=wet*(.03+.07*n3(vec3(TW*p2*vec2(4.,1.6),B.x+2.))); al*=1.-smoothstep(.93,1.,A.w); vec4 t=vec4(vec3(.85,.92,1.)*gl,gl); o=vec4(min(c,1.)*al,al)+t*(1.-al); }`;
