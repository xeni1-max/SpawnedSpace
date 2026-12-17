import {
  R, DEG, vec, add, sub, scale, lerp, length, dist, unit, clamp, position, get,
  projection, mapToPosition, owner, inWindow, isTransparent, frameCenter, initialState, move, advance, spawn, end, addObject,
  facing, angles, aim, movement, firstPersonActors, insideView, dot
} from './mechanics.mjs'
import {SimulationRenderer, buildCamera, cameraState} from './renderer.mjs'
import {paintHUD} from './overlay.mjs'

const $=id=>document.getElementById(id)
const stage=$('stage'),canvas=$('overlay'),ctx=canvas.getContext('2d')
const tabs=[...document.querySelectorAll('[data-view]')]
const narrow=matchMedia('(max-width:920px)')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const fmt=n=>(Math.abs(n)<.05?0:n).toFixed(1)
const triple=p=>p?'('+[p.x,p.y,p.z].map(fmt).join(', ')+')':'—'
const toggleKeys=['hologram','labels','guides','warp']
const keys=new Set(),pointers=new Map()
const touch={x:0,y:0,z:0}
let s=initialState(),orbit=cameraState(),mode='inner',lastMap='inner',beforeEnd='inner'
let demo=null,drag=null,hover=null,toastTimer
let renderer,views=[],w,h,dpr,dirty=true,last=performance.now(),lastPaint=0,lastUI=0

try {
  renderer=new SimulationRenderer($('world'))
} catch(error) {
  $('unsupported').hidden=false
  throw error
}

function toast(message) {
  $('toast').textContent=message
  $('toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3100)
}
function focusStage(){stage.focus({preventScroll:true})}
function panel(open){document.body.classList.toggle('closed',!open)}
panel(!narrow.matches)
narrow.addEventListener('change',()=>panel(!narrow.matches))
$('close-panel').onclick=()=>{panel(false);focusStage()}
$('open-panel').onclick=()=>panel(true)
function expand(yes) {
  document.body.classList.toggle('wide',yes)
  $('expand').title=yes?'Restore layout (Esc)':'Expand viewport'
  $('expand').setAttribute('aria-label',$('expand').title)
  focusStage()
}
$('expand').onclick=()=>expand(!document.body.classList.contains('wide'))
function stopInput() {
  keys.clear()
  touch.x=touch.y=touch.z=0
  $('touch-move').firstElementChild.style.transform=''
  pointers.clear()
  drag=hover=null
  canvas.style.cursor=mode==='first'?'crosshair':'grab'
}
function lockMouse() {
  if(mode!=='first'||!canvas.requestPointerLock||matchMedia('(pointer:coarse)').matches)return
  try {canvas.requestPointerLock()?.catch(()=>{})} catch {}
}
function unlockMouse(){if(document.pointerLockElement)document.exitPointerLock()}
function pointerNotice() {
  $('first-hint').hidden=mode!=='first'||!!document.pointerLockElement
  if(matchMedia('(pointer:coarse)').matches||!canvas.requestPointerLock)
    $('first-hint').textContent='Drag to look around'
}
document.addEventListener('pointerlockchange',()=>{stopInput();pointerNotice()})
document.addEventListener('pointerlockerror',()=>{$('first-hint').textContent='Drag to look around'})

function setView(next,lock=false) {
  if(!s.active&&next!=='outer'&&next!=='first') return
  if(next==='first') {
    if(mode!=='first') lastMap=mode
    if(get(s,s.selected)?.enemy===false)s.selected='player'
    demo=null
  } else unlockMouse()
  mode=next
  stopInput()
  document.body.classList.toggle('first',mode==='first')
  $('split').hidden=mode!=='split'
  $('orbit-hint').lastChild.textContent=mode==='first'?' Mouse to look':' Drag to orbit'
  $('aim-hint').lastChild.textContent=mode==='first'?' V to exit':' Right-drag to aim'
  pointerNotice()
  if(narrow.matches) panel(false)
  sync()
  focusStage()
  if(lock)lockMouse()
}
for(const tab of tabs) tab.onclick=()=>setView(tab.dataset.view,tab.dataset.view==='first')
function zoom(by) {
  if(mode==='first') return
  orbit.zoom=clamp(orbit.zoom*by,.18,3.25)
  dirty=true
}
$('plus').onclick=()=>zoom(1.2)
$('minus').onclick=()=>zoom(1/1.2)
function fit() {
  orbit=cameraState()
  if(mode==='first') {
    const e=get(s,s.selected)
    if(e?.enemy)delete e.look
    else {s.azimuth=35;s.elevation=12}
    syncAim()
  }
  dirty=true
}
$('fit').onclick=fit

const currentLook=()=>mode==='first'?facing(s):s
const actorName=id=>id==='player'?'You':id.toUpperCase()
const characters=()=>firstPersonActors(s).filter(a=>!a.cube)
let lastTarget=''
function face(id) {
  const actor=characters().find(a=>a.id===id)
  if(!actor)return
  if(actor.range<=.0001) return toast('This character is at the viewpoint. Move apart to see it.')
  lastTarget=id
  Object.assign(currentLook(),angles(actor.offset))
  syncAim()
  updateTargets()
  dirty=true
  focusStage()
  if(narrow.matches)panel(false)
}
function nextTarget() {
  const list=characters().filter(a=>a.range>.0001)
  if(!list.length)return
  face(list[(list.findIndex(a=>a.id===lastTarget)+1)%list.length].id)
}
$('cycle').onclick=nextTarget
function makeTargets() {
  lastTarget=''
  const targets=characters()
  const inside=insideView(s)
  $('range-head').hidden=!inside
  $('targets').classList.toggle('two-ranges',inside)
  $('targets').replaceChildren(...targets.map(a=>{
    const button=document.createElement('button')
    const dot=document.createElement('i')
    dot.className='ball '+(a.id==='player'?'self':'enemy')
    button.dataset.target=a.id
    button.append(dot,actorName(a.id))
    if(inside)button.append(document.createElement('span'))
    button.append(document.createElement('span'))
    button.onclick=()=>face(a.id)
    return button
  }))
  $('sight-note').textContent=inside
    ? 'Hollow dots mark characters closer than 25 m to you. They appear inside the sphere.'
    : 'Distances from your current viewpoint. Pick a character to face them.'
}
function updateTargets() {
  const inside=insideView(s),dir=aim(currentLook())
  characters().forEach((a,i)=>{
    const button=$('targets').children[i]
    if(!button)return
    const range=inside&&!a.marked&&!a.inside?'—':fmt(a.range)+' m'
    button.classList.toggle('local',a.inside)
    if(inside) {
      const spawnRange=fmt(dist(a.pos,s.a))+' m'
      button.children[1].textContent=spawnRange
      button.setAttribute('aria-label',actorName(a.id)+', '+spawnRange+' from spawn, '+
        (range==='—'?'unmarked':range+' from you')+(a.inside?', inside and translucent':', in window'))
    }
    button.lastChild.textContent=range
    button.classList.toggle('on-axis',a.range>.0001&&dot(dir,unit(a.offset))>.999)
  })
}
function syncAim() {
  for(const key of ['azimuth','elevation']) {
    const element=$(key)
    element.value=Math.round(currentLook()[key])
    $(key.slice(0,2)).textContent=element.value+'°'
    element.style.setProperty('--fill',100*(element.valueAsNumber-element.min)/(element.max-element.min)+'%')
  }
}
function options() {
  $('entity').replaceChildren(
    new Option('You · Player','player'),
    ...s.entities.map(e=>new Option(e.id.toUpperCase()+' · '+(e.enemy?'Enemy':'Object'),e.id))
  )
  $('frame').replaceChildren(...s.entities.filter(e=>e.enemy).map(e=>
    new Option(e.id.toUpperCase()+' · '+(e.bearing?'Enemy frame':'Unmarked'),e.id)))
}
function sync() {
  dirty=true
  const e=get(s,s.selected),active=s.active,first=mode==='first'
  $('status').textContent=!active?'Ended':s.running?'Active':'Paused'
  $('status').parentElement.classList.toggle('off',!active||!s.running)
  $('pause').disabled=$('end').disabled=!active
  $('pause').classList.toggle('paused',!s.running)
  $('pause').lastElementChild.textContent=s.running?'Pause':'Resume'
  $('pause').setAttribute('aria-label',s.running?'Pause time':'Resume time')
  $('pause').title=(s.running?'Pause':'Resume')+' time (P)'
  $('spawn').lastElementChild.textContent=active?'Re-spawn':'Spawn'
  $('spawn').title=active?'Re-spawn at the fixed origin':'Spawn at your world position'
  $('demo').lastElementChild.textContent=demo?'Stop demo':'Run demo'
  $('demo').title=demo?'Stop demo':'Watch an enemy cross the sphere'
  $('demo').setAttribute('aria-label',$('demo').title)
  for(const b of tabs) {
    b.setAttribute('aria-pressed',String(mode===b.dataset.view))
    b.disabled=!active&&['inner','split'].includes(b.dataset.view)
  }
  $('chosen-dot').className='ball '+(!e?'self':e.enemy?'enemy':'cube')
  $('coord-label').textContent=(active&&!e?'Spawned':'World')+' · m'
  $('entity').value=s.selected
  $('remove').hidden=!e||e.enemy
  $('frame').value=s.frame
  $('entity-caption').textContent=first?'View as · 0–5':'Selected entity'
  $('add').hidden=first
  for(const option of $('entity').options) {
    option.hidden=option.disabled=first&&option.value.startsWith('o')
  }
  $('pov').hidden=!first
  $('pov').lastElementChild.textContent=actorName(s.selected)+(insideView(s)?' · Spawned space':' · Outer space')
  $('layers').hidden=first
  $('sight').hidden=!first
  if(first)makeTargets()
  $('frame').disabled=!s.hologram||!active
  const others=e&&s.entities.filter(a=>a.enemy!==e.enemy)
  $('touch-row').hidden=!active||!e||!others.length||first
  if(!$('touch-row').hidden) {
    const prompt=new Option(e.enemy?'Touch object…':'Touch enemy…','')
    prompt.disabled=true
    $('contact').replaceChildren(prompt,...others.map(other=>
      new Option(actorName(other.id)+' · '+(other.enemy?'Enemy':'Object'),other.id)))
    $('contact').value=''
  }
  for(const key of toggleKeys)$(key).checked=s[key]
  $('hologram').disabled=!active
  $('guides').disabled=first
  $('warp').disabled=first||!active
  $('key-ghost').hidden=!s.hologram||!active
  $('fit').title=first?'Reset viewing direction (F)':'Reset camera (F)'
  syncAim()
  readouts()
}
function readouts() {
  const min=String(Math.floor(s.time/60)).padStart(2,'0')
  const sec=(Math.floor(s.time*10)%600/10).toFixed(1).padStart(4,'0')
  $('clock').textContent=min+':'+sec
  const e=get(s,s.selected),pos=position(s)
  for(const key of ['x','y','z']) if(document.activeElement!==$(key)) $(key).value=fmt(pos[key])
  if(mode==='first')updateTargets()
  const p=e?projection(s,e):s.player
  const mark=e&&owner(s,e)
  let rows
  if(!s.active) {
    rows=[['Last origin',triple(s.a),'triple'],['Distance to origin',fmt(dist(s.a,pos))+' m'],['Space','Ended']]
  } else if(!e) {
    rows=[['Space radius',R+'.0 m'],['Distance to center',fmt(length(p))+' m'],
      ['Distance to edge',fmt(R-length(p))+' m'],['Location','Inside space','good']]
  } else {
    const relative=p&&sub(p,s.player)
    let state=isTransparent(s,e,p)?'Transparent':mark?'Solid':!p?'At origin':s.guides||inWindow(s,e)?'Unmarked':'Out of view'
    if(e.mark) state+=' · '+mark.id.toUpperCase()+' · '+fmt(Math.max(0,e.mark.expires-s.time))+' s'
    rows=[['Projection',triple(p),'triple'],['Relative to you',triple(relative),'triple'],
      ['To center',p?fmt(length(p))+' m':'—'],['To you',p?fmt(length(relative))+' m':'—'],['Visibility',state,mark?'good':'']]
    if(mode==='first') {
      const center=frameCenter(s,e)
      rows=[['Frame center',triple(center),'triple'],['Distance to you',center?fmt(length(relative))+' m':'—'],['Status',center?'Marked':'Unmarked',center?'good':'']]
    }
    const carrying=s.entities.filter(o=>o.mark?.owner===e.id)
    if(carrying.length) {
      const o=carrying.at(-1)
      rows.push(['Marked object',actorName(o.id)+' · '+fmt(Math.max(0,o.mark.expires-s.time))+' s','good'])
    }
  }
  const node=$('metrics')
  if(node.childElementCount!==rows.length) {
    node.replaceChildren(...rows.map(()=>{
      const row=document.createElement('div')
      row.className='row'
      row.append(document.createElement('span'),document.createElement('strong'))
      return row
    }))
  }
  rows.forEach(([label,value,cls],i)=>{
    const row=node.children[i]
    row.firstChild.textContent=label
    row.lastChild.textContent=value
    row.lastChild.className=cls||''
  })
}
function select(id) {
  demo=null
  if(mode==='first'&&get(s,id)?.enemy===false)setView(s.active?lastMap:'outer')
  s.selected=id
  sync()
}
// Dropping onto the opposite kind of body means a real contact. Match all
// three world coordinates even if the two map projections use different bearings.
function touchBody(id,targetId) {
  const a=get(s,id),b=get(s,targetId)
  if(!a||!b||a.enemy===b.enemy||!s.active)return
  const enemy=a.enemy?a:b,object=a.enemy?b:a
  const previous=object.mark
  moved(id,b.pos)
  const name=actorName(object.id)
  if(previous) toast(name+' already carries '+actorName(previous.owner)+'’s mark.')
  else if(object.mark)toast(actorName(enemy.id)+' marked '+name+' for 3 seconds. Move them apart to see it expire.')
  else if(!enemy.bearing)toast(actorName(enemy.id)+' was unmarked at spawn.')
  else toast('Mark blocked. The new projection would be within 1 m of you.')
  readouts()
}
$('contact').onchange=e=>{
  if(e.target.value)touchBody(s.selected,e.target.value)
  e.target.value=''
  focusStage()
}
function returned(crossed) {
  beforeEnd=mode==='first'?'inner':mode
  demo=null
  end(s)
  s.selected='player'
  options()
  fit()
  setView('outer')
  toast((crossed?'You crossed the 25 m boundary. ':'')+'Back at the spawn point. Move to choose a new origin.')
}
function moved(id,p) {
  if(demo) {demo=null;sync()}
  dirty=true
  if(move(s,id,p)) returned(true)
}
function respawn() {
  const wasActive=s.active
  spawn(s)
  demo=null
  options()
  if(!wasActive) {s.selected='player';fit();setView(beforeEnd)}
  else sync()
}
function pause() {
  if(!s.active)return
  s.running=!s.running
  keys.clear()
  sync()
}
$('entity').onchange=e=>{select(e.target.value);focusStage()}
for(const key of ['x','y','z']) {
  $(key).onchange=()=>{
    const v=$(key).valueAsNumber
    if(Number.isFinite(v)) moved(s.selected,{...position(s),[key]:v})
    $(key).value=fmt(position(s)[key])
    readouts()
  }
  $(key).onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
}
$('add').onclick=()=>{
  if(!addObject(s))return toast('The simulation supports 20 objects.')
  options()
  select(s.selected)
}
$('remove').onclick=()=>{
  const e=get(s,s.selected)
  if(!e||e.enemy)return
  s.entities=s.entities.filter(ent=>ent!==e)
  options()
  select('player')
}
$('frame').onchange=e=>{s.frame=e.target.value;sync();focusStage()}
for(const key of toggleKeys) $(key).onchange=()=>{s[key]=$(key).checked;sync()}
for(const key of ['azimuth','elevation']) $(key).oninput=()=>{currentLook()[key]=$(key).valueAsNumber;syncAim();dirty=true}
$('pause').onclick=pause
$('end').onclick=()=>returned(false)
$('spawn').onclick=()=>{respawn();toast('Space spawned. Time and marks reset.')}
$('reset').onclick=()=>{
  s=initialState()
  demo=null
  options()
  mode='inner'
  fit()
  setView('inner')
  toast('Original positions and settings restored.')
}
function help() {
  stopInput()
  unlockMouse()
  $('info').showModal()
  document.querySelector('.manual').scrollTop=0
}
for(const id of ['help','controls','guide']) $(id).onclick=help
$('dismiss').onclick=()=>$('info').close()
$('info').onclick=e=>{if(e.target===$('info'))$('info').close()}

$('demo').onclick=()=>{
  if(demo){demo=null;sync();return}
  if(!s.active)respawn()
  const e=s.entities.find(b=>b.bearing)
  if(!e)return toast('Spawn at least 1 m away from an enemy to mark it.')
  const o=s.entities.find(b=>!b.enemy&&!b.mark&&dist(b.pos,e.pos)<15)
  s.running=true
  s.frame=s.selected=e.id
  s.hologram=true
  if(mode==='first')setView('inner')
  fit()
  const center=frameCenter(s)
  // Finish within 25 m of the player even after they leave the center.
  const goal=add(center,add(scale(s.player,.6),vec(8,4,5)))
  demo={id:e.id,start:{...e.pos},via:o?{...o.pos}:null,goal,t:0}
  sync()
  toast(o?'Watch '+e.id.toUpperCase()+' mark '+o.id.toUpperCase()+' on contact, then approach you.':'Watch the enemy turn transparent within 25 m of you.')
}
function demoStep(dt) {
  if(!demo||!s.running)return
  demo.t+=dt
  const {id,start,via,goal,t}=demo
  const smooth=t=>t*t*(3-2*t)
  const dur=via?1.45:0
  const f=clamp((t-dur)/4.4,0,1)
  const p=t<dur ? lerp(start,via,smooth(t/dur)) : lerp(via||start,goal,smooth(f))
  move(s,id,p)
  dirty=true
  if(f>=1) {
    demo=null
    sync()
    const distance=dist(projection(s,get(s,id)),s.player)
    toast(actorName(id)+' is '+fmt(distance)+' m from you.'+(distance<R?' Its projection is transparent.':''))
  }
}

function look(dx,dy) {
  const dir=currentLook()
  dir.azimuth=((dir.azimuth-dx*.19)%360+360)%360
  dir.elevation=clamp(dir.elevation-dy*.19,-89.999,89.999)
  syncAim()
  dirty=true
}
document.addEventListener('mousemove',e=>{
  if(document.pointerLockElement!==canvas||mode!=='first')return
  // Some browsers synthesize a jump from the click location to the origin on capture.
  if(e.movementX===-e.clientX && e.movementY===-e.clientY && Math.hypot(e.movementX,e.movementY)>60)return
  look(e.movementX,e.movementY)
})
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-200,200)*.0013))}
function pointer(e) {
  const r=canvas.getBoundingClientRect()
  return {x:e.clientX-r.left,y:e.clientY-r.top}
}
function viewAt(p){return views.find(v=>p.x>=v.x&&p.y>=v.y&&p.x<=v.x+v.w&&p.y<=v.y+v.h)}
function hit(v,p) {
  if(!v||v.first)return
  const x=p.x-v.x,y=p.y-v.y
  const candidates=[...v.bodies].reverse().filter(b=>!b.ghost)
  const label=candidates.find(({tag})=>tag&&Math.abs(tag.x-x)<tag.w/2+2&&Math.abs(tag.y-y)<12)
  if(label)return label
  return candidates.sort((a,b)=>Number(b.id===s.selected)-Number(a.id===s.selected)).find(({screen,px})=>(
    Math.hypot(screen.x-x,screen.y-y)<Math.max(px+8,16)))
}
function horizontal(v,p,z) {
  const ray=v.pickRay(p.x-v.x,p.y-v.y)
  if(Math.abs(ray.direction.z)<.075)return null
  const t=(z-ray.origin.z)/ray.direction.z
  return t>0?add(ray.origin,scale(ray.direction,t)):null
}
function pinchDist() {
  const [p,q]=pointers.values()
  return Math.hypot(p.x-q.x,p.y-q.y)
}
canvas.onpointerdown=e=>{
  if(document.pointerLockElement===canvas)return
  e.preventDefault()
  focusStage()
  if(mode==='first'&&e.pointerType==='mouse'&&e.button===0)lockMouse()
  const p=pointer(e),v=viewAt(p)
  if(!v)return
  pointers.set(e.pointerId,p)
  canvas.setPointerCapture(e.pointerId)
  if(pointers.size===2){
    drag={type:'pinch',distance:pinchDist(),zoom:orbit.zoom}
    return
  }
  const b=hit(v,p)
  let type=mode==='first'||e.button===2?'aim':e.button===1?'pan':b?'body':'orbit'
  drag={type,v,p,prev:p}
  if(type==='body'){
    select(b.id)
    const at=horizontal(v,p,b.pos.z)
    Object.assign(drag,{b,vertical:e.shiftKey,offset:at&&sub(b.pos,at)})
    if(s.active&&b.id!=='player'&&!e.shiftKey) {
      drag.candidates=v.bodies.filter(item=>!item.ghost&&item.id!=='player'&&item.cube!==b.cube)
    }
  }
  canvas.style.cursor=type==='aim'?'crosshair':'grabbing'
}
canvas.onpointermove=e=>{
  if(document.pointerLockElement===canvas)return
  const p=pointer(e)
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,p)
  if(!drag) {
    const item=hit(viewAt(p),p)
    if(hover!==item?.id){hover=item?.id;dirty=true}
    canvas.style.cursor=mode==='first'?'crosshair':item?'pointer':'grab'
    return
  }
  if(drag.type==='pinch'){
    if(pointers.size===2)zoom((pinchDist()/Math.max(drag.distance,1))*drag.zoom/orbit.zoom)
    return
  }
  const {v,type,b,prev}=drag,dx=p.x-prev.x,dy=p.y-prev.y
  drag.prev=p
  if(type==='aim')look(dx,dy)
  if(type==='orbit'){
    orbit.yaw-=dx*.006
    orbit.elevation=clamp(orbit.elevation+dy*.006,-89.8*DEG,89.8*DEG)
  }
  if(type==='pan') {
    const k=v.project(orbit.pan).k
    orbit.pan=add(orbit.pan,add(scale(v.right,-dx/k),scale(v.forward,dy/(k*Math.max(.2,Math.sin(orbit.elevation))))))
  }
  if(type==='body'){
    const dx=p.x-drag.p.x,dy=p.y-drag.p.y
    if(dx*dx+dy*dy<4&&!drag.moved)return
    drag.moved=true
    const contact=drag.candidates?.find(item=>{
      const r=Math.max(13,item.px+4)
      const {x,y}=item.screen
      return Math.hypot(p.x-v.x-x,p.y-v.y-y)<=r||
        Math.hypot(b.screen.x+dx-x,b.screen.y+dy-y)<=r
    })
    if(contact) {
      if(drag.snap!==contact.id)touchBody(b.id,contact.id)
      drag.snap=contact.id
      return
    }
    drag.snap=null
    let target
    if(drag.vertical) target=add(b.pos,vec(0,0,-dy/(b.screen.k*Math.max(.4,Math.cos(orbit.elevation)))))
    else if(!drag.offset) {
      // At the horizon the XY ray/plane intersection is ill-conditioned.
      target=add(b.pos,add(scale(v.right,dx/b.screen.k),scale(v.forward,-dy/b.screen.k)))
    } else {
      const q=horizontal(v,p,b.pos.z)
      if(q)target=add(q,drag.offset)
    }
    if(target)target=mapToPosition(s,b.id,target,v.inner)
    if(target)moved(b.id,target)
  }
  dirty=true
}
function finish(e) {
  pointers.delete(e.pointerId)
  drag=null
  canvas.style.cursor=mode==='first'?'crosshair':'grab'
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish
canvas.onpointerleave=()=>{hover=null;dirty=true}

const nudges={ArrowLeft:vec(-1),ArrowRight:vec(1),ArrowUp:vec(0,1),ArrowDown:vec(0,-1),PageUp:vec(0,0,1),PageDown:vec(0,0,-1)}
const directions=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight']
window.addEventListener('keydown',e=>{
  if($('info').open||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.code==='Escape') {
    if(document.body.classList.contains('wide'))expand(false)
    else if(mode==='first'&&!document.pointerLockElement)setView(lastMap)
    else if(narrow.matches)panel(false)
    return
  }
  if(e.target.matches('input[type=number], select')||
     (e.target.matches('input[type=range]')&&nudges[e.code]))return
  if(directions.includes(e.code)){
    if(!e.shiftKey||!e.code.startsWith('Shift'))e.preventDefault()
    keys.add(e.code)
    return
  }
  if(nudges[e.code]){
    e.preventDefault()
    moved(s.selected,add(position(s),scale(nudges[e.code],e.shiftKey?5:1)))
    return
  }
  if(e.repeat)return
  if(/^Digit[0-5]$/.test(e.code)) {
    const index=Number(e.code.at(-1))
    select(index?'e'+index:'player')
  }
  if(e.code==='KeyP')pause()
  if(e.code==='KeyF')mode==='first'?nextTarget():fit()
  if(e.code==='KeyV')setView(mode==='first'?lastMap:'first',mode!=='first')
  if(e.key==='?')help()
})
window.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('blur',stopInput)
document.addEventListener('visibilitychange',()=>{stopInput();last=performance.now()})
function walk(dt) {
  const held=key=>Number(keys.has('Key'+key))
  const side=held('D')-held('A')+touch.x,front=held('W')-held('S')+touch.y,height=held('E')-held('Q')+touch.z
  if(!side&&!front&&!height)return
  const look=mode==='first'?facing(s):{azimuth:90+orbit.yaw/DEG,elevation:0}
  const delta=movement(look,side,front,height)
  const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')?19:8)*Math.min(1,length(delta))
  // Small substeps keep contact checks reliable on slow displays.
  for(let time=dt;time>0;time-=.02){
    const active=s.active
    moved(s.selected,add(position(s),scale(unit(delta),speed*Math.min(.02,time))))
    if(active!==s.active)break
  }
}

const stick=$('touch-move')
function stickMove(e) {
  if(!stick.hasPointerCapture(e.pointerId))return
  const box=stick.getBoundingClientRect()
  const x=e.clientX-box.x-box.width/2,y=e.clientY-box.y-box.height/2
  const divisor=Math.max(30,Math.hypot(x,y))
  touch.x=x/divisor
  touch.y=-y/divisor
  stick.firstElementChild.style.transform='translate('+touch.x*30+'px,'+(-touch.y*30)+'px)'
}
stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);stickMove(e)}
stick.onpointermove=stickMove
stick.onlostpointercapture=()=>{touch.x=touch.y=0;stick.firstElementChild.style.transform=''}
for(const id of ['ascend','descend']) {
  const button=$(id)
  button.onpointerdown=e=>{button.setPointerCapture(e.pointerId);touch.z=id==='ascend'?1:-1}
  button.onlostpointercapture=()=>touch.z=0
}
function resize(){
  w=stage.clientWidth;h=stage.clientHeight
  if(!w||!h)return
  dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(3600000/(w*h)))
  renderer.resize(w,h,dpr)
  canvas.width=Math.round(w*dpr)
  canvas.height=Math.round(h*dpr)
  ctx.setTransform(dpr,0,0,dpr,0,0)
  dirty=true
}
new ResizeObserver(resize).observe(stage)
function paint(){
  if(!w||!h)return
  if(mode!=='split')views=[buildCamera(mode,{x:0,y:0,w,h},s,orbit)]
  else {
    const stack=matchMedia('(max-width:570px)').matches
    const x=stack?0:Math.floor(w/2),y=stack?Math.floor(h/2):0
    views=[buildCamera('outer',{x:0,y:0,w:x||w,h:y||h},s,orbit),
      buildCamera('inner',{x,y,w:w-x,h:h-y},s,orbit)]
  }
  ctx.clearRect(0,0,w,h)
  for(const v of views) {
    renderer.render(v,s,orbit)
    paintHUD(ctx,v,s,hover,v===views.at(-1))
  }
  dirty=false
}
function animate(now) {
  const dt=Math.min(.12,Math.max(0,(now-last)/1000))
  last=now
  if(!document.hidden) {
    const timedMarks=s.entities.some(e=>e.mark)
    advance(s,dt)
    walk(dt)
    demoStep(dt)
    if(dirty||s.active&&s.running&&(!reduced.matches||timedMarks)&&now-lastPaint>40) {
      paint()
      lastPaint=now
    }
    if(now-lastUI>90) {readouts();lastUI=now}
  }
  requestAnimationFrame(animate)
}
document.fonts.ready.then(()=>dirty=true)
options()
sync()
resize()
requestAnimationFrame(animate)
