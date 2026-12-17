import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import * as shaders from './shaders.mjs'
import {vec, add, sub, scale, dist, length, aim, facing, insideView, eyeOrigin, firstPersonActors, projection, owner, inWindow, isTransparent, frameCenter, rayHit, R, DEG, HALF_WINDOW} from './mechanics.mjs'

const v3=p=>new T.Vector3(p.x,p.y,p.z)
const up=new T.Vector3(0,0,1)
const sphere=new T.SphereGeometry(1,48,32)
const lattice=new T.SphereGeometry(1,10,7)
const box=new RoundedBoxGeometry(1.7,1.7,1.7,3,.085)
const plane=new T.PlaneGeometry(1,1)
const edgeBox=new T.EdgesGeometry(new T.BoxGeometry(1.68,1.68,1.68))
const uniform=value=>({value})
const tint={
  player:new T.Vector3(.06,1,.68),enemy:new T.Vector3(1,.28,.19),
  object:new T.Vector3(.76,.84,1),ghost:new T.Vector3(.67,.58,1)
}
const shader=(fragmentShader,uniforms,options={})=>new T.ShaderMaterial({
  vertexShader:shaders.surface,fragmentShader,uniforms,...options
})
function seed(n) {
  return ()=>{n=(Math.imul(1664525,n)+1013904223)>>>0;return n/4294967296}
}

// Seamless multiscale rock height and slope texture, shared by terrain and sky.
function stoneTexture() {
  const size=512,rand=seed(359),values=new Float32Array(size*size)
  const ease=t=>t*t*(3-2*t)
  for(let m=4;m<=size;m*=2) {
    const points=Float32Array.from({length:m*m},rand)
    const step=size/m,w=.36*Math.pow(4/m,.5)
    for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
      const x=Math.floor(i/step),y=Math.floor(j/step),u=ease(i/step-x),v=ease(j/step-y)
      const a=x+m*y,b=(x+1)%m+m*y
      const val=(1-v)*((1-u)*points[a]+u*points[b])+v*((1-u)*points[(a+m)%(m*m)]+u*points[(b+m)%(m*m)])
      values[i+j*size]+=(val-.5)*w
    }
  }
  const data=new Uint8ClampedArray(size*size*4)
  for(let k=0;k<values.length;k++) {
    data[k*4]=128+values[k]*336
    data[k*4+1]=128+(values[k]-values[(k+1)%values.length])*4700
    data[k*4+2]=128+(values[k]-values[(k+size)%values.length])*4700
    data[k*4+3]=255
  }
  const tex=new T.DataTexture(new Uint8Array(data.buffer),size,size)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return {tex,height:(x,y)=>values[(Math.floor(x*12)&511)+512*(Math.floor(y*12)&511)]}
}

function terrain(height) {
  const mesh=new T.RingGeometry(.001,24.95,256,92)
  const pos=mesh.attributes.position
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),y=pos.getY(i),r=Math.hypot(x,y)
    const h=height(x,y)*.8+height(x*.4,y*.4)*.9+height(3*x,3*y)*.27
    const ridge=Math.pow(r/25,4)
    pos.setZ(i,h*(1.25+ridge*3.2)+ridge*.28)
  }
  mesh.computeVertexNormals()
  return mesh
}

// A separate square mesh keeps the outside floor at a fixed world height.
// Smooth relief near the actors gives way to rough foothills at the horizon.
function worldTerrain(height) {
  const geo=new T.PlaneGeometry(560,560,176,176)
  const pos=geo.attributes.position
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), r=Math.hypot(x,y)
    const h=height(x*.053,y*.053)+.45*height(x*.21,y*.21)
    const rough=T.MathUtils.smoothstep(r,36,185)
    pos.setZ(i,-6+h*(2+41*rough)+8*rough)
  }
  geo.computeVertexNormals()
  return geo
}

function points(count,distant,common) {
  const rand=seed(distant?9000:9211)
  const geo=new T.BufferGeometry(),p=[],b=[]
  for(let i=0;i<count;i++) {
    const z=rand()*2-1,a=rand()*Math.PI*2,l=Math.sqrt(1-z*z)
    const r=distant?700:24.95*Math.pow(rand(),.23)
    p.push(r*l*Math.sin(a),r*l*Math.cos(a),r*z)
    b.push(.19+Math.pow(rand(),2)*.86)
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('brightness',new T.Float32BufferAttribute(b,1))
  const mat=shader(shaders.starsF,{...common,distant:uniform(distant)},{
    vertexShader:shaders.starsV,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  })
  const particles=new T.Points(geo,mat)
  particles.frustumCulled=false
  return particles
}

export function cameraState() {
  return {yaw:14*DEG,elevation:23*DEG,zoom:1,pan:vec()}
}
export function buildCamera(view,rect,s,orbit) {
  const first=view==='first',inner=first?insideView(s):view==='inner'
  const {w,h}=rect,aspect=w/h
  const fov=first ? (aspect<.8?85:73) : 30
  const cam=new T.PerspectiveCamera(fov,aspect,first?.0001:.025,3000)
  cam.up.copy(up)
  let dir,right,forward
  if(first) {
    cam.position.copy(inner?s.player:eyeOrigin(s))
    dir=v3(aim(facing(s)))
    cam.lookAt(cam.position.clone().add(dir))
    right=dir.clone().cross(up).normalize()
    forward=up.clone().cross(right)
  } else {
    const {yaw,elevation,zoom}=orbit
    const target=v3(orbit.pan)
    const center=frameCenter(s)
    if(!inner&&s.hologram&&center)target.addScaledVector(sub(center,s.a),.4)
    const span=(inner?Math.max(86,130/aspect):Math.max(78,100/aspect))/zoom
    const radius=span/(2*Math.tan(fov*DEG*.5))
    right=new T.Vector3(Math.cos(yaw),Math.sin(yaw),0)
    forward=up.clone().cross(right)
    dir=forward.clone().multiplyScalar(Math.cos(elevation)).addScaledVector(up,-Math.sin(elevation))
    cam.position.copy(target).addScaledVector(dir,-radius)
    cam.lookAt(target)
  }
  cam.updateMatrixWorld()
  const focal=h/(2*Math.tan(fov*DEG*.5))
  const project=p=>{
    const tp=v3(p).applyMatrix4(cam.matrixWorldInverse)
    const depth=-tp.z
    tp.applyMatrix4(cam.projectionMatrix)
    const k=focal/Math.max(.001,depth)
    return {x:w*(tp.x+1)/2,y:h*(1-tp.y)/2,k,depth,visible:depth>cam.near&&tp.z<1}
  }
  const pickRay=(x,y)=>{
    const r=new T.Raycaster()
    r.setFromCamera({x:x*2/w-1,y:1-y*2/h},cam)
    return r.ray
  }
  return {...rect,cam,right,forward,dir,project,pickRay,first,inner,view,bodies:[]}
}

function collectBodies(view,s) {
  const {inner}=view
  const center=frameCenter(s)
  const bodies=[]
  function append(id,pos,kind,opts={}) {
    const screen=view.project(pos)
    const r=Math.max(6/screen.k,Math.min(17/screen.k,kind==='player'?1.42:1.18))
    if(!screen.visible || screen.x < -100 || screen.x>view.w+100 || screen.y< -100 || screen.y>view.h+100) return
    bodies.push({id,pos,kind,screen,r,px:r*screen.k,...opts})
  }
  if(inner && s.hologram && center) {
    for(const e of s.entities) {
      const p=sub(e.pos,center)
      if(length(p)<=R && (!owner(s,e)||dist(p,projection(s,e))>.3))
        append(e.id,p,'ghost',{cube:!e.enemy,ghost:true})
    }
  }
  if(!inner && center && s.guides) append('ghost',sub(add(center,s.player),s.a),'ghost',{ghost:true,mint:true})
  for(const e of s.entities) {
    const mark=owner(s,e)
    const p=inner?projection(s,e):sub(e.pos,s.a)
    const transparent=inner && isTransparent(s,e,p)
    if(inner && !mark && !transparent && !s.guides && !inWindow(s,e)) continue
    if(p) append(e.id,p,e.enemy?'enemy':'object',{
      cube:!e.enemy,marked:!!mark,expires:e.mark?.expires,transparent
    })
  }
  if(inner||!s.active)
    append('player',inner?s.player:sub(s.worldPlayer,s.a),'player')
  view.bodies=bodies.sort((a,b)=>b.screen.depth-a.screen.depth)
}

export class SimulationRenderer {
  constructor(canvas) {
    const gpu=this.gpu=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
    gpu.autoClear=false
    gpu.setClearColor(0x070917)
    const {tex,height}=stoneTexture()
    const u=this.u={
      stone:uniform(tex),time:uniform(0),dpr:uniform(1),player:uniform(new T.Vector3()),gaze:uniform(new T.Vector3()),
      inner:uniform(false),outside:uniform(false),sun:uniform(v3(aim({azimuth:41,elevation:15}))),
      warp:uniform(true),showLine:uniform(false),fadeScale:uniform(1),hologram:uniform(false),
      rightDir:uniform(new T.Vector3()),upDir:uniform(new T.Vector3()),
      rayLength:uniform(25),halfAngle:uniform(HALF_WINDOW)
    }
    const scene=this.scene=new T.Scene()
    const addMesh=(geo,mat,order=0)=>{
      const o=new T.Mesh(geo,mat)
      o.renderOrder=order
      scene.add(o)
      return o
    }
    this.sky=addMesh(new T.SphereGeometry(1000,40,24),shader(shaders.sky,u,{vertexShader:shaders.backdrop,side:T.BackSide,depthWrite:false}),-10)
    this.stars=points(18500,true,u)
    this.stars.renderOrder=-4
    this.dust=points(1700,false,u)
    this.dust.renderOrder=3
    scene.add(this.stars,this.dust)
    this.grid=addMesh(new T.PlaneGeometry(2500,2500),shader(shaders.grid,u,{transparent:true,side:T.DoubleSide,depthWrite:false}),-3)
    this.land=addMesh(terrain(height),shader(shaders.land,u,{side:T.DoubleSide}),0)
    this.outdoorGround=addMesh(worldTerrain(height),this.land.material,0)
    this.land.position.z=-1.6
    this.shell=addMesh(new T.SphereGeometry(R,144,92),shader(shaders.shell,u,{transparent:true,side:T.DoubleSide,depthWrite:false}),2)
    this.shell.material.forceSinglePass=false
    this.target=new T.WebGLRenderTarget(768,768,{minFilter:T.LinearFilter,magFilter:T.LinearFilter})
    this.portalCamera=new T.PerspectiveCamera(24,1,.0001,3000)
    this.portalCamera.up.copy(up)
    this.wall=addMesh(sphere,shader(shaders.wall,u,{vertexShader:shaders.backdrop,side:T.BackSide,depthWrite:false}),-8)
    this.wall.scale.setScalar(800)
    this.interior=addMesh(sphere,shader(shaders.interior,{...u,portal:uniform(this.target.texture)},{vertexShader:shaders.backdrop,side:T.BackSide,depthWrite:false,depthTest:false,transparent:true}),5)
    this.interior.scale.setScalar(800)
    this.pool=[]
  }
  resize(w,h,dpr) {
    this.u.dpr.value=dpr
    this.gpu.setPixelRatio(dpr)
    this.gpu.setSize(w,h,false)
    this.height=h
  }
  newBody() {
    const units={tint:uniform(tint.player),opacity:uniform(1),cube:uniform(false)}
    const body=new T.Mesh(sphere,shader(shaders.body,units,{transparent:true,depthWrite:false,depthTest:false}))
    const gl={...units,opacity:uniform(1)}
    const glow=new T.Mesh(plane,shader(shaders.spriteF,gl,{
      vertexShader:shaders.spriteV,transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending
    }))
    const edges=new T.LineSegments(edgeBox,new T.LineBasicMaterial({transparent:true,color:0xe1ebff,opacity:.64,depthWrite:false,depthTest:false}))
    this.scene.add(body,glow,edges)
    this.pool.push({body,glow,edges,units,gl})
  }
  populate(bodies,markOpacity=.31) {
    while(this.pool.length<bodies.length) this.newBody()
    this.pool.forEach(({body,glow,edges,units,gl},i)=>{
      const item=bodies[i]
      body.visible=glow.visible=edges.visible=false
      if(!item) return
      const {pos,r,cube,kind,ghost,mint,expires,transparent}=item
      units.tint.value=tint[mint?'player':expires?'enemy':kind]
      units.cube.value=!!cube
      units.opacity.value=transparent ? markOpacity : ghost ? .54 : 1
      const order=6+i*3
      body.visible=true
      body.material.wireframe=!!ghost
      body.renderOrder=order+1
      body.geometry=cube?box:ghost?lattice:sphere
      body.position.copy(pos)
      body.scale.setScalar(ghost?r*.74:r)
      body.rotation.z=cube?-.34:0
      if(cube) {
        edges.visible=true
        edges.position.copy(pos)
        edges.scale.copy(body.scale)
        edges.rotation.copy(body.rotation)
        edges.renderOrder=order+2
        edges.material.opacity=transparent?.3:.67
      }
      if(!ghost) {
        glow.visible=true
        glow.position.copy(pos)
        glow.scale.setScalar(r*(cube?6:10))
        gl.opacity.value=transparent?.32:cube?.28:1
        glow.renderOrder=order
      }
    })
  }
  // Use the camera of the pass that owns each body. Nearby characters have
  // full-screen perspective and never get stretched or clipped by the window.
  perspectiveBodies(actors,cam,view) {
    const minAngularRadius=view ? .008 : .014
    const bodies=[]
    for(const actor of actors) {
      const d=actor.range
      if(d<=cam.near)continue
      const pos=add(cam.position,actor.offset)
      // Keep the eye outside even a very close marker.
      const r=Math.min(d*(actor.inside ? .32 : .14),Math.max(actor.cube?.58:.68,d*minAngularRadius))
      const screen=view?.project(pos)
      bodies.push({...actor,pos,r,screen,px:screen&&r*screen.k})
    }
    bodies.sort((a,b)=>b.range-a.range)
    if(view)view.bodies=bodies.filter(b=>b.screen.visible)
    return bodies
  }
  outside(actors,cam,view) {
    this.populate(this.perspectiveBodies(actors,cam,view),.58)
    this.u.outside.value=true
    this.u.inner.value=false
    this.sky.visible=this.outdoorGround.visible=true
    this.land.visible=false
    this.sky.position.copy(cam.position)
    this.stars.visible=this.dust.visible=this.grid.visible=this.shell.visible=this.interior.visible=this.wall.visible=false
  }
  portal(view,s,actors) {
    const {gpu,scene,portalCamera:cam,u}=this
    cam.position.copy(s.a)
    cam.lookAt(cam.position.clone().add(view.dir))
    this.outside(actors,cam)
    gpu.setScissorTest(false)
    gpu.setRenderTarget(this.target)
    gpu.clear()
    gpu.render(scene,cam)
    gpu.setRenderTarget(null)
    u.rightDir.value.copy(view.right)
    u.upDir.value.crossVectors(view.right,view.dir)
    u.rayLength.value=dist(rayHit(s),s.player)
  }
  render(view,s,orbit) {
    const {u}=this
    const {cam,inner,first}=view
    u.time.value=s.time
    u.gaze.value.copy(aim(s))
    u.player.value.copy(s.player)
    const actors=first ? firstPersonActors(s) : []
    if(first&&!inner) {
      this.outside(actors,cam,view)
      this.draw(view)
      return
    }
    if(first) this.portal(view,s,actors.filter(actor=>!actor.inside))
    u.outside.value=false
    u.inner.value=inner
    u.warp.value=s.warp
    u.showLine.value=s.warp&&s.guides&&s.active
    u.fadeScale.value=Math.max(1,1/orbit.zoom)
    this.sky.visible=this.stars.visible=!first
    this.sky.position.copy(cam.position)
    this.wall.visible=this.interior.visible=first
    this.wall.position.copy(cam.position)
    this.interior.position.copy(cam.position)
    this.dust.visible=inner
    this.grid.visible=!first
    this.grid.position.z=inner?-1.6:0
    this.land.visible=inner
    this.outdoorGround.visible=false
    const b=frameCenter(s)
    this.shell.visible=!first && (inner||!!(s.hologram&&b))
    u.hologram.value=!inner
    this.shell.position.copy(!inner&&b?sub(b,s.a):vec())
    if(first) {
      const local=actors.filter(actor=>actor.inside)
      this.populate(this.perspectiveBodies(local,cam,view),.30)
    } else {
      collectBodies(view,s)
      this.populate(view.bodies)
    }
    this.draw(view)
  }
  draw({cam,x,y,w,h}) {
    const {gpu}=this
    gpu.setScissorTest(true)
    gpu.setViewport(x,this.height-y-h,w,h)
    gpu.setScissor(x,this.height-y-h,w,h)
    gpu.clear()
    gpu.render(this.scene,cam)
  }
}
