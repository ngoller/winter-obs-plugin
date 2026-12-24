// All GLSL for the overlay. Positions are in overlay pixels (y down); z is pixels toward the viewer.
// The state textures have one texel per particle, laid out like the camera image.

export const COMMON = `precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 res,org,cell; uniform ivec2 dim; uniform float t,dt,modeT,homing,hole,holeR;
uniform int mode; uniform float me; uniform sampler2D tK; uniform vec4 shocks[4];   // me: 1 while the person is left out, tK: where they are
 uniform vec3 hotA,hotB; uniform vec2 shake; uniform float D;
const int BURST=0,MELT=1,WIND=2,HOLE=3,TORNADO=4,FLOAT=5,FLIP=6,NOVA=7,TOUCH=8,BLIZZARD=9,SHATTER=10;
vec3 h3(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx);}
vec3 rot(vec3 p,vec3 a,float s,float c){return p*c+cross(a,p)*s+a*dot(a,p)*(1.-c);}
// Which ice shard a spot belongs to: centre, distance to the shard's edge, and a random number for the shard
vec4 shard(vec2 p){float s=res.x/8.; vec2 g=floor(p/s),b=vec2(0); float d1=1e9,d2=1e9;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=g+vec2(x,y),q=(c+.5+(h3(c+17.).xy-.5)*.95)*s; float d=distance(p,q); if(d<d1){d2=d1;d1=d;b=q;}else d2=min(d2,d);}
 return vec4(b,d2-d1,h3(b*.013).x);}
vec3 shardAxis(float r){return normalize(h3(vec2(r*91.,7.))-.5+vec3(.001,0,0));}
vec2 holeC(){return res*vec2(.5,.45);}
vec4 clip(vec3 p){float w=max(.2,(D-p.z)/D); vec2 c=(p.xy-res*.5)/(res*.5); return vec4(c.x,-c.y,clamp(-p.z/(1.3*D),-.99,.99)*w,w);}
`;

// Fullscreen triangle
export const FULL = COMMON + `out vec2 uv; void main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=q; gl_Position=vec4(q*2.-1.,0,1);}`;

export const INIT = COMMON + `layout(location=0) out vec4 oP; layout(location=1) out vec4 oV; layout(location=2) out vec4 oA;
void main(){oP=vec4(org+floor(gl_FragCoord.xy)*cell+.5*cell,0,0); oV=vec4(0); oA=vec4(0);}`;

// Counts particles per grid square, so crowded squares can push outward
export const DENS_V = COMMON + `uniform sampler2D tP; uniform float gs; uniform vec2 gdim;
void main(){ivec2 c=ivec2(gl_VertexID%dim.x,gl_VertexID/dim.x); vec2 g=floor(texelFetch(tP,c,0).xy/gs)+1.5;
 gl_Position=vec4(g/gdim*2.-1.,0,1); gl_PointSize=1.;}`;
export const DENS_F = COMMON + `out vec4 o; void main(){o=vec4(1);}`;

export const SIM = COMMON + `uniform sampler2D tP,tV,tA,tD; uniform float gs,rest; uniform vec2 gdim; uniform vec4 ptr; uniform vec2 ptrV;
layout(location=0) out vec4 oP; layout(location=1) out vec4 oV; layout(location=2) out vec4 oA;
float crowd(vec2 g){ivec2 i=ivec2(clamp(g,vec2(0),gdim-1.)); return min(8.,max(0.,texelFetch(tD,i,0).r/rest-.85));}
void main(){
 ivec2 c=ivec2(gl_FragCoord.xy); vec4 P=texelFetch(tP,c,0),A=texelFetch(tA,c,0);
 vec3 p=P.xyz,v=texelFetch(tV,c,0).xyz,r=h3(vec2(c)+.5); float rel=P.w,heat=A.x,ang=A.y,frost=A.z,solid=A.w;
 vec3 home=vec3(org+(vec2(c)+.5)*cell,0);

 float mine=me>0.?texture(tK,home.xy/res).r:0.;
 if(rel<.5&&mine>.6){ oP=P; oV=vec4(0); oA=A; return; }   // the person is left out of the effect

 if(homing>=0.){                                   // reassemble: swirl, then a tightening spring, then an exact lock
  float a=homing,k=40.+a*160.; vec3 d=home-p;
  v.xy+=vec2(-d.y,d.x)*k*.55*dt*max(0.,1.-a*1.3);
  v=(v+d*k*dt)*exp(-1.6*sqrt(k)*dt); p+=v*dt;
  float s=smoothstep(1.1,1.6,a); p=mix(p,home,s); v*=1.-s;
  ang=(mod(ang+3.14159,6.28318)-3.14159)*exp(-(2.+a*6.)*dt)*(1.-s);
  heat=max(heat*exp(-2.*dt),.3*smoothstep(0.,.2,a))*(1.-smoothstep(.45,1.,a));   // glow is gone before the picture forms
  oP=vec4(p,rel); oV=vec4(v,0); oA=vec4(heat,ang,frost*exp(-dt*2.)*(1.-s),solid); return;
 }

 float age=t-modeT; vec2 u=home.xy/res; float cx=float(c.x)*128./float(dim.x),wait=1e9;
 if(mode==MELT) wait=(1.-u.y)*1.1+(sin(cx*.21)+sin(cx*.083+2.))*.22+.4+r.x*.12;
 else if(mode==BLIZZARD) wait=.3+u.x*1.2+r.x*.5+.15*sin(u.y*9.);
 else if(mode==WIND) wait=u.x*1.1+r.x*.35;
 else if(mode==NOVA) wait=r.x*.35;
 else if(mode!=BURST&&mode!=TOUCH&&mode!=SHATTER) wait=r.x*.5;
 if(mode==TOUCH&&ptr.w!=0.&&distance(p.xy,ptr.xy)<res.x*(ptr.w<0.?.2:.13)) rel=1.;   // a drag loosens only what it touches
 if(me>0.&&mode==BURST&&age>.6) wait=.6;           // background the person was covering joins in
 if(rel<.5&&age>=wait){rel=1.; if(mode==MELT)heat=.5*(.5+r.y);}

 for(int i=0;i<4;i++){ vec4 S=shocks[i]; if(S.w<=0.) continue;
  vec2 q=p.xy-S.xy; float d=length(q)+1.,r1=(t-S.z)*5200.,r0=r1-dt*5200.;
  if(d>r0&&d<=r1){ float s=S.w*(.35+r.x)*1500./(1.+d/(res.x*.35)); vec2 n=normalize(q+(r.yz-.5)*(d*.5+40.));
   v+=vec3(n*s-vec2(0,160.*S.w),s*(r.z-.3)*1.2); rel=1.; heat=max(heat,min(1.12,S.w)*(1.05*exp(-d/(res.x*.2))+.25*r.y)*(.55+.6*r.z)); }
 }

 if(mode==SHATTER&&rel<.5){                       // ice creeps in from the edges, cracks, and whole shards drop
  vec4 h=shard(home.xy); vec2 e=min(u,1.-u); float in_=min(e.x*1.6,e.y),fall=1.75+h.w*.9+.25*u.y;
  frost=max(frost,smoothstep(0.,.35,age*.62-in_-.12*sin(u.x*23.+sin(u.y*31.)*2.)*sin(u.y*19.)-.06*r.x));
  if(age>1.35&&age<fall+.1) heat=max(heat,.62*smoothstep(9.,2.,h.z)*smoothstep(0.,.12,age-1.35-distance(home.xy,res*.5)/res.x*.35));
  if(age>fall){ float a=age-fall; vec3 q=vec3(h3(h.xy*.01+3.)-.5),m=vec3(h.xy,0)+vec3(q.x*320.,-60.,q.z*520.)*a+vec3(0,850.*a*a,0);
   ang=a*(1.2+2.2*h.w)*(q.y>0.?1.:-1.); solid=1.; vec3 to=m+rot(home-vec3(h.xy,0),shardAxis(h.w),sin(ang),cos(ang)); v=(to-p)/dt; p=to;
   if(m.y>res.y*.97){ rel=1.; solid=0.; v=vec3((r.x-.5)*900.+q.x*500.,-v.y*(.12+.3*r.y),(r.z-.5)*900.); heat=.35*r.y; } }
 }

 if(rel>.5){
  solid=0.;
  vec3 f=vec3(0); float G=1500.,drag=.35,zt=(r.z-.5)*res.x*.16,zk=9.,press=1.;
  vec2 q=p.xy/res;
  if(mode==MELT) G=1300.;
  else if(mode==FLIP) G=-1500.;
  else if(mode==BLIZZARD){ G=60.; drag=1.5; press=.3; zt*=3.; zk=6.; frost=min(.8,frost+dt*1.1); float gust=1.+.45*sin(t*1.3)+.25*sin(t*3.1+p.y*.004);
   f.x=3300.*gust*(.55+.7*r.y); f.y=1500.*sin(p.x*.0045-t*2.6+r.x*1.5)+700.*sin(p.x*.011+p.y*.006+t*3.4); f.z=900.*sin(p.x*.005+t*1.9+r.z*4.);
   if(p.x>res.x+80.){p.x=-80.*r.z-10.; p.y=res.y*fract(r.y+t*.37);} }
  else if(mode==TOUCH){ G=0.; drag=4.; press=.25; zk=0.; f=(home-p)*26.; }
  else if(mode==WIND){ G=120.; drag=1.4; zt*=2.; zk=20.;
   f.x=1500.+900.*sin(p.y*.006+t*2.3); f.y=1100.*sin(p.x*.005+t*1.7+r.x*2.); f.z=900.*sin(p.x*.004-t*2.+r.y*3.); }
  else if(mode==FLOAT){ G=0.; drag=.9; zt*=3.5; zk=3.;
   f=260.*vec3(sin(p.y*.005+t*.7+r.x),cos(p.x*.005+t*.6+r.x*2.),sin(p.x*.004+p.y*.003+t*.5)); }
  else if(mode==TORNADO){ G=0.; drag=1.6; press=.5; zk=0.;
   float lift=1.-q.y,rad=res.x*(.05+.24*lift)*(.45+r.x*.75),ph=t*(5.5-2.5*lift)+r.y*6.283;
   vec2 eye=vec2(res.x*.5+sin(t*.9+p.y*.003)*res.x*.07,0);
   f.xz=(eye+vec2(cos(ph),sin(ph))*rad-p.xz)*26.; f.y=-500.-900.*r.x;
   if(q.y<.05){p.y=res.y*.98; v.y=0.;} }
  else if(mode==NOVA){ G=0.; drag=2.5; press=.12; zk=0.;
   vec3 d=vec3(holeC(),0)-p; float l=length(d)+20.; f=d/l*(2500.+9000.*age)+vec3(-d.y,d.x,0)/l*3500.; heat=max(heat,min(.95,age*.8)*smoothstep(res.x*.2,0.,l)*(.6+.5*r.z)); }
  else if(mode==HOLE){ G=0.; drag=.05; press=0.; zk=0.;  // an endless spiral through a tilted disc
   vec3 n=normalize(vec3(.12,.93,.36)),d=p-vec3(holeC(),0); float h=dot(d,n); vec3 flat3=d-n*h; float l=length(flat3)+1.;
   float sp=.05+.07*r.y,ph=fract(r.x-t*sp),was=fract(r.x-(t-dt)*sp),want=holeR*(1.3+4.3*ph*ph);
   if(ph>was&&age>2.){ flat3*=want/l; l=want; p=vec3(holeC(),0)+flat3; }
   vec3 tang=cross(n,flat3)/l; vec3 go=tang*1050.*sqrt(holeR*2./l)+flat3/l*(want-l)*2.2+n*((r.z-.5)*holeR*.35-h)*4.;
   v+=(go-v)*min(1.,dt*mix(.8,5.,smoothstep(0.,1.8,age))); heat=max(heat,smoothstep(holeR*3.6,holeR*1.2,l)*smoothstep(.2,1.6,age)); }
  f.y+=G; f.z+=(zt-p.z)*zk-v.z*1.5*step(.1,zk);

  if(ptr.w!=0.){ vec2 d=p.xy-ptr.xy; float l=length(d)+1.,R=res.x*.13;
   if(ptr.w<0.) f.xy-=d/l*3.2e6/(l+290.);
   else if(l<R){ float e=1.-l*l/(R*R); f.xy+=(d/l*9000.+ptrV*9.)*e; f.z+=3000.*e*(r.z-.3); heat=max(heat,.6*e); } }

  if(press>0.){ vec2 g=floor(p.xy/gs)+1.,w=fract(p.xy/gs)-.5; float me=crowd(g);
   vec2 lo=step(p.xy,vec2(gs)),hi=step(res-gs,p.xy);
   vec2 a=mix(vec2(crowd(g-vec2(1,0)),crowd(g-vec2(0,1))),me*vec2(1,1.6),lo),b=mix(vec2(crowd(g+vec2(1,0)),crowd(g+vec2(0,1))),me*vec2(1,1.6),hi);
   f.xy+=((a-b+w*me*.8)*5200.+vec2((r.x-.5)*me*900.,0))*press; v*=exp(-dt*5.*min(1.5,me)*press); }

  v=(v+f*dt)*exp(-dt*drag); float sp=length(v); if(sp>4600.) v*=4600./sp;
  p+=v*dt; ang+=sp*.009*(r.x>.5?1.:-1.)*(.3+r.y)*dt;
  vec2 hb=abs(cell)*.37; float zm=res.x*.42;
  if(mode!=HOLE&&mode!=TORNADO){
   if(mode!=BLIZZARD){ if(p.x<hb.x){p.x=hb.x;v.x=abs(v.x)*.4;} else if(p.x>res.x-hb.x){p.x=res.x-hb.x;v.x=-abs(v.x)*.4;} }
   if(p.y<hb.y){p.y=hb.y;v.y=abs(v.y)*.4;} else if(p.y>res.y-hb.y){p.y=res.y-hb.y;v.y=-abs(v.y)*.35;v.x*=.9;}
  }
  p.z=clamp(p.z,-zm,zm);
 }
 if(mode==TOUCH&&rel>.5){                          // let go: flow home, then lock exactly (modeT is when the drag ended)
  ang=(mod(ang+3.14159,6.28318)-3.14159)*exp(-dt*2.5); float s=smoothstep(1.1,1.7,age); p=mix(p,home,s); v*=1.-s; ang*=1.-s; heat*=1.-s;
 }
 if(mode!=BLIZZARD&&mode!=SHATTER) frost*=exp(-dt*.7);
 heat*=exp(-dt*1.1*(.6+r.z));
 oP=vec4(p,rel); oV=vec4(v,0); oA=vec4(heat,ang,frost,solid);
}`;

/* ---------- drawing ---------- */
const LIN = `vec3 lin(vec3 c){return pow(c,vec3(2.2));}`;

// Each cube shows its own patch of live video. At rest (k=0) this is exactly the camera picture.
export const CUBE_V = COMMON + `layout(location=0) in vec3 position; layout(location=1) in vec3 normal;
uniform sampler2D tP,tV,tA; uniform vec4 uvr;
out vec2 uv; flat out vec2 mid; out vec3 N,wp,lp; flat out vec3 face; flat out float k,heat,frost,solid,rnd;
void main(){
 ivec2 c=ivec2(gl_InstanceID%dim.x,gl_InstanceID/dim.x); vec4 P=texelFetch(tP,c,0); vec3 v=texelFetch(tV,c,0).xyz; vec4 A=texelFetch(tA,c,0);
 vec3 r=h3(vec2(c)+.5); vec2 home=org+(vec2(c)+.5)*cell,s=abs(cell); float dep=min(s.x,s.y);
 k=smoothstep(1.,70.,distance(P.xyz,vec3(home,0))); k=max(k,smoothstep(0.,.6,abs(A.y))); heat=A.x; frost=A.z; solid=A.w; rnd=r.y;
 vec2 grow=vec2((1.-k)*.6);                        // tiny overlap at rest, so no seams show
 float shrink=mix(1.,.8,k*(1.-solid)); if(solid>.5) grow=vec2(.8);
 vec3 size=vec3(s*shrink+grow,dep*shrink),q=position*size;
 if(me>0.) q*=mix(1.,.001,smoothstep(.25,.6,texture(tK,home/res).r)*smoothstep(0.,.02,max(k,hole)));   // no loose bits of someone who is left out, and no bent copy by the black hole
 vec3 axis=solid>.5?shardAxis(shard(home).w):normalize(r-.5+vec3(.001,0,0)); float sn=sin(A.y),cs=cos(A.y);
 q=rot(q,axis,sn,cs); N=rot(normal,axis,sn,cs);
 vec3 w=vec3(P.xy,P.z-dep*.5*shrink)+q; float sp=length(v);
 if(sp>1.&&solid<.5) w-=v*clamp(-dot(normalize(q),v/sp)*1.6,0.,1.)*k*min(.011,dep*5./sp);   // smear along the motion
 w.xy+=shake*k; wp=w; lp=position; face=normal;
 vec2 e=position.xy*sign(cell)*(1.+grow/s);
 uv=mix(uvr.xy,uvr.zw,(vec2(c)+.5+e)/vec2(dim)); mid=mix(uvr.xy,uvr.zw,(vec2(c)+.5)/vec2(dim));
 gl_Position=clip(w);
}`;
export const CUBE_F = COMMON + LIN + `in vec2 uv; flat in vec2 mid; in vec3 N,wp,lp; flat in vec3 face; flat in float k,heat,frost,solid,rnd;
uniform sampler2D tex; uniform vec4 light; uniform vec3 lightC;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
 vec3 m=texture(tex,mid).rgb,vid=lin(face.z>.5?mix(texture(tex,uv).rgb,m,min(1.,k*3.*(1.-solid))):m*.9);
 float lum=dot(vid,vec3(.3,.55,.15)); vid=mix(vid,vec3(.62,.8,1.)*(.22+1.1*sqrt(lum)),frost*.72*(.8+.2*rnd));   // iced over, still live
 vec3 bevel=smoothstep(.34,.5,abs(lp))*sign(lp)*(1.-abs(face))*(1.-solid); vec3 n=normalize(N+bevel*.55);
 vec3 L=normalize(vec3(-.45,-.65,.62)),V=normalize(vec3(res*.5,D)-wp),H=normalize(L+V);
 float nl=max(dot(n,L),0.),rim=pow(1.-max(dot(n,V),0.),3.);
 vec3 lit=vid*(.3+1.05*nl+.12*max(n.y,0.))+vec3(1,.97,.92)*pow(max(dot(n,H),0.),48.)*.35+vid*rim*.35;
 vec3 dl=light.xyz-wp; float ld=length(dl)+1.,li=light.w/(1.+ld*ld/(res.x*res.x*.03));
 lit+=lightC*li*(max(dot(n,dl/ld),0.)*(vid+.06)+.1*vid);
 float e=heat*heat; vec3 em=mix(hotA,hotB,clamp(e*.8,0.,1.))*e*2.1*(.25+vid);
 if(frost>.01) em+=vec3(.8,.93,1.)*frost*step(.975,fract(rnd*37.7))*pow(.5+.5*sin(t*4.+rnd*90.),12.)*.9;   // glitter
 o0=vec4(mix(vid,lit,k),1); o1=vec4(em,wp.z/D+2.);
}`;

export const SPARK_V = COMMON + `out vec2 q; out float glow;
void main(){
 int id=gl_InstanceID; vec4 S=shocks[id&3]; vec3 r=h3(vec2(float(id)*.37+1.,S.z*7.+3.)),r2=h3(vec2(float(id)*.71+9.,S.z*5.));
 float a=t-S.z-.02,life=.35+1.5*r.x*r.x; gl_Position=vec4(2,2,2,1); q=vec2(0); glow=0.;
 if(S.w<=0.||a<0.||a>life) return;
 float th=r.y*6.2832,z=r.z*2.-1.; vec3 dir=vec3(vec2(cos(th),sin(th))*sqrt(1.-z*z),z); float v0=(500.+3600.*r2.x*r2.x)*min(1.8,S.w),dr=2.3,e=exp(-dr*a);
 vec3 p=vec3(S.xy,0)+dir*v0*(1.-e)/dr+vec3(0,480.*a*a,0),v=dir*v0*e+vec3(0,960.*a,0); p.z=min(p.z,res.x*.42);
 vec4 h=clip(p),b=clip(p-v*.022); vec2 ah=h.xy/h.w,ab=b.xy/b.w,d=(ah-ab)*res; float l=length(d); d=l>.01?d/l:vec2(1,0);
 vec2 c=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5); q=c;
 vec2 xy=mix(ab,ah,c.x)+(vec2(-d.y,d.x)*(c.y-.5)*(3.+3.*r2.y)/h.w+d*(c.x-.5)*3.)*2./res;
 glow=pow(1.-a/life,1.5)*(1.+3.*r2.z); gl_Position=vec4(xy,h.z/h.w,1);
}`;
export const SPARK_F = COMMON + `in vec2 q; in float glow; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){float y=q.y*2.-1.; o0=vec4(0); o1=vec4(mix(hotA,hotB,clamp(glow*.35,0.,1.))*glow*q.x*(1.-y*y),0);}`;

// Black hole photon ring and halo: drawn sharp in COMP, and fed to the bloom by RING_F
const RING = `vec3 ringAt(vec2 px){vec2 q=px-holeC()-shake; float d=length(q)/holeR,a=atan(q.y,q.x);
 float ring=exp(-pow((d-1.05)/.028,2.))*3.2+exp(-pow((d-1.17)/.05,2.))*.8,halo=.22*exp(-max(d-1.05,0.)*2.2)*step(1.,d);
 return mix(hotA,hotB,clamp(ring,0.,1.))*(ring+halo)*(1.+.75*cos(a-2.9)+.12*sin(a*9.+t*6.))*hole;}`;
export const RING_F = COMMON + RING + `in vec2 uv; out vec4 o; void main(){o=vec4(ringAt(vec2(uv.x,1.-uv.y)*res),0);}`;

export const DOWN = COMMON + `in vec2 uv; uniform sampler2D src; uniform vec2 px; uniform float first; out vec4 o;
vec3 s(float x,float y){vec3 c=texture(src,uv+vec2(x,y)*px).rgb; return first>0.?c/(1.+max(c.r,max(c.g,c.b))*.25):c;}
void main(){ o=vec4((s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.125+s(0.,0.)*.125
 +(s(-2.,-2.)+s(2.,-2.)+s(-2.,2.)+s(2.,2.))*.03125+(s(-2.,0.)+s(2.,0.)+s(0.,-2.)+s(0.,2.))*.0625,1); }`;
export const UP = COMMON + `in vec2 uv; uniform sampler2D src,src2; uniform vec2 px; out vec4 o;
vec3 s(float x,float y){return texture(src,uv+vec2(x,y)*px).rgb;}
void main(){ vec3 b=(s(0.,0.)*4.+(s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))*2.+s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.))/16.;
 o=vec4(texture(src2,uv).rgb+b*.85,1); }`;
export const TRAIL = COMMON + `in vec2 uv; uniform sampler2D src,src2; uniform float keep; out vec4 o;
void main(){vec3 c=texture(src2,uv).rgb*keep; o=vec4(max(c-.0008,min(texture(src,uv).rgb,vec3(4))),1);}`;

export const COMP = COMMON + LIN + RING + `in vec2 uv; uniform sampler2D tC,tE,tB,tT; uniform float bloom,trail; out vec4 o;
vec3 spread(vec3 c){vec3 x=max(c-1.,0.); return min(c+dot(x,vec3(.3)),1.);}   // leaves 0..1 untouched
vec3 enc(vec3 c){return pow(spread(max(c,0.)),vec3(1./2.2));}
void main(){
 vec2 px=vec2(uv.x,1.-uv.y)*res,s=px; vec3 ringC=vec3(0); float ca=0.;
 for(int i=0;i<4;i++){ vec4 S=shocks[i]; float a=t-S.z; if(S.w<=0.||a<0.||a>1.4) continue;
  vec2 q=px-S.xy; float d=length(q)+1.,w=(d-2600.*a)/(45.+90.*a),f=exp(-w*w)*exp(-a*3.2)*min(S.w,2.);
  s-=q/d*f*42.; ca+=f*5.; ringC+=hotA*f*.10; }
 vec2 hq=px-holeC(); float hd=length(hq)+1.; if(hole>0.) s-=hq*min(2.,holeR*holeR*1.5/(hd*hd))*hole;
 vec2 su=vec2(s.x,res.y-s.y)/res,cd=vec2(ca,0)/res; vec4 c=texture(tC,su); vec4 e=texture(tE,su);
 if(ca>.05){c.r=texture(tC,su+cd).r; c.b=texture(tC,su-cd).b;}
 if(c.a>0.){ float occ=0.; for(int i=0;i<10;i++){ float a=float(i)*2.4+h3(gl_FragCoord.xy).x*2.4,r=5.+float(i)*2.6; vec4 n=texture(tE,su+vec2(cos(a),sin(a))*r/res);
   float dz=(n.a-e.a)*D; occ+=smoothstep(3.,22.,dz)*(1.-smoothstep(90.,260.,dz)); } c.rgb*=1.-.8*occ/10.; }
 float cov=c.a; vec3 base=c.rgb/max(cov,.001);
 if(hole>0.){ float dark=hole*(1.-smoothstep(holeR*.97,holeR*1.01,hd))*(1.-cov*step(2.02,e.a)); base*=1.-dark; e.rgb*=1.-dark; cov=max(cov,dark); }
 if(hole>0.) ringC+=ringAt(px)*(1.-.7*c.a*step(2.02,e.a));
 vec3 glow=e.rgb+texture(tB,uv).rgb*bloom+texture(tT,uv).rgb*trail+ringC;
 if(homing>=0.){ glow*=1.-smoothstep(1.7,1.9,homing); }
 vec3 g=enc(glow); float ga=max(g.r,max(g.g,g.b)); o=vec4(enc(base+glow)*cov+g*(1.-cov),cov+(1.-cov)*ga);
}`;

// The person, live, over the effect. The outline is coarse, so nearby pixels of a similar colour decide the exact edge
export const ME_F = COMMON + `in vec2 uv; uniform sampler2D tex; uniform vec4 rect,uvr; out vec4 o;
vec3 cam(vec2 p){return texture(tex,mix(uvr.xy,uvr.zw,(p-rect.xy)/rect.zw)).rgb;}
void main(){ vec2 p=vec2(uv.x,1.-uv.y)*res,q=(p-rect.xy)/rect.zw; o=vec4(0); if(any(lessThan(q,vec2(0)))||any(greaterThan(q,vec2(1)))) return;
 float m=texture(tK,p/res).r; if(m<.004) return; vec3 c=cam(p); float a=m;
 if(m<.996){ float s=0.,w=0.,u=res.x/1920.*4.; for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){ vec2 e=vec2(x,y)*u,d2=p+e; vec3 d=cam(d2)-c; float k=exp(-dot(d,d)*90.-dot(e,e)/(u*u*9.)); s+=k*texture(tK,d2/res).r; w+=k; } a=s/w; }
 a=smoothstep(.38,.72,a); o=vec4(c*a,a); }`;

// Freeze and glitch: the camera picture as one flat rectangle
export const FLAT_V = COMMON + `uniform vec4 rect,uvr; out vec2 uv,q2;
void main(){vec2 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5); q2=q; uv=mix(uvr.xy,uvr.zw,q);
 gl_Position=vec4((rect.xy+q*rect.zw)/res*vec2(2,-2)+vec2(-1,1),0,1);}`;
export const FLAT_F = COMMON + `in vec2 uv,q2; uniform sampler2D tex; uniform vec4 uvr; uniform float amt,time; out vec4 o;
float h(float n){return fract(sin(n*91.7)*4373.3);}
vec3 s(vec2 p){return texture(tex,clamp(p,min(uvr.xy,uvr.zw),max(uvr.xy,uvr.zw))).rgb;}
void main(){ float f=floor(time*14.),b=floor(q2.y*(8.+20.*h(f))),r=h(b+f*3.1);
 float d=amt*(r>.62?(h(b*7.+f)-.5)*.28:0.),c=amt*(.006+.02*h(f+5.)); vec2 p=uv+vec2(d,0);
 vec3 a=vec3(s(p+vec2(c,0)).r,s(p).g,s(p-vec2(c,0)).b);
 a*=1.-amt*.18*step(.5,fract(q2.y*180.)); if(amt>0.&&h(b*3.+f*1.7)>.95)a=a.gbr*1.3; o=vec4(a,1);}`;

// Falling snow over everything. snow: amount 0..1, sideways speed, fall speed; snowAt: distance travelled so far
export const SNOW_V = COMMON + `uniform vec3 snow; uniform vec2 snowAt; uniform float time; out vec2 q; out float a; flat out float near; out vec2 at;
void main(){ float id=float(gl_InstanceID); vec3 r=h3(vec2(id*.731+2.,id*.173)); float n=r.z*r.z*r.z,sz=mix(1.6,11.,n)*res.x/1920.,sp=.35+.65*sqrt(r.z);
 vec2 span=res+80.,p=vec2(r.x*span.x+snowAt.x*sp+sin(time*(.5+r.y)+id)*22.*sp,r.y*span.y+snowAt.y*sp*(.8+.4*r.x)); p=mod(p,span)-40.;
 vec2 v=snow.yz*sp,d=normalize(v+vec2(0,.01)); float st=1.+length(v)/900.;
 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5)*2.-1.;
 near=r.z; p+=(d*q.x*st+vec2(-d.y,d.x)*q.y)*sz; at=p; a=smoothstep(0.,.08,snow.x-id/6000.)*mix(.9,.5,n); gl_Position=a>0.?vec4(p/res*vec2(2,-2)+vec2(-1,1),0,1):vec4(2,2,2,1); }`;
export const SNOW_F = COMMON + `in vec2 q,at; in float a; flat in float near; uniform sampler2D tM,tS; uniform float maskOn; out vec4 o;
void main(){float d=dot(q,q),k=a*smoothstep(1.,.1,d);
 if(near<.72) k*=1.-maskOn*smoothstep(.35,.65,texture(tM,at/res).r);          // farther flakes pass behind the person
 if(near<.9) k*=step(at.y,res.y-texture(tS,vec2(at.x/res.x,.5)).r);              // and land on the drift
 o=vec4(vec3(.95,.98,1.)*k,k);}`;
