import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign, humanOrders, zombieOrders, adjudicate, resolveTurn, occupantMap, validOrder, validMageSupport, mageReach, isHorde} from "../campaign-rules.mjs";
import {mageFate, playerResult, battleCaption} from "../campaign-signals.mjs";
import {restoreSave} from "../campaign-save.mjs";
const w=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url),"utf8"));
const move=to=>({type:"move",to}), support=(unit,to)=>({type:"support",unit,to});
const preview=(s,d)=>adjudicate(w,s,{...humanOrders(w,s),...zombieOrders(w,s,d),...(d.mage?{mage:d.mage}:{})});

for(const mode of ["last","army","escape","seat"])test("Baltic • "+mode,()=>{
  const s=createCampaign(w);
  for(const u of Object.values(s.units)) if(
    (u.home==="DEU"&&u.at!=="SEA08"&&!(mode==="army"&&u.at==="DEU0"))
    || (mode==="escape"&&u.at==="SEA05")) delete s.units[u.id];
  const h=occupantMap(s).PRT1;
  s.mage=h.at="DEU8";s.owners.DEU8=h.home;
  if(mode==="seat")s.owners.DEU0=h.home;
  const d={[h.id]:move("SEA08"),mage:support(h.id,"SEA08")};
  assert.ok(validOrder(w,s,h,d[h.id])&&validMageSupport(w,s,d.mage));
  const r=resolveTurn(w,s,d),t=r.state;
  assert.equal(t.turn,2);assert.equal(occupantMap(t).SEA08.kind,"bridge");
  assert.equal(r.combat.moves.find(m=>m.from==="SEA08").type,mode==="escape"?"retreat":"disband");
  if(mode==="escape"||mode==="army")assert.equal(t.fallen.DEU,undefined);
  else {
    assert.equal(t.fallen.DEU.deployed,mode==="seat");
    if(mode==="seat")assert.equal(occupantMap(t).DEU0.home,"fallen:DEU");
    if(mode==="last"){
      assert.ok(restoreSave(w,JSON.stringify({state:t})));
      assert.equal(resolveTurn(w,t).state.turn,3);
    }
  }
});

function play(s=createCampaign(w)){
  return (commands=[],to=null)=>{
    const before=s,units=occupantMap(s),draft={};
    for(const [a,b,c] of commands){
      const id=a==="mage"?"mage":units[a].id;
      const order=c?support(units[c].id,b):move(b);
      assert.ok(id==="mage"?validMageSupport(w,s,order):validOrder(w,s,s.units[id],order));
      draft[id]=order;
    }
    if(to)assert.ok(mageReach(w,s).has(to));
    const f=preview(s,draft), fate=mageFate(s,f,to,!!draft.mage);
    const r=resolveTurn(w,s,draft,to);s=r.state;
    assert.deepEqual(r.combat.moves,f.moves);assert.equal(!!fate.danger,s.ending==="caught");
    return {s,before,r,fate,top:playerResult(before,r)};
  };
}
const rush=[["PRT1","PRT0"],["mage","PRT0","PRT1"]];
test("Lisbon 2:1 • an older save at Évora still warns about retreat capture",()=>{
  const legacy=createCampaign(w);legacy.mage="PRT2";legacy.turn=2;
  const run=play(legacy);
  const {s,fate,r,before,top}=run(rush);
  assert.equal(top.type,"caught");assert.equal(s.ending,"caught");
  assert.deepEqual(fate,{danger:"retreat",at:"PRT2",from:"PRT0"});
  const draft={...zombieOrders(w,before,r.combat.orders),mage:support(occupantMap(before).PRT1.id,"PRT0")};
  const copy=restoreSave(w,JSON.stringify({state:before,draft}));
  assert.deepEqual(mageFate(copy.state,preview(copy.state,copy.draft),null,true),fate);
});
test("rush, escape to vacated Lisbon, conquer on turn three",()=>{
  const run=play();const first=run(rush);
  assert.ok(!first.fate.danger);assert.equal(occupantMap(first.s).PRT2.home,"PRT");
  assert.equal(mageFate(first.s,preview(first.s,{})).danger,"move");
  const rise=run([["PRT0","PRT2"]],"PRT0");
  assert.ok(rise.fate.ritual);assert.ok(rise.r.events.some(e=>e.type==="awake"));
  const {s}=run([["PRT0","PRT1"],["PRT2","PRT1","PRT0"]]);
  assert.ok(s.conquered.PRT);assert.equal(Object.values(s.units).filter(isHorde).length,3);
});
test("walk into a stationary garrison, vacating tile and a still occupied grave",()=>{
  const run=play();assert.equal(run([],"PRT0").fate.danger,"guard");
  const a=play();assert.ok(a([],"PRT2").fate.ritual);assert.ok(!a().fate.ritual);
  const b=play();assert.ok(b([["PRT1","PRT2"]],"PRT2").fate.occupied);
});
test("ritual • allied relief is not a conquest • Madrid 2:2 then 3:2 • Valencia cut saves Madrid",()=>{
  const run=play();run([],"PRT2");run();
  const win=run([["PRT2","PRT0"],["PRT1","PRT0","PRT2"]]);
  assert.ok(win.s.conquered.PRT);assert.equal(win.top.type,"conquered");
  const relay=run([["PRT1","ESP3"],["PRT2","ESP4"],["PRT0","PRT2"]],"PRT0");
  assert.ok(relay.r.events.some(e=>e.type==="march"&&e.at==="PRT2"));
  assert.equal(battleCaption(relay.r.combat.battles.find(b=>b.at==="PRT2"),relay.before,occupantMap(relay.before).PRT2),null);
  const tactics=[["ESP3","ESP0"],["ESP4","ESP0","ESP3"]];
  const tie=run(tactics);assert.equal(occupantMap(tie.s).ESP0.home,"ESP");assert.ok(relay.r.events.some(e=>e.type==="awake"));assert.ok(tie.r.events.some(e=>e.type==="blocked"));
  run([],"ESP3");const win2=run([...tactics,["mage","ESP0","ESP3"]]);
  assert.equal(occupantMap(win2.s).ESP2.home,"ESP");assert.equal(win2.top.type,"advance");assert.ok(!win2.s.conquered.ESP);
  assert.equal(preview(win2.s,{}).battles.find(b=>b.at==="ESP0").attack,2);
  const cut=run([["ESP4","ESP6"]]);
  assert.equal(cut.top.type,"cut");assert.equal(cut.top.at,"ESP6");assert.equal(cut.top.to,"ESP0");
  assert.ok(isHorde(occupantMap(cut.s).ESP0));assert.equal(cut.r.combat.battles.find(b=>b.at==="ESP0").attack,1);
});

test("a race for an empty grave is a blocked move, not a successful defence",()=>{
  const run=play();run(rush);run([["PRT0","PRT2"]],"ESP3");
  const {r,before}=run([["PRT2","PRT0"]]);
  const b=r.combat.battles.find(v=>v.at==="PRT0");
  assert.deepEqual(battleCaption(b,before,null,r.combat),{good:false,text:"1 : 1 막힘"});
});
