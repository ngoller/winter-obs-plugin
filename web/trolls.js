// Twenty small trolls in horned helmets who run about, hop over each other, stop to grin at you, and leave.
export const COUNT = 20;
const R = Math.random;

export class Trolls {
  constructor(W, H) { Object.assign(this, { W, H, on: false, t: 0, list: [] }); }
  start() {
    this.t = 0; if (this.on) return; this.on = true;
    this.list = Array.from({ length: COUNT }, (_, i) => {
      const lane = (i + .5) / COUNT, dir = i & 1 ? 1 : -1, s = this.H * (.118 - .045 * lane) * (.85 + .3 * R());
      return { lane, dir, s, x: dir > 0 ? -s * 1.3 : this.W + s * 1.3, v: s * (2.1 + 1.1 * R()), wait: i * .16 + R() * .3, ph: R() * 6, gait: 1, yaw: dir * 1.1, y: 0, vy: 0, up: 0, still: 0, next: 1.5 + R() * 5, seed: R() * 50 + i, gy: null };
    }).sort((a, b) => b.lane - a.lane);          // far ones first, so near ones are drawn over them
  }
  stop() { this.on = false; this.list = []; }
  step(dt, ground) {
    if (!this.on) return; this.t += dt; const { W, H, list } = this, leaving = this.t > 15;
    for (const o of list) {
      if (o.gone) continue; if (o.wait > 0) { o.wait -= dt; continue; }
      const inside = o.x > o.s && o.x < W - o.s;
      if (o.still > 0) o.still -= dt; else if (!leaving) {
        if ((o.next -= dt) < 0 && inside) { o.next = 2 + R() * 5; const r = R(); if (r < .45) o.still = 1.1 + R() * 1.5; else if (r < .7) o.dir = -o.dir; else this.hop(o); }
        if (o.x < o.s * .8) o.dir = 1; else if (o.x > W - o.s * .8) o.dir = -1;
      } else if (o.still <= 0 && (o.x < -o.s * 1.4 || o.x > W + o.s * 1.4)) { o.gone = true; continue; }
      for (const q of list) if (q !== o && !q.gone && q.wait <= 0 && o.still <= 0 && Math.abs(q.lane - o.lane) < .12 && (q.x - o.x) * o.dir > 0 && Math.abs(q.x - o.x) < o.s * 1.1 && (q.still > 0 || q.dir !== o.dir)) { this.hop(o); break; }
      const go = o.still > 0 ? 0 : 1, k = Math.min(1, dt * 8); o.gait += (go - o.gait) * k; o.yaw += ((go ? o.dir * 1.1 : 0) - o.yaw) * k; o.up += ((go ? .35 : 1) - o.up) * Math.min(1, dt * 6);
      o.x += o.dir * o.v * o.gait * Math.min(1, Math.abs(o.yaw)) * dt; o.ph += dt * (o.y > 0 ? 5 : 4 + 11 * o.gait);
      if (o.y > 0 || o.vy > 0) { o.vy -= o.s * 13 * dt; o.y = Math.max(0, o.y + o.vy * dt); if (!o.y) o.vy = 0; }
      const g = ground(o.x); o.gy = o.gy === null ? g : o.gy + (g - o.gy) * Math.min(1, dt * 9);
    }
    if (list.every(o => o.gone)) this.stop();
  }
  hop(o) { if (o.y === 0 && o.vy === 0) o.vy = o.s * (4.2 + R()); }
  // Fills the shader's two values per troll. Those not on screen get size 0
  fill(a, b) {
    for (let i = 0; i < COUNT; i++) {
      const o = this.list[i]; if (!o || o.gone || o.wait > 0) { a[i].set(0, 0, 0, 0); continue; }
      a[i].set(o.x, this.H - o.gy - o.lane * this.H * .035 + o.s * (o.gy > 4 ? .05 : -.02), o.s, o.yaw); b[i].set(o.ph, o.gait, o.up, Math.floor(o.seed) + Math.min(.99, o.y / o.s / 3));
    }
  }
}

export const TROLL_V = C => C + `uniform vec4 trA[${COUNT}],trB[${COUNT}]; out vec2 p2; flat out vec4 A,B;
void main(){ A=trA[gl_InstanceID]; B=trB[gl_InstanceID]; vec2 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5);
 p2=mix(vec2(-1.15,-.12),vec2(1.15,2.3+fract(B.w)*3.),q); vec2 s=vec2(A.x+p2.x*A.z,A.y-p2.y*A.z); gl_Position=A.z>0.?vec4(s/res*vec2(2,-2)+vec2(-1,1),0,1):vec4(2,2,2,1); }`;

// The model faces +z, stands on y=0 and is about 1.7 tall
export const TROLL_F = C => C + `in vec2 p2; flat in vec4 A,B; out vec4 o;
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r)); return a*(a-1.)/max(b,1e-4);}
float cap(vec3 p,vec3 a,vec3 b,float r,float s){vec3 q=p-a,d=b-a; float h=clamp(dot(q,d)/dot(d,d),0.,1.); return length(q-d*h)-mix(r,s,h);}
float box(vec3 p,vec3 b){vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25;}
float n1(vec3 p){return h3(p.xy+p.z*17.3).x;}
float n3(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(n1(i),n1(i+vec3(1,0,0)),f.x),mix(n1(i+vec3(0,1,0)),n1(i+vec3(1,1,0)),f.x),f.y),mix(mix(n1(i+vec3(0,0,1)),n1(i+vec3(1,0,1)),f.x),mix(n1(i+vec3(0,1,1)),n1(i+1.),f.x),f.y),f.z);}
vec3 footL,footR,hand,fist,sdir,sside; float bob,laugh; vec3 rnd;
void pose(){ float g=B.y,s=sin(B.x),c=cos(B.x); rnd=h3(vec2(floor(B.w)*1.7,3.)); laugh=(1.-g)*sin(B.x*3.2)*.018; bob=abs(c)*.07*g+laugh;
 footL=vec3(-.21,.08+max(0.,c)*.26*g,s*.34*g); footR=vec3(.21,.08+max(0.,-c)*.26*g,-s*.34*g);
 fist=mix(vec3(.54,.98,.22),vec3(.47,.76,.34),g)+vec3(0,bob,0); hand=mix(vec3(-.40,.62,.16),vec3(-.36,.72,.10+s*-.26),g)+vec3(0,bob,0);     // right hand holds the sword
 float w=sin(B.x*1.6)*.28*(1.-g)+s*.10*g; sdir=normalize(mix(vec3(.34+w,1.,.10),vec3(.20,.62+s*.12,.85),g)); sside=normalize(cross(sdir,vec3(0,0,1))); }
vec2 un(vec2 a,vec2 b){return a.x<b.x?a:b;}
// x: distance. y: 1 skin 2 trousers 3 helmet 4 horn 5 blade 6 hilt 7 hair
vec2 map(vec3 p){
 vec3 b=p-vec3(0,bob,0); b.z-=(b.y-.5)*.16*B.y; vec3 s=vec3(abs(b.x),b.yz);
 float sk=ell(b-vec3(0,.72,.02),vec3(.30,.29,.26));
 vec3 q=b-vec3(0,1.04,.05); float hd=ell(q,vec3(.31,.23,.26)); hd=smin(hd,ell(vec3(abs(q.x)-.17,q.y+.02,q.z-.14),vec3(.12,.10,.11)),.08); hd=smin(hd,ell(q-vec3(0,-.15,.12),vec3(.15,.08,.12)),.07);
 sk=smin(sk,hd,.06); sk=min(sk,length((b-vec3(0,1.10,.37))*vec3(1,1.1,1))-.095);
 vec3 e=s-vec3(.38,1.09,.0); sk=smin(sk,cap(e,vec3(-.08,-.02,0),vec3(.13,.06,-.03),.075,.012),.03);
 sk=smin(sk,cap(b,vec3(.26,.86,0),mix(vec3(.44,.72,.05),vec3(.46,.86,.0),B.z),.085,.08),.05); vec3 pb=b,fb=fist-vec3(0,bob,0),hb=hand-vec3(0,bob,0);
 sk=smin(sk,cap(pb,mix(vec3(.44,.72,.05),vec3(.46,.86,.0),B.z),fb,.08,.075),.03); sk=smin(sk,cap(pb,vec3(-.26,.86,0),vec3(-.44,.72,-.04),.085,.08),.05); sk=smin(sk,cap(pb,vec3(-.44,.72,-.04),hb,.08,.075),.03);
 sk=smin(sk,length(pb-fb)-.105,.03); sk=smin(sk,length(pb-hb)-.105,.03); for(int i=0;i<3;i++){ float k=float(i-1)*.07; sk=smin(sk,length(pb-fb-sdir*k-vec3(-.02,0,.085))-.045,.012); sk=smin(sk,length(pb-hb-vec3(k,-.03,.085))-.042,.012); }
 vec2 r=vec2(sk,1); float tr=ell(b-vec3(0,.52,0),vec3(.29,.17,.25));
 if(p.y>.98) r=un(r,vec2(p.y-.72,2)); else for(int i=0;i<2;i++){ vec3 f=i==0?footL:footR; float sx=i==0?-1.:1.; vec3 hip=vec3(sx*.15,.50+bob,0),kn=mix(hip,f+vec3(0,.08,0),.5)+vec3(sx*.03,0,.07*B.y);
  tr=smin(tr,smin(cap(p,hip,kn,.15,.135),cap(p,kn,f+vec3(0,.10,-.02),.135,.165),.05),.06);
  float ft=ell(p-f-vec3(0,.0,.09),vec3(.155,.095,.24)); for(int j=0;j<4;j++) ft=smin(ft,length(p-f-vec3((float(j)-1.5)*.078,-.02,.29-abs(float(j)-1.5)*.025))-.052,.018); r=un(r,vec2(ft,1.5)); }
 r=un(r,vec2(tr,2));
 float hair=ell(s-vec3(.27,1.06,-.06),vec3(.10,.15,.16))+.007*sin(b.x*90.+b.z*70.); hair=min(hair,cap(b,vec3(0,.55,-.24),vec3(.18,.35,-.50),.03,.025)); hair=min(hair,ell(b-vec3(.22,.33,-.54),vec3(.07,.11,.08))); r=un(r,vec2(hair*.8,7));
 if(b.y>.84){ vec3 h=b-vec3(0,1.17,.02); float dome=ell(h,vec3(.40,.44,.38)); float rim=length(vec2(length(h.xz/vec2(1.03,.98))-.385,max(abs(h.y-.045)-.045,0.)))-.022;
 float strip=max(abs(ell(h,vec3(.415,.455,.395)))-.018,max(abs(h.x)-.05,-h.y)); float guard=box(h-vec3(0,-.03,.395),vec3(.04,.07,.014))-.01; float he=max(dome,-h.y); he=min(min(he,rim),min(strip,guard));
 float a=atan(h.x,h.z),seg=6.2832/14.,ra=(floor(a/seg)+.5)*seg; he=min(he,length(h-vec3(sin(ra)*.41,.045,cos(ra)*.395))-.020); r=un(r,vec2(he*.9,3));
 vec3 k=vec3(abs(h.x),h.y,h.z)-vec3(.33,.16,0); float ho=cap(k,vec3(0),vec3(.17,.03,0),.092,.078); ho=smin(ho,cap(k,vec3(.17,.03,0),vec3(.27,.15,0),.080,.062),.12); ho=smin(ho,cap(k,vec3(.27,.15,0),vec3(.29,.42,.02),.062,.008),.12); r=un(r,vec2(ho,4)); } else r=un(r,vec2(1.08-b.y,3));                                       // so is the helmet, from down here
 vec3 w=pb-fb-vec3(0,0,.03); vec3 l=vec3(dot(w,sside),dot(w,sdir),dot(w,cross(sside,sdir))); float wd=.062*(1.-smoothstep(.72,.90,l.y));
 float bl=box(l-vec3(0,.52,0),vec3(wd,.37,.012*(1.-min(1.,abs(l.x)/.08))+.004)); r=un(r,vec2(bl*.8,5)); float hi=min(box(l-vec3(0,.14,0),vec3(.15,.028,.03))-.008,cap(l,vec3(0,-.13,0),vec3(0,.12,0),.028,.028)); hi=min(hi,length(l-vec3(0,-.17,0))-.045); r=un(r,vec2(hi,6));
 return r;
}
const vec3 CORN[4]=vec3[4](vec3(1,-1,-1),vec3(-1,-1,1),vec3(-1,1,-1),vec3(1,1,1));   // looping over these, with a start the compiler can't see through, keeps it from copying the whole body four times: that took 20 s to prepare
void main(){
 pose(); float lift=fract(B.w)*3.,px=1./A.z,cy=cos(A.w),sy=sin(A.w),pt=.10; vec2 g=p2*vec2(1.,5.)/vec2(.62,.62); float shade=.42*exp(-dot(g,g)*1.3)/(1.+lift*2.);
 vec3 R=vec3(cy,0,sy),F=vec3(-sy,0,cy); /* model axes seen from the camera */
 vec3 vw=normalize(vec3(-sy*cos(pt),sin(pt),cy*cos(pt))),up=cross(vw,R); vec3 ro=R*p2.x+up*(p2.y-lift)+vw*1.4,rd=-vw; float s=0.,best=1e3,bs=0.; bool hit=false; vec2 m;
 float y0=p2.y-lift; if(y0>-.15&&y0<2.2&&!(abs(p2.x)>.72&&y0>-.1&&y0<.2)&&length((vec2(p2.x,y0)-vec2(0,.95))*vec2(1.,.82))<1.24) for(int i=0;i<44;i++){ m=map(ro+rd*s); if(m.x<best){best=m.x;bs=s;} if(m.x<px*.25){hit=true;break;} s+=m.x*.9; if(s>2.9) break; }
 float cov=hit?1.:clamp(1.-best/px,0.,1.); if(cov<=0.){ o=vec4(0,0,0,shade); return; } if(!hit) s=bs;
 vec3 p=ro+rd*s; m=map(p); vec2 e=vec2(1,-1)*max(.004,px*.6); vec3 n=vec3(0); for(int i=min(mode,0);i<4;i++) n+=CORN[i]*map(p+CORN[i]*e.x).x; n=normalize(n);
 vec3 b=p-vec3(0,bob,0); b.z-=(b.y-.5)*.16*B.y; float grain=n3(b*34.)*.6+n3(b*75.)*.4,blot=n3(b*9.+rnd*20.); vec3 c; float sp=0.,pw=20.;
 vec3 stone=mix(vec3(.60,.50,.40),vec3(.52,.50,.42),rnd.x),moss=rnd.y<.4?vec3(.42,.46,.22):rnd.y<.7?vec3(.40,.30,.20):vec3(.25,.33,.40);
 if(m.y<1.8){ c=stone*(.62+.62*grain)*(.85+.3*blot); if(m.y>1.2) c=mix(c,vec3(.62,.60,.36)*(.6+.6*grain),.55); c=mix(c,vec3(.68,.36,.28),.30*smoothstep(.13,.06,length(b-vec3(0,1.10,.42))));
  vec2 f=vec2(b.x,b.y-.965); float my=f.y-f.x*f.x*1.9; if(b.z>.12&&m.y<1.2&&abs(f.x)<.21){ float open=.058*(1.-pow(abs(f.x)/.20,2.)),in_=smoothstep(.006,-.006,abs(my)-open);          // the grin
   vec3 t=mix(vec3(.90,.86,.70),vec3(.12,.05,.04),max(smoothstep(.40,.50,abs(fract(f.x*15.)-.5)),smoothstep(.007,.002,abs(my+.006)))); c=mix(c,t,in_); c*=1.-.65*smoothstep(.022,.0,abs(abs(my)-open))*step(abs(f.x),.205); }
  c*=1.-.75*smoothstep(1.10,1.19,b.y)*step(.05,b.z)*step(.10,abs(b.x))*step(m.y,1.2); }                                           // eyes stay in the helmet's shadow
 else if(m.y<2.5){ c=moss*(.60+.65*grain)*(.8+.4*blot); vec3 q=p-mix(vec3(-.17,.5,.0),footL,.42)-vec3(-.03,0,.12); vec2 a=abs(q.xy); float d=max(a.x,a.y); if(q.z>-.06&&p.x<0.){ c=mix(c,vec3(.42,.36,.33)*(.7+.5*grain),smoothstep(.066,.060,d)); c*=1.-.6*smoothstep(.012,.004,abs(d-.066))*step(.5,fract((q.x+q.y)*26.)); } c*=.8+.2*smoothstep(.2,.45,p.y); }
 else if(m.y<3.5){ float wear=.55*n3(b*vec3(60.,22.,60.)+rnd*9.)+.45*grain; vec3 h=b-vec3(0,1.17,.02); bool band=h.y<.10||abs(h.x)<.06; c=mix(vec3(.13,.14,.165),vec3(.30,.32,.36),wear)*(band?1.35:1.)*(rnd.z<.25?vec3(1.35,1.05,.72):vec3(1)); sp=.75; pw=26.;
  if(abs(h.x)<.06){ float y=atan(h.y,h.z)*7.; vec2 v=vec2(h.x*22.,(fract(y)-.5)*1.4); c*=1.+.9*smoothstep(.45,.2,length(v)); } }
 else if(m.y<4.5){ float y=length(b.xy-vec2(sign(b.x)*.33,1.33)); c=mix(vec3(.80,.74,.62),vec3(.93,.91,.84),smoothstep(.1,.4,y))*(.86+.2*n3(b*vec3(40.,14.,40.))); sp=.35; pw=40.; }
 else if(m.y<5.5){ c=mix(vec3(.16,.16,.18),vec3(.44,.46,.50),.6*n3(b*vec3(70.,18.,70.))+.4*grain); sp=1.1; pw=34.; }
 else if(m.y<6.5){ vec3 w=b-(fist-vec3(0,bob,0))-vec3(0,0,.03); vec2 l=vec2(dot(w,sside),dot(w,sdir)); c=vec3(.10,.09,.09)+vec3(.10)*step(.5,fract(l.y*24.))*step(l.y,.1); sp=.6;
  if(l.y>.09){ float d0=length(l-vec2(-.09,.14)),d1=length(l-vec2(0,.14)),d2=length(l-vec2(.09,.14)); c=d0<.022?vec3(.75,.08,.10):d1<.022?vec3(.10,.55,.50):d2<.022?vec3(.72,.10,.45):vec3(.26,.26,.28); } }
 else c=mix(vec3(.30,.16,.12),vec3(.48,.28,.20),n3(b*vec3(50.,12.,50.)));
 c=pow(c,vec3(1.6))*1.55;
 vec3 K=normalize(R*-.45+up*.75+vw*.62),H=normalize(K+vw); float nl=max(dot(n,K),0.),ao=1.; for(int i=1+min(mode,0);i<4;i++){ float k=float(i)*.06; ao-=max(0.,k-map(p+n*k).x)*(2.6/float(i)); } ao=clamp(ao,.12,1.);
 float sh=1.,z=.04; for(int i=0;i<9;i++){ float d=map(p+n*.01+K*z).x; sh=min(sh,d*9./z); z+=clamp(d,.03,.14); if(sh<.02) break; } sh=clamp(sh,0.,1.);
 vec3 lit=c*(vec3(1.18,1.06,.90)*nl*sh*1.25+vec3(.56,.68,.86)*(.36+.22*n.y)*ao+vec3(.35,.30,.22)*max(0.,-n.y)*.3*ao); lit+=vec3(1.,.96,.88)*pow(max(dot(n,H),0.),pw)*sp*sh+vec3(.65,.78,1.)*pow(1.-max(dot(n,vw),0.),3.)*.22*ao;
 lit=pow(lit/(1.+lit*.22),vec3(1./2.2)); lit=min(lit,1.); o=vec4(lit*cov,cov+(1.-cov)*shade); }`;
