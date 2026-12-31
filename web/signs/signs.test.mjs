import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SignController, ACTIONS, DEFAULTS} from './index.mjs';
import {runExample, EXPECTED_ACTIONS} from './example.mjs';

// Synthetic wrist, knuckles and fingertips in palm-size units. No camera needed.
function fixture(pose, {left=false, scale=0.11, cx=0.5, cy=0.55, aspect=16/9, legacy=false} = {}) {
  const points = [
    [0,0], [-0.35,-0.2], [-0.60,-0.45], [-0.8,-0.65], [-0.95,-0.85],
    [-0.32,-0.95], [-0.38,-1.35], [-0.40,-1.6], [-0.44,-1.86],
    [0,-1], [0,-1.45], [0,-1.71], [0,-1.98],
    [0.27,-0.94], [0.29,-1.30], [0.32,-1.55], [0.34,-1.82],
    [0.5,-0.81], [0.58,-1.12], [0.63,-1.32], [0.67,-1.47]
  ];
  function fold(i) {
    const [x, y] = points[i];
    points[i+1] = [x,y-0.25];
    points[i+2] = [x*0.88,y+0.11];
    points[i+3] = [x*0.82,y+0.34];
  }
  if(pose !== 'palm') {
    fold(13);
    if(pose !== 'horns') fold(17);
    if(pose !== 'victory') fold(9);
    if(!['point','horns','victory'].includes(pose)) {
      fold(5);
      points[3] = [-0.45,-0.60];
      points[4] = [-0.11,-0.71];
    }
  }
  if (pose === 'thumbUp' || pose === 'thumbDown') {
    points[2] = [-0.65,-0.70];
    points[3] = [-0.74,-1.24];
    points[4] = [-0.81,-1.85];
  } else if (pose === 'side') {
    points[3] = [-0.91,-0.40];
    points[4] = [-1.24,-0.42];
  }
  const obj = points.map(([x,y]) => ({
    x:cx + (left ? -x : x) * scale / aspect,
    y:cy + (pose === 'thumbDown' ? -1 : 1)*(y+0.74)*scale, z:0
  }));
  return legacy ? {
    lm:obj.map(p => [p.x,p.y,p.z]), score:0.96, handed:left ? 'Left' : 'Right'
  } : obj;
}

function rig(options = {}, dt = 50, custom = {}) {
  const c = new SignController({custom});
  const events = [];
  let t = 0;
  function feed(source, n=1, override={}) {
    let result;
    for (let i=0; i<n; i++) {
      const hands = typeof source === 'string' ? [fixture(source, {...options,...override})] : source;
      result = c.update(hands,t,options.aspect ?? 16/9);
      assert.ok(result.progress >= 0 && result.progress <= 1);
      if(result.action) events.push(result.action);
      t += dt;
    }
    return result;
  }
  const hold = (pose, ms, override) => feed(pose, Math.ceil(ms / dt) + 1, override);
  return {c, feed, hold, events, jump:ms => {t+=ms;}};
}

for (const target of ACTIONS) for (const left of [false,true]) {
  test(target + ' once on ' + (left?'left':'right') + ' hand at different frame rates', () => {
    for (const dt of [16,33,50,90,125]) {
      const {hold, events} = rig({left, legacy:dt===50, aspect:dt===90 ? 0.75 : 16/9},dt);
      assert.equal(hold('palm',900).state, 'armed');
      assert.equal(hold(DEFAULTS[target],600).state, 'release');
      hold(DEFAULTS[target],2000);
      hold('palm',1000);
      hold('fist',1000);
      assert.deepEqual(events,[target]);
    }
  });
}

test('no command before explicit dwell, no accumulated partial holds', () => {
  const {hold, events} = rig();
  for (const pose of Object.values(DEFAULTS)) hold(pose,1200);
  for (let i=0; i<4; i++) {hold('palm',450); hold('thumbUp',400);}
  hold('palm',900);
  for (const pose of Object.values(DEFAULTS)) hold(pose,400);
  hold('side',1100);
  assert.deepEqual(events,[]);
});

for (const time of [NaN, Infinity, -Infinity]) {
  test(`invalid time ${time} cannot bypass release or count toward it`, () => {
    const {c, hold, events} = rig();
    const next = () => {
      hold('palm', 900);
      hold('thumbUp', 600);
    };
    next();
    hold([], 150);
    const result = c.update([], time);
    assert.ok(!result.action);
    hold([], 150);
    next();
    assert.deepEqual(events, ['next']);
    hold([], 250);
    next();
    assert.deepEqual(events, ['next', 'next']);
  });
}

test('an invalid time clears a partial hold and explicit reset still unlocks', () => {
  const {c, hold, events} = rig();
  hold('palm', 500);
  c.update([], NaN);
  hold('palm', 500);
  hold('thumbUp', 600);
  assert.deepEqual(events, []);
  hold('palm', 900);
  hold('thumbUp', 600);
  c.update([], NaN);
  c.reset();
  hold('palm', 900);
  hold('thumbUp', 600);
  assert.deepEqual(events, ['next', 'next']);
});

test('fresh single-hand gate required after release', () => {
  const {hold, events} = rig();
  hold('palm',850);
  hold('thumbUp',550);
  hold([],150);
  hold('palm',1000);
  hold('fist',600);
  hold([],300);
  hold('fist',600);
  assert.deepEqual(events,['next']);
  hold('palm',850);
  hold('fist',550);
  assert.deepEqual(events,['next','zoomOut']);
});

test('recognition closes after four seconds and cannot renew while a palm is held', () => {
  const {hold, events} = rig();
  assert.equal(hold('palm',4900).state,'release');
  hold('palm',1000);
  hold('thumbUp',800);
  assert.deepEqual(events,[]);
});

test('another hand, lost tracking, malformed hand, swap, low confidence, jumps and stale frames cancel', () => {
  for (const fault of ['loss','two','short','NaN','tooSmall','swap','confidence','jump','stalled','late','reset']) {
    const {c, hold, feed, events, jump} = rig({legacy:true});
    hold('palm',900);
    hold('victory',350);
    const h = fixture('victory',{legacy:true});
    if (fault === 'loss') feed([]);
    if (fault === 'two') feed([h,h]);
    if (fault === 'short') feed([h.lm.slice(0,20)]);
    if (fault === 'NaN') { h.lm[2][1]=NaN; feed([h]); }
    if (fault === 'tooSmall') feed('victory',1,{scale:0.008});
    if (fault === 'swap') feed('victory',1,{left:true});
    if (fault === 'confidence') feed([{...h,score:0.2}]);
    if (fault === 'jump') feed('victory',1,{cx:0.81});
    if (fault === 'stalled') jump(600);
    if (fault === 'late') jump(-50);
    if (fault === 'reset') c.reset();
    hold('victory',1000);
    assert.deepEqual(events,[],fault);
  }
});

test('moving hand cannot arm or fire even if individual frames have valid geometry', () => {
  const {feed, hold, events}=rig();
  const move = pose => { for(let i=0; i<32; i++) feed(pose,1,{cx:0.32+0.01*i}); };
  move('palm'); hold('thumbUp',750);
  hold('palm',900); move('victory');
  assert.deepEqual(events,[]);
});

test('personal shape captures locally, works with opposite hand, survives JSON and replaces one binding', () => {
  const {c,hold,events} = rig();
  assert.equal(c.record('next').state,'recording');
  assert.equal(hold('point',1000).state,'saved');
  assert.deepEqual(events,[]);
  const copy = c.custom;
  copy.next.fill(0);
  assert.notDeepEqual(c.custom, copy);
  const loaded = rig({left:true,scale:0.17},40,JSON.parse(JSON.stringify(c.custom)));
  loaded.hold('palm',900);
  loaded.hold('thumbUp',800);
  assert.deepEqual(loaded.events,[]);
  loaded.hold('point',700);
  assert.deepEqual(loaded.events,['next']);
  loaded.c.clear('next');
  loaded.hold('palm',900);
  loaded.hold('point',800);
  loaded.hold('thumbUp',600);
  assert.deepEqual(loaded.events,['next','next']);
});

test('duplicate, reserved and conflicting shapes do not replace saved templates', () => {
  const {c, hold, events} = rig();
  c.record('next');
  assert.equal(hold('point',1000).state,'saved');
  c.record('zoomIn');
  assert.equal(hold('horns',1000).state,'saved');
  const orig = c.custom;
  for (const [pose, error] of [['point','conflict'],['palm','invalid'],['thumbUp','conflict']]) {
    c.record('previous');
    const result = hold(pose,1000);
    assert.equal(result.state,'error');
    assert.equal(result.error,error);
    assert.deepEqual(c.custom,orig);
  }
  assert.deepEqual(events,[]);
  c.clear();
  assert.deepEqual(c.custom,{});
});

test('capture timeout, cancellation, malformed saved profiles and action keys fail safely', () => {
  const {c, hold, events} = rig();
  c.record('zoomOut');
  assert.equal(hold([],12000).error,'timeout');
  c.record('next');
  hold('point',800);
  c.reset();
  hold('point',800);
  assert.deepEqual(c.custom,{});
  assert.throws(()=>c.record('__proto__'),RangeError);
  assert.throws(()=>c.clear('click'),RangeError);
  assert.deepEqual(new SignController({custom:{next:Array(45), zoomIn:'x', mouse:[]}}).custom,{});
  assert.deepEqual(events,[]);
});

test('visual feedback indicates pending action with no early side effects', () => {
  const {hold,events} = rig();
  const first = hold('palm',500);
  assert.equal(first.state,'arming');
  assert.ok(first.progress>0.5 && first.progress<1);
  hold('palm',450);
  const second = hold('victory',400);
  assert.equal(second.state,'holding');
  assert.equal(second.target,'zoomIn');
  assert.equal(second.action,null);
  assert.ok(second.progress>0.6);
  assert.deepEqual(events,[]);
});

test('short geometric jitter should not disarm a deliberate gesture', () => {
  const {feed,events} = rig({},40);
  let phase = 0;
  function send(pose, n) {
    for(let i=0; i<n; i++) {
      phase += 0.4;
      const hand = fixture(pose, {cx:0.5+0.006*Math.sin(phase),scale:0.11+0.003*Math.cos(phase)});
      hand.forEach((p,j) => {
        p.x += 0.001 * Math.sin(phase+j);
        p.y += 0.0015 * Math.cos(phase+j);
        p.z = 0.01 * Math.sin(phase/3+j);
      });
      feed([hand]);
    }
  }
  send('palm',26);
  send('thumbUp',22);
  assert.deepEqual(events,['next']);
});

test('an overlapping person, an invalid palm or a palm held sideways cannot start the gate', () => {
  const {feed,hold,events} = rig();
  const open = fixture('palm');
  const flat = open.map(p=>({x:p.y,y:p.x,z:0}));
  const collapsed = open.map(()=>({x:0.5,y:0.5,z:0}));
  for (const frames of [[open,open],[flat],[collapsed],[null],null,undefined]) {
    feed(frames,28);
    hold('thumbUp',800);
  }
  assert.deepEqual(events,[]);
});

test('recording requires continuous observations and never leaks an action', () => {
  const {c,feed,hold,events} = rig();
  c.record('zoomIn');
  hold('horns',750);
  feed([]);
  hold('horns',750);
  assert.deepEqual(c.custom,{});
  assert.equal(hold('horns',300).state,'saved');
  hold('horns',2500);
  assert.deepEqual(events,[]);
});

test('runnable example emits one action per successful sequence and keeps the counter in step', () => {
  const result = runExample();
  assert.deepEqual(result.actions, EXPECTED_ACTIONS);
  assert.deepEqual(result.actions, ['next', 'next', 'next']);
  assert.equal(result.counter, 3);
  assert.ok(result.transitions.includes('waiting -> arming'));
  assert.ok(result.transitions.includes('arming -> armed'));
  assert.ok(result.lines.includes('action: next -> counter=1'));
  assert.ok(result.lines.includes('second hand during hold: counter=1'));
  assert.ok(result.lines.includes('actions: next, next, next'));
  assert.ok(result.lines.includes('counter: 3'));
});

test('familiar tuple arrays without depth and flattened low-quality inputs behave predictably', () => {
  const {feed,events} = rig();
  for(const pose of ['palm','thumbDown']){
    const tuples=fixture(pose).map(({x,y})=>[x,y]);
    feed([tuples],24);
  }
  assert.deepEqual(events,['previous']);
  for(const data of [[],Array(21),[null],[[NaN,0]],Array(21).fill([0,0,0])]){
    const c=new SignController();
    assert.equal(c.update([data],0,16/9).state,'idle');
  }
});
