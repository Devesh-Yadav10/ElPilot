import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {PairEngine} from '../web/pair.mjs'
function run(){
 let t=0;const e=new PairEngine(),actions=[]
 function feed(a,b,n=1,x=.25,duration=40,mutator=q=>q){
  let out
  while(n--){
   const hands=mutator([a&&fixture(a,x),b&&{...fixture(b,1-x),handed:'Left'}].filter(Boolean))
   out=e.update(hands,t+=duration)
   actions.push(...(out?.events||[]))
  }
  return out
 }
 return {feed,actions,engine:e}
}
for(const [pose,id] of [['v','taskview'],['next','maximize'],['prev','minimize']]){
 test('Stable pair, one action and neutral before repeat '+id,()=>{
  const {feed,actions}=run()
  feed('fist',pose,12);assert.equal(actions.length,0)
  feed('fist',pose,60);feed('fist',null,2);feed(pose,'fist',30)
  assert.deepEqual(actions,[{type:id}])
  feed('point','point',20);feed(pose,'fist',24)
  assert.equal(actions.length,2)
 })
}
for(const time of [NaN,Infinity,-Infinity]){
 test('Invalid timestamp discards a partial shortcut hold: '+time,()=>{
  const {feed,actions,engine}=run()
  feed('fist','v',6)
  const hands=[fixture('fist',.25),{...fixture('v',.75),handed:'Left'}]
  assert.deepEqual(engine.update(hands,time).events,[])
  feed('fist','v',18)
  assert.deepEqual(actions,[])
  feed('fist','v')
  assert.deepEqual(actions,[{type:'taskview'}])
 })
 test('Invalid timestamp interrupts neutral time without releasing the latch: '+time,()=>{
  const {feed,actions,engine}=run()
  feed('fist','v',20)
  feed(null,null,8)
  engine.update([],time)
  feed(null,null,8)
  feed('fist','v',40)
  assert.deepEqual(actions,[{type:'taskview'}])
  feed(null,null,14)
  feed('fist','v',20)
  assert.deepEqual(actions,[{type:'taskview'},{type:'taskview'}])
 })
}
test('Ignore ambiguous, small, fleeting or overlapping hands',()=>{
 const {feed,actions}=run()
 feed('fist','v',35,.25,40,h=>h.map(a=>({...a,score:.51})))
 feed('fist','v',35,.25,40,h=>h.map(a=>({...a,handed:'Left'})))
 feed('fist','v',35,.49);feed('fist','v',35,.25,260)
 feed('open','point',25);feed('fist','point',25)
 assert.deepEqual(actions,[])
})
test('Pinch both, change distance, no stationary repeat, no jump on loss',()=>{
 const {feed,actions}=run()
 feed('pinch','pinch',11,.3);feed('pinch','pinch',28,.263);feed('pinch','pinch',30,.3)
 assert.deepEqual(actions,[{type:'zoom',delta:1},{type:'zoom',delta:-1}])
 assert.ok(feed('pinch',null));assert.equal(feed('pinch',null,14),null)
 feed('pinch','pinch',12,.2);feed('pinch','pinch',25,.35)
 assert.equal(actions.length,2)
})
test('Release a window gesture before zooming',()=>{
 const {feed,actions}=run()
 feed('fist','v',24)
 feed('pinch','pinch',14,.3);feed('pinch','pinch',14,.26)
 assert.deepEqual(actions,[{type:'taskview'}])
 feed('point','point',16)
 feed('pinch','pinch',14,.3);feed('pinch','pinch',14,.26)
 assert.deepEqual(actions,[{type:'taskview'},{type:'zoom',delta:1}])
})
