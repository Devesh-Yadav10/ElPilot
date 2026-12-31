import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Grip} from '../web/studio.mjs'
const point=(x,y=.5)=>({x,y})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7)
test('Studio · single grip waits for a stable hold, then follows both axes',()=>{
 const g=new Grip(),before={...g.pose}
 assert.equal(g.step([point(.2)],0),0)
 assert.equal(g.step([point(.3)],30),0)
 assert.equal(g.step([point(.3)],90),1)
 assert.deepEqual(g.pose,before)
 g.step([point(.37,.46)],140)
 assert.ok(g.pose.yaw>before.yaw && g.pose.pitch<before.pitch)
 assert.equal(g.pose.zoom,1)
})
test('Studio · two grips spread, twist and tolerate swapped handedness',()=>{
 const g=new Grip(),pair=[point(.4),point(.6)],roll=g.pose.roll
 g.step(pair,0);g.step(pair,90)
 g.step([point(.36),point(.64)],120)
 near(g.pose.zoom,1.4);near(g.pose.roll,roll)
 g.step([point(.64),point(.36)],175)
 near(g.pose.zoom,1.4);near(g.pose.roll,roll)
 g.step([point(.36,.43),point(.64,.57)],220)
 near(g.pose.roll,roll+Math.atan(.5))
})
test('Studio · stale contacts, crossing hands and lost landmarks cannot jump the model',()=>{
 const g=new Grip(),before={...g.pose}
 const pair=[point(.4),point(.6)]
 g.step(pair,0);g.step(pair,85);g.step([point(.48),point(.51)],108)
 g.step(pair,198);g.step(pair,290)
 g.step([point(.3),point(.7)],650)
 g.step([],660);g.step([point(.3)],680);g.step([point(.3)],780)
 g.step([point(.8)],846)
 g.step([point(NaN)],888)
 assert.deepEqual(g.pose,before)
})
test('Studio · mouse and touch updates are immediate, zoom bounded and reset reproducible',()=>{
 const g=new Grip(),before={...g.pose}
 g.step([point(.3)],0,1,true)
 g.step([point(.41)],16,1,true)
 assert.ok(g.pose.yaw>before.yaw)
 g.step([point(.4),point(.6)],22,1,true)
 g.step([point(.1),point(.9)],26,1,true)
 assert.equal(g.pose.zoom,2.35)
 g.step([point(.45),point(.55)],28,1,true)
 assert.equal(g.pose.zoom,.46)
 g.reset()
 assert.deepEqual(g.pose,before)
})
import {StudioGuard} from '../web/studio.mjs'
import {fixture} from './fixtures.mjs'
test('A sustained talking pinch cannot acquire the object without pointing, even with the wrong personal label',()=>{
 for(const intent of [null,'pinch','idle','unknown']){
  const g=new StudioGuard()
  for(let i=0;i<46;i++)assert.equal(g.update([fixture('pinch',.35+.003*i)],i*40,16/9,{intent}),false)
 }
})
test('Stable indication before grip, with loss, rejection, expiry and hand changes',()=>{
 for(const reason of ['ok','delay','switch','loss','veto','two','pause']){
  const g=new StudioGuard()
  let t=0
  for(let i=0;i<8;i++)g.update([fixture('point')],t+=40,16/9,{intent:'point'})
  const h=fixture('pinch')
  if(reason==='delay')t+=700
  if(reason==='switch')h.handed='Left'
  if(reason==='loss')g.update([],t+=40,16/9)
  if(reason==='two')g.update([h,h],t+=40,16/9)
  if(reason==='pause')g.reset()
  const opts={intent:reason==='veto'?'unknown':'pinch'}
  assert.equal(g.update([h],t+=40,16/9,opts),reason==='ok')
  assert.equal(g.update([h],t+=40,16/9,{intent:'idle'}),false)
 }
})


test('Studio keyboard rotation, bounded zoom, modifiers and reset',()=>{
 const g=new Grip(),before={...g.pose}
 for(const [negative,positive,axis] of [
  ['ArrowLeft','ArrowRight','yaw'],['ArrowUp','ArrowDown','pitch'],['q','E','roll']
 ]){
  assert.ok(g.key({key:negative}))
  assert.ok(g.pose[axis]<before[axis])
  assert.ok(g.key({key:positive}))
  near(g.pose[axis],before[axis])
 }
 for(let i=0;i<50;i++)g.key({key:'+'})
 assert.equal(g.pose.zoom,2.35)
 for(let i=0;i<50;i++)g.key({key:'-'})
 assert.equal(g.pose.zoom,.46)
 for(const event of [{key:'Tab'},{key:'Escape'},{key:'F8'},{key:'ArrowLeft',altKey:true},{key:'+',ctrlKey:true},{key:'q',metaKey:true}]){
  const pose={...g.pose}
  assert.equal(g.key(event),false)
  assert.deepEqual(g.pose,pose)
 }
 g.reset()
 assert.deepEqual(g.pose,before)
})

test('a keyboard change drops the old pointer reference',()=>{
 const g=new Grip()
 g.step([point(.2)],0,1,true)
 assert.ok(g.key({key:'ArrowRight'}))
 const pose={...g.pose}
 g.step([point(.8)],20,1,true)
 assert.deepEqual(g.pose,pose)
 g.step([point(.9)],30,1,true)
 assert.ok(g.pose.yaw>pose.yaw)
})

import {follow} from '../web/studio.mjs'
test('the view eases toward a pose, and reaches it in one frame with reduced motion',()=>{
 const start={yaw:0,pitch:0,roll:0,zoom:1,spread:0},pose={yaw:1,pitch:-.5,roll:.2,zoom:2,spread:1}
 const still={...start}
 assert.equal(follow(still,pose,16,true),false)
 assert.deepEqual(still,pose)

 const view={...start}
 assert.equal(follow(view,pose,16),true)
 near(view.yaw,1-Math.exp(-16/42));near(view.pitch,-.5*(1-Math.exp(-16/42)));near(view.zoom,2-Math.exp(-16/42))
 near(view.spread,1-Math.exp(-16/160))
 let frames=1
 while(follow(view,pose,16))assert.ok(++frames<200)
 assert.ok(frames>10)
 assert.deepEqual(view,pose)
 assert.deepEqual(pose,{yaw:1,pitch:-.5,roll:.2,zoom:2,spread:1})
})
