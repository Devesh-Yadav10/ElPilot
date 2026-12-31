import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Bridge} from '../web/bridge.mjs'
test('Tracking loss overtakes a deferred request and clears old commands',async()=>{
 const b=Object.assign(Object.create(Bridge.prototype),{mode:'desktop',open:true,rev:2,pending:[]})
 let finish
 const moved=new Promise(resolve=>finish=resolve), sent=[]
 b.call=(op,data)=>{sent.push(data);return data.tracking?moved:Promise.resolve()}
 b.frame('desktop',true,[{type:'move'}])
 b.frame('desktop',true,[{type:'down'}])
 b.frame('desktop',true,[{type:'click'}])
 b.frame('desktop',false,[{type:'click'}])
 assert.equal(sent.length,2)
 assert.deepEqual(sent[1],{tracking:false,events:[],mode:'desktop'})
 assert.deepEqual(b.pending,[])
 b.rev++;finish();await moved
 assert.equal(sent.length,2)
})
test('Manual stop clears the pending gesture queue even before the response arrives',async t=>{
 const original=globalThis.fetch
 t.after(()=>{globalThis.fetch=original})
 const b=Object.assign(Object.create(Bridge.prototype),{mode:'desktop',open:true,seq:0,rev:2,pending:[{type:'click'}],waiting:true,update(){}})
 const {resolve,promise}=Promise.withResolvers()
 globalThis.fetch=()=>promise
 const pause=b.call('pause')
 assert.equal(b.waiting,false);assert.deepEqual(b.pending,[])
 resolve({ok:true,json:async()=>({mode:'off',rev:3,ticket:1})})
 await pause
 assert.equal(b.mode,'off')
})
test('Clearing pending input locally does not send a command or replay a queued event',async()=>{
 const b=Object.assign(Object.create(Bridge.prototype),{mode:'desktop',open:true,rev:2,pending:[]})
 const {promise,resolve}=Promise.withResolvers(),sent=[]
 b.call=(op,data)=>{sent.push({op,data});return promise}
 b.frame('desktop',true,[{type:'move'}])
 b.frame('desktop',true,[{type:'click'}])
 b.clearPending()
 assert.deepEqual(b.pending,[])
 assert.equal(b.waiting,false)
 resolve();await promise
 assert.equal(sent.length,1)
})

test('page detach discards input, uses keepalive and leaves explicit quit separate',async t=>{
 const previous=globalThis.fetch,requests=[]
 t.after(()=>{globalThis.fetch=previous})
 globalThis.fetch=async(url,opts)=>{
  requests.push([JSON.parse(opts.body),opts.keepalive])
  return {ok:true,json:async()=>({rev:40,mode:'off'})}
 }
 for(const method of ['detach','quit']){
  const bridge=Object.assign(Object.create(Bridge.prototype),{open:true,mode:'desktop',session:3,seq:5,rev:2,pending:[{type:'down'}],waiting:true})
  bridge[method]()
  bridge.frame('desktop',true,[{type:'click'}])
  assert.deepEqual(bridge.pending,[])
  assert.equal(bridge.open,false)
 }
 assert.deepEqual(requests.map(([req,keep])=>[req.op,keep]),[['detach',true],['quit',true]])
 assert.equal(requests[0][0].session,3)
})

test('operator pause uses a wire code, independent of display language',async()=>{
 const {operatorPaused}=await import('../web/bridge.mjs')
 for(const reasonCode of ['tray','hotkey'])assert.ok(operatorPaused({reasonCode,reason:''}))
 assert.equal(operatorPaused({reasonCode:'paused',reason:'F8'}),false)
})

// The first frame stays in flight, so everything after it is queued.
function busyBridge(t){
 t.mock.method(performance,'now',()=>1000)
 const b=Object.assign(Object.create(Bridge.prototype),{mode:'desktop',open:true,rev:2,pending:[]})
 const {promise,resolve}=Promise.withResolvers(),sent=[]
 b.call=(op,{events})=>{sent.push([op,...events.map(e=>e.type)]);return sent.length===1?promise:Promise.resolve()}
 const queue=(...types)=>b.frame('desktop',true,types.map(type=>({type})))
 queue('move')
 const drain=async()=>{resolve();for(let i=0;i<3;i++)await new Promise(setImmediate)}
 return {b,sent,queue,drain}
}
for(const pointer of ['click','up'])for(const nav of ['forward','back'])for(const order of [[pointer,nav],[nav,pointer]]){
 test('a queued '+order.join(' then ')+' sends only the pointer action, once',async t=>{
  const {b,sent,queue,drain}=busyBridge(t)
  for(const type of order)queue(type)
  assert.deepEqual(sent,[['frame','move']])
  await drain()
  assert.deepEqual(sent,[['frame','move'],['frame',pointer]])
  assert.deepEqual([b.pending,b.waiting,b.busy],[[],false,false])
 })
}
for(const nav of ['forward','back']){
 test('a '+nav+' queued alone is sent once',async t=>{
  const {b,sent,queue,drain}=busyBridge(t)
  queue(nav)
  await drain()
  assert.deepEqual(sent,[['frame','move'],['frame',nav]])
  assert.deepEqual([b.pending,b.waiting,b.busy],[[],false,false])
 })
}
