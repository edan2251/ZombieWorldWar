import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {OPENINGS,createCampaign,occupantMap,resolveTurn,validOrder,validMageSupport,
  isZombie,humanOrders,humanFronts,adjudicate,mageReach,watchful,adjacent,mobilization} from "../campaign-rules.mjs";
import {visiblePlan,OPEN,BLIND} from "../campaign-intel.mjs";
import {restoreSave} from "../campaign-save.mjs";
import {soil} from "../campaign-view.mjs";

const w=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url)));
const move=to=>({type:"move",to}),support=(unit,to)=>({type:"support",unit,to});
const allGraves=new Set(["PRT1",...Object.keys(createCampaign(w).graves)]);
const alive=s=>Object.values(s.units).filter(v=>!isZombie(v));
function play(s,d={},to=null){
  if(to)assert.ok(mageReach(w,s).has(to));
  const view=visiblePlan(w,s,d,OPEN),fog=visiblePlan(w,s,d,BLIND);
  assert.equal(fog.forecast,null);
  assert.deepEqual(fog.humans,{});
  assert.deepEqual(fog.ours,view.ours);
  assert.equal(Object.keys(view.humans).length,alive(s).length);
  for(const [id,o] of Object.entries({...view.humans,...d})){
    if(id==="mage"){assert.ok(validMageSupport(w,s,o));continue;}
    const u=s.units[id];
    assert.ok(validOrder(w,s,u,o),JSON.stringify({u,o}));
    if(isZombie(u)||o.type!=="move")continue;
    const target=occupantMap(s)[o.to];
    assert.ok(!target||isZombie(target));
    assert.ok(adjacent(w,u.at).includes(o.to));
    assert.notEqual(o.intent,"war");
  }
  const a=resolveTurn(w,s,d,to);
  const hidden=restoreSave(w,JSON.stringify({state:s,orderVisibility:BLIND,draft:d,mageTo:to}));
  const b=resolveTurn(w,hidden.state,hidden.draft,hidden.mageTo);
  assert.deepEqual(a,b);
  assert.deepEqual(view.forecast.moves,a.combat.moves);
  assert.ok(!a.events.some(e=>["invade","repelled"].includes(e.type)));
  assert.ok(alive(a.state).length<=alive(s).length);
  return a;
}
function awaken(id,grave,difficulty){
  const s=createCampaign(w,id,difficulty),z=occupantMap(s)[id];
  assert.deepEqual(new Set([...Object.keys(s.graves),id]),allGraves);
  assert.equal(Object.keys(s.graves).length,allGraves.size-1);
  assert.equal(s.origin,id);assert.equal(s.difficulty,difficulty);
  assert.equal(z.home,id);assert.equal(s.mage,id);
  assert.equal(alive(s).length,128);
  assert.ok(w.regions[id].land.includes(grave));
  const first=play(s,{},grave).state;
  assert.ok(!first.graves[grave]);assert.equal(occupantMap(first)[grave].home,grave);assert.equal(first.mage,grave);
  const after=play(first).state;
  assert.ok(!after.ending && !after.graves[grave]);
  assert.equal(occupantMap(after)[grave].home,grave);
  assert.equal(after.turn,3);
  return after;
}
for(const difficulty of ["normal","hard"])for(const {id,rite,target} of OPENINGS)
  test(difficulty+" / "+id+" / first three seasons, save and both disclosure modes",()=>{
    const s=awaken(id,rite,difficulty),at=occupantMap(s),h=at[rite].id;
    const to=id==="USA3"?"USA4":target;
    const r=play(s,{[h]:move(to),[at[id].id]:support(h,to),mage:support(h,to)});
    assert.equal(r.state.ending,null);
    const b=r.combat.battles.find(t=>t.at===to);
    if(id==="USA3"){
      assert.ok(!b);assert.equal(occupantMap(r.state).USA4.home,rite);
    }else{
      assert.deepEqual([b.attack,b.defense],[3,({PRT1:1,ESP5:2,SWE1:1,CHN1:3,RHO1:2})[id]]);
      assert.equal(Boolean(b.winner),id!=="CHN1");
    }
  });
test("Zaragoza's Bordeaux fork reaches Paris but faces three adjacent defenders",()=>{
  const s=awaken("ESP5","FRA1","normal"),h=occupantMap(s).FRA1.id;
  const r=play(s,{[h]:move("FRA0"),mage:support(h,"FRA0")});
  const b=r.combat.battles.find(v=>v.at==="FRA0");
  assert.deepEqual([b.attack,b.defense,b.winner],[2,4,null]);
  const helpers=Object.entries(humanOrders(w,s)).filter(([id,o])=>o.type==="support"&&o.to==="FRA0").map(([id])=>s.units[id].at).sort();
  assert.deepEqual(helpers,["BEL0","FRA3","FRA5"]);
});
test("Global infection raises preparedness but never marches distant armies",()=>{
  const s=createCampaign(w);for(const id of Object.keys(s.owners))if(/^(ESP|PRT|FRA|ITA|DEU)/.test(id)&&!occupantMap(s)[id])s.owners[id]="PRT1";
  assert.ok(watchful(s));
  for(const difficulty of ["normal","hard"]){
    s.difficulty=difficulty;
    const orders=humanOrders(w,s);
    for(const u of alive(s).filter(u=>["JPN","USA","BRA","CHN"].includes(u.home)))assert.equal(orders[u.id].type,"hold");
    assert.deepEqual(orders,humanOrders(w,{...s,mage:"USA4"}));
  }
});
test("Remote garrisons and unclaimed land stay still through a full quiet year",()=>{
  let s=createCampaign(w);
  for(let i=0;i<4;i++){
    const r=play(s);assert.deepEqual(r.state.owners,s.owners);
    assert.deepEqual(r.state.units,s.units);
    assert.equal(r.combat.battles.length,0);
    s=r.state;
  }
});
test("A supported Madrid defence reacts early only when asked to",()=>{
  const s=createCampaign(w);s.owners.ESP3="PRT1";s.owners.ESP4="PRT1";
  const hard={...s,difficulty:"hard"};
  assert.equal(mobilization(s),5);assert.equal(mobilization(hard),3);
  assert.equal(humanFronts(w,s).ESP.active,false);assert.equal(humanFronts(w,hard).ESP.active,true);
  assert.ok(!Object.values(humanOrders(w,s)).some(o=>o.type==="move"));
  assert.ok(Object.values(humanOrders(w,hard)).some(o=>o.type==="move"));
  assert.deepEqual(s.units,hard.units);
});
test("Holding off an actual attack alerts only the local front",()=>{
  const s=createCampaign(w),h=occupantMap(s).PRT1.id;
  const next=play(s,{[h]:move("PRT0")}).state;
  assert.equal(next.alerted.PRT,true);
  assert.equal(next.alerted.ESP,undefined);
  assert.equal(next.alerted.USA,undefined);
});
function fixture(){
  const W={countries:{A:{seat:"K"},Z:{seat:"Q"}},regions:{},seas:{}};
  const s={turn:3,difficulty:"normal",units:{},mage:"Q",owners:{},graves:{},alerted:{},intel:{},conquered:{},history:[],fallen:{},nextUnit:20};
  for(const n of ["K","L","R","X","F","Q","T"])W.regions[n]={land:[],coast:[],country:n==="Q"?"Z":"A"};
  for(const [a,b] of ["KL","KR","KF","FX","XT","RQ","QT"]){W.regions[a].land.push(b);W.regions[b].land.push(a);}
  for(const n of ["K","L","R","X","F"]){
    const z=n==="K"||n==="F";s.owners[n]=z?"Q":"human";
    s.units[n]={id:n,kind:z?"horde":"army",home:z?"Q":"A",at:n};
  }
  return {W,s};
}
test("The strong profile contests a possible support flank with a real spare unit",()=>{
  const {W,s}=fixture();
  const defend=support("K","K"),basic=humanOrders(W,s);
  const hard=humanOrders(W,{...s,difficulty:"hard"});
  assert.equal(basic.X.type,"hold");assert.equal(hard.X.intent,"interdict");
  assert.ok(validOrder(W,s,s.units.X,hard.X));
  const result=o=>adjudicate(W,s,{...o,F:defend});
  assert.equal(result(basic).battles.find(b=>b.at==="K").winner,null);
  const cut=result(hard);
  assert.ok(cut.cuts.includes("F"));assert.ok(cut.battles.find(b=>b.at==="K").winner);
  assert.equal(Math.max(...Object.values(cut.strength)),2);
  assert.deepEqual(hard,humanOrders(W,{...s,mage:"F",difficulty:"hard"}));
});
test("After losing the capital a routed army cannot regroup on unclaimed land",()=>{
  const {W,s}=fixture();delete s.units.K;delete s.units.R;
  s.units.T={id:"T",kind:"horde",at:"T",home:"Q"};
  W.regions.X.land.push("L");W.regions.L.land.push("X");delete s.units.L;s.owners.L=null;
  const attack={F:move("X"),T:support("F","X")};
  const route=()=>adjudicate(W,s,attack).moves.find(m=>m.id==="X");
  assert.equal(route().type,"disband");
  s.owners.K="human";assert.equal(route().type,"retreat");assert.equal(route().to,"L");
  s.owners.K="Q";s.owners.L="human";assert.equal(route().to,"L");
});
test("Human territory differs in hue and lightness from unclaimed ash and all graves",()=>{
  function light(rgb){
    const c=rgb.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return 116*Math.cbrt(.2126*c[0]+.7152*c[1]+.0722*c[2])-16;
  }
  assert.ok(light(soil("human"))-light(soil(null))>23);
  assert.ok(light(soil("human"))-light(soil("PRT1"))>4);
  for(const g of allGraves)assert.equal(soil(g),"#626335");
});
