// Colors in these shaders are authored in display space. All geometry uses Z up.
export const surface = `
varying vec3 wp, wn;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  wn=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`

// Sky and window surfaces only provide a direction. Keep them inside the
// far clip plane even with the very short near plane used for close marks.
export const backdrop = `
varying vec3 wp;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*(viewMatrix*vec4(wp,1.));
  gl_Position.z=gl_Position.w*.999;
}`

const noise = `
uniform sampler2D stone;
float n(vec2 p) { return texture2D(stone,p).r; }
`
export const sky = `
varying vec3 wp;
uniform bool outside, inner;
uniform vec3 sun;
`+noise+`
void main(){
  vec3 d=normalize(wp-cameraPosition);
  vec2 uv=vec2(atan(d.y,d.x),asin(d.z))*.19;
  float gas=n(uv*1.9)*.56 + n(uv*4.)*.28 + n(uv*9.)*.16;
  float band=pow(max(0.,1.-abs(d.z+.42+d.x*.28+(gas-.5)*.86)),4.);
  vec3 col=vec3(.010,.013,.036) + vec3(.043,.051,.117)*gas;
  col+=vec3(.079,.058,.19)*band*gas;
  float starDust=n(uv*4.)*.6+n(uv*12.)*.3+n(uv*44.)*.1;
  col+=vec3(.115,.09,.27)*band*smoothstep(.49,.72,starDust)*.6;
  if(inner) {
    float b=length(cross(cameraPosition,d))/25.;
    float atm=exp(-max(0.,b-1.)*5.)*smoothstep(.7,1.,b);
    col+=vec3(.13,.085,.35)*atm;
    col+=vec3(.22,.20,.42)*exp(-abs(b-1.)*48.);
  }
  if(outside) {
    float z=max(0.,d.z);
    float horizon=exp(-z*4.);
    col=mix(vec3(.025,.081,.22),vec3(.33,.53,.81),exp(-z*1.65));
    col=mix(col,vec3(1.,.74,.61),pow(horizon,1.75));
    vec2 coord=d.xy/(z+.07);
    float cloud=n(coord*.095)*.7+n(coord*.21)*.3;
    col+=vec3(1.,.85,.95)*.34*smoothstep(.49,.7,cloud)*smoothstep(0.,.14,z);
    float l=length(sun-d);
    col+=vec3(1.,.65,.39)*(.18/(l*6.+.11)+1.-smoothstep(.031,.033,l));
    // Profiles depend only on azimuth, so the silhouette remains continuous as the camera turns.
    vec2 ray=normalize(d.xy);
    vec2 uvR=ray*1.5;
    float ridge=.032+n(uvR*.27)*.152+n(uvR)*.055+n(uvR*4.)*.026+n(uvR*10.)*.007;
    float slope=n(uvR*3.+z*.7)*.7+n(uvR*8.-z*2.)*.3;
    vec3 rock=mix(vec3(.19,.235,.42), vec3(.56,.59,.72), slope*.8);
    rock+=vec3(.46,.35,.26)*smoothstep(.12,.22,z)*smoothstep(.48,.58,slope);
    if(z<ridge) col=mix(rock,vec3(.86,.68,.71),horizon*.59);
    float closeR=.09*n(uvR*.42+vec2(.42))+.05*n(uvR*1.9)+.016*n(uvR*7.);
    if(z<closeR+.03) col=mix(vec3(.065,.085,.25),vec3(.37,.43,.63),slope*.57+horizon*.24);
    if(z<closeR*.64) col=mix(vec3(.04,.056,.14),vec3(.23,.33,.42),slope*.55);
    col=mix(vec3(.37,.41,.57),col,smoothstep(-.05,.046,d.z));
  }
  gl_FragColor=vec4(col,1.);
}`

export const grid = `
varying vec3 wp;
uniform bool warp, inner, showLine;
uniform float fadeScale;
void main(){
  float radius=length(wp.xy);
  if(inner && radius<24.85) discard;
  vec2 p=wp.xy;
  if(inner && warp) p*=1.-25./max(radius,25.);
  vec2 uv=p/10.;
  vec2 fw=max(fwidth(uv),vec2(.00001));
  vec2 g=abs(fract(uv-.5)-.5)/fw;
  vec2 axis=abs(uv)/fw;
  float weight=1.-smoothstep(.18,.85,min(g.x,g.y));
  float major=1.-smoothstep(.22,1.2,min(axis.x,axis.y));
  float dotMask=1.-smoothstep(.6,1.8,length(g));
  float dep=distance(cameraPosition,wp);
  float fade=1.-smoothstep(58.*fadeScale,135.*fadeScale,radius);
  vec3 c=inner?vec3(.33,.29,.63):vec3(.29,.42,.62);
  float lum=.41*weight+.22*major+.48*dotMask;
  float hot=abs(uv.x-1.)/fw.x;
  if(showLine){
    float l=(1.-smoothstep(.12,1.25,hot));
    c=mix(c,vec3(.97,.64,.32),l);
    lum=max(lum,l*.72);
  }
  gl_FragColor=vec4(c,lum*fade*(1.-smoothstep(.08,.9,max(fw.x,fw.y))));
}`

export const shell = `
varying vec3 wp,wn;
uniform float time;
uniform bool hologram;
const float PI = 3.14159265;
void main() {
  vec3 v=normalize(cameraPosition-wp);
  float front=dot(wn,v);
  float f=abs(front);
  float rim=pow(1.-f,3.);
  float edge=1.-smoothstep(.02,.16,f);
  float height=asin(clamp(wn.z,-1.,1.));
  float longitude=atan(wn.y,wn.x);
  vec2 uv=vec2(longitude*8.,height*6.)/PI;
  vec2 der=max(fwidth(uv),vec2(.0001));
  vec2 lines=abs(fract(uv-.5)-.5)/der;
  float g=(1.-smoothstep(.09,.86,min(lines.x,lines.y)))*smoothstep(.0,.02,1.-abs(wn.z));
  float node=1.-smoothstep(.65,1.65,length(lines));
  float eq=abs(wn.z);
  float ring=exp(-eq*38.)*.28+exp(-eq*210.)*.65;
  float fine=1.-smoothstep(.0005,.004,abs(eq-.025));
  float tick=step(.85,cos(longitude*160.))*(1.-smoothstep(.001,.008,abs(eq-.041)));
  float wave=.5+.5*cos(longitude*3.+time*.27);
  vec3 tint=mix(vec3(.22,.25,.66),vec3(.53,.30,.95),.5+wn.x*.45+wn.z*.2);
  vec3 c=tint*(.25+rim*1.65) + vec3(.44,.42,.91)*g*.42;
  c+=vec3(.75,.7,1.)*(edge*.96+node*.48);
  c+=vec3(.72,.62,1.)*(ring*(1.25+wave*.4)+fine*.42+tick*.36);
  float alpha=.19+rim*.53+edge*.44+g*.39+node*.4+ring*.85+fine*.17+tick*.32;
  if(front<0.){ c*=.78; alpha*=.77; }
  if(hologram) {
    c=mix(vec3(.32,.20,.84),vec3(.79,.72,1.),rim+g*.46+ring);
    alpha=.063+g*.19+rim*.33+edge*.12+ring*.65;
  }
  gl_FragColor=vec4(c,alpha);
}`

export const land = `
varying vec3 wp,wn;
uniform vec3 player, gaze;
uniform bool outside;
`+noise+`
void main(){
  float r=length(wp.xy);
  vec2 uv=wp.xy*.064;
  vec3 V=normalize(cameraPosition-wp);
  vec4 rock=texture2D(stone,uv);
  vec4 grit=texture2D(stone,uv*3.9);
  float mineral=rock.r*.61+grit.r*.39;
  vec2 slope=(rock.gb-.5)*.9+(grit.gb-.5)*.48;
  vec3 N=normalize(wn+vec3(slope,0.));
  vec3 L=normalize(vec3(-.34,.72,.5));
  float diffuse=max(0.,dot(N,L));
  float glint=pow(max(0.,dot(normalize(L+V),N)),12.);
  vec3 p=wp-player;
  float glow=1./(1.+.22*dot(p,p));
  float beam=smoothstep(.946,.99,dot(normalize(p),gaze));
  vec3 c=mix(vec3(.016,.018,.05),vec3(.18,.21,.38),mineral);
  c*=.38+diffuse*1.45;
  c+=vec3(.5,.55,.9)*(glint*.3*mineral);
  c+=vec3(.25,.19,.52)*smoothstep(18.,25.,r)*(.4+mineral);
  c+=vec3(.21,.92,.74)*glow*(.3+.6*mineral);
  c+=vec3(.12,.34,.27)*beam*mineral;
  c+=vec3(.15,.12,.33)*pow(1.-max(0.,dot(V,N)),4.);
  if(outside) {
    vec3 warm=vec3(.4,.34,.33)*diffuse*mineral;
    vec3 earth=vec3(.085,.106,.18)+warm+vec3(.13,.16,.22)*mineral;
    c=mix(earth,vec3(.37,.41,.57),smoothstep(19.,226.,distance(cameraPosition,wp)));
    vec2 grid=abs(fract(wp.xy/5.-.5)-.5)/max(fwidth(wp.xy/5.),vec2(.0001));
    c+=vec3(.24,.27,.34)*(1.-smoothstep(.0,1.,min(grid.x,grid.y)))*(1.-smoothstep(13.,65.,r));
  }
  gl_FragColor=vec4(c,1.);
}`

export const wall = `
varying vec3 wp;
`+noise+`
void main() {
  vec3 rd=normalize(wp-cameraPosition);
  float b=dot(cameraPosition,rd);
  vec3 p=cameraPosition+rd*(sqrt(max(0.,b*b+625.-dot(cameraPosition,cameraPosition)))-b);
  vec2 tex=vec2(atan(p.y,p.x),asin(clamp(p.z/25.,-1.,1.)));
  float dust=n(tex*.29)*.59+n(tex*1.25)*.25+n(tex*5.)*.16;
  vec3 col=vec3(.011,.014,.035)+vec3(.042,.043,.114)*dust;
  col+=vec3(.097,.083,.23)*exp(-abs(p.z+1.4)*.37)*(.36+dust);
  col+=vec3(.09,.078,.19)*exp(-abs(p.z+1.4)*3.);
  gl_FragColor=vec4(col,1.);
}`

// A camera at a renders a 24 degree image. A ray through the moving spherical
// cap is transformed back to that camera's coordinates before texture lookup.
export const interior = `
varying vec3 wp;
uniform sampler2D portal;
uniform vec3 gaze, rightDir, upDir;
uniform float rayLength, halfAngle;
`+noise+`
void main(){
  vec3 rd=normalize(wp-cameraPosition);
  float forward=dot(rd,gaze);
  float delta=rayLength-25.;
  float z=delta*forward;
  float hit=z+sqrt(max(0.,625.-delta*delta+z*z));
  vec3 local=rd*hit-delta*gaze;
  vec2 xy=vec2(dot(local,rightDir),dot(local,upDir));
  float axial=dot(local,gaze);
  float edge=length(xy)-25.*sin(halfAngle);
  if(axial<0.) edge=25.;
  if(edge>6.)discard;
  vec3 col=vec3(.16,.48,.49);
  float alpha=.65*exp(-edge*.8);
  if(edge<0.){
    vec2 uv=.5+xy/(2.*max(axial,.001)*tan(halfAngle));
    col=texture2D(portal,uv).rgb;
    alpha=1.;
  }
  float glow=exp(-abs(edge)*12.);
  col+=vec3(.52,1.,.83)*glow;
  gl_FragColor=vec4(col,min(1.,alpha+glow));
}`
export const body = `
varying vec3 wp,wn;
uniform bool cube;
uniform vec3 tint;
uniform float opacity;
void main() {
  vec3 normal=normalize(wn);
  vec3 v=normalize(cameraPosition-wp);
  float fresnel=1.-abs(dot(v,normal));
  vec3 u=vec3(viewMatrix*vec4(normal,0.));
  float spec=pow(max(0.,dot(u,normalize(vec3(-.4,.52,.74)))),26.);
  float sun=clamp(dot(normal,normalize(vec3(-.4,-.25,1.))),0.,1.);
  vec3 c=tint*(.72+.33*sun)+vec3(1.)*(spec*.84+pow(fresnel,3.)*.65);
  c+=tint*pow(fresnel,1.6)*.44;
  c+=vec3(1.)*(.12+.21*smoothstep(.02,.95,u.y))*(1.-fresnel);
  if(cube) {
    float metal=pow(max(0.,dot(u,normalize(vec3(.25,.74,.76)))),10.);
    c=tint*(.32+.58*sun+.16*u.x+.26*metal)+vec3(.75,.84,1.)*pow(fresnel,3.)*.88;
  }
  gl_FragColor=vec4(c,opacity+(1.-opacity)*fresnel);
}`
export const spriteV = `
varying vec2 p;
void main() {
  p=uv*2.-1.;
  vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);
  c.xy+=position.xy*length(modelMatrix[0].xyz);
  gl_Position=projectionMatrix*c;
}`
export const spriteF = `
varying vec2 p;
uniform vec3 tint;
uniform float opacity;
void main(){
  float r=length(p);
  float I=pow(max(0.,1.-r),3.)*.47+exp(-r*r*38.)*.6;
  gl_FragColor=vec4(tint,I*opacity);
}`
export const starsV = `
attribute float brightness;
uniform float time, dpr;
uniform bool distant;
varying float light;
void main(){
  vec3 p=position;
  light=brightness*(.86+.14*sin(brightness*47.+time*1.5));
  if(distant) p+=cameraPosition;
  else p.z+=.32*sin(time*.51+position.y*5.);
  vec4 v=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*v;
  gl_PointSize=dpr*(.65+brightness*brightness*2.1)*(distant?1.:clamp(125./-v.z,.6,2.5));
}`
export const starsF = `
varying float light;
void main(){
  float r=length(gl_PointCoord-.5)*2.;
  gl_FragColor=vec4(.78,.79,1.,light*1.3*(1.-smoothstep(.0,1.,r)));
}`
