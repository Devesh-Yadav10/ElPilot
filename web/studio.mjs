// Local 3D practice scene. This module has no access to the OS input bridge.
import {localize as uiText,translateControls,percentage} from './classic-language.mjs'
import {ActivationGate,PalmSwitch} from './activation.mjs'
import {inspectHand} from './gestures.mjs'
const {sin,cos,hypot,PI}=Math, tau=2*PI
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const wrap=a=>Math.atan2(sin(a),cos(a))
const initial=()=>({yaw:.32,pitch:.58,roll:-.33,zoom:1,spread:0})
const defaultHint='Kamerayı açarsan ellerinle de deneyebilirsin.'
const hint='Tek elle döndürmek için önce işaret et.'
const modeText=['Hareket bekleniyor','Döndürme','Ölçek ve açı']

// A closed hand entering the frame during speech cannot acquire the 3D object.
// A single-hand acquisition expires quickly and cannot cross a two-hand grip.
export class StudioGuard{
  constructor(){this.reset()}
  reset(){this.prev=null;this.since=null;this.ready=-Infinity;this.active=false}
  update(hands,t,aspect,opts={}){
    if(hands.length!==1||!Number.isFinite(t)){this.reset();return false}
    const h=hands[0],a=inspectHand(h,aspect)
    if(!a||!Number.isFinite(h.score)||h.score<.55){this.reset();return false}
    const old=this.prev
    if(old&&(t<=old.t||t-old.t>150||old.side!==a.side||
      Math.hypot((old.x-a.palmX)*aspect,old.y-a.palmY)>Math.max(.10,a.size*1.2)))this.reset()
    this.prev={x:a.palmX,y:a.palmY,t,side:a.side}
    const allowed=pose=>opts.intent==null||opts.intent===pose
    const limit=Number.isFinite(opts.limit)?clamp(opts.limit,.20,.32):.32
    if(a.aim&&a.gap>.46&&a.middleGap>.42&&allowed('point')){
      this.active=false
      if(this.since==null)this.since=t
      if(t-this.since>=160)this.ready=t
      return false
    }
    this.since=null
    const closed=a.leftShape&&!a.open&&!a.v&&a.gap<=limit+(this.active?.055:0)&&
      a.middleGap>.37&&a.middleGap-a.gap>=.12&&allowed('pinch')
    if(!this.active&&t-this.ready>480)return false
    if(closed){this.active=true;return true}
    if(this.active||a.tilt||a.v||a.open||a.folded||opts.intent==='idle')this.reset()
    return false
  }
}

// Depth-independent angular control. Two points also define the scale and roll.
// Each change of contact count or reacquisition starts a new reference frame.
export class Grip {
  constructor(){this.reset()}
  reset(){this.pose=initial();this.last=null;this.n=0;this.since=0;this.at=-Infinity}
  drop(){this.n=0;this.last=null;this.since=0}
  key(event){
    if(event.ctrlKey||event.metaKey||event.altKey)return false
    const pose=this.pose,step=PI/18
    switch(event.key){
      case 'ArrowLeft':pose.yaw-=step;break
      case 'ArrowRight':pose.yaw+=step;break
      case 'ArrowUp':pose.pitch-=step;break
      case 'ArrowDown':pose.pitch+=step;break
      case 'q':case 'Q':pose.roll-=step;break
      case 'e':case 'E':pose.roll+=step;break
      case '+':case '=':pose.zoom=clamp(pose.zoom*1.1,.46,2.35);break
      case '-':pose.zoom=clamp(pose.zoom/1.1,.46,2.35);break
      default:return false
    }
    this.drop()
    return true
  }
  step(points,t,aspect=1,instant=false){
    if(t-this.at>310||t<this.at)this.drop()
    this.at=t
    const n=points.length
    if(n<1||n>2||!points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))){this.drop();return 0}
    if(this.n!==n){this.drop();this.n=n;this.since=t}
    if(!instant&&t-this.since<72)return 0
    const a=points[0],b=points[1],prev=this.last
    const next={x:a.x,y:a.y}
    if(n===2){
      const dx=(b.x-a.x)*aspect,dy=b.y-a.y
      next.dist=hypot(dx,dy);next.angle=Math.atan2(dy,dx)
      if(next.dist<.095){this.drop();return 0}
    }
    this.last=next
    if(!prev)return n
    const target=this.pose
    if(n===1){
      const dx=(next.x-prev.x)*aspect,dy=next.y-prev.y
      if(!instant&&hypot(dx,dy)>.23){this.drop();return 0}
      target.yaw+=dx*4.7
      target.pitch+=dy*4.7
    } else {
      // Axis direction is equivalent modulo pi. A handedness flip must not
      // spontaneously turn the object upside down.
      const da=wrap(2*(next.angle-prev.angle))/2
      const ratio=next.dist/prev.dist
      if(!instant&&(Math.abs(da)>.74||ratio<.58||ratio>1.72)){this.drop();return 0}
      target.roll+=da
      target.zoom=clamp(target.zoom*ratio,.46,2.35)
    }
    return n
  }
}
function rot(x,y,z){
  const c=cos(x),s=sin(x),d=cos(y),e=sin(y),f=cos(z),g=sin(z)
  return ([i,j,k])=>{
    const a=i*d+k*e,b=k*d-i*e,v=j*c-b*s
    return [a*f-v*g,v*f+a*g,b*c+j*s]
  }
}
const silver=[142,172,178],gun=[50,83,91],dark=[26,58,69],brass=[240,178,76],ceramic=[181,201,190]
const cyan='#74fff4',lime='#d5fd8f'
// Construct indexed, bevelled cylindrical wedges, with independent coloured
// edge strips, machined brass sectors and radial alignment tabs.
function mechanism(){
  const meshes=[]
  function ring(radius,tilt,spin,slope,lift,count,base,glow){
    const turn=rot(tilt,spin,slope),vertices=[],faces=[]
    function point(a,r,y){
      vertices.push(turn([r*cos(a),y,r*sin(a)]));return vertices.length-1
    }
    function wedge(a,b,outline,colors){
      const u=outline.map(([r,y])=>point(a,r,y)),v=outline.map(([r,y])=>point(b,r,y))
      function face(index,color){
        const [p,q,s]=index.map(i=>vertices[i])
        const [i,j,k]=q.map((v,n)=>v-p[n]),[x,y,z]=s.map((v,n)=>v-p[n])
        const normal=[j*z-k*y,k*x-i*z,i*y-j*x]
        const length=hypot(...normal)
        if(length>1e-7)faces.push({index,color,normal:normal.map(v=>v/length)})
      }
      for(let i=0;i<outline.length;i++){
        const j=(i+1)%outline.length
        face([u[i],v[i],v[j],u[j]],colors[i]||gun)
      }
      face(u,dark);face(v.slice().reverse(),dark)
    }
    const r=radius,w=r>.9?.105:.079,h=r>.9?.067:.052
    // Faces are wound from the inner rim across the upper surface.
    for(let i=0;i<count;i++){
      const start=tau*i/count,end=tau*(i+1)/count,mid=(start+end)*.5
      const panel=i%6===1?brass:i%3===0?ceramic:base
      const outline=[[r-w,-h+.012],[r-w+.012,-h],[r-.012,-h],[r,-h+.012],[r,h-.012],[r-.012,h],[r-w+.012,h],[r-w,h-.012]]
      const mats=[silver,panel,ceramic,r<.7?brass:gun,silver,panel,gun,dark]
      for(let k=0;k<2;k++)wedge(k?mid:start+.006,k?end-.006:mid,outline,mats)
      // Seam on the outer cylinder
      const stripe=i%6===1?lime:glow
      wedge(start+.014,end-.014,[[r+.001,-.012],[r+.006,-.012],[r+.006,.012],[r+.001,.012]],[dark,i%3===2?dark:stripe,gun,dark])
      const tick=i%3===0?.015:.007
      wedge(mid-tick,mid+tick,[[r-w*.75,-h-.006],[r-w*.26,-h-.006],[r-w*.26,-h],[r-w*.75,-h]],[i%3===0?stripe:dark,dark,dark,dark])
    }
    meshes.push({vertices,faces,lift})
  }
  ring(1.04,0,0,0,.67,36,silver,cyan)
  ring(.828,1.28,.28,.96,0,30,[126,155,156],lime)
  ring(.614,-.82,0,-1.04,-.67,24,brass,cyan)
  return meshes
}
function paintObject(ctx,meshes,pose,size,spread){
  const rotate=rot(pose.pitch,pose.yaw,pose.roll)
  const visible=[]
  for(const mesh of meshes){
    const points=mesh.vertices.map(([x,y,z])=>{
      const [a,b,c]=rotate([x,y+mesh.lift*spread,z])
      const s=size*5.6/(5.6-c)
      return [a*s,b*s,c]
    })
    for(const face of mesh.faces){
      const [nx,ny,nz]=rotate(face.normal),first=points[face.index[0]]
      // Normals point into the solid for this clockwise profile.
      const dir=nz-(first[0]*nx+first[1]*ny)/(5.6*size)
      if(dir>=0)continue
      const poly=face.index.map(i=>points[i])
      const z=poly.reduce((n,p)=>n+p[2],0)/poly.length
      let color=face.color
      if(typeof color!=='string'){
        const fresnel=(1-Math.abs(nz))**3
        const key=Math.max(0,nx*.39+ny*.73-nz*.55)
        const rim=Math.max(0,-nx*.75-ny*.47-nz*.45)
        const highlight=147*Math.max(0,nx*.25+ny*.43-nz*.868)**26
        const scale=(.39+.70*key+.22*rim)*(1+.19*z)
        const glow=(rim**5+.65*fresnel)*52
        color='rgb('+Math.round(color[0]*scale+highlight)+','+Math.round(color[1]*scale+highlight+glow)+','+Math.round(color[2]*scale+highlight+glow)+')'
      }
      visible.push({poly,z,color})
    }
  }
  visible.push({z:0})
  visible.sort((a,b)=>a.z-b.z)
  ctx.lineJoin='round';ctx.lineWidth=.65
  for(const {poly,color} of visible){
    if(!poly){core(ctx,size);continue}
    ctx.beginPath();ctx.moveTo(poly[0][0],poly[0][1])
    for(let i=1;i<poly.length;i++)ctx.lineTo(poly[i][0],poly[i][1])
    ctx.closePath()
    ctx.fillStyle=ctx.strokeStyle=color;ctx.fill();ctx.stroke()
  }
}
function core(ctx,r){
  const R=r*.35
  const halo=ctx.createRadialGradient(0,0,R*.4,0,0,R*2.3)
  halo.addColorStop(0,'#3cffdf98');halo.addColorStop(1,'#20eddd00')
  ctx.fillStyle=halo;ctx.fillRect(-R*2.4,-R*2.4,R*4.8,R*4.8)
  const light=ctx.createRadialGradient(-.36*R,-.41*R,.04*R,0,0,R)
  for(const [t,c] of [[0,'#ffffff'],[.16,'#caffe8'],[.4,'#50ebcd'],[.72,'#087682'],[.9,'#043948'],[1,'#5aebed']])light.addColorStop(t,c)
  ctx.beginPath();ctx.arc(0,0,R,0,tau);ctx.fillStyle=light;ctx.fill()
  ctx.strokeStyle='#cafffbab';ctx.lineWidth=1.1;ctx.stroke()
  ctx.save();ctx.clip();ctx.rotate(-.43)
  for(let i=-4;i<=4;i++){
    const a=i/5
    ctx.beginPath();ctx.ellipse(0,R*a*.98,R*Math.sqrt(1-a*a),R*.19*Math.sqrt(1-a*a),0,0,PI)
    ctx.strokeStyle='#c0fbff52';ctx.lineWidth=.8;ctx.stroke()
  }
  ctx.restore()
}
function scene(ctx,meshes,pose,w,h){
  ctx.clearRect(0,0,w,h);ctx.save();ctx.translate(w/2,h/2)
  const r=Math.min(w,h)*.416
  ctx.strokeStyle='#73b2ae36';ctx.lineWidth=1
  ctx.beginPath();ctx.arc(0,0,r*1.09,0,tau);ctx.stroke()
  for(let i=0;i<120;i++){
    const a=i*tau/120,b=i%10===0?1.065:1.082
    ctx.beginPath();ctx.moveTo(r*cos(a)*b,r*sin(a)*b);ctx.lineTo(r*cos(a)*1.10,r*sin(a)*1.10)
    ctx.strokeStyle=i%10===0?'#73d3b6ac':'#73b2ae68';ctx.stroke()
  }
  paintObject(ctx,meshes,pose,r*pose.zoom/(1+.36*pose.spread),pose.spread)
  ctx.restore()
}

// Moves the view toward the pose, or puts it there at once. Returns true while there is more to draw.
export function follow(view,pose,dt,still=false){
  let more=false
  for(const key of Object.keys(view)){
    const d=pose[key]-view[key]
    if(!still&&Math.abs(d)>.001){
      view[key]+=d*(1-Math.exp(-dt/(key==='spread'?160:42)))
      more=true
    }else view[key]=pose[key]
  }
  return more
}

export function createStudio(dialog,camera={}){
  const power=new PalmSwitch()
  let softPause=false
  const grip=new Grip(),parts=mechanism(),activation=new ActivationGate()
  let paused=false
  dialog.setAttribute('aria-labelledby','gyro-title')
  dialog.innerHTML=`
    <div class="gyro-top">
      <div><h2 id="gyro-title">3B Stüdyo</h2><p>Jiroskop provası · Windows’a komut gitmez. F8 el kontrolünü durdurur.</p></div>
      <button type="button" data-quit aria-label="Atölyeyi kapat">×</button>
    </div>
    <div class="gyro-stage">
      <canvas tabindex="0" aria-label="Etkileşimli jiroskop" aria-describedby="gyro-keys"></canvas>
      <div class="gyro-info"><span data-state></span><span id="studioTech"></span><span data-zoom></span></div>
      <div class="gyro-points"><i></i><i></i></div>
      <div class="gyro-bottom"><span data-note></span></div>
    </div>
    <div class="gyro-guide">
      <div><b>Tek elle döndür</b><p>Önce işaret et. Ardından kıstır, elini kaydır ve bırak.</p></div>
      <div><b>İki elle büyüt ve çevir</b><p>İki elinle de kıstır. Ellerini ayırıp yaklaştır veya direksiyon gibi çevir.</p></div>
    </div>
    <div class="gyro-tools">
      <span id="gyro-keys">Fareyle sürükle, tekerlekle yakınlaştır. Klavye: oklarla döndür, Q/E ile çevir, +/− ile yakınlaştır veya uzaklaştır.</span>
      <button type="button" data-camera>Kamerayı aç</button>
      <button type="button" data-resume hidden>Sürdür</button>
      <button type="button" data-parts aria-pressed="false">Parçaları ayır</button>
      <button type="button" data-reset>Sıfırla</button>
    </div>`
  translateControls(dialog)
  const $=q=>dialog.querySelector(q)
  const canvas=$('canvas'),ctx=canvas.getContext('2d',{alpha:true})
  const cursors=Array.from(dialog.querySelectorAll('.gyro-points i'))
  const pointers=new Map(),guard=new StudioGuard()
  const view=initial()
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  let raf=0,staleTimer=0,last=0,dirty=true,suppressedUntil=0,seen=false,holding=0
  function resize(){
    const scale=Math.min(1.6,devicePixelRatio||1)
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!dialog.open||!w||!h)return
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
    ctx.setTransform(scale,0,0,scale,0,0)
    dirty=true;animate()
  }
  function animate(){if(dialog.open&&!raf)raf=requestAnimationFrame(update)}
  function update(t){
    raf=0
    if(!dialog.open)return
    const dt=clamp(t-last,1,75)
    const still=motion?.matches===true
    if(!dirty&&!still&&dt<24){animate();return}
    last=t
    const more=follow(view,grip.pose,dt,still)
    dirty=false
    scene(ctx,parts,view,canvas.clientWidth,canvas.clientHeight)
    const val=percentage(Math.round(view.zoom*100))
    if($('[data-zoom]').textContent!==val)$('[data-zoom]').textContent=val
    if(more)animate()
  }
  function status(n,text){
    const el=$('[data-state]')
    el.textContent=uiText(modeText[n]);el.classList.toggle('on',n>0)
    $('[data-note]').textContent=uiText(text)
  }
  function release(){
    grip.drop();guard.reset();holding=0
    for(const cursor of cursors)cursor.hidden=true
    status(0,paused?'El kontrolü durdu.':!seen?defaultHint:activation.active?hint:'Elini göster. Takip kendiliğinden başlar.')
  }
  function pause(){
    if(!dialog.open||!seen)return
    clearTimeout(staleTimer)
    paused=true;softPause=false;power.reset();activation.reset();release()
    $('[data-resume]').hidden=false
    status(0,'El kontrolü durdu.')
  }
  $('[data-camera]').onclick=()=>{
    if(camera.on?.())camera.off()
    else{camera.start?.();$('[data-camera]').textContent=uiText('Kamerayı kapat')}
  }
  $('[data-resume]').onclick=()=>{
    paused=false;softPause=false;power.reset();activation.reset();release()
    $('[data-resume]').hidden=true
    status(0,'Elini göster. Takip kendiliğinden başlar.')
  }
  function separate(open){
    grip.pose.spread=open?1:0
    $('[data-parts]').textContent=uiText(open?'Birleştir':'Parçaları ayır')
    $('[data-parts]').setAttribute('aria-pressed',String(open))
    animate()
  }
  function reset(){
    grip.reset();pointers.clear();release();separate(false)
  }
  function frame(hands,t,aspect,options={}){
    if(!dialog.open||(paused&&!softPause)||pointers.size||performance.now()<suppressedUntil)return
    seen=true;$('#studioTech').hidden=false
    const sw=power.update(hands,t,aspect)
    if(sw.action==='off'){camera.off?.();return}
    if(sw.action==='toggle'){
      paused=!paused;softPause=paused;activation.reset();release()
      $('[data-resume]').hidden=!paused
    }
    if(paused||sw.latched||sw.elapsed>=250){
      clearTimeout(staleTimer);release()
      status(0,sw.zone==='off'?'Kamera kapanacak':sw.latched?'Avucunu indir':paused?'Beklemede · Sürdürmek için avucunu ortada tut.':'Bekletmek için tut.')
      return
    }
    clearTimeout(staleTimer);staleTimer=setTimeout(()=>{activation.reset();release();status(0,'Elini tekrar göster.')},390)
    const check=activation.update(hands,t,aspect,options.hand,true)
    if(!check.active||check.justActivated){
      if(holding||guard.prev||check.lost)release()
      if(!check.active){
        for(const cursor of cursors)cursor.hidden=true
        status(0,check.pose)
        $('[data-state]').textContent=uiText('El bekleniyor')
      }else status(0,hint)
      return
    }
    const found=hands.map(h=>h.score<.52?null:inspectHand(h,aspect)).filter(Boolean)
    const single=guard.update(hands,t,aspect,options)
    const points=[]
    for(let i=0;i<2;i++){
      const h=found[i],cursor=cursors[i]
      cursor.hidden=!h
      if(!h)continue
      const pinch=hands.length===1?single:h.gap<(holding ? .48 : .35)&&!h.folded&&!h.tilt&&h.middleGap>.36
      cursor.style.left=(100*clamp(h.x,.02,.98))+'%'
      cursor.style.top=(100*clamp(h.y,.03,.97))+'%'
      cursor.classList.toggle('on',pinch)
      if(pinch)points.push({x:h.palmX,y:h.palmY})
    }
    if(hands.length>1&&points.length!==2)points.length=0
    holding=points.length
    const n=grip.step(points,t,aspect)
    status(n,n===2?'Ayır, yaklaştır veya çevir.':n===1?'Elini kaydır. Bırakmak için parmaklarını aç.':!found.length?'Elinin tamamını kameraya göster.':hands.length>1?'İki elinle kıstır.':t-guard.ready<=480?'Şimdi kıstır ve kaydır.':hint)
    if(n)animate()
  }
  function pointer(e){
    const box=canvas.getBoundingClientRect()
    pointers.set(e.pointerId,{x:(e.clientX-box.left)/box.width,y:(e.clientY-box.top)/box.height})
    const n=grip.step([...pointers.values()],performance.now(),box.width/box.height,true)
    status(n,n===2?'Yakınlaştır veya döndür.':'Sürüklemeyi bırakınca model sabit kalır.')
    animate()
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||pointers.size>=2)return
    clearTimeout(staleTimer);release()
    canvas.setPointerCapture(e.pointerId);pointer(e)
  }
  canvas.onpointermove=e=>{if(pointers.has(e.pointerId))pointer(e)}
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>{
    if(!pointers.delete(e.pointerId))return
    release();suppressedUntil=performance.now()+250
  }
  canvas.addEventListener('keydown',e=>{
    if(document.activeElement!==canvas||pointers.size||!grip.key(e))return
    e.preventDefault();e.stopPropagation()
    clearTimeout(staleTimer);suppressedUntil=performance.now()+300
    release();animate()
  })
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    if(pointers.size)return
    grip.pose.zoom=clamp(grip.pose.zoom*Math.exp(-clamp(e.deltaY*(e.deltaMode?26:1),-200,200)*.0012),.46,2.35)
    suppressedUntil=performance.now()+300;release();animate()
  },{passive:false})
  $('[data-reset]').onclick=reset
  $('[data-parts]').onclick=()=>separate(!grip.pose.spread)
  const observer=new ResizeObserver(resize)
  function cleanup(){
    cancelAnimationFrame(raf);raf=0;clearTimeout(staleTimer)
    observer.disconnect();pointers.clear();grip.drop();guard.reset();holding=0
  }
  function close(){if(dialog.open)dialog.close();cleanup()}
  $('[data-quit]').onclick=close
  dialog.addEventListener('close',()=>{if(!dialog.open)cleanup()})
  function open(cameraOn=false){
    seen=cameraOn;suppressedUntil=0;activation.reset();paused=false;softPause=false;power.reset()
    $('[data-camera]').textContent=uiText(cameraOn?'Kamerayı kapat':'Kamerayı aç')
    $('[data-resume]').hidden=true
    $('#studioTech').hidden=!cameraOn
    if(!dialog.open)dialog.showModal()
    Object.assign(view,initial());reset();observer.observe(canvas);resize()
  }
  return {open,close,frame,pause}
}
