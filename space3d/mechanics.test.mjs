import test from 'node:test'
import assert from 'node:assert/strict'
import {
  R, vec, add, sub, dot, scale, dist, length, aim, unit, get, initialState, projection, inverse,
  spawn, end, move, position, frameCenter, inWindow, rayHit, advance, addObject,
  eyeOrigin, facing, angles, worldActors, firstPersonActors, movement, mapToPosition, insideView
} from './mechanics.mjs'

function near(a,b,tolerance=1e-9) {
  assert.ok(dist(a,b)<tolerance,JSON.stringify({a,b}))
}

test('outer mapping is radial, invertible beyond R, and omits the origin',()=>{
  const s=initialState(),o=get(s,'o2')
  end(s)
  move(s,'player',vec(4,5,-8))
  spawn(s)
  for(const d of [vec(3,4,-12),vec(-1,0,0),vec(0,0,5)]) {
    move(s,o.id,add(s.a,d))
    const p=projection(s,o)
    near(p,add(d,scale(unit(d),R)))
    near(inverse(s,o,p),o.pos)
  }
  move(s,o.id,s.a)
  assert.equal(projection(s,o),null)
  assert.equal(inverse(s,o,vec(0,0,24)),null)
})
test('all five enemy frames keep their spawn bearings through movement',()=>{
  const s=initialState()
  for(const e of s.entities.filter(e=>e.enemy)) {
    const b=frameCenter(s,e)
    const at=add(b,vec(0,0,18))
    move(s,e.id,at)
    near(frameCenter(s,e),b)
    near(projection(s,e),vec(0,0,18))
    near(inverse(s,e,projection(s,e)),at)
    assert.ok(length(projection(s,e))<R)
    near(sub(s.player,projection(s,e)),sub(add(b,s.player),at))
  }
})
test('objects keep the original owner for exactly three unpaused seconds',()=>{
  const s=initialState(),o=get(s,'o1'),e=get(s,'e2')
  move(s,o.id,e.pos)
  near(projection(s,o),projection(s,e))
  advance(s,.7)
  s.running=false
  advance(s,9)
  move(s,o.id,get(s,'e3').pos)
  assert.deepEqual(o.mark,{owner:e.id,expires:3})
  s.running=true
  advance(s,2.29)
  assert.equal(o.mark.owner,e.id)
  move(s,o.id,vec(2,2,-5))
  advance(s,.01)
  assert.equal(o.mark,null)
})
test('exclusion and contact use 3D distance, including height',()=>{
  const s=initialState(),e=get(s,'e1'),o=get(s,'o1')
  const b=frameCenter(s,e)
  move(s,e.id,b)
  move(s,o.id,b)
  assert.equal(o.mark,null)
  move(s,'player',vec(0,0,1))
  assert.equal(o.mark.owner,e.id)
  move(s,'player',vec())
  assert.ok(o.mark)
  move(s,e.id,vec(0,0,.999))
  spawn(s)
  assert.equal(e.bearing,null)
  move(s,e.id,vec(0,0,1))
  spawn(s)
  assert.ok(e.bearing)
  move(s,o.id,vec(0,0,1.751))
  assert.equal(o.mark,null)
  move(s,o.id,vec(0,0,1.75))
  assert.ok(o.mark)
})
test('re-spawn retains a, resets time, clears old marks, and captures new bearings',()=>{
  const s=initialState()
  end(s)
  move(s,'player',vec(7,-4,6))
  spawn(s)
  move(s,'player',vec(9,3,2))
  advance(s,1.2)
  move(s,'e1',vec(7,-4,-9))
  spawn(s)
  near(s.a,vec(7,-4,6))
  near(position(s,'player'),vec())
  assert.equal(s.time,0)
  near(get(s,'e1').bearing,vec(0,0,-1))
  assert.equal(move(s,'player',vec(0,0,25)),false)
  assert.equal(move(s,'player',vec(0,0,25.1)),true)
  near(position(s,'player'),s.a)
  assert.equal(s.active,false)
})
test('the world cone stays at a as the local cap follows the look ray',()=>{
  const s=initialState(),o=get(s,'o1')
  s.azimuth=0;s.elevation=0
  move(s,'o1',vec(10,0,2))
  assert.ok(inWindow(s,o))
  move(s,'player',vec(-5,12,3))
  assert.ok(inWindow(s,o))
  const hit=rayHit(s)
  assert.ok(Math.abs(length(hit)-R)<1e-9)
  near(unit(sub(hit,s.player)),aim(s))
  s.elevation=-3
  assert.ok(!inWindow(s,o))
  s.azimuth=359;s.elevation=5
  assert.ok(inWindow(s,o))
  for(const deg of [-89,-45,0,45,89]) {
    s.elevation=deg
    assert.ok(Math.abs(length(rayHit(s))-R)<1e-9)
    assert.ok(dot(sub(rayHit(s),s.player),aim(s))>0)
  }
})
test('numeric limits, nonfinite inputs and object cap',()=>{
  const s=initialState()
  move(s,'e1',vec(1e5,-2e4,1))
  move(s,'e1',vec(1,2,NaN))
  near(get(s,'e1').pos,vec(10000,-10000,1))
  for(let i=0;i<17;i++)assert.ok(addObject(s))
  assert.equal(addObject(s),false)
})

test('outer map drags preserve the full nonzero origin, including after ending',()=>{
  const s=initialState()
  end(s)
  move(s,'player',vec(-38,12,8))
  spawn(s)
  const e=get(s,'e4')
  const local=sub(e.pos,s.a)
  near(mapToPosition(s,e.id,local,false),e.pos)
  end(s)
  move(s,'player',mapToPosition(s,'player',vec(1,-2,0),false))
  near(s.worldPlayer,vec(-37,10,8))
})

test('forward uses pitch and yaw, strafing and free vertical movement are independent',()=>{
  for(const v of [vec(0,2,1),vec(-2,-3,-1),vec(4,0,4)]) {
    const camera=angles(v)
    near(movement(camera,0,1,0),unit(v))
    near(movement(camera,0,-1,0),scale(unit(v),-1))
    const side=movement(camera,1,0,0)
    assert.equal(side.z,0)
    assert.ok(Math.abs(dot(side,v))<1e-9)
    near(movement(camera,0,0,1),vec(0,0,1))
  }
})

test('world view includes close bodies and stays anchored to a at every player height',()=>{
  const s=initialState()
  move(s,'player',vec(-5,4,-12))
  const e=get(s,'e1')
  assert.ok(insideView(s))
  for(const v of [vec(.25),vec(1,0,-9),vec(10),vec(24.99),vec(25),vec(30)]) {
    move(s,'e1',add(s.a,v))
    Object.assign(s,angles(v))
    near(eyeOrigin(s),s.a)
    assert.ok(inWindow(s,e))
    near(worldActors(s).find(b=>b.id==='e1').pos,e.pos)
  }
  assert.ok(!worldActors(s).some(a=>a.id==='player'))
})

test('enemy views exclude self, track the player in their own frames and remember independent gaze',()=>{
  const s=initialState()
  const gaze=aim(s)
  move(s,'player',vec(-4,5,8))
  for(const e of s.entities.filter(e=>e.enemy)) {
    s.selected=e.id
    const bodies=worldActors(s)
    assert.equal(insideView(s),false)
    near(eyeOrigin(s),e.pos)
    assert.ok(!bodies.some(b=>b.id===e.id))
    const p=add(frameCenter(s,e),s.player)
    near(bodies.find(b=>b.id==='player').pos,p)
    near(aim(facing(s)),unit(sub(p,e.pos)))
    facing(s).azimuth=104
  }
  s.selected='e1'
  assert.equal(facing(s).azimuth,104)
  end(s)
  near(worldActors(s).find(b=>b.id==='player').pos,s.worldPlayer)
  s.selected='player'
  near(aim(facing(s)),gaze)
})

test('E1 at 2 m sees the same separation as the player, even 23 m from a',()=>{
  const s=initialState()
  const sight=id=>firstPersonActors(s).find(a=>a.id===id)
  s.selected='e1'
  const start=sight('player')
  move(s,'e1',sub(start.pos,scale(unit(start.offset),2)))
  const fromEnemy=sight('player')
  s.selected='player'
  const fromPlayer=sight('e1')
  assert.ok(Math.abs(dist(fromPlayer.pos,s.a)-23)<1e-9)
  assert.ok(Math.abs(fromPlayer.range-2)<1e-9)
  near(fromPlayer.offset,scale(fromEnemy.offset,-1))
  near(aim(angles(fromPlayer.offset)),unit(get(s,'e1').initial))
  assert.ok(fromPlayer.transparent)
})

test('character sight lines stay reciprocal with shifted origins, off-center players and different holograms',()=>{
  const s=initialState()
  end(s)
  move(s,'player',vec(11,-3,7))
  spawn(s)
  move(s,'player',vec(-2,5,8))
  for(const e of s.entities.filter(e=>e.enemy)){
    s.selected=e.id
    move(s,e.id,add(e.pos,vec(3,-4,5)))
    const enemy=firstPersonActors(s).find(a=>a.id==='player')
    s.selected='player'
    for(const frame of ['e1','e4']){
      s.frame=frame
      const player=firstPersonActors(s).find(a=>a.id===e.id)
      near(player.offset,scale(enemy.offset,-1))
      near(player.offset,sub(projection(s,e),s.player))
    }
  }
})

test('an inherited mark shares the enemy sight line, then reverts to the window bearing',()=>{
  const s=initialState()
  const e=get(s,'e1')
  const sight=id=>firstPersonActors(s).find(a=>a.id===id)
  move(s,'player',vec(0,3,2))
  move(s,'o1',e.pos)
  near(sight('o1').offset,sight('e1').offset)
  move(s,'o1',vec(1,-2,6))
  advance(s,3.1)
  near(sight('o1').offset,sub(get(s,'o1').pos,s.a))
  end(s)
  move(s,'player',vec(3,1,4))
  near(sight('e1').offset,sub(e.pos,s.worldPlayer))
})

test('inside visibility follows the player, with exactly 25 m in the window',()=>{
  const s=initialState()
  move(s,'e1',vec(10))
  spawn(s)
  const actor=()=>firstPersonActors(s).find(a=>a.id==='e1')
  // The projection is 30 m from b, even when it is less than 25 m from you.
  move(s,'e1',vec(5))
  for(const [x,inside] of [[5.1,true],[5,false],[4.9,false],[8,true]]) {
    move(s,'player',vec(x))
    assert.equal(actor().inside,inside)
    assert.equal(actor().transparent,inside)
    assert.equal(actor().range,30-x)
  }
  // A projection near the center can be more than 25 m from the player.
  move(s,'e1',vec(-15))
  move(s,'player',vec(-20))
  assert.equal(actor().range,30)
  assert.ok(!actor().inside&&!actor().transparent)
})

test('a nearby projection stays local while looking away and follows vertical movement',()=>{
  const s=initialState()
  move(s,'e1',vec(0,0,5))
  spawn(s)
  s.elevation=-60
  move(s,'player',vec(0,0,6))
  move(s,'o1',get(s,'e1').pos)
  const actors=firstPersonActors(s)
  const e=actors.find(a=>a.id==='e1'), object=actors.find(a=>a.id==='o1')
  assert.equal(e.range,24)
  assert.ok(e.inside&&e.transparent)
  assert.ok(object.marked&&!object.inside&&!object.transparent)
  near(add(s.player,e.offset),projection(s,get(s,e.id)))
  s.selected='e1'
  const player=firstPersonActors(s).find(a=>a.id==='player')
  assert.ok(!player.inside&&!player.transparent)
  near(player.offset,scale(e.offset,-1))
  end(s)
  s.selected='player'
  assert.ok(firstPersonActors(s).every(a=>!a.inside&&!a.transparent))
})
