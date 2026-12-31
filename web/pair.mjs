// Two different, spatially separated hands must hold the same command.
// Times in ms. Nothing is sent by this module; caller explicitly arms Windows.
import {inspectHand} from './gestures.mjs'
const aim={taskview:'Görev görünümü',maximize:'Büyüt / geri yükle',minimize:'Simge durumuna küçült',zoom:'Yakınlaştırma'}
const blank=(pose,progress=0,events=[],tracking=false)=>({x:.5,y:.5,visible:false,pose,progress,events,tracking})
export class PairEngine {
 constructor(){this.reset()}
 reset(){this.last=-Infinity;this.neutral=null;this.latched=false;this.act=null;this.safeAfter=-Infinity;this.lastShortcut=-Infinity}
 update(hands,t,aspect=16/9,limit=.32){
  const invalid=()=>{this.act=null;this.neutral=null;return blank('İki elini ayrı ve net göster')}
  if(!Number.isFinite(t))return invalid()
  const gap=t-this.last;this.last=t
  if(gap>235||gap<=0)this.act=null
  if(hands.length!==2){
   this.act=null
   if(this.neutral==null)this.neutral=t
   if(t-this.neutral>=450)this.latched=false
   return t<this.safeAfter?blank('Tek el bekleniyor'):null
  }
  this.safeAfter=t+375
  const pair=hands.map(h=>inspectHand(h,aspect))
  if(!pair.every((a,i)=>a&&a.size>.037&&hands[i].score>=.63&&a.side!=='any')||pair[0].side===pair[1].side)return invalid()
  const [a,b]=pair.sort((x,y)=>x.palmX-y.palmX)
  const dist=Math.hypot((b.palmX-a.palmX)*aspect,b.palmY-a.palmY)
  const size=Math.max(a.size,b.size)
  if(dist<Math.max(.15,1.32*size)||b.palmX-a.palmX<.10||size>2.1*Math.min(a.size,b.size))return invalid()
  const pinched=q=>q.leftShape&&q.gap<=limit+(this.act?.id==='zoom'?.075:0)&&q.middleGap>limit+.06
  const fist=q=>q.folded&&!q.tilt&&!q.open&&!q.v
  const command=q=>q.tilt>0?'maximize':q.tilt<0?'minimize':q.v&&q.gap>.5&&q.middleGap>.5?'taskview':''
  const id=pinched(a)&&pinched(b)?'zoom':fist(a)?command(b):fist(b)?command(a):''
  if(!id){
   this.act=null
   if(this.neutral==null)this.neutral=t
   if(t-this.neutral>=450)this.latched=false
   return blank('İki el hazır',0,[],true)
  }
  this.neutral=null
  if(this.latched)return blank('Tekrar için ellerini gevşet',1,[],true)
  const prior=this.act
  if(!prior||prior.id!==id||prior.side!==a.side||Math.abs(dist-prior.d)>.27*prior.d||
     (id!=='zoom'&&[a,b].some((q,i)=>Math.hypot((q.palmX-prior.start[i].palmX)*aspect,q.palmY-prior.start[i].palmY)>.56*size))){
   this.act={id,start:[a,b],side:a.side,since:t,n:1,d:dist,base:null,zoomTime:-Infinity}
   return blank(aim[id]+' · Sabit tut',0,[],true)
  }
  prior.n++;prior.d=dist
  const zoom=id==='zoom',progress=Math.min(1,(t-prior.since)/(zoom?230:720))
  if(progress<1||prior.n<(zoom?4:7))return blank(aim[id]+' · Sabit tut',progress,[],true)
  if(!zoom){
   if(t-this.lastShortcut<1150)return blank('Bir an bekle',0,[],true)
   this.lastShortcut=t;this.latched=true
   return blank(aim[id],1,[{type:id}],true)
  }
  if(!prior.base)prior.base=dist
  const ratio=dist/prior.base
  if((ratio>=1.14||ratio<=1/1.14)&&t-prior.zoomTime>=165){
   prior.zoomTime=t;prior.base=dist
   return blank(ratio>1?'Yakınlaştır':'Uzaklaştır',1,[{type:'zoom',delta:ratio>1?1:-1}],true)
  }
  return blank('Elleri ayır / yaklaştır',1,[],true)
 }
}
