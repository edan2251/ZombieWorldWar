import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,occupantMap,mageReach,resolveTurn,isZombie,isHorde,validOrder,validMageSupport,adjacent,OPENINGS,humanOrders,zombieHeld} from '../campaign-rules.mjs';
import {restoreSave} from '../campaign-save.mjs';
import {visiblePlan,OPEN,BLIND,repeatable} from '../campaign-intel.mjs';
import {mageFate} from '../campaign-signals.mjs';
import {lastStand,siege,w,move,help,muster} from './final-front.mjs';

const revive=(state,draft={},mageTo=null)=>restoreSave(w,JSON.stringify({state,draft,mageTo,orderVisibility:BLIND}));
const has=(r,type,at)=>r.events.some(e=>e.type===type&&(!at||e.at===at));
const at=(s,n)=>occupantMap(s)[n];
function turn(s,d={},to=null){
  const a=visiblePlan(w,s,d,OPEN),b=visiblePlan(w,s,d,BLIND);
  if(to)assert.ok(mageReach(w,s).has(to),to);
  for(const [id,o] of Object.entries(d))assert.ok(id==='mage'?validMageSupport(w,s,o):validOrder(w,s,s.units[id],o));
  assert.deepEqual(b.ours,a.ours);assert.equal(b.forecast,null);assert.deepEqual(b.humans,{});
  const hidden=revive(s,d,to);assert.ok(hidden);
  const r=resolveTurn(w,s,d,to);
  assert.deepEqual(r,resolveTurn(w,hidden.state,hidden.draft,hidden.mageTo));
  assert.equal(Boolean(mageFate(s,a.forecast,to,!!d.mage,w).danger),r.state.ending==='caught');
  return r;
}

test('All 289 districts have a connected route. No island with zero land neighbours has a garrison',()=>{
  const s=createCampaign(w),isolated=Object.keys(w.regions).filter(n=>!w.regions[n].land.length);
  assert.equal(isolated.length,14);
  for(const n of isolated){assert.ok(!at(s,n));assert.ok(w.regions[n].coast.length);}
  for(const u of Object.values(s.units))if(!isZombie(u)&&w.regions[u.at]){
    const v=w.regions[u.at].land[0];
    assert.ok(v&&w.regions[v].land.includes(u.at));
    const attack={id:'assault',kind:'horde',at:v,home:s.origin};
    const lead={...s,mage:v,units:{...s.units,assault:attack}};
    assert.ok(validOrder(w,lead,attack,move(u.at)));
    assert.ok(validMageSupport(w,lead,help('assault',u.at)));
  }
  for(const o of OPENINGS){
    const costs=new Map([[o.id,0]]),queue=[o.id];
    for(const n of queue)for(const next of adjacent(w,n)){
      const count=costs.get(n)+Number(!!w.seas[next]);
      if(count<(costs.get(next)??Infinity)){costs.set(next,count);queue.push(next);}
    }
    assert.equal(costs.size,289+65);
    const max=Math.max(...Object.keys(w.regions).map(n=>costs.get(n)));
    assert.equal(max,o.id==='USA3'?4:3);
  }
});
for(const difficulty of ['normal','hard']){
  test(difficulty+' • all 120 final opponents capitulate separately, using orders and actual defenders',()=>{
    let wins=0;
    for(const home in w.countries){
      const s=lastStand(home,difficulty);
      assert.equal(Object.keys(s.conquered).length,119);
      const final=siege(s,home);
      assert.equal(final.ending,'won',home);
      assert.equal(Object.keys(final.conquered).length,120);
      assert.equal(final.history[0].events.filter(e=>e.type==='won').length,1);
      assert.ok(zombieHeld(final,w.countries[home].seat));
      assert.ok(!Object.values(final.units).some(u=>u.kind==='army'&&u.home===home));
      assert.equal(revive(final).state.ending,'won');
      assert.deepEqual(resolveTurn(w,final).state,final);
      wins++;
    }
    assert.equal(wins,120);
  });
  for(const landFirst of [true,false])test(difficulty+' • Kingston and Belize required in either order, landing first '+landFirst,()=>{
    const s=lastStand('BWI',difficulty);
    assert.equal(w.countries.BWI.seat,'BWI0');assert.equal(at(s,'BWI3').kind,'army');
    const ship=at(s,'COL1').id,lead=at(s,'GTM0').id,helper=at(s,'MEX2').id;
    const land={[ship]:move('BWI0')},fight={[lead]:move('BWI3'),[helper]:help(lead,'BWI3')};
    assert.ok(!validMageSupport(w,{...s,mage:'COL1'},help(ship,'BWI0')));
    const r=turn(s,landFirst?land:fight);
    assert.ok(!r.state.ending&&!r.state.conquered.BWI);
    const win=turn(r.state,landFirst?fight:land);
    assert.equal(win.state.ending,'won');assert.ok(has(win,'won'));
    assert.ok([r,win].some(k=>has(k,'disband','BWI3')));
    assert.ok([r,win].some(k=>has(k,'cross','BWI0')));
  });
  test(difficulty+' • Honolulu can be reached by drawing the US navy toward a second front',()=>{
    let s=createCampaign(w,'USA3',difficulty);
    s.units=Object.fromEntries(Object.entries(s.units).filter(([,u])=>u.home==='USA'));
    for(const id in s.owners)if(!at(s,id))s.owners[id]='USA3';
    for(const id in w.countries)if(id!=='USA')s.conquered[id]=true;
    for(const id of ['USA6','MEX1','MEX2','MEX0'])muster(s,id);
    s.mage='MEX1';s.graves={};
    for(const [from,to] of [['USA6','SEA53'],['MEX1','SEA57'],['MEX2','SEA56'],['MEX0','USA8']]){
      s=turn(s,{[at(s,from).id]:move(to)}).state;
      assert.ok(isZombie(at(s,to)));
    }
    assert.equal(at(s,'USA8').kind,'horde');
  });
  test(difficulty+' • initial Gulf bridge falls. No free mage travel, Monterrey still recovers',()=>{
    const initial=createCampaign(w,'USA3',difficulty),h=at(initial,'USA3').id;
    const s=turn(initial,{[h]:move('SEA16')}).state;
    assert.equal(at(s,'SEA16').kind,'bridge');assert.deepEqual(revive(s,{},'BWI1').state,s);
    const failed=turn(s,{},'BWI1');
    assert.equal(failed.state.mage,'USA3');assert.ok(has(failed,'bridge-lost','SEA16')&&has(failed,'stranded','BWI1'));
    assert.ok(!has(failed,'mage')&&!has(failed,'awake'));
    const recovery=turn(failed.state,{},'MEX1');
    assert.ok(has(recovery,'awake','MEX1'));assert.equal(recovery.state.ending,null);
  });
  test(difficulty+' • 6 starts: wait or expand, and recover from loss of first horde',()=>{
    for(const o of OPENINGS){
      const start=createCampaign(w,o.id,difficulty);
      const id=at(start,o.id).id;
      const other=w.regions[o.id].land.find(n=>!at(start,n)&&n!==o.rite);
      assert.ok(other);
      for(const d of [{},{[id]:move(other)}]){
        const res=turn(start,d,o.rite);
        assert.equal(res.state.ending,null);assert.ok(has(res,'awake'));
        assert.equal(Object.values(res.state.units).filter(isHorde).length,2);
      }
      delete start.units[id];
      const backup=turn(start,{},o.rite);
      assert.ok(has(backup,'awake'));assert.equal(backup.state.ending,null);
    }
  });
}
test('Compatibility: stranded garrisons relocate once. Other positions, origins, orders and settings stay put',()=>{
  const s=createCampaign(w,'ESP5','hard'),h=at(s,'ESP5').id;
  for(const [from,to] of [['BWI3','BWI0'],['USA7','USA8']]){
    at(s,from).at=to;s.owners[from]=null;s.owners[to]='human';
  }
  const old=structuredClone(s),d={[h]:move('ESP7')},copy=revive(s,d,'ESP2');
  assert.deepEqual(s,old);assert.deepEqual(copy.draft,d);assert.equal(copy.mageTo,'ESP2');
  assert.equal(copy.state.difficulty,'hard');assert.equal(copy.orderVisibility,BLIND);
  assert.equal(at(copy.state,'BWI3').kind,'army');assert.ok(!at(copy.state,'BWI0'));
  assert.equal(at(copy.state,'USA7').kind,'militia');assert.ok(!at(copy.state,'USA8'));
  assert.deepEqual(revive(copy.state,d,'ESP2'),copy);
});
test('Legacy: if no free mainland remains, no overwrite or removal at load, disband logged on resolution',()=>{
  const s=lastStand('BWI','hard'),id=at(s,'BWI3').id;
  s.units[id].at='BWI0';const h=muster(s,'BWI3');
  const copy=revive(s).state;
  assert.equal(at(copy,'BWI3').id,h);assert.equal(at(copy,'BWI0').id,id);
  const resolved=turn(copy,{[at(copy,"VEN0").id]:help(at(copy,"SEA15").id,"SEA15")});
  assert.equal(at(resolved.state,"SEA15").kind,"bridge");
  assert.ok(resolved.events.some(e=>e.type==='disband'&&e.id===id));
  assert.ok(!resolved.state.conquered.BWI);
  assert.equal(at(resolved.state,'BWI3').id,h);
  const win=resolveTurn(w,resolved.state,{[at(resolved.state,'COL1').id]:move('BWI0')});
  assert.equal(win.state.ending,'won');
});
function zaragoza(){
  const s=createCampaign(w,'ESP5','hard');
  const go=turn(s,{[at(s,'ESP5').id]:move('ESP7')},'ESP2');
  return go.state;
}
test('Zaragoza race and simultaneous loss and gain are reported in player order',()=>{
  const s=zaragoza(),z=at(s,'ESP7').id,h=at(s,'ESP2').id;
  for(const spread of [false,true]){
    const r=turn(s,{[z]:move('ESP5'),...(spread?{[h]:move('ESP3')}:{})});
    assert.equal(r.state.owners.ESP5,'human');
    const loss=r.events.find(e=>e.at==='ESP5'&&e.outcome==='lost');
    assert.deepEqual([loss.attack,loss.defense,loss.ally],[1,2,false]);
    assert.ok(!has(r,'quiet'));assert.equal(has(r,'spread','ESP3'),spread);
  }
  const free=turn(s);
  assert.ok(has(free,'loss','ESP5')&&!has(free,'quiet'));
});
test('Tie in an empty district records both sides when a human won the sorting tie',()=>{
  let s=createCampaign(w);const h=at(s,'PRT1').id;
  s=turn(s,{[h]:move("PRT0"),mage:help(h,"PRT0")}).state;
  s=turn(s,{[h]:move("PRT2")},"ESP3").state;
  const r=turn(s,{[h]:move("PRT0")});
  assert.ok(!isZombie(s.units[r.combat.battles[0].attacker]));
  assert.ok(r.events.some(e=>e.at==='PRT0'&&e.tied&&e.ally&&e.type==='blocked'),JSON.stringify(r.combat.battles));
});
function strait(alternate,threat){
  const regions={},seas={};
  for(const [id,country] of Object.entries({K:'A',C:'A',D:'A',L:'B'}))regions[id]={country,land:[],coast:[]};
  regions.K.land=['C','D'];regions.C.land=['K','D'];regions.D.land=['K','C'];
  for(const n of ['Z','N','P','X'])seas[n]={sea:[],coast:[]};
  for(const n of ['Z','X']){seas[n].coast=['K','L'];regions.K.coast.push(n);regions.L.coast.push(n);}
  seas.Z.sea=['N','P'];seas.N.sea=['Z'];seas.P.sea=['Z'];
  const board={regions,seas,countries:{A:{seat:'C'},B:{seat:'L'}}};
  const s={turn:3,ending:null,units:{},mage:'K',origin:'K',difficulty:'hard',owners:{K:'K',C:'human',D:'human',L:null},graves:{K:{}},alerted:{A:true},history:[],fallen:{},conquered:{},intel:{},nextUnit:11};
  const unit=(id,kind,home)=>s.units[id]={id,at:id,kind,home};
  unit('Z','bridge','K');unit('N','navy','B');unit('P','navy','B');
  if(alternate)unit('X','bridge','K');
  if(threat){unit('C','army','A');unit('D','militia','A');}
  return {s,board};
}
for(const [alt,danger] of [[true,false],[false,false],[false,true]])test('Bridge route recheck: alternate '+alt+' capture '+danger,()=>{
  const {board,s}=strait(alt,danger);
  assert.ok(mageReach(board,s).has('L'));
  const r=resolveTurn(board,s,{},'L');
  const f=mageFate(s,visiblePlan(board,s,{},OPEN).forecast,'L',false,board);
  assert.ok(has(r,'bridge-lost','Z'));
  assert.equal(r.state.mage,alt?'L':'K');assert.equal(f.at,r.state.mage);
  assert.equal(has(r,'stranded'),!alt);assert.ok(!has(r,'awake'));assert.ok(r.state.graves.K);
  assert.equal(r.state.ending,danger?'caught':null);assert.equal(Boolean(f.danger),danger);
});
test('Repeating a stalled joint assault never repeats the mage or a sea sacrifice',()=>{
  const s=createCampaign(w,'ESP5'),h=at(s,'ESP5').id;
  const a=muster(s,'ESP2'),b=muster(s,'PRT1');
  const d={[h]:move('ESP0'),[a]:help(h,'ESP0'),mage:help(h,'ESP0'),[b]:move('SEA02')};
  assert.deepEqual(repeatable(w,s,s,d),{[h]:d[h],[a]:d[a]});
  const next=structuredClone(s);next.units[h].at='ESP0';
  assert.deepEqual(repeatable(w,s,next,d),{});
});

test('12 opening expansions under local pressure: no repeated moving positions over 30 idle turns',()=>{
  for(const level of ['normal','hard'])for(const o of OPENINGS){
    let s=createCampaign(w,o.id,level);
    const other=w.regions[o.id].land.find(n=>!at(s,n)&&n!==o.rite);
    s=resolveTurn(w,s,{[at(s,o.id).id]:move(other)},o.rite).state;
    s=resolveTurn(w,s).state;
    const positions=new Set();
    for(let i=0;i<30&&!s.ending;i++){
      const result=resolveTurn(w,s);
      s=result.state;
      const pose=JSON.stringify([Object.values(s.units).map(u=>u.at),s.owners]);
      if(result.combat.moves.length)assert.ok(!positions.has(pose),level+o.id);
      positions.add(pose);
      assert.ok(s.history.length<=24);
    }
  }
});
test('An unguarded loss, a cut and a simultaneous battle never get filed as quiet',()=>{
  const s=zaragoza();
  const h=at(s,'ESP7').id;
  const d={[h]:move('ESP6')};
  const r=turn(s,d);
  assert.ok(has(r,'cut','ESP6'));
  assert.ok(has(r,'loss','ESP5'));
  assert.ok(has(r,'blocked','ESP6'));
  assert.ok(!has(r,'quiet'));
});
