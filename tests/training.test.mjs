import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,resolveTurn,occupantMap,isHorde} from "../campaign-rules.mjs";
import {lessonStep,orderQueue,nextWaiting} from "../campaign-training.mjs";
import {dispatchKey,saveKey} from "../campaign-intel.mjs";
import {rulesFor} from "../campaign-guide.mjs";
const w=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url),"utf8"));
const fresh=()=>createCampaign(w,"PRT1","normal");
const stage=(s,d={},m=null,r=false,b=false)=>lessonStep(s,d,m,r,b).kind;
test("Training follows a genuine first turn and undo, without a separate turn counter",()=>{
  const s=fresh();
  assert.equal(stage(s),"mage");
  assert.equal(stage(s,{},"ESP3"),"mage");
  assert.equal(stage(s,{},"PRT2"),"advance");
  assert.equal(stage(s,{},"PRT2",true),"check");
  assert.equal(stage(s),"mage");
  const next=resolveTurn(w,s,{},"PRT2").state;
  assert.equal(stage(next,{},null,false,true),"moving");
  assert.equal(stage(next),"attack");
  assert.equal(next.mage,"PRT2");
  assert.ok(isHorde(occupantMap(next).PRT2));
  assert.ok(!isHorde(occupantMap(s).PRT2));
});
test("Only the prompted attack and the right supporter clear Lisbon in training",()=>{
  const s=resolveTurn(w,fresh(),{},"PRT2").state;
  const {PRT1:ally,PRT2:first}=occupantMap(s);
  const attack={[first.id]:{type:"move",to:"PRT0"}};
  const support={type:"support",unit:first.id,to:"PRT0"};
  const both={...attack,[ally.id]:support};
  assert.equal(stage(s,{[ally.id]:attack[first.id]}),"attack");
  assert.equal(stage(s,attack),"support");
  assert.equal(stage(s,{...attack,[ally.id]:{...support,unit:ally.id}}),"support");
  assert.ok(!resolveTurn(w,s,attack).state.conquered.PRT);
  assert.equal(stage(s,both),"advance");
  assert.equal(stage(s,both,null,true),"check");
  const next=resolveTurn(w,s,both).state;
  assert.ok(next.conquered.PRT);
  assert.equal(next.units[ally.id].at,"PRT1");
  assert.equal(next.units[first.id].at,"PRT0");
  assert.equal(stage(next),"done");
});
test("Unissued hordes cycle from the front, skip marked units, and never issue orders",()=>{
  const s=fresh(),base=occupantMap(s).PRT1;
  const spare={...base,id:"u100",at:"PRT2"};
  s.units[spare.id]=spare;
  for(const at of w.regions.PRT2.land)s.owners[at]=s.origin;
  for(const at of w.regions.PRT1.land)if(!w.regions.PRT2.land.includes(at)&&at!=="PRT2")s.owners[at]=null;
  s.owners.PRT2=s.origin;
  const d={},orig=JSON.stringify(s);
  assert.equal(orderQueue(w,s,d).length,2);
  assert.equal(nextWaiting(w,s,d,null).id,base.id);
  assert.equal(nextWaiting(w,s,d,base.id).id,spare.id);
  d[base.id]={type:"hold"};
  assert.equal(nextWaiting(w,s,d,spare.id).id,spare.id);
  d[spare.id]={type:"hold"};
  assert.equal(nextWaiting(w,s,d,spare.id),null);
  assert.equal(orig,JSON.stringify(s));
});
test("The short visual key uses unique scenes and keeps the last edition's save separate",()=>{
  const rows=rulesFor(3).flatMap(([,topics])=>topics);
  assert.equal(new Set(rows.map(row=>row[1])).size,20);
  assert.ok(rows.every(([title,scene,caption,detail])=>title&&scene&&caption.length<=21&&detail.length>caption.length));
  assert.equal(dispatchKey,"zww.dispatch.1");
  assert.notEqual(dispatchKey,saveKey);
});

test("Lisbon gives a cemetery on capture and a separate one-time muster only after encirclement",()=>{
  const s=fresh(),p=occupantMap(s).PRT1.id;
  const rush=resolveTurn(w,s,{[p]:{type:"move",to:"PRT0"},mage:{type:"support",unit:p,to:"PRT0"}});
  assert.ok(rush.events.some(e=>e.type==="retreat"&&e.from==="PRT0"&&e.at==="PRT2"));
  assert.equal(rush.state.graves.PRT0.due,3);
  assert.equal(rush.state.fallen.PRT,undefined);
  assert.equal(rush.state.conquered.PRT,undefined);
  const next=resolveTurn(w,s,{},"PRT2").state,e=occupantMap(next).PRT2.id;
  const encircled=resolveTurn(w,next,{[e]:{type:"move",to:"PRT0"},[p]:{type:"support",unit:e,to:"PRT0"}});
  assert.ok(encircled.events.some(r=>r.type==="disband"&&r.home==="PRT"));
  assert.equal(encircled.state.graves.PRT0.due,4);
  assert.equal(occupantMap(encircled.state).PRT2.home,"fallen:PRT");
  assert.equal(encircled.events.filter(r=>r.type==="muster").length,1);
  assert.equal(encircled.events.filter(r=>r.type==="awake").length,0);
  assert.ok(encircled.state.conquered.PRT);
});
test("The new seat grave waits until vacant, or the shaman can awaken it when allies leave",()=>{
  const t2=resolveTurn(w,fresh(),{},"PRT2").state;
  const {PRT1:p,PRT2:e}=occupantMap(t2);
  const t3=resolveTurn(w,t2,{[e.id]:{type:"move",to:"PRT0"},[p.id]:{type:"support",unit:e.id,to:"PRT0"}}).state;
  const out={[occupantMap(t3).PRT2.id]:{type:"move",to:"ESP4"}},advance={[e.id]:{type:"move",to:"PRT2"}};
  const invoke=resolveTurn(w,t3,{...out,...advance},"PRT0");
  assert.ok(invoke.events.some(r=>r.type==="awake"&&r.at==="PRT0"&&!r.automatic));
  const t4=resolveTurn(w,t3,out).state;
  assert.equal(t4.graves.PRT0.due,4);
  for(const t of [t4,resolveTurn(w,t4).state]){
    const done=resolveTurn(w,t,advance);
    assert.ok(done.events.some(r=>r.type==="awake"&&r.at==="PRT0"&&r.automatic));
    assert.equal(done.state.graves.PRT0,undefined);
    assert.equal(occupantMap(done.state).PRT0.home,"PRT0");
    assert.ok(!done.events.some(r=>r.type==="muster"));
  }
});
test("The field guide separates occupation, recruitment and retreat",()=>{
  const rows=rulesFor(3).flatMap(([,topics])=>topics);
  const topic=scene=>rows.find(r=>r[1]===scene).join(" ");
  assert.match(topic("seat-grave"),/두 턴/);
  assert.match(topic("muster"),/나라당 한 번/);
  assert.match(topic("retreat"),/공격 출발지/);
  assert.match(topic("retreat"),/퇴로/);
});
