/**
 * GLSL for the living skin. Everything is lit by hand in linear space and
 * written to the target already tone-mapped in sRGB, so colours match the CSS
 * tokens (porcelain, rose, copper, gold) exactly.
 *
 * World units: the block spans ±2 on x/z, the resting surface sits at y = 0.
 * Surface maps cover ±DOMAIN on x/z.
 */
export const DOMAIN = 2.2;

const COMMON = /* glsl */ `
#define DOMAIN 2.2
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }

vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 tone(vec3 c){ // gentle shoulder: whites stay milky instead of clipping
  c=max(c,0.); vec3 x=c*(1.+c*.18)/(1.+c*.42); return pow(x,vec3(1./2.2)); }

// Slow swell of the whole surface. Value + gradient.
vec3 swell(vec2 p,float t){
  float a=p.x*1.05+.6, b=p.y*.9-.4, c=p.x*2.1+p.y*1.5+1.+t*.22, d=p.x*.7-p.y*1.3+t*.5;
  float h=.13*sin(a)*cos(b)+.045*sin(c)+.018*sin(d);
  float dx=.13*1.05*cos(a)*cos(b)+.045*2.1*cos(c)+.018*.7*cos(d);
  float dz=-.13*.9*sin(a)*sin(b)+.045*1.5*cos(c)-.018*1.3*cos(d);
  return vec3(h,dx,dz);
}
// Rete ridges: the wavy border where epidermis and dermis interlock.
vec3 ridges(vec2 p,float t){
  vec3 s=swell(p,t);
  float a=p.x*4.2+sin(p.y*2.1)*.8, b=p.y*3.6+sin(p.x*1.7)*.7;
  float h=.05*sin(a)+.04*sin(b);
  float dx=.05*4.2*cos(a)+.04*.7*1.7*cos(p.x*1.7)*cos(b);
  float dz=.05*.8*2.1*cos(p.y*2.1)*cos(a)+.04*3.6*cos(b);
  return s*.85+vec3(h,dx,dz);
}
vec3 levelField(float id,vec2 p,float t){
  if(id<.5) return swell(p,t);
  if(id<1.5) return ridges(p,t);
  if(id<2.5) return swell(p.yx*.8+3.,t*.7).xzy*.55;
  return vec3(0.);
}

// Porcelain studio: a wide overhead softbox, a tall window at the back left, warm bounce.
vec3 studio(vec3 d,float rough){
  float up=d.y*.5+.5;
  vec3 c=mix(vec3(.50,.36,.30),vec3(.92,.88,.84),smoothstep(.1,.85,up));
  float e=mix(.05,.55,rough);
  vec3 k=normalize(vec3(-.55,.62,-.56));
  float win=smoothstep(.80-e,.80+e*.6,dot(d,k));
  float top=smoothstep(.86-e,.86+e*.5,d.y)*.55;
  float rim=smoothstep(.75-e,.9+e*.3,dot(d,normalize(vec3(.85,.25,-.45))))*.5;
  float i=mix(3.4,1.1,sqrt(rough));
  return c*.62+vec3(1.,.97,.93)*(win*i+top*i*.6)+vec3(1.,.82,.72)*rim*i*.6;
}
float ggx(float nh,float r){ float a=r*r; a*=a; float d=nh*nh*(a-1.)+1.; return a/(3.14159*d*d); }
float fres(float c,float f0){ return f0+(1.-f0)*pow(1.-clamp(c,0.,1.),5.); }
const vec3 KEY=vec3(-.553,.560,-.617);
`;

/* ------------------------------------------------ full-screen helpers */
export const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

/** Baked once. R deep creases, G fine lines, B micro-relief, A pigment. */
export const BAKE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${COMMON}
// distance to the nearest voronoi border
float border(vec2 x){
  vec2 n=floor(x),f=fract(x),mg,mr; float md=8.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j); vec2 r=g+hash22(n+g)-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;} }
  md=8.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j); vec2 r=g+hash22(n+g)-f; if(dot(mr-r,mr-r)>1e-5) md=min(md,dot(.5*(mr+r),normalize(r-mr))); }
  return md;
}
// One long fold: a wandering line that deepens and fades along its length.
// x: the crack itself, y: the soft shoulders that sink with it.
vec2 fold(vec2 p,vec2 o,float ang,float len,float width,float seed){
  float c=cos(ang),n=sin(ang); vec2 q=mat2(c,-n,n,c)*(p-o);
  q.y+=(vnoise(vec2(q.x*1.1+seed*7.,seed))-.5)*.55+(vnoise(vec2(q.x*4.3+seed*3.,seed+5.))-.5)*.10+(vnoise(q*13.+seed)-.5)*.020;
  float ends=smoothstep(len,len*.35,abs(q.x));
  float along=ends*mix(.45,1.,vnoise(vec2(q.x*2.7+seed*11.,2.)));
  float w=width*mix(.5,1.2,along);
  return vec2(exp(-pow(abs(q.y)/w,1.35)),exp(-pow(abs(q.y)/(w*7.),1.6)))*along;
}
// Fine parallel lines running along a direction, broken up so none is continuous.
float hatch(vec2 p,float ang,float freq,float seed){
  float c=cos(ang),n=sin(ang); vec2 q=mat2(c,-n,n,c)*p;
  q.y+=(fbm(p*1.7+seed)-.5)*.34;
  float v=vnoise(vec2(q.x*freq*.16+seed,q.y*freq)); float v2=vnoise(vec2(q.x*freq*.30-seed,q.y*freq*1.9+4.));
  float l=pow(1.-abs(v*2.-1.),7.)+pow(1.-abs(v2*2.-1.),7.)*.55;
  return l*smoothstep(.30,.62,fbm(p*1.4+seed*2.));
}
void main(){
  vec2 p=(vUv*2.-1.)*DOMAIN;
  vec2 w2=vec2(fbm(p*5.+2.),fbm(p*5.+31.))-.5;
  vec2 f=vec2(0.);
  f=max(f,fold(p,vec2(-.35,-.55),.30,2.3,.017,1.)*1.);
  f=max(f,fold(p,vec2(.55,.35),.12,2.1,.016,2.)*.95);
  f=max(f,fold(p,vec2(-.80,.95),.42,1.5,.013,3.)*.78);
  f=max(f,fold(p,vec2(.60,-1.35),.22,1.6,.013,4.)*.72);
  f=max(f,fold(p,vec2(.95,1.35),-.10,1.3,.011,5.)*.62);
  f=max(f,fold(p,vec2(-.15,.02),-.85,.85,.010,6.)*.62);
  f=max(f,fold(p,vec2(1.10,-.42),-1.0,.80,.010,7.)*.60);
  f=max(f,fold(p,vec2(-1.25,-.10),-.70,.75,.009,8.)*.55);
  f=max(f,fold(p,vec2(.25,1.0),1.15,.70,.009,9.)*.50);
  f=max(f,fold(p,vec2(-1.0,-1.35),.95,.70,.009,10.)*.48);
  float deep=clamp(f.x*.62+f.y*.38,0.,1.);
  // expression lines follow the folds, a second set crosses them
  float fine=hatch(p,.26,9.,1.)*.60+hatch(p,.10,17.,5.)*.42+hatch(p,-.92,13.,9.)*.34;
  fine=clamp(fine*(.55+.75*f.y),0.,1.);
  // micro-relief: stretched little rhombi, finer ones between them, open pores
  mat2 r=mat2(.93,.36,-.36,.93); vec2 q=r*p; q.x*=.66;
  float m=border(q*21.+w2*2.4),m2=border(q.yx*vec2(1.15,.9)*36.+w2*3.);
  float micro=1.-(1.-smoothstep(0.,.20,m))*.58-(1.-smoothstep(0.,.24,m2))*.30;
  vec2 pc=floor(p*11.),ph=hash22(pc+3.); float pore=smoothstep(.13,.02,length(fract(p*11.)-.25-ph*.5))*step(.42,hash12(pc));
  micro-=pore*.75;
  // blood under the surface: broad blush, mottling, a few freckles
  vec2 fc=floor(p*3.4),fh=hash22(fc+9.); float freck=smoothstep(.075,.02,length(fract(p*3.4)-.25-fh*.5)+(vnoise(p*26.)-.5)*.03)*step(.74,hash12(fc+2.));
  float pig=clamp(fbm(p*1.5+40.)*.62+fbm(p*7.+3.)*.46-.06+freck*.38,0.,1.);
  gl_FragColor=vec4(deep,fine,micro,pig);
}`;

/** Living state of the surface. R healed, G cream thickness, B wave height, A wave speed. */
export const SIM_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform float uDt,uBase,uFade;
uniform vec4 uBrush;      // from.xy -> to.xy, world xz
uniform float uBrushAmt;
uniform vec4 uImpact;     // xz, radius, strength
uniform vec4 uRings[4];   // xz, radius, strength
uniform vec4 uSplit;      // direction xz, offset, amount: tired | healed
// treatments (gestures.ts)
uniform vec4 uDab;        // xz, radius, healing per second
uniform vec4 uLane;       // direction xz, how far along, amount
uniform vec4 uLaneC;      // centre across, half width, healing lag, softness
uniform float uServe;     // serum laid at the front of the lane, per second
uniform vec4 uPress;      // xz, depth, amount
uniform vec4 uPressD;     // direction xz, half length across, half width along
${COMMON}
float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.,1.); return length(pa-ba*h); }
void main(){
  vec4 c=texture2D(uPrev,vUv);
  vec4 l=texture2D(uPrev,vUv-vec2(uTexel.x,0.)),r=texture2D(uPrev,vUv+vec2(uTexel.x,0.));
  vec4 d=texture2D(uPrev,vUv-vec2(0.,uTexel.y)),u=texture2D(uPrev,vUv+vec2(0.,uTexel.y));
  vec4 avg=(l+r+d+u)*.25;
  vec2 p=(vUv*2.-1.)*DOMAIN;
  // elastic ripple, heavily damped: flesh, not water
  float v=(c.a+(avg.b-c.b)*.62)*.952;
  float h=(c.b+v)*.992;
  // cream relaxes outwards and is absorbed
  float cr=mix(c.g,avg.g,.62);
  float absorbed=cr*uDt*.34+min(cr,uDt*.012);
  cr-=absorbed;
  float heal=mix(c.r,avg.r,.10)+absorbed*2.6;
  heal=max(heal-uFade*uDt,0.);
  float edge=(fbm(p*2.6)-.5)*.42;
  for(int i=0;i<4;i++){
    float dist=length(p-uRings[i].xy)+edge*smoothstep(0.,.8,uRings[i].z);
    heal=max(heal,(1.-smoothstep(uRings[i].z-.34,uRings[i].z,dist))*uRings[i].w*(1.-uSplit.w));
  }
  if(uBrushAmt>0.){
    float b=exp(-pow(seg(p,uBrush.xy,uBrush.zw)/.30,2.));
    heal+=b*uBrushAmt*.16; cr+=b*uBrushAmt*.0005; v-=b*uBrushAmt*.0022;
  }
  if(uImpact.w>0.){
    float q=length(p-uImpact.xy)/uImpact.z;
    cr+=exp(-q*q*1.3)*.22*uImpact.w;
    v+=(-exp(-q*q)*1.+exp(-pow(q-1.7,2.)*3.)*.55)*.026*uImpact.w;
  }
  if(uDab.w>0.) heal+=exp(-pow(length(p-uDab.xy)/uDab.z,2.))*uDab.w*uDt;
  if(uLane.w>0.){
    float al=dot(p,uLane.xy)-uLane.z, ac=abs(dot(p,vec2(-uLane.y,uLane.x))-uLaneC.x);
    float lane=1.-smoothstep(uLaneC.y-.03,uLaneC.y+.03,ac), wob=edge*uLaneC.w*1.6;
    heal=max(heal,(1.-smoothstep(-uLaneC.w,uLaneC.w,al+uLaneC.z+wob))*lane*uLane.w);
    cr+=exp(-pow((al+wob)/.17,2.))*lane*uServe*uDt;
  }
  if(uPress.w>0.){
    vec2 d=p-uPress.xy; float al=dot(d,uPressD.xy)/uPressD.w, ac=dot(d,vec2(-uPressD.y,uPressD.x))/uPressD.z;
    float in_=exp(-al*al-ac*ac), ahead=exp(-pow(al-1.7,2.)-ac*ac)*step(uPressD.w,uPressD.z*.8);
    v+=(uPress.z*(ahead*.55-in_)-h)*.20*uPress.w*max(in_,ahead);
  }
  heal=max(clamp(heal,0.,1.),uBase);
  float half2=smoothstep(-.05,.05,dot(p,uSplit.xy)-uSplit.z+edge*.12);
  heal=mix(heal,half2,uSplit.w*.22);
  gl_FragColor=vec4(heal,clamp(cr,0.,.5),clamp(h,-.3,.3),clamp(v,-.3,.3));
}`;

/* ------------------------------------------------ layers (skin + gel) */
const LAYER_VERT_HEAD = /* glsl */ `
attribute float aLevel;
uniform float uTime,uTop,uBot,uTopId,uBotId;
varying vec3 vW,vN,vL; varying vec2 vXZ; varying float vLevel;
`;
const LAYER_VERT_BODY = /* glsl */ `
  vec3 a=levelField(uTopId,position.xz,uTime),b=levelField(uBotId,position.xz,uTime);
  vec3 f=mix(a,b,aLevel);
  vec3 pos=position; pos.y+=f.x;
  vec3 nn=normalize(vec3(normal.x-f.y*normal.y,normal.y,normal.z-f.z*normal.y));
`;

export const SKIN_VERT = /* glsl */ `
${COMMON}
${LAYER_VERT_HEAD}
uniform sampler2D uMap,uSim;
varying float vTopness;
void main(){
  ${LAYER_VERT_BODY}
  vec2 st=position.xz/(2.*DOMAIN)+.5;
  vec4 m=textureLod(uMap,st,1.); vec4 s=textureLod(uSim,st,0.);
  float top=smoothstep(.25,.95,normal.y)*(1.-aLevel);
  float dry=1.-s.r;
  pos.y+=top*(-(m.r*.070+m.g*.017)*dry*dry+s.g*.55+s.b*.8);
  vTopness=top; vLevel=aLevel; vXZ=position.xz; vL=pos; vN=nn;
  vec4 w=modelMatrix*vec4(pos,1.); vW=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

export const SKIN_FRAG = /* glsl */ `
precision highp float;
${COMMON}
uniform sampler2D uMap,uSim;
uniform float uTime,uGlow,uShadowSteps,uMapTexel;
uniform vec4 uDrop; // xyz + visibility
uniform vec2 uPointer; uniform float uPointerOn;
uniform vec4 uPunch[6]; uniform float uPunchOn,uSerum,uDropR; uniform vec4 uHeat;
varying vec3 vW,vN,vL; varying vec2 vXZ; varying float vLevel,vTopness;

float relief(vec2 st){
  vec4 m=texture2D(uMap,st); vec4 s=texture2D(uSim,st);
  float dry=1.-s.r; float cover=smoothstep(.0,.07,s.g);
  return -(m.r*.070+m.g*.017)*dry*dry-m.b*mix(.0022,.0050,dry)*(1.-cover*.96)+s.g*.55+s.b*.8;
}
void main(){
  vec2 st=vXZ/(2.*DOMAIN)+.5;
  vec4 m=texture2D(uMap,st), s=texture2D(uSim,st);
  float heal=s.r, dry=1.-heal, cover=smoothstep(.012,.075,s.g)*vTopness;
  vec3 V=normalize(cameraPosition-vW);

  float e=uMapTexel*1.4; float k=1./(2.*e*2.*DOMAIN);
  float hC=relief(st);
  vec2 g=vec2(relief(st+vec2(e,0.))-relief(st-vec2(e,0.)),relief(st+vec2(0.,e))-relief(st-vec2(0.,e)))*k;
  g*=vTopness;
  vec3 N=normalize(normalize(vN)-vec3(g.x,0.,g.y)*max(vN.y,0.));

  // the relief shades itself: this is what makes a crease read as depth
  float sh=1.;
  if(uShadowSteps>0.&&vTopness>.3){
    vec2 dir=KEY.xz/(2.*DOMAIN); float rise=KEY.y*.62; float o=0.;
    float j=hash12(gl_FragCoord.xy)*.6+.4;
    for(float i=0.;i<10.;i++){ if(i>=uShadowSteps)break; float t=(i+j)*.021; o=max(o,(relief(st+dir*t)-hC-rise*t)/(t+.03)); }
    sh=1.-clamp(o*2.4,0.,.82);
  }
  float dropD=length(vXZ-uDrop.xz-vec2(.10,.11)*uDrop.y);
  sh*=1.-.42*uDrop.w*vTopness*exp(-pow(dropD/(uDropR+uDrop.y*.16),2.))*exp(-max(uDrop.y,0.)*.55);

  // side of the epidermis: compacted strata, more translucent toward the base
  float side=1.-smoothstep(.15,.7,vTopness);
  float strata=fbm(vec2((vXZ.x+vXZ.y)*2.4,vLevel*13.+fbm(vXZ*3.)*2.2));

  vec3 tired=lin(mix(vec3(.860,.775,.722),vec3(.735,.610,.548),m.a));
  vec3 fresh=lin(mix(vec3(.945,.800,.745),vec3(.910,.735,.685),m.a*.8));
  vec3 alb=mix(tired,fresh,smoothstep(0.,.9,heal));
  alb*=1.-(m.r*vec3(.26,.40,.44)+m.g*vec3(.12,.19,.21))*dry*vTopness; alb*=mix(1.,.86+.14*m.b,vTopness*dry);
  alb=mix(alb,alb*vec3(1.05,.86,.80),m.b*.18*heal);
  vec3 sideCol=mix(lin(vec3(.92,.80,.74)),lin(vec3(.94,.72,.67)),vLevel)*(.78+.40*strata);
  sideCol=mix(sideCol*vec3(.86,.82,.79),sideCol*1.08,heal);
  alb=mix(alb,sideCol,side);
  // needling: pin-sized marks on the same grid as the cartridge, in a blush that fades
  if(uPunchOn>.5&&vTopness>.3){
    float flush=0.,pin=0.;
    for(int i=0;i<6;i++){ vec4 q=uPunch[i]; if(q.w<=0.)continue;
      vec2 d=vXZ-q.xy; float r=length(d)/q.z; flush=max(flush,exp(-pow(r/1.12,4.))*q.w);
      vec2 a=d/.135; a.x+=.5*mod(floor(a.y+.5),2.); a=fract(a+.5)-.5;
      pin=max(pin,(1.-smoothstep(.07,.20,length(a)))*step(r,.95)*q.w); }
    alb*=mix(vec3(1.),vec3(1.03,.82,.80),flush*.75)*mix(vec3(1.),vec3(.74,.42,.40),pin*.8);
  }
  float hot=exp(-pow(length(vXZ-uHeat.xy)/uHeat.z,2.))*uHeat.w;
  alb*=mix(vec3(1.),vec3(1.07,.83,.75),hot*.8);
  // golden serum lets the skin show through; cream does not
  vec3 cream=mix(lin(vec3(.992,.965,.940)),alb*vec3(1.07,.83,.47)+vec3(.07,.045,.008),uSerum);
  alb=mix(alb,cream,cover);

  // light bleeding under the surface: red travels furthest
  float nl=dot(N,KEY);
  vec3 wrap=mix(vec3(.30,.14,.09),vec3(.52,.30,.24),heal);
  vec3 dif=smoothstep(-wrap,vec3(1.),vec3(nl)); dif=mix(dif,dif*dif*(3.-2.*dif),.25);
  vec3 shc=pow(vec3(sh),mix(vec3(.80,1.05,1.15),vec3(.55,.9,1.),heal));
  vec3 amb=mix(vec3(.50,.40,.36),vec3(.86,.82,.79),N.y*.5+.5);
  float ao=1.-(m.r*.50+m.g*.26)*dry*vTopness;
  vec3 col=alb*(dif*shc*mix(1.38,1.12,heal)*vec3(1.,.965,.935)+amb*.50*ao);
  float fill=max(dot(N,normalize(vec3(.6,.25,.75))),0.);
  col+=alb*fill*.26*vec3(1.,.90,.85);

  // glow rising from the dermis
  float thin=mix(.35,1.,side)*(.6+.4*vLevel);
  col+=lin(vec3(.98,.60,.48))*(uGlow+hot*1.3)*(.10+.75*side*vLevel*thin);

  // specular: dry skin is matte, healed skin is dewy, cream is wet
  float rough=mix(mix(.58,.30,heal),.16,cover); rough=mix(rough,.42,side);
  vec3 H=normalize(KEY+V); float nv=max(dot(N,V),0.);
  float sp=ggx(max(dot(N,H),0.),rough)*fres(dot(V,H),.035)*max(nl,0.)*sh;
  vec3 R=reflect(-V,N);
  float gloss=mix(mix(.25,1.55,heal),1.5,cover);
  sp*=mix(.35,1.1,heal); col+=sp/(1.+sp*1.6)*vec3(1.,.96,.94);
  vec3 rf=studio(R,rough)*fres(nv,mix(.035,.050,heal))*gloss*ao*mix(.55,1.,sh); col+=rf/(1.+rf*.9);

  // where the hand hovers, blood comes up
  float ph=exp(-pow(length(vXZ-uPointer)/.34,2.))*uPointerOn*vTopness*(1.-cover);
  col*=mix(vec3(1.),vec3(1.05,.94,.925),ph);
  gl_FragColor=vec4(tone(col),1.);
}`;

export const GEL_VERT = /* glsl */ `
${COMMON}
${LAYER_VERT_HEAD}
void main(){
  ${LAYER_VERT_BODY}
  vLevel=aLevel; vXZ=position.xz; vL=pos; vN=nn;
  vec4 w=modelMatrix*vec4(pos,1.); vW=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

/** Gel slab: bends and tints what was rendered inside it. */
export const GEL_FRAG = /* glsl */ `
precision highp float;
${COMMON}
uniform sampler2D uScene; uniform vec2 uRes; uniform float uZoom;
uniform vec4 uHeat; uniform vec3 uAbsorb,uTint; uniform float uTime,uGlow,uTop,uBot,uBump,uHalf;
varying vec3 vW,vN,vL; varying vec2 vXZ; varying float vLevel;
void main(){
  vec3 V=normalize(cameraPosition-vW), N=normalize(vN);
  // slow internal folds, like cast gelatine
  vec3 q=vL*vec3(1.7,2.3,1.7); float t=uTime*.10;
  vec2 b=vec2(fbm(q.xy+q.z+t)-fbm(q.xy+q.z+vec2(.22,0.)+t),fbm(q.zy-q.x+3.-t)-fbm(q.zy-q.x+3.+vec2(0.,.22)-t));
  vec3 up=vec3(0.,1.,0.); vec3 tg=normalize(cross(abs(N.y)>.9?vec3(1.,0.,0.):up,N)); vec3 bt=cross(N,tg);
  N=normalize(N+(tg*b.x+bt*b.y)*uBump);
  float nv=max(dot(N,V),0.);
  // how much gel does this ray cross?
  vec3 rd=normalize(refract(-V,N,1./1.28));
  vec3 bmin=vec3(-uHalf,uBot,-uHalf),bmax=vec3(uHalf,uTop,uHalf);
  vec3 inv=1./(rd+sign(rd)*1e-4+1e-5); vec3 t2=max((bmin-vL)*inv,(bmax-vL)*inv);
  float len=clamp(min(t2.x,min(t2.y,t2.z)),0.,4.5);

  vec3 nView=(viewMatrix*vec4(N,0.)).xyz;
  vec2 uvS=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y;
  vec2 off=-nView.xy*vec2(1./asp,1.)*.055*(1.-nv*.5)*uZoom; // a smaller block bends light over a smaller distance
  float lod=max(clamp(len*.42,0.,2.2)+log2(uZoom),0.);
  vec3 bg=vec3(textureLod(uScene,uvS+off*.965,lod).r,textureLod(uScene,uvS+off,lod).g,textureLod(uScene,uvS+off*1.035,lod).b);
  bg=pow(bg,vec3(2.2));
  vec3 col=bg*exp(-uAbsorb*len);
  // milky scatter, stronger when the tissue wakes up
  float depth=1.-exp(-len*.42);
  vec3 scat=uTint*(.34+.30*smoothstep(-1.4,0.,vL.y))+lin(vec3(1.,.70,.54))*uGlow*(.55+.35*sin(uTime*.8+vL.x*1.4+vL.z));
  float hot=exp(-pow(length(vL.xz-uHeat.xy)/(uHeat.z*1.9),2.))*uHeat.w*smoothstep(-1.5,-.2,vL.y);
  scat+=lin(vec3(1.,.62,.42))*hot*.9;
  col=mix(col,scat,depth*(.20+.20*uGlow+.30*hot));
  vec3 R=reflect(-V,N);
  float F=fres(nv,.045);
  col+=studio(R,.14)*min(F,.42)*mix(.85,.38,smoothstep(.4,.95,vN.y));
  float edge=pow(1.-nv,3.); col+=edge*vec3(.55,.40,.36)*.38;
  vec3 H=normalize(normalize(vec3(-.35,.5,.8))+V);
  col+=ggx(max(dot(N,H),0.),.22)*.035;
  gl_FragColor=vec4(tone(col),1.);
}`;

/* ------------------------------------------------ inside the gel */
/** Collagen: `position` is the tired fibre, `aPosB` the reorganised one. */
export const FIBER_VERT = /* glsl */ `
attribute vec3 aPosB,aNormB; attribute vec3 aInfo; // along, seed, kind
uniform float uTime,uRepair,uJolt;
varying vec3 vW,vN; varying vec3 vInfo;
void main(){
  float k=smoothstep(aInfo.y*.55,aInfo.y*.55+.45,uRepair);
  vec3 p=mix(position,aPosB,k); vec3 n=normalize(mix(normal,aNormB,k));
  float s=sin(aInfo.x*3.14159);
  p.y+=s*.022*sin(uTime*.9+aInfo.y*30.+aInfo.x*5.); p.x+=s*.016*sin(uTime*.7+aInfo.y*50.);
  float pull=uJolt*exp(-dot(p.xz,p.xz)*.35); p.xz*=1.-.15*pull; p.y+=.16*pull; // a contraction gathers them
  vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=n; vInfo=aInfo;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
export const FIBER_FRAG = /* glsl */ `
precision highp float;
${COMMON}
uniform float uTime,uGlow,uRepair,uJolt; uniform vec4 uHeat;
varying vec3 vW,vN; varying vec3 vInfo;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vW); float nv=max(dot(N,V),0.);
  vec3 a=mix(lin(vec3(.88,.70,.64)),lin(vec3(.97,.74,.62)),uRepair);
  a=mix(a,lin(vec3(.88,.52,.52)),vInfo.z);
  float nl=dot(N,KEY)*.5+.5;
  vec3 col=a*(.58+.95*nl*nl);
  col+=a*pow(1.-nv,2.)*.9;
  col+=studio(reflect(-V,N),.22)*fres(nv,.05)*.9;
  float ph=fract(vInfo.x*.8-uTime*.13+vInfo.y*7.);
  float pulse=smoothstep(.0,.12,ph)*smoothstep(.34,.12,ph);
  col+=lin(vec3(1.,.74,.52))*(pulse*1.7+.35)*uGlow;
  col+=lin(vec3(1.,.60,.38))*exp(-pow(length(vW.xz-uHeat.xy)/(uHeat.z*1.5),2.))*uHeat.w*1.5;
  float spark=fract(vInfo.x*1.6-uTime*1.5+vInfo.y*3.); col+=lin(vec3(1.,.86,.72))*smoothstep(.72,1.,spark)*uJolt*2.2;
  gl_FragColor=vec4(tone(col),1.);
}`;

export const FAT_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime,uGlow;
varying vec3 vW,vN,vO; varying vec4 vSeed;
void main(){
  vec3 p=position; float t=uTime*.6+aSeed.x*6.28;
  p*=1.+.030*sin(t)+.022*sin(p.y*3.+t*1.3)+.04*uGlow*sin(t*.7);
  vec3 c=(instanceMatrix*vec4(p,1.)).xyz; c.y+=.018*sin(t*.8+aSeed.y*9.);
  vec4 w=modelMatrix*vec4(c,1.); vW=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vO=position; vSeed=aSeed;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
export const FAT_FRAG = /* glsl */ `
precision highp float;
${COMMON}
uniform float uTime,uGlow;
varying vec3 vW,vN,vO; varying vec4 vSeed;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vW); float nv=max(dot(N,V),0.);
  vec3 a=mix(lin(vec3(.985,.770,.655)),lin(vec3(.965,.680,.630)),vSeed.x); a=mix(a,lin(vec3(.99,.84,.74)),step(.72,vSeed.y));
  // light focuses on the far side of a translucent sphere
  vec3 back=normalize(-KEY*.9+vec3(0.,.1,.3));
  float focus=pow(max(dot(N,back),0.),2.6);
  float nl=smoothstep(-.5,1.,dot(N,KEY));
  vec3 col=a*(.55+.62*nl)+a*focus*.80*vec3(1.,.90,.82);
  col*=mix(vec3(.86,.72,.68),vec3(1.),smoothstep(-.95,-.1,vO.y));
  col+=a*pow(1.-nv,2.4)*.55;
  col+=studio(reflect(-V,N),.12)*fres(nv,.05)*1.1;
  float breathe=.5+.5*sin(uTime*.9+vSeed.x*6.28);
  col+=lin(vec3(1.,.70,.45))*uGlow*(.22+.42*breathe*(focus+.25));
  gl_FragColor=vec4(tone(col),1.);
}`;

/* ------------------------------------------------ the drop */
export const DROP_VERT = /* glsl */ `
uniform float uStretch,uSquash,uTime;
varying vec3 vW,vN;
vec3 shape(vec3 p){
  float u=max(p.y,0.); float tail=pow(1.-u,1.15);
  p.xz*=mix(1.,tail/max(sqrt(1.-u*u),.02),clamp(uStretch*1.4,0.,1.)*step(0.,p.y));
  p.y*=1.+step(0.,p.y)*uStretch*2.6;
  float w=sin(uTime*5.)*.03; p.y*=1.+w-uSquash*.5; p.xz*=1.-w*.5+uSquash*.45;
  return p;
}
void main(){
  vec3 n=normalize(position); vec3 p=shape(n);
  vec3 t=normalize(cross(n,abs(n.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.))),b=cross(n,t);
  vec3 a1=shape(normalize(n+t*.02))-p,a2=shape(normalize(n+b*.02))-p;
  vec3 nn=normalize(cross(a1,a2)); if(dot(nn,n)<0.)nn=-nn;
  vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=nn;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
export const DROP_FRAG = /* glsl */ `
precision highp float;
${COMMON}
varying vec3 vW,vN;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vW); float nv=max(dot(N,V),0.);
  float nl=smoothstep(-.55,1.,dot(N,KEY));
  vec3 a=lin(vec3(.985,.945,.915));
  vec3 col=a*(mix(vec3(.86,.68,.62),vec3(1.06),nl)*1.05+.16*(N.y*.5+.5));
  col+=studio(reflect(-V,N),.12)*fres(nv,.05)*1.2;
  col+=pow(1.-nv,3.)*vec3(.95,.70,.60)*.22;
  gl_FragColor=vec4(tone(col),1.);
}`;

/* ------------------------------------------------ treatment tools */
export const TOOL_VERT = /* glsl */ `
varying vec3 vW,vN;
void main(){
  vec4 p=vec4(position,1.); vec3 n=normal;
  #ifdef USE_INSTANCING
  p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
  #endif
  vec4 w=modelMatrix*p; vW=w.xyz; vN=normalize(mat3(modelMatrix)*n);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
export const TOOL_FRAG = /* glsl */ `
precision highp float;
${COMMON}
uniform vec3 uColor; uniform float uMetal,uRough;
varying vec3 vW,vN;
void main(){
  vec3 V=normalize(cameraPosition-vW),N=normalize(vN); if(dot(N,V)<0.)N=-N; float nv=max(dot(N,V),0.);
  vec3 a=lin(uColor); float nl=smoothstep(-.5,1.,dot(N,KEY));
  vec3 col=a*mix(vec3(.60,.50,.46)+nl*vec3(.62,.60,.58),vec3(.30),uMetal);
  col+=studio(reflect(-V,N),uRough)*mix(vec3(fres(nv,.05)),a*.82,uMetal);
  gl_FragColor=vec4(tone(col),1.);
}`;

/* ------------------------------------------------ ground shadow */
export const GROUND_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uGlow,uAmount;
void main(){
  vec2 p=(vUv*2.-1.); float d=length(max(abs(p)-.30,0.));
  float a=exp(-d*d*9.)*.22*uAmount*smoothstep(1.,.75,max(abs(p.x),abs(p.y)));
  vec3 c=mix(vec3(.62,.44,.39),vec3(.93,.60,.48),clamp(uGlow*.8,0.,1.));
  a+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/110.*step(.002,a); // dither away banding
  gl_FragColor=vec4(c,max(a,0.));
}`;
export const GROUND_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
