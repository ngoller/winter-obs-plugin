// A Samoyed that trots across the picture, stops to look at you, wags, and carries on.
// Drawn as one ray-marched shape. Dog units: x forward, y up from the ground, z toward the viewer; about 2 units tall.
const YAW = .5, STRIDE = .34, STANCE = .62, SPEED = 1.75, UNIT = .165;

export class Dog {
  constructor(W, H) { Object.assign(this, { W, H, on: false, x: 0, dir: 1, phase: 0, gait: 1, turn: 0, wag: 0, t: 0, y: null }); this.unit = H * UNIT; }
  start() { if (this.on) return; this.dir = -this.dir; this.on = true; this.t = this.rest = 0; this.x = this.dir > 0 ? -2 * this.unit : this.W + 2 * this.unit; this.stopAt = this.W * (.5 - this.dir * .08); this.gait = 1; this.turn = 0; this.y = null; }
  stop() { this.on = false; }
  // ground(x) gives the height of the snow at x
  step(dt, ground) {
    if (!this.on) return; this.t += dt; const { unit, dir } = this;
    const near = (this.stopAt - this.x) * dir, stopping = this.rest < 3.4 && near < unit * .5, go = stopping ? Math.max(0, Math.min(1, near / (unit * .5))) : 1;
    if (stopping && near < unit * .03) this.rest += dt;
    const want = this.rest >= 3.4 ? 1 : near < unit * .03 && this.rest < 3.4 ? 0 : Math.max(.25, go);
    this.gait += (want - this.gait) * Math.min(1, dt * 7);
    const v = SPEED * (this.gait < .03 ? 0 : this.gait) * (want ? 1 : this.gait); this.x += dir * v * unit * Math.cos(YAW) * dt; this.phase += v * dt / (2 * STRIDE * Math.max(.35, this.gait) / STANCE);
    const look = this.rest > .15 && this.rest < 3.1 ? 1 : 0; this.turn += (look - this.turn) * Math.min(1, dt * 5);
    this.wag += dt * (6 + 9 * this.turn);
    const y = ground(this.x + dir * unit * .4) * .5 + ground(this.x - dir * unit * .5) * .5; this.y = this.y === null ? y : this.y + (y - this.y) * Math.min(1, dt * 6);
    if (dir > 0 ? this.x > this.W + 2.2 * unit : this.x < -2.2 * unit) this.on = false;
  }
}

export const DOG_V = C => C + `uniform vec4 dog; out vec2 p2;
void main(){vec2 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5);
 p2=mix(vec2(-1.75,-.16),vec2(1.95,2.35),q); vec2 p=vec2(dog.x+p2.x*dog.w*dog.z,dog.y-p2.y*dog.z); gl_Position=vec4(p/res*vec2(2,-2)+vec2(-1,1),0,1);}`;

export const DOG_F = C => C + `in vec2 p2; uniform vec4 dog,dogA; out vec4 o;   // dogA: walk phase, stride amount, head turn, wag phase
float h31(vec3 p){p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
 return mix(mix(mix(h31(i),h31(i+e.yxx),f.x),mix(h31(i+e.xyx),h31(i+e.yyx),f.x),f.y),mix(mix(h31(i+e.xxy),h31(i+e.yxy),f.x),mix(h31(i+e.xyy),h31(i+1.),f.x),f.y),f.z);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25;}
float cap(vec3 p,vec3 a,vec3 b,float ra,float rb){vec3 d=b-a; float h=clamp(dot(p-a,d)/dot(d,d),0.,1.); return length(p-a-d*h)-mix(ra,rb,h);}
float ell(vec3 p,vec3 r){float k=length(p/r); return k*(k-1.)/max(length(p/(r*r)),.001);}
vec3 knee[4],foot[4],hip[4]; float bob; vec3 tail[4]; mat3 headR;
void pose(){
 float g=dogA.y,ph=dogA.x; bob=.022*sin(ph*12.566)*g+.010*sin(dogA.w*.7)*dogA.z-.05;
 for(int i=0;i<4;i++){ bool front=i<2; float s=(i&1)==0?1.:-1.; hip[i]=vec3(front?.42:-.56,front?.86:.9,s*(front?.17:.18)); hip[i].y+=bob;
  float c=fract(ph+(front?.25:0.)+(s>0.?0.:.5)),x,y=0.; if(c<${STANCE}) x=mix(1.,-1.,c/${STANCE}); else {float k=(c-${STANCE})/${1 - STANCE}; x=mix(-1.,1.,smoothstep(0.,1.,k)); y=.17*sin(3.1416*k);}
  foot[i]=vec3(hip[i].x+(front?.02:-.04)+x*${STRIDE}*g,.075+y*g,hip[i].z);
  vec3 d=foot[i]-hip[i]; float l=min(length(d),.83),a=.42,h=sqrt(max(a*a-l*l*.25,0.)); vec3 m=(hip[i]+foot[i])*.5; vec2 n=normalize(vec2(-d.y,d.x)); knee[i]=m+vec3(n*h*(front?-.55:.35),0); if(!front) knee[i]+=vec3(-.05,-.04,0); }
 float w=sin(dogA.w)*(.10+.16*dogA.z); tail[0]=vec3(-.74,1.14+bob,0); tail[1]=vec3(-.84,1.44+bob,w*.5); tail[2]=vec3(-.62,1.66+bob,w); tail[3]=vec3(-.40,1.50+bob,w*1.2+.10);
 float a=1.02*dogA.z,r=.20*dogA.z*sin(dogA.w*.12+1.),nod=.05*sin(ph*12.566+1.)*g; float ca=cos(a),sa=sin(a),cr=cos(r),sr=sin(r),cn=cos(nod),sn=sin(nod);
 headR=mat3(ca,0,-sa, 0,1,0, sa,0,ca)*mat3(1,0,0, 0,cr,-sr, 0,sr,cr)*mat3(cn,-sn,0, sn,cn,0, 0,0,1);
}
const float HS=1.10;
vec3 toHead(vec3 p){vec3 c=vec3(.68,1.56+bob,0); return headR*(p-c)/HS;}
// Skin under the coat. L returns how long the coat is there.
float skin(vec3 p,out float L){
 vec3 b=p-vec3(0,bob,0);
 float d=ell(b-vec3(-.14,1.03,0),vec3(.66,.28,.25)); d=smin(d,ell(b-vec3(-.55,1.0,0),vec3(.27,.31,.26)),.2);
 float mane=ell(b-vec3(.44,1.04,0),vec3(.30,.38,.27)); mane=smin(mane,cap(b,vec3(.44,1.16,0),vec3(.62,1.54,0),.25,.19),.22); mane=smin(mane,cap(b,vec3(.56,1.08,0),vec3(.74,1.40,0),.20,.13),.15); float lg=1e3,hind=1e3;
 for(int i=0;i<4;i++){ bool front=i<2; float l=smin(cap(p,hip[i],knee[i],front?.13:.18,front?.095:.10),cap(p,knee[i],foot[i],front?.095:.095,.072),.08); l=smin(l,ell(p-foot[i]-vec3(.05,-.012,0),vec3(.125,.062,.085)),.05); lg=min(lg,l); }
 float tl=cap(p,tail[0],tail[1],.05,.08); tl=min(tl,cap(p,tail[1],tail[2],.08,.10)); tl=min(tl,cap(p,tail[2],tail[3],.10,.06));
 vec3 q=toHead(p),s=vec3(q.xy,abs(q.z));
 float hd=ell(q-vec3(.09,.12,0),vec3(.22,.195,.195)); hd=smin(hd,ell(s-vec3(.03,.0,.13),vec3(.13,.15,.10)),.1);
 float mz=smin(cap(q,vec3(.20,.055,0),vec3(.42,.022,0),.112,.066),cap(q,vec3(.22,-.03,0),vec3(.385,-.045,0),.06,.040),.04); hd=smin(hd,mz,.08);
 vec3 e=s-vec3(-.01,.27,.145); e.yz=mat2(.90,-.43,.43,.90)*e.yz; float up=clamp((e.y+.06)/.19,0.,1.); float ear=(length(vec2(e.x*1.3,e.z))-.092*sqrt(max(0.,1.-up*up*.97)))*.72; ear=max(ear,abs(e.y-.03)-.11); hd*=HS; ear*=HS;
 L=mix(.022,.24,smoothstep(.27,-.02,q.x)); L=mix(L,.07,smoothstep(.12,.24,q.y)*smoothstep(-.12,.05,q.x)); L=mix(L,.034,smoothstep(.06,-.01,ear-hd));   // short on the face, long at the cheeks
 float bodyL=mix(.17,.25,smoothstep(.06,-.04,mane-d)); bodyL=mix(bodyL,.21,smoothstep(1.0,.75,p.y)*smoothstep(.1,-.4,p.x));
 d=smin(d,mane,.2); float all=min(d,hd); L=mix(L,bodyL,smoothstep(-.02,.1,hd-d)); L=mix(L,mix(.045,.17,smoothstep(.12,.7,p.y)),smoothstep(-.03,.06,all-lg)); L=mix(L,.27,smoothstep(-.02,.08,min(all,lg)-tl));
 float r=smin(d,hd,.12); r=smin(r,lg,.12); r=smin(r,tl,.04); return smin(r,ear,.03);
}
// Nose, eyes, tongue, inner ears. y: 1 dark, 2 tongue, 3 inner ear
vec2 bits(vec3 p){
 vec3 q=toHead(p),s=vec3(q.xy,abs(q.z)); if(length(q-vec3(.22,.1,0))>.55) return vec2((length(q-vec3(.22,.1,0))-.45)*HS,1);
 vec2 r=vec2(ell(q-vec3(.482,.052,0),vec3(.038,.034,.046)),1);
 vec3 y=s-vec3(.284,.138,.094); y.yz=mat2(.93,-.36,.36,.93)*y.yz; r.x=min(r.x,ell(y,vec3(.036,.031,.043)));
 float pant=.5+.5*sin(dogA.w*1.3); float ton=ell(q-vec3(.390,-.095*dogA.z-.015*pant*dogA.z+.03*(1.-dogA.z),0),vec3(.042,.060,.038)); if(ton<r.x) r=vec2(ton,2);
 vec3 e=s-vec3(-.01,.27,.145); e.yz=mat2(.90,-.43,.43,.90)*e.yz; float in_=ell(e-vec3(.052,.005,0),vec3(.022,.058,.036)); if(in_<r.x) r=vec2(in_,3);
 return vec2(r.x*HS,r.y);
}
// The Samoyed smile, painted onto the muzzle: 1 on the lip line
float smile(vec3 p){ vec3 q=toHead(p),s=vec3(q.xy,abs(q.z)); float d=cap(s,vec3(.475,.03,0),vec3(.465,-.035,0),0.,0.); d=min(d,cap(s,vec3(.465,-.035,0),vec3(.440,-.052,.040),0.,0.));
 d=min(d,cap(s,vec3(.440,-.052,.040),vec3(.345,-.038,.085),0.,0.)); d=min(d,cap(s,vec3(.345,-.038,.085),vec3(.270,.008,.115),0.,0.)); return smoothstep(.020,.009,d); }
const vec3 CORN[4]=vec3[4](vec3(1,-1,-1),vec3(-1,-1,1),vec3(-1,1,-1),vec3(1,1,1));   // looping over these, with a start the compiler can't see through, keeps it from copying the whole body four times: that took 20 s to prepare
vec3 skinN(vec3 p){ vec3 n=vec3(0); float x; for(int i=min(mode,0);i<4;i++) n+=CORN[i]*skin(p+CORN[i]*.02,x); return normalize(n); }
vec3 bitsN(vec3 p){ vec3 n=vec3(0); for(int i=min(mode,0);i<4;i++) n+=CORN[i]*bits(p+CORN[i]*.004).x; return normalize(n); }
void main(){
 pose(); float a=${YAW},pt=.07,L; vec3 view=normalize(vec3(sin(a)*cos(pt),sin(pt),cos(a)*cos(pt))),right=vec3(cos(a),0,-sin(a)),up=cross(view,right);
 vec3 ro=right*p2.x+up*p2.y+view*2.6,rd=-view; float px=1./dog.z,s=.9; 
 vec2 sd=vec2(p2.x+.05,(p2.y+.01)*5.); float shade=.34*exp(-dot(sd*vec2(1.15,1),sd*vec2(1.15,1))*1.4);                         // soft shadow on the ground
 bool in_=false; for(int i=0;i<70;i++){ vec3 p=ro+rd*s; float d=min(skin(p,L)-L,bits(p).x); if(d<px*.5){in_=true;break;} s+=max(d*.85,px*.5); if(s>4.3) break; }
 if(!in_){ o=vec4(0,0,0,shade); return; }
 vec3 K=normalize(vec3(.35,.85,.75)),p=ro+rd*s; float x;
 vec3 nb=skinN(p);
 float ao=1.; for(int i=1+min(mode,0);i<4;i++){ float k=float(i)*.11,q=skin(p+nb*k,x)-skin(p,x); ao-=max(0.,k-q)*(1.3/float(i)); } ao=clamp(ao,.0,1.);
 float df=clamp(dot(nb,K)*.55+.45,0.,1.),sky=.5+.5*nb.y,rim=pow(1.-clamp(dot(nb,view),0.,1.),2.2);
 vec3 lit=vec3(1.18,1.06,.88)*df*df*.95+vec3(.58,.71,1.)*(.30+.16*sky); lit*=mix(.55,1.,ao); lit+=vec3(1.,.95,.86)*rim*.20;
 vec3 comb=vec3(-.55,-.84,0.); vec4 c=vec4(0); float ds=.01; bool gone=false;
 for(int i=0;i<80&&c.a<.985;i++){ p=ro+rd*s; float h=skin(p,L); vec2 b=bits(p);
  if(b.x<.003){ vec3 n=bitsN(p);
   float dl=clamp(dot(n,K)*.6+.4,0.,1.),sp=pow(clamp(dot(n,normalize(K+view)),0.,1.),50.),gl=pow(clamp(dot(n,normalize(vec3(.1,.75,.6)+view)),0.,1.),160.);
   vec3 k=b.y<1.5?vec3(.045,.036,.036)*(.4+dl)+sp*.35+gl*.8:b.y<2.5?vec3(.95,.47,.52)*(.5+.55*dl)+sp*.2:vec3(.96,.80,.77)*(.45+.55*dl)*mix(.7,1.,ao); c+=vec4(k,1)*(1.-c.a); break; }
  if(h<0.){ c+=vec4(mix(lit*vec3(.80,.78,.75),vec3(.07,.05,.05),smile(p)),1)*(1.-c.a); break; }
  if(h>L+.03){ gone=true; s+=max(min(h-L,b.x)*.85,ds); if(s>4.3) break; continue; }
  if(gone){ gone=false; nb=skinN(p); df=clamp(dot(nb,K)*.55+.45,0.,1.); lit=(vec3(1.18,1.06,.88)*df*df*.95+vec3(.58,.71,1.)*(.38+.08*nb.y))*.80; }   // the ray left one part and met another
  ds=min(max(px*1.1,L*.05),max(px*.8,b.x*.8));
  float f=h/L; bool onTail=p.x<-.28&&p.y>1.36+bob; vec3 cd=onTail?normalize(vec3(p.xy-vec2(-.62,1.50+bob),p.z*.6)+.001):comb; cd-=nb*dot(cd,nb)*.8; vec3 w=p-nb*h*.8-cd*h*(onTail?.7:1.25);                                       // follow the hair back to its root
  float fineL=smoothstep(.10,.04,L),lock=mix(n3(w*vec3(8.,9.,9.)),.75,fineL),hair=n3(w*mix(vec3(30.,24.,34.),vec3(60.,38.,60.),fineL))*.36+n3(w*mix(vec3(84.,60.,90.),vec3(120.,70.,120.),fineL))*.64; float tall=.55+.6*lock,lips=smile(p);
  float dn=smoothstep(.0,.22,hair*1.15+.12-f/tall*.95)*(.30+.35*(1.-f)); vec3 k=lit*mix(vec3(.60,.63,.72),vec3(1.05,1.03,1.0),smoothstep(0.,.7,f))*(.70+.50*hair); k=mix(k,vec3(.07,.05,.05),lips*.92); dn=mix(dn,.6,lips*step(f,1.));
  c+=vec4(k*dn,dn)*(1.-c.a); s+=ds; }
 c.rgb=min(c.rgb,vec3(c.a)); o=vec4(c.rgb,c.a+(1.-c.a)*shade); }`;
