// The campaign tapes contain orders and checksums, never a mid-game save.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {createCampaign,resolveTurn,occupantMap,zombieHeld,validOrder,validMageSupport,mageReach,isHorde,humanOrders,lastStand} from "../campaign-rules.mjs";
import {raiseFromCemeteries} from "../campaign-ritual.mjs";
import {OPEN,BLIND,visiblePlan,standingGuard,reserves,tideKey,saveKey} from "../campaign-intel.mjs";
import {restoreSave} from "../campaign-save.mjs";
import {mageFate} from "../campaign-signals.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8"));
const w=read("../campaign-map.json");
const go=to=>({type:"move",to});
const step=(s,d={},to=null)=>resolveTurn(w,s,d,to);
const births=r=>r.events.filter(e=>e.type==="awake");
const reload=s=>restoreSave(w,JSON.stringify({state:s,draft:{},mageTo:null})).state;
const hash=s=>createHash("sha256").update(JSON.stringify(s)).digest("hex");
const id=(s,n)=>occupantMap(s)[n].id;
test("A walk to Évora wakes it that season and prevents the old exposed-mage retreat",()=>{
  const fresh=createCampaign(w),r=step(fresh,{},"PRT2");
  assert.deepEqual(births(r).map(e=>[e.at,e.automatic]),[["PRT2",false]]);
  const s=r.state,h=id(s,"PRT1");
  const attack={[h]:go("PRT0"),mage:{type:"support",unit:h,to:"PRT0"}};
  const f=visiblePlan(w,s,attack,OPEN).forecast;
  assert.ok(!mageFate(s,f,null,true,w).danger);
  const next=step(s,attack);
  assert.equal(next.state.ending,null);assert.ok(next.state.conquered.PRT);
  assert.equal(births(next).length,0);
  assert.equal(occupantMap(next.state).PRT2.id,id(s,"PRT2"));
});
test("Held since T1, empty T2, awakens exactly once on T3 even across saves",()=>{
  const start=createCampaign(w),h=id(start,"PRT1");
  const a=step(start,{[h]:go("PRT2")});
  assert.equal(a.state.graves.PRT2.due,3);assert.equal(births(a).length,0);
  const b=step(reload(a.state),{[h]:go("ESP4")});
  assert.ok(!occupantMap(b.state).PRT2);assert.equal(births(b).length,0);
  const c=step(reload(b.state));
  assert.deepEqual(births(c).map(e=>[e.at,e.automatic]),[["PRT2",true]]);
  assert.equal(c.state.mage,"PRT1");assert.ok(!c.state.graves.PRT2);
  assert.equal(births(step(c.state)).length,0);
});
test("A full grave waits for the horde to leave, without stacking or spamming",()=>{
  const start=createCampaign(w),h=id(start,"PRT1");
  let s=step(start,{[h]:go("PRT2")}).state;
  s=step(s).state;const ready=step(s);
  assert.equal(ready.events.filter(e=>e.type==="space").length,1);
  const later=step(reload(ready.state));
  assert.ok(!later.events.some(e=>e.type==="space"));assert.equal(id(later.state,"PRT2"),h);
  const out=step(later.state,{[h]:go("ESP4")});
  assert.equal(births(out).length,1);assert.notEqual(id(out.state,"PRT2"),h);
});
test("Mage and horde arrive together, priming persists after the mage leaves",()=>{
  const start=createCampaign(w),h=id(start,"PRT1");
  const a=step(start,{[h]:go("PRT2")},"PRT2");
  assert.equal(a.state.graves.PRT2.due,1);assert.equal(births(a).length,0);
  const b=step(reload(a.state),{[h]:go("ESP4")},"PRT1");
  assert.equal(births(b)[0].at,"PRT2");assert.equal(b.state.mage,"PRT1");
});
test("Timers reset on loss. An old held grave without a timer starts with two seasons",()=>{
  const before={turn:6,mage:"M",graves:{A:{due:6}},owners:{A:"X"},units:{},nextUnit:2};
  const lost=structuredClone(before);lost.owners.A="human";
  raiseFromCemeteries(before,lost,{},[]);
  assert.equal(lost.graves.A.due,undefined);
  const back=structuredClone(lost);back.turn++;back.owners.A="Y";
  raiseFromCemeteries(lost,back,{},[]);
  assert.equal(back.graves.A.due,9);
  assert.notEqual(saveKey,tideKey);
  const old=createCampaign(w);old.owners.PRT2="PRT1";old.turn=30;
  const a=step(reload(old));assert.equal(a.state.graves.PRT2.due,31);
  assert.equal(births(step(a.state))[0].at,"PRT2");
});
test("Separate graves wake together while the mage uses an unrelated action",()=>{
  const before={turn:9,mage:"M",graves:{A:{due:8},B:{due:9},M:{due:10}},owners:{A:"X",B:"Y",M:"X"},units:{},nextUnit:5};
  const state=structuredClone(before),occupied={},events=[];
  const woke=raiseFromCemeteries(before,state,occupied,events,false);
  assert.deepEqual([...woke],["A","B"]);assert.equal(events.length,2);
  assert.notEqual(occupied.A.id,occupied.B.id);assert.deepEqual(Object.keys(state.graves),["M"]);
});
test("After two tied defences the same target gets a reprieve. One tie does not suffice",()=>{
  let s=createCampaign(w);
  let ties={},checked=0,water=0;
  for(const e of read("./porto.json")){
    const plan=humanOrders(w,s);
    for(const at of Object.keys(ties))if(ties[at]===2){
      assert.ok(!Object.values(plan).some(o=>o.type==="move"&&o.to===at));
      checked++;if(w.seas[at])water++;
    }
    const r=step(s,e.draft,e.mageTo);
    const next={};
    for(const event of r.events.filter(a=>a.type==="blocked"&&a.tied&&a.outcome==="held")){
      next[event.at]=(ties[event.at]||0)+1;
      assert.ok(next[event.at]<=2);
    }
    ties=next;s=r.state;
  }
  assert.ok(water>0&&checked>water);
});
test("Local defence mobilizes only after half falls, with allies and a nearby capital",()=>{
  const s=createCampaign(w);
  const occupied=occupantMap(s);
  // Madrid can contest Zaragoza with support from Valencia.
  const home="ESP";
  const unaffected=Object.keys(w.countries).filter(c=>c!==home&&c!=="PRT");
  for(const n of ["ESP5","ESP2","ESP7"])s.owners[n]="PRT1";
  for(const c of unaffected.slice(0,59))s.conquered[c]=true;
  const army=occupied.ESP0.id,search=occupied.ESP6.id;
  assert.ok(!lastStand(w,s));assert.notEqual(humanOrders(w,s)[army].type,"move");
  s.conquered[unaffected[59]]=true;
  assert.ok(lastStand(w,s));
  const d=humanOrders(w,s);
  assert.equal(d[army].to,"ESP5");assert.equal(d[search].unit,army);
  assert.equal(w.regions[d[army].to].country,home);
  assert.ok(!Object.values(d).some(o=>o.type==="move"&&o.to!=="ESP5"));
  delete s.units[search];assert.notEqual(humanOrders(w,s)[army].type,"move");
});
test("Guard and reserve batches preserve holds, support, bridges and hidden information",()=>{
  const s=createCampaign(w);
  let before=s,submissions=0,guarded=0;
  for(const e of read("./porto-grouped.json")){
    const r=step(before,e.draft,e.mageTo),after=r.state;
    const guard=standingGuard(w,before,after,e.draft);
    for(const [key,o] of Object.entries(guard)){
      assert.equal(o.type,"support");assert.equal(after.units[o.unit].at,o.to);
      assert.equal(standingGuard(w,before,after,e.draft,{[key]:{type:"hold"}})[key],undefined);
      assert.ok(!standingGuard(w,before,after,e.draft,{[o.unit]:go("PRT1")})[key]);
      guarded++;
    }
    if(e.group){
      const entries=Object.entries(e.draft);
      const draft=Object.fromEntries(entries.slice(0,-e.group));
      const batch=reserves(w,before,draft,e.mageTo);
      assert.deepEqual(batch,Object.fromEntries(entries.slice(-e.group)));
      const changed={...before,difficulty:"hard",intel:{},alerted:{}};
      assert.deepEqual(reserves(w,changed,draft,e.mageTo),batch);
      for(const [key,o] of Object.entries(batch)){
        assert.ok(!draft[key]&&isHorde(before.units[key]));
        assert.ok(zombieHeld(before,o.to)&&!before.graves[o.to]);
        assert.notEqual(o.to,e.mageTo);
        assert.ok(w.regions[before.units[key].at].land.includes(o.to));submissions++;
      }
    }
    before=after;
  }
  assert.ok(submissions>0&&guarded>0);
});
for(const file of ["porto","porto-grouped","porto-rush","porto-hard"])test(file+" • new game to 120/120 from orders alone, every turn and save checked",()=>{
  let s=createCampaign(w,"PRT1",file==="porto-hard"?"hard":"normal");
  const tape=read("./"+file+".json");
  for(const {turn,draft,mageTo,hash:expected} of tape){
    assert.equal(s.turn,turn);assert.equal(s.ending,null);
    if(mageTo)assert.ok(mageReach(w,s).has(mageTo));
    for(const [key,o] of Object.entries(draft)){
      assert.ok(key==="mage"?validMageSupport(w,s,o):isHorde(s.units[key])&&validOrder(w,s,s.units[key],o));
    }
    const blind=visiblePlan(w,s,draft,BLIND);
    assert.deepEqual(blind.humans,{});assert.equal(blind.forecast,null);
    const r=step(s,draft,mageTo);
    s=r.state;
    assert.equal(hash(s),expected,"turn "+turn);
    assert.equal(Object.keys(occupantMap(s)).length,Object.keys(s.units).length);
    assert.ok(s.history.length<=24);
    if(turn%9===0)s=reload(s);
  }
  assert.equal(s.ending,"won");assert.equal(Object.keys(s.conquered).length,120);
  assert.equal(Object.values(s.units).filter(u=>u.kind==="army").length,0);
  assert.equal(hash(reload(s)),hash(s));
});
