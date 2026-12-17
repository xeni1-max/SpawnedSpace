// Distances in meters, time in seconds. X and Y follow the original map. Z is up.
export const R = 25, DEG = Math.PI / 180, HALF_WINDOW = 12 * DEG
export const vec = (x=0,y=0,z=0) => ({x,y,z})
export const add = (a,b) => vec(a.x+b.x,a.y+b.y,a.z+b.z)
export const sub = (a,b) => vec(a.x-b.x,a.y-b.y,a.z-b.z)
export const scale = (v,f) => vec(v.x*f,v.y*f,v.z*f)
export const dot = (a,b) => a.x*b.x+a.y*b.y+a.z*b.z
export const length = p => Math.hypot(p.x,p.y,p.z)
export const dist = (a,b) => length(sub(a,b))
export const clamp = (v,min,max) => Math.max(min,Math.min(max,v))
export const lerp = (a,b,t) => add(a, scale(sub(b,a), t))
export const unit = v => length(v) ? scale(v,1/length(v)) : null
export const aim = s => {
  const a=s.azimuth*DEG, e=s.elevation*DEG
  return vec(Math.cos(e)*Math.cos(a),Math.cos(e)*Math.sin(a),Math.sin(e))
}
export const get = (s,id) => s.entities.find(e=>e.id===id)
export const position = (s,id=s.selected) => id==='player' ? (s.active?s.player:s.worldPlayer) : get(s,id).pos
export const owner = (s,e) => e.enemy ? (e.bearing ? e : null) : e.mark && get(s,e.mark.owner)
export const frameCenter = (s,e=get(s,s.frame)) => e?.bearing ? sub(s.a,scale(e.bearing,R)) : null
export const insideView = s => s.active && s.selected==='player'

// Only the main character enters the sphere. The view through the window
// originates at a. Other observers stand at their actual world positions.
export const eyeOrigin = s => insideView(s) ? s.a : position(s)
export function visiblePlayer(s,observer) {
  if(!s.active) return s.worldPlayer
  const center=frameCenter(s,observer)
  return center && add(center,s.player)
}
export function worldActors(s) {
  const actors=s.entities.filter(e=>e.id!==s.selected).map(e=>({
    id:e.id, pos:e.pos, kind:e.enemy?'enemy':'object', cube:!e.enemy, expires:e.mark?.expires
  }))
  if(s.selected!=='player') {
    const p=visiblePlayer(s,get(s,s.selected))
    if(p) actors.unshift({id:'player',kind:'player',pos:p})
  }
  return actors
}
// Characters switch at the player-relative distance. Temporary object
// marks keep their original center-based transparency rule.
export function isTransparent(s,e,p) {
  if(!s.active || !p) return false
  return e.enemy ? dist(p,s.player)<R : !!owner(s,e) && length(p)<R
}
// The window camera is at a, but a mark is seen at q′ relative to b.
// Its vector from the player is q′ − s = q − (Bᵢ + s), the exact reverse
// of the vector the owner sees. Keep world positions for the spawn readout.
export function firstPersonActors(s) {
  const origin=eyeOrigin(s)
  return worldActors(s).map(actor=>{
    const e=insideView(s) && get(s,actor.id)
    const projected=e ? projection(s,e) : null
    const marked=!!(e && owner(s,e))
    const transparent=isTransparent(s,e,projected)
    const inside=actor.kind==='enemy' && transparent
    const offset=marked||inside ? sub(projected,s.player) : sub(actor.pos,origin)
    return {...actor,offset,range:length(offset),marked,transparent,inside}
  })
}
export function angles(v) {
  return {
    azimuth:(Math.atan2(v.y,v.x)/DEG+360)%360,
    elevation:clamp(Math.atan2(v.z,Math.hypot(v.x,v.y))/DEG,-89.999,89.999)
  }
}
export function facing(s) {
  const e=get(s,s.selected)
  if(!e?.enemy) return s
  if(!e.look) e.look=angles(sub(visiblePlayer(s,e)||s.a,e.pos))
  return e.look
}
export function movement(look,side,forward,vertical) {
  const a=look.azimuth*DEG
  const right=vec(Math.sin(a),-Math.cos(a),0)
  return add(add(scale(aim(look),forward),scale(right,side)),vec(0,0,vertical))
}
export const inWindow = (s,e) => {
  const d=unit(sub(e.pos,s.a))
  return d !== null && dot(aim(s),d)>=Math.cos(HALF_WINDOW)-1e-12
}
export function projection(s,e) {
  if(!s.active) return null
  const q=sub(e.pos,s.a)
  const bearing=owner(s,e)?.bearing || unit(q)
  return bearing ? add(q,scale(bearing,R)) : null
}
export function inverse(s,e,p) {
  const bearing=owner(s,e)?.bearing || (length(p)>R ? unit(p) : null)
  return bearing ? add(s.a,sub(p,scale(bearing,R))) : null
}
export function mapToPosition(s,id,p,inner) {
  if(!inner) return add(s.a,p)
  return id==='player'?p:inverse(s,get(s,id),p)
}
// Ray from the player's current position meets the sphere along the look direction.
export function rayHit(s) {
  const d=aim(s), along=dot(s.player,d)
  const t=-along+Math.sqrt(Math.max(0,along*along+R*R-dot(s.player,s.player)))
  return add(s.player,scale(d,t))
}
export function initialState() {
  const s={
    active:false,running:true,time:0,player:vec(),worldPlayer:vec(),a:vec(),
    azimuth:35,elevation:12,selected:'player',frame:'e1',nextObject:4,
    hologram:true,guides:true,warp:true,labels:true,
    entities:[
      ...[[14,9,6],[-19,14,8],[-13,-19,-1],[21,-13,-2],[1,24,10]].map(([x,y,z],i)=>
        ({id:'e'+(i+1),enemy:true,pos:vec(x,y,z)})),
      ...[[20,14,1],[-29,-8,1],[8,-12,-4]].map(([x,y,z],i)=>
        ({id:'o'+(i+1),enemy:false,pos:vec(x,y,z)}))
    ]
  }
  spawn(s)
  return s
}
export function end(s) {
  if(!s.active) return
  s.active=false
  s.worldPlayer={...s.a}
  for(const e of s.entities) {e.mark=null;e.bearing=null}
}
export function spawn(s) {
  if(s.active) end(s)
  s.a={...s.worldPlayer}
  s.active=true
  s.player=vec()
  s.time=0
  for(const e of s.entities) {
    e.mark=null
    if(e.enemy) {
      e.initial={...e.pos}
      const d=sub(e.initial,s.a)
      e.bearing=length(d)>=1 ? unit(d) : null
    }
  }
  contacts(s)
}
export function contacts(s) {
  if(!s.active) return
  for(const o of s.entities) {
    if(o.enemy) continue
    if(o.mark && s.time>=o.mark.expires) o.mark=null
    if(o.mark) continue
    for(const e of s.entities) {
      if(!e.bearing || dist(o.pos,e.pos)>.75) continue
      if(dist(sub(o.pos,frameCenter(s,e)),s.player)<1) continue
      o.mark={owner:e.id,expires:s.time+3}
      break
    }
  }
}
export function advance(s,dt) {
  if(!s.active || !s.running) return
  s.time+=Math.max(0,dt)
  contacts(s)
}
export function move(s,id,p) {
  if(![p.x,p.y,p.z].every(Number.isFinite)) return false
  const pos=vec(...[p.x,p.y,p.z].map(v=>clamp(v,-10000,10000)))
  if(id==='player') {
    if(!s.active) s.worldPlayer=pos
    else if(length(pos)>R) {end(s);return true}
    else s.player=pos
  } else get(s,id).pos=pos
  contacts(s)
  return false
}
export function addObject(s) {
  if(s.entities.length>=25) return false
  const n=s.nextObject++,id='o'+n
  const offset=vec(Math.round(Math.cos(n*2.4)*19),Math.round(Math.sin(n*2.4)*19),0)
  s.entities.push({id,enemy:false,mark:null})
  move(s,id,add(s.a,offset))
  s.selected=id
  return true
}
