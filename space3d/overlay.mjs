import {vec,add,sub,scale,dist,length,aim,get,frameCenter,rayHit,R,DEG,HALF_WINDOW} from './mechanics.mjs'

const mint='#71ffce',lav='#c4acff',coral='#ff947d'
const colors={player:mint,enemy:coral,object:'#d3def4',ghost:lav}
const tau=2*Math.PI
const font='500 12px Plex,monospace'
function path(c,points,color,width=1,dashes=[],fill) {
  if(points.some(p=>!p.visible&&p.visible!==undefined)) return
  c.beginPath()
  points.forEach(p=>c.lineTo(p.x,p.y))
  c.strokeStyle=color
  c.lineWidth=width
  c.setLineDash(dashes)
  if(fill){c.fillStyle=fill;c.fill()}
  c.stroke()
  c.setLineDash([])
}
function circle(c,x,y,r,col,width=1,fill,start=0,end=tau) {
  c.beginPath()
  c.arc(x,y,r,start,end)
  if(fill){c.fillStyle=fill;c.fill()}
  c.lineWidth=width
  c.strokeStyle=col
  c.stroke()
}
function tag(c,text,x,y,col,mode='normal') {
  c.save()
  c.font=mode==='tiny'?'500 10.5px Plex,monospace':font
  c.textAlign='center'
  c.textBaseline='middle'
  const w=c.measureText(text).width+14
  x=Math.round(x)+.5;y=Math.round(y)+.5
  if(mode!=='tiny') {
    c.beginPath()
    c.roundRect(x-w/2,y-10,w,20,5)
    c.fillStyle='#0b0d1dda'
    c.fill()
    c.strokeStyle=col+(mode==='selected'?'99':'3e')
    c.lineWidth=1
    c.stroke()
  } else {
    c.shadowBlur=4
    c.shadowColor='#070714'
  }
  c.fillStyle=col
  c.fillText(text,x,y)
  c.restore()
  return {x,y,w}
}
function aperture(c,view,s) {
  const {project}=view,d=aim(s)
  const side=vec(Math.sin(s.azimuth*DEG),-Math.cos(s.azimuth*DEG),0)
  const up=vec(side.y*d.z,-side.x*d.z,Math.cos(s.elevation*DEG))
  const fixed=scale(d,R),hit=rayHit(s)
  const rim=center=>{
    const points=[]
    for(let i=0;i<=72;i++){
      const a=i*tau/72
      const local=add(scale(side,Math.cos(a)),scale(up,Math.sin(a)))
      points.push(project(add(add(center,scale(d,R*(Math.cos(HALF_WINDOW)-1))),scale(local,R*Math.sin(HALF_WINDOW)))))
    }
    return points
  }
  const a=project(s.player),b=project(fixed),p=project(hit)
  if(!p.visible||!a.visible||!b.visible) return
  const fixedRim=rim(fixed),movingRim=rim(hit)
  const gradient=c.createLinearGradient(a.x,a.y,p.x,p.y)
  gradient.addColorStop(0,'#65ffd305')
  gradient.addColorStop(1,'#65ffd322')
  for(let i=0;i<72;i++){
    c.beginPath()
    c.moveTo(a.x,a.y)
    c.lineTo(movingRim[i].x,movingRim[i].y)
    c.lineTo(movingRim[i+1].x,movingRim[i+1].y)
    c.fillStyle=gradient
    c.fill()
  }
  if(s.guides) {
    path(c,[a,p],mint+'aa',1,[4,4])
    if(dist(fixed,hit)>.2){
      path(c,movingRim,'#dafff2de',1.4,[3,3])
      path(c,[project(vec()),b],mint+'70',1,[3,5])
    }
  }
  c.save()
  c.shadowColor=mint
  c.shadowBlur=11
  path(c,fixedRim,mint,2,[],mint+'29')
  c.restore()
  circle(c,b.x,b.y,2,mint,1,mint)
}
function groundRing(c,project,p,r,color) {
  const pts=[]
  for(let i=0;i<=48;i++) {
    const a=i*tau/48
    pts.push(project(add(p,vec(r*Math.cos(a),r*Math.sin(a),0))))
  }
  path(c,pts,color,1)
}
function vectors(c,view,s) {
  const {project,inner,w,h}=view
  if(inner) aperture(c,view,s)
  if(!s.guides) return
  for(const b of view.bodies) {
    if(b.ghost||b.kind==='player') continue
    const g=vec(b.pos.x,b.pos.y,inner?-1.6:0),base=project(g)
    const col=colors[b.kind]
    if(!base.visible||Math.abs(base.y-b.screen.y)<b.px+5) continue
    const start={x:b.screen.x,y:b.screen.y+Math.sign(base.y-b.screen.y)*(b.px+1)}
    path(c,[start,base],col+'81',1,[3,4])
    groundRing(c,project,g,Math.min(2.5,5/base.k),col+'88')
    circle(c,base.x,base.y,1.35,col,1,col)
  }
  const origin=project(vec()),center=frameCenter(s)
  if(!inner && s.active && center) {
    const e=get(s,s.frame),b=project(sub(center,s.a)),p=project(sub(e.pos,s.a))
    path(c,[b,p],lav+'94',1,[4,5])
    const init=project(sub(e.initial,s.a))
    if(dist(e.initial,e.pos)>.8 && init.visible){
      path(c,[p,init],coral+'88',1,[4,4])
      circle(c,init.x,init.y,3,coral)
      if(s.labels) tag(c,e.id.toUpperCase()+' initial',init.x,init.y+14,coral,'tiny')
    }
    if(b.visible){
      circle(c,b.x,b.y,5,lav)
      if(s.labels)tag(c,'B'+s.frame.slice(1),b.x-17,b.y+15,lav,'tiny')
    }
    path(c,[origin,project(scale(aim(s),9))],mint+'c0',1.5)
  }
  if(inner && s.selected!=='player') {
    const body=view.bodies.find(b=>!b.ghost && b.id===s.selected)
    if(body) path(c,[project(s.player),body.screen],colors[body.kind]+'aa',1,[4,5])
  }
  if(origin.visible && (!inner||length(s.player)>2) && (s.active||length(sub(s.worldPlayer,s.a))>2)) {
    const {x,y}=origin
    path(c,[{x:x-6,y},{x:x+6,y}],'#dbe1ff')
    path(c,[{x,y:y-6},{x,y:y+6}],'#dbe1ff')
    if(s.labels) tag(c,inner?'b':'a',x-12,y+10,'#dedafa','tiny')
  }
  if(inner && s.labels && w>660 && h>380) {
    const b=project(vec())
    const r=b.k*R
    const anchor={x:b.x-r*.44,y:b.y-r*.91}
    const bend={x:anchor.x-17,y:anchor.y-23}
    const crowded=view.bodies.some(item=>Math.abs(item.screen.y-bend.y)<40 && Math.abs(item.screen.x-bend.x+34)<52)
    if(!crowded && b.visible && bend.y>87 && bend.x>90){
      path(c,[anchor,bend,{x:bend.x-14,y:bend.y}],lav+'b0')
      circle(c,anchor.x,anchor.y,2,'#f2ebff',1,'#fff')
      tag(c,'R 25 m',bend.x-39,bend.y,lav,'tiny')
    }
  }
}
function marker(c,view,b,s,hover,labels) {
  const {x,y}=b.screen,r=b.px
  const sel=b.id===s.selected&&!b.ghost
  const col=b.mint?mint:b.expires?coral:colors[b.kind]
  if(r>view.h*.67) return
  if(b.transparent&&!view.first) c.globalAlpha=.72
  if(!view.first) {
    if(b.ghost) {
      c.setLineDash([2,3])
      circle(c,x,y,r+2,col+'c2')
      c.setLineDash([])
    } else if(sel||b.id===hover) {
      circle(c,x,y,r+6,col+'bd',1.1)
      for(let i=0;i<4;i++){
        const a=i*tau/4
        circle(c,x,y,r+10,col,1.65,null,a-.26,a+.26)
      }
    } else if(b.marked && !b.cube) {
      circle(c,x,y,r+3.4,col+'80',.85)
    }
    if(b.expires)circle(c,x,y,r+6,coral,2,null,-Math.PI*.5,-Math.PI*.5+tau*(b.expires-s.time)/3)
  }
  if(s.labels) {
    let txt=b.id==='player'?'You':b.mint?'You′':b.id.toUpperCase()+(b.ghost?'′':'')
    if(b.inside) txt+=' · '+b.range.toFixed(1)+' m'
    else if(b.transparent) txt+=' ◌'
    const space=sel?25:b.ghost?16:20
    const mode=(b.ghost||view.w<450)&&!sel?'tiny':sel?'selected':'normal'
    const half=mode==='tiny'?txt.length*3.3:txt.length*3.6+7
    const height=mode==='tiny'?7:11
    const along=r+space
    const side=r+half+(sel?15:8)
    const spots=[[x,y-along],[x,y+along],[x+side,y],[x-side,y]]
    const free=([cx,cy])=>{
      if(cx-half<0||cx+half>view.w||cy<height||cy+height>view.h)return false
      if(view.y+cy<65&&view.x+cx<520)return false
      if(labels.some(tag=>Math.abs(tag.x-cx)<tag.w/2+half+2&&Math.abs(tag.y-cy)<tag.h+height))return false
      return !view.bodies.some(item=>item!==b&&Math.abs(cx-item.screen.x)<item.px+half+2&&Math.abs(cy-item.screen.y)<item.px+height+2)
    }
    const choice=spots.find(free)
    if(choice) {
      b.tag=tag(c,txt,choice[0],choice[1],col,mode)
      labels.push({...b.tag,h:height})
    }
  }
  c.globalAlpha=1
}
function compass(c,v) {
  const {w,h}=v
  const center={x:w-47,y:h-48}
  const radius=26
  const axes=[['X',vec(1),'#ff9386'],['Y',vec(0,1),'#85f6cc'],['Z',vec(0,0,1),'#a19bff']]
  const rot=v.cam.matrixWorldInverse.elements
  c.font='500 11px Plex,monospace'
  c.textAlign='center'
  c.textBaseline='middle'
  for(const [label,d,col] of axes) {
    const a=radius*(rot[0]*d.x+rot[4]*d.y+rot[8]*d.z)
    const b=-radius*(rot[1]*d.x+rot[5]*d.y+rot[9]*d.z)
    const end={x:center.x+a,y:center.y+b}
    path(c,[{x:center.x-a*.6,y:center.y-b*.6},center],col+'6a',1.1)
    path(c,[center,end],col,1.4)
    circle(c,end.x,end.y,3,col,1,col)
    c.fillStyle=col
    c.fillText(label,end.x+Math.sign(a)*Math.min(9,Math.abs(a)*.48),end.y+Math.sign(b)*Math.min(10,Math.abs(b)*.76))
  }
  circle(c,center.x,center.y,3,'#eeeaff',1,'#eeeaff')
}

export function paintHUD(c,v,s,hover,last) {
  c.save()
  c.translate(v.x,v.y)
  c.beginPath()
  c.rect(0,0,v.w,v.h)
  c.clip()
  if(!v.first) vectors(c,v,s)
  const labels=[]
  const priority=b=>b.ghost?2:b.id===s.selected?0:1
  for(const b of [...v.bodies].sort((a,b)=>priority(a)-priority(b))) marker(c,v,b,s,hover,labels)
  if(v.first) {
    const x=v.w/2,y=v.h/2
    circle(c,x,y,2.4,'#101121c0',1,'#faffff')
    circle(c,x,y,6.5,'#ffffff88',.8)
  } else if(last) compass(c,v)
  c.restore()
}
